import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup, type StatementSync } from 'node:sqlite';
import { SERVER_VEHICLE_CATALOG } from './catalog.ts';
import type { ServerMonitor } from './monitor.ts';

export class AppDatabase {
  public readonly dbPath: string;
  private readonly rawDb: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();
  private readonly monitor?: ServerMonitor;

  constructor(dbPath = path.resolve(process.cwd(), 'data', 'offroad.db'), monitor?: ServerMonitor) {
    this.dbPath = dbPath;
    this.monitor = monitor;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.rawDb = new DatabaseSync(dbPath, { timeout: 5000 });
    this.configurePragmas();
    this.migrateSchema();
  }

  private configurePragmas(): void {
    this.rawDb.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA temp_store = MEMORY;
      PRAGMA cache_size = -16000;
    `);
  }

  private migrateSchema(): void {
    this.rawDb.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        guest_id TEXT,
        username TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'player',
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        ip TEXT,
        user_agent TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_resets_user ON password_resets(user_id);

      CREATE TABLE IF NOT EXISTS player_profiles (
        user_id TEXT PRIMARY KEY,
        selected_vehicle_id TEXT NOT NULL DEFAULT 'land-cruiser-70',
        selected_region_id TEXT NOT NULL DEFAULT 'highland',
        wild_coins INTEGER NOT NULL DEFAULT 0 CHECK (wild_coins >= 0),
        total_coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_coins_earned >= 0),
        discovered_locations_json TEXT NOT NULL,
        active_mission_id TEXT,
        available_missions_json TEXT NOT NULL,
        mission_history_json TEXT NOT NULL,
        settings_json TEXT NOT NULL,
        missions_completed INTEGER NOT NULL DEFAULT 0,
        missions_failed INTEGER NOT NULL DEFAULT 0,
        distance_driven_km REAL NOT NULL DEFAULT 0,
        current_streak INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_profiles_leaderboard
        ON player_profiles(total_coins_earned DESC, missions_completed DESC, distance_driven_km DESC);

      CREATE TABLE IF NOT EXISTS owned_vehicles (
        user_id TEXT NOT NULL,
        vehicle_id TEXT NOT NULL,
        customization_json TEXT NOT NULL,
        purchased_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, vehicle_id),
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_owned_vehicles_user ON owned_vehicles(user_id);

      CREATE TABLE IF NOT EXISTS mission_sessions (
        instance_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        template_key TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        category_label TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        location_id TEXT NOT NULL,
        location_name TEXT NOT NULL,
        base_reward_coins INTEGER NOT NULL,
        time_limit_sec INTEGER,
        cargo_fragile INTEGER NOT NULL DEFAULT 0,
        min_cargo_integrity_pct INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        completed_at INTEGER,
        coins_awarded INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_missions_user_status ON mission_sessions(user_id, status);

      CREATE TABLE IF NOT EXISTS economy_transactions (
        tx_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        tx_type TEXT NOT NULL,
        amount_coins INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        reference_id TEXT NOT NULL,
        idempotency_key TEXT,
        metadata_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_tx_user_created ON economy_transactions(user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_user_idempotency
        ON economy_transactions(user_id, idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS security_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        user_id TEXT,
        ip TEXT,
        details_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sec_events_created ON security_events(created_at DESC);
    `);

    const userCols = this.all<{ name: string }>(`PRAGMA table_info(users)`);
    if (!userCols.some((c) => c.name === 'guest_id')) {
      this.rawDb.exec(`ALTER TABLE users ADD COLUMN guest_id TEXT`);
    }
    this.rawDb.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_guest_id ON users(guest_id) WHERE guest_id IS NOT NULL`);

    const starter = SERVER_VEHICLE_CATALOG[0];
    if (!starter) {
      throw new Error('Starter vehicle configuration missing.');
    }
  }

  public stmt(sql: string): StatementSync {
    let cached = this.statements.get(sql);
    if (!cached) {
      cached = this.rawDb.prepare(sql);
      this.statements.set(sql, cached);
    }
    return cached;
  }

  public get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
    const start = performance.now();
    const row = this.stmt(sql).get(...(params as never[])) as T | undefined;
    this.monitor?.recordDbQuery(performance.now() - start);
    return row;
  }

  public all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
    const start = performance.now();
    const rows = this.stmt(sql).all(...(params as never[])) as T[];
    this.monitor?.recordDbQuery(performance.now() - start);
    return rows;
  }

  public run(sql: string, ...params: unknown[]): { changes: number; lastInsertRowid: number | bigint } {
    const start = performance.now();
    const res = this.stmt(sql).run(...(params as never[]));
    this.monitor?.recordDbQuery(performance.now() - start);
    return {
      changes: Number(res.changes),
      lastInsertRowid: res.lastInsertRowid,
    };
  }

  public runInTransaction<T>(fn: () => T): T {
    const maxAttempts = 6;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        this.rawDb.exec('BEGIN IMMEDIATE');
        const result = fn();
        this.rawDb.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          this.rawDb.exec('ROLLBACK');
        } catch {
          // Ignore rollback failure when transaction never started
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('SQLITE_BUSY') && attempt < maxAttempts) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('Transaction retry budget exhausted.');
  }

  public ping(): boolean {
    const row = this.get<{ ok: number }>('SELECT 1 AS ok');
    return row?.ok === 1;
  }

  public async backupTo(destinationPath: string): Promise<number> {
    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
    const totalPages = await backup(this.rawDb, destinationPath);
    return totalPages;
  }

  public close(): void {
    this.statements.clear();
    this.rawDb.close();
  }
}
