import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { TtlLruCache } from './cache.ts';
import {
  SERVER_VEHICLE_CATALOG,
  SERVER_VEHICLE_MAP,
  VALID_MISSION_DIFFICULTY_CAPS,
  sanitizeCustomization,
} from './catalog.ts';
import { AppDatabase } from './db.ts';
import { ServerMonitor } from './monitor.ts';
import { SlidingRateLimiter, getClientIp } from './rateLimit.ts';
import {
  extractBearerToken,
  generateOpaqueToken,
  securityAndCorsMiddleware,
  sha256Hex,
  validateUsername,
} from './security.ts';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface AuthContext {
  userId: string;
  guestId: string;
  username: string;
  role: string;
  tokenHash: string;
  expiresAt: number;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

interface GuestUserRow {
  id: string;
  guest_id: string | null;
  username: string;
  role: string;
}

interface SessionLookupRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  username: string;
  guest_id: string | null;
  role: string;
}

interface ProfileRow {
  user_id: string;
  selected_vehicle_id: string;
  selected_region_id: string;
  wild_coins: number;
  total_coins_earned: number;
  discovered_locations_json: string;
  active_mission_id: string | null;
  available_missions_json: string;
  mission_history_json: string;
  settings_json: string;
  missions_completed: number;
  missions_failed: number;
  distance_driven_km: number;
  current_streak: number;
  best_streak: number;
}

interface OwnedVehicleRow {
  vehicle_id: string;
  customization_json: string;
}

export interface ApiRuntime {
  app: Express;
  db: AppDatabase;
  monitor: ServerMonitor;
  shutdown: () => void;
}

function defaultSettingsObject() {
  return {
    graphicsQuality: 'High',
    audioMuted: false,
    showHudByDefault: true,
    touchControlsMode: 'auto',
    steeringControlType: 'buttons',
  };
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createApiRuntime(options: {
  dbPath?: string;
  backupDir?: string;
  enableBackgroundMaintenance?: boolean;
} = {}): ApiRuntime {
  const monitor = new ServerMonitor();
  const db = new AppDatabase(options.dbPath, monitor);
  const backupDir = options.backupDir ?? path.resolve(path.dirname(db.dbPath), 'backups');

  const profileCache = new TtlLruCache<Record<string, unknown>>(2000, 5_000);
  const leaderboardCache = new TtlLruCache<unknown[]>(16, 10_000);
  const catalogCache = new TtlLruCache<typeof SERVER_VEHICLE_CATALOG>(4, 60_000);

  // Sliding-window rate limiters tuned for 1,000 concurrent players behind single/NAT IPs
  const apiReadLimiter = new SlidingRateLimiter('api-read', 60_000, 2400);
  const apiWriteLimiter = new SlidingRateLimiter('api-write', 60_000, 600);
  const authLimiter = new SlidingRateLimiter('auth', 60_000, 180);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityAndCorsMiddleware());
  app.use('/api/', express.json({ limit: '64kb' }));

  // Malformed JSON error handler
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ ok: false, code: 'INVALID_JSON', message: 'Malformed JSON payload.' });
      return;
    }
    next(err);
  });

  // Request telemetry & active concurrency tracking for API routes
  app.use('/api/', (req: Request, res: Response, next: NextFunction) => {
    const finishTiming = monitor.beginRequest();
    res.on('finish', () => {
      finishTiming();
      monitor.recordStatus(res.statusCode);
    });
    next();
  });

  function logSecurityEvent(
    eventType: string,
    userId: string | null,
    ip: string,
    details: Record<string, unknown>,
  ): void {
    try {
      db.run(
        `INSERT INTO security_events (event_type, user_id, ip, details_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        eventType,
        userId,
        ip,
        JSON.stringify(details),
        Date.now(),
      );
    } catch {
      // Non-fatal audit logging
    }
  }

  function buildProfileResponse(userId: string): Record<string, unknown> | null {
    const cached = profileCache.get(`profile:${userId}`);
    if (cached) return cached;

    const p = db.get<ProfileRow>(`SELECT * FROM player_profiles WHERE user_id = ?`, userId);
    if (!p) return null;

    const vehicles = db.all<OwnedVehicleRow>(
      `SELECT vehicle_id, customization_json FROM owned_vehicles WHERE user_id = ? ORDER BY purchased_at ASC`,
      userId,
    );

    const ownedVehicleIds: string[] = [];
    const customizations: Record<string, unknown> = {};
    for (const v of SERVER_VEHICLE_CATALOG) {
      customizations[v.id] = { ...v.defaultCustomization };
    }
    for (const row of vehicles) {
      ownedVehicleIds.push(row.vehicle_id);
      const spec = SERVER_VEHICLE_MAP.get(row.vehicle_id);
      if (spec) {
        customizations[row.vehicle_id] = sanitizeCustomization(
          safeJsonParse(row.customization_json, spec.defaultCustomization),
          spec.defaultCustomization,
        );
      }
    }

    const payload = {
      selectedVehicleId: ownedVehicleIds.includes(p.selected_vehicle_id)
        ? p.selected_vehicle_id
        : 'land-cruiser-70',
      selectedRegionId: p.selected_region_id,
      wildCoins: p.wild_coins,
      totalCoinsEarned: p.total_coins_earned,
      ownedVehicleIds: ownedVehicleIds.length > 0 ? ownedVehicleIds : ['land-cruiser-70'],
      discoveredLocationIds: safeJsonParse<string[]>(p.discovered_locations_json, ['basecamp-depot']),
      activeMissionId: p.active_mission_id,
      availableMissions: safeJsonParse<unknown[]>(p.available_missions_json, []),
      missionHistory: safeJsonParse<unknown[]>(p.mission_history_json, []),
      stats: {
        missionsCompleted: p.missions_completed,
        missionsFailed: p.missions_failed,
        distanceDrivenKm: Number(p.distance_driven_km.toFixed(3)),
        currentStreak: p.current_streak,
        bestStreak: p.best_streak,
      },
      customizations,
      settings: {
        ...defaultSettingsObject(),
        ...safeJsonParse<Record<string, unknown>>(p.settings_json, {}),
      },
    };

    profileCache.set(`profile:${userId}`, payload);
    return payload;
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const rawToken = extractBearerToken(req);
    if (!rawToken) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Missing or invalid Bearer token.' });
      return;
    }

    const tokenHash = sha256Hex(rawToken);
    const now = Date.now();
    const row = db.get<SessionLookupRow>(
      `SELECT s.token_hash, s.user_id, s.expires_at, u.username, u.guest_id, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
      tokenHash,
    );

    if (!row) {
      res.status(401).json({ ok: false, code: 'SESSION_INVALID', message: 'Guest session not found.' });
      return;
    }

    if (row.expires_at <= now) {
      db.run(`DELETE FROM sessions WHERE token_hash = ?`, tokenHash);
      res.status(401).json({ ok: false, code: 'SESSION_EXPIRED', message: 'Guest session expired. Refreshing session.' });
      return;
    }

    db.run(`UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?`, now, tokenHash);

    req.auth = {
      userId: row.user_id,
      guestId: row.guest_id ?? row.user_id,
      username: row.username,
      role: row.role,
      tokenHash,
      expiresAt: row.expires_at,
    };
    next();
  }

  // =========================================================================
  // HEALTH & MONITORING
  // =========================================================================
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const dbOk = db.ping();
      const metrics = monitor.snapshot();
      res.status(dbOk ? 200 : 503).json({
        ok: dbOk,
        service: 'offroad-wild-terrain-api',
        database: dbOk ? 'sqlite-wal-ok' : 'unavailable',
        uptimeSec: metrics.uptimeSec,
        rps10s: metrics.rps10s,
        latencyP95Ms: metrics.latencyMs.p95,
        memoryRssMb: metrics.memoryMb.rss,
        caches: {
          profiles: profileCache.stats(),
          leaderboard: leaderboardCache.stats(),
        },
        timestamp: Date.now(),
      });
    } catch {
      res.status(503).json({ ok: false, database: 'error' });
    }
  });

  app.get('/api/monitoring/metrics', apiReadLimiter.middleware(), (_req: Request, res: Response) => {
    res.json({
      ok: true,
      metrics: monitor.snapshot(),
      caches: {
        profiles: profileCache.stats(),
        leaderboard: leaderboardCache.stats(),
        catalog: catalogCache.stats(),
      },
    });
  });

  // =========================================================================
  // ANONYMOUS GUEST PLAYER SESSION & DISPLAY NAME
  // =========================================================================
  app.post('/api/guest/session', authLimiter.middleware(), (req: Request, res: Response) => {
    try {
      const rawGuestId = typeof req.body?.guestId === 'string' ? req.body.guestId.trim() : '';
      const validGuestId = /^[a-zA-Z0-9_-]{12,64}$/.test(rawGuestId) ? rawGuestId : crypto.randomUUID();
      const requestedName = validateUsername(req.body?.displayName);
      const now = Date.now();
      const expiresAt = now + SESSION_TTL_MS;
      const ip = getClientIp(req);
      const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 180) : '';

      const existing = db.get<GuestUserRow>(
        `SELECT id, guest_id, username, role FROM users WHERE guest_id = ?`,
        validGuestId,
      );

      if (existing) {
        let activeName = existing.username;
        if (requestedName && requestedName !== existing.username) {
          db.run(`UPDATE users SET username = ?, updated_at = ? WHERE id = ?`, requestedName, now, existing.id);
          activeName = requestedName;
          profileCache.del(`profile:${existing.id}`);
          leaderboardCache.clear();
        }

        const sessionToken = generateOpaqueToken(32);
        const tokenHash = sha256Hex(sessionToken);
        db.run(
          `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          tokenHash,
          existing.id,
          now,
          expiresAt,
          now,
          ip,
          ua,
        );

        const profile = buildProfileResponse(existing.id);
        res.json({
          ok: true,
          isNew: false,
          guest: {
            id: existing.id,
            guestId: validGuestId,
            displayName: activeName,
            playerHash: sha256Hex(existing.id).slice(0, 12),
            role: existing.role,
          },
          sessionToken,
          expiresAt,
          profile,
        });
        return;
      }

      if (!requestedName) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_DISPLAY_NAME',
          message: 'Display name must be 2-32 characters (letters, numbers, spaces, . _ -).',
        });
        return;
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const sessionToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(sessionToken);
      const starter = SERVER_VEHICLE_CATALOG[0];
      const internalEmail = `guest+${validGuestId}@guest.local`;

      db.runInTransaction(() => {
        db.run(
          `INSERT INTO users (id, guest_id, username, email, password_hash, role, failed_login_attempts, locked_until, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'GUEST_NO_PASSWORD', 'guest', 0, NULL, ?, ?)`,
          userId,
          validGuestId,
          requestedName,
          internalEmail,
          now,
          now,
        );

        db.run(
          `INSERT INTO player_profiles (
            user_id, selected_vehicle_id, selected_region_id, wild_coins, total_coins_earned,
            discovered_locations_json, active_mission_id, available_missions_json, mission_history_json,
            settings_json, missions_completed, missions_failed, distance_driven_km, current_streak, best_streak, updated_at
          ) VALUES (?, ?, 'highland', 0, 0, ?, NULL, '[]', '[]', ?, 0, 0, 0, 0, 0, ?)`,
          userId,
          starter.id,
          JSON.stringify(['basecamp-depot']),
          JSON.stringify(defaultSettingsObject()),
          now,
        );

        db.run(
          `INSERT INTO owned_vehicles (user_id, vehicle_id, customization_json, purchased_at)
           VALUES (?, ?, ?, ?)`,
          userId,
          starter.id,
          JSON.stringify(starter.defaultCustomization),
          now,
        );

        db.run(
          `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          tokenHash,
          userId,
          now,
          expiresAt,
          now,
          ip,
          ua,
        );
      });

      logSecurityEvent('GUEST_CREATED', userId, ip, { displayName: requestedName });
      leaderboardCache.clear();
      const profile = buildProfileResponse(userId);

      res.status(201).json({
        ok: true,
        isNew: true,
        guest: {
          id: userId,
          guestId: validGuestId,
          displayName: requestedName,
          playerHash: sha256Hex(userId).slice(0, 12),
          role: 'guest',
        },
        sessionToken,
        expiresAt,
        profile,
      });
    } catch {
      res.status(500).json({ ok: false, code: 'INTERNAL_ERROR', message: 'Unable to initialize guest driver.' });
    }
  });

  app.put('/api/guest/name', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const displayName = validateUsername(req.body?.displayName);
    if (!displayName) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_DISPLAY_NAME',
        message: 'Display name must be 2-32 characters (letters, numbers, spaces, . _ -).',
      });
      return;
    }

    db.run(`UPDATE users SET username = ?, updated_at = ? WHERE id = ?`, displayName, Date.now(), auth.userId);
    profileCache.del(`profile:${auth.userId}`);
    leaderboardCache.clear();
    res.json({ ok: true, displayName });
  });

  app.get('/api/guest/me', apiReadLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    res.json({
      ok: true,
      guest: {
        id: auth.userId,
        guestId: auth.guestId,
        displayName: auth.username,
        playerHash: sha256Hex(auth.userId).slice(0, 12),
        role: auth.role,
      },
      expiresAt: auth.expiresAt,
    });
  });

  // =========================================================================
  // PLAYER PROFILE & SETTINGS
  // =========================================================================
  app.get('/api/profile', apiReadLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const profile = buildProfileResponse(auth.userId);
    if (!profile) {
      res.status(404).json({ ok: false, code: 'PROFILE_NOT_FOUND', message: 'Player profile not found.' });
      return;
    }
    res.json({ ok: true, profile });
  });

  app.put('/api/profile/settings', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const raw = req.body?.settings;
    if (!raw || typeof raw !== 'object') {
      res.status(400).json({ ok: false, code: 'INVALID_SETTINGS', message: 'Settings object required.' });
      return;
    }
    const validQuality = new Set(['Low', 'Medium', 'High', 'Ultra']);
    const validTouch = new Set(['auto', 'always', 'off']);
    const validSteer = new Set(['buttons', 'wheel']);
    const nextSettings = {
      graphicsQuality: validQuality.has(String(raw.graphicsQuality)) ? raw.graphicsQuality : 'High',
      audioMuted: Boolean(raw.audioMuted),
      showHudByDefault: raw.showHudByDefault !== false,
      touchControlsMode: validTouch.has(String(raw.touchControlsMode)) ? raw.touchControlsMode : 'auto',
      steeringControlType: validSteer.has(String(raw.steeringControlType)) ? raw.steeringControlType : 'buttons',
    };

    db.run(
      `UPDATE player_profiles SET settings_json = ?, updated_at = ? WHERE user_id = ?`,
      JSON.stringify(nextSettings),
      Date.now(),
      auth.userId,
    );
    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true, settings: nextSettings });
  });

  app.put('/api/profile/selection', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const selectedVehicleId = typeof req.body?.selectedVehicleId === 'string' ? req.body.selectedVehicleId : '';
    const selectedRegionId = typeof req.body?.selectedRegionId === 'string' ? req.body.selectedRegionId : 'highland';

    if (selectedVehicleId) {
      const owned = db.get<{ vehicle_id: string }>(
        `SELECT vehicle_id FROM owned_vehicles WHERE user_id = ? AND vehicle_id = ?`,
        auth.userId,
        selectedVehicleId,
      );
      if (!owned) {
        res.status(403).json({ ok: false, code: 'VEHICLE_NOT_OWNED', message: 'You do not own this vehicle.' });
        return;
      }
      db.run(
        `UPDATE player_profiles SET selected_vehicle_id = ?, selected_region_id = ?, updated_at = ? WHERE user_id = ?`,
        selectedVehicleId,
        selectedRegionId === 'highland' ? 'highland' : 'highland',
        Date.now(),
        auth.userId,
      );
    } else {
      db.run(
        `UPDATE player_profiles SET selected_region_id = ?, updated_at = ? WHERE user_id = ?`,
        selectedRegionId === 'highland' ? 'highland' : 'highland',
        Date.now(),
        auth.userId,
      );
    }

    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true });
  });

  app.post('/api/profile/distance', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const deltaMeters = Number(req.body?.deltaMeters);
    if (!Number.isFinite(deltaMeters) || deltaMeters <= 0 || deltaMeters > 5000) {
      res.status(400).json({ ok: false, code: 'INVALID_DISTANCE_DELTA', message: 'Distance delta out of valid range.' });
      return;
    }
    const deltaKm = Number((deltaMeters / 1000).toFixed(4));
    db.run(
      `UPDATE player_profiles SET distance_driven_km = distance_driven_km + ?, updated_at = ? WHERE user_id = ?`,
      deltaKm,
      Date.now(),
      auth.userId,
    );
    profileCache.del(`profile:${auth.userId}`);
    leaderboardCache.clear();
    res.json({ ok: true });
  });

  // =========================================================================
  // SERVER-AUTHORITATIVE ECONOMY & VEHICLES
  // =========================================================================
  app.get('/api/vehicles/catalog', apiReadLimiter.middleware(), (_req: Request, res: Response) => {
    let catalog = catalogCache.get('catalog');
    if (!catalog) {
      catalog = SERVER_VEHICLE_CATALOG;
      catalogCache.set('catalog', catalog);
    }
    res.json({ ok: true, vehicles: catalog });
  });

  app.post('/api/vehicles/purchase', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const vehicleId = typeof req.body?.vehicleId === 'string' ? req.body.vehicleId.trim() : '';
    const vehicle = SERVER_VEHICLE_MAP.get(vehicleId);
    if (!vehicle) {
      res.status(404).json({ ok: false, code: 'UNKNOWN_VEHICLE', message: 'Vehicle not found in catalog.' });
      return;
    }

    const headerKey = req.headers['x-idempotency-key'];
    const idempotencyKey =
      typeof headerKey === 'string' && headerKey.length >= 8 && headerKey.length <= 96
        ? headerKey
        : typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.length >= 8
          ? req.body.idempotencyKey.slice(0, 96)
          : null;

    const outcome = db.runInTransaction<{
      status: number;
      body: Record<string, unknown>;
    }>(() => {
      if (idempotencyKey) {
        const existingTx = db.get<{ tx_id: string; balance_after: number; reference_id: string }>(
          `SELECT tx_id, balance_after, reference_id FROM economy_transactions
           WHERE user_id = ? AND idempotency_key = ?`,
          auth.userId,
          idempotencyKey,
        );
        if (existingTx) {
          return {
            status: 200,
            body: {
              ok: true,
              duplicate: true,
              txId: existingTx.tx_id,
              vehicleId: existingTx.reference_id,
              wildCoins: existingTx.balance_after,
            },
          };
        }
      }

      const owned = db.get<{ vehicle_id: string }>(
        `SELECT vehicle_id FROM owned_vehicles WHERE user_id = ? AND vehicle_id = ?`,
        auth.userId,
        vehicle.id,
      );
      if (owned) {
        return {
          status: 409,
          body: { ok: false, code: 'ALREADY_OWNED', message: `${vehicle.name} is already in your garage.` },
        };
      }

      const profile = db.get<{ wild_coins: number }>(
        `SELECT wild_coins FROM player_profiles WHERE user_id = ?`,
        auth.userId,
      );
      if (!profile) {
        return { status: 404, body: { ok: false, code: 'PROFILE_NOT_FOUND', message: 'Player profile missing.' } };
      }

      if (profile.wild_coins < vehicle.priceCoins) {
        const deficit = vehicle.priceCoins - profile.wild_coins;
        return {
          status: 402,
          body: {
            ok: false,
            code: 'INSUFFICIENT_FUNDS',
            message: `Need ${deficit.toLocaleString()} more WILD COINS (${vehicle.priceCoins.toLocaleString()} required).`,
          },
        };
      }

      const now = Date.now();
      const updated = db.run(
        `UPDATE player_profiles
         SET wild_coins = wild_coins - ?, selected_vehicle_id = ?, updated_at = ?
         WHERE user_id = ? AND wild_coins >= ?`,
        vehicle.priceCoins,
        vehicle.id,
        now,
        auth.userId,
        vehicle.priceCoins,
      );

      if (updated.changes === 0) {
        return {
          status: 402,
          body: { ok: false, code: 'INSUFFICIENT_FUNDS', message: 'Insufficient WILD COINS balance.' },
        };
      }

      db.run(
        `INSERT INTO owned_vehicles (user_id, vehicle_id, customization_json, purchased_at)
         VALUES (?, ?, ?, ?)`,
        auth.userId,
        vehicle.id,
        JSON.stringify(vehicle.defaultCustomization),
        now,
      );

      const newBalance = profile.wild_coins - vehicle.priceCoins;
      const txId = `tx_${crypto.randomUUID()}`;
      db.run(
        `INSERT INTO economy_transactions
         (tx_id, user_id, tx_type, amount_coins, balance_after, reference_id, idempotency_key, metadata_json, created_at)
         VALUES (?, ?, 'vehicle_purchase', ?, ?, ?, ?, ?, ?)`,
        txId,
        auth.userId,
        -vehicle.priceCoins,
        newBalance,
        vehicle.id,
        idempotencyKey,
        JSON.stringify({ vehicleName: vehicle.name, priceCoins: vehicle.priceCoins }),
        now,
      );

      return {
        status: 200,
        body: {
          ok: true,
          txId,
          vehicleId: vehicle.id,
          wildCoins: newBalance,
          pricePaid: vehicle.priceCoins,
        },
      };
    });

    profileCache.del(`profile:${auth.userId}`);
    if (outcome.status === 200) {
      res.json({ ...outcome.body, profile: buildProfileResponse(auth.userId) });
    } else {
      res.status(outcome.status).json(outcome.body);
    }
  });

  app.put('/api/vehicles/customize', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const vehicleId = typeof req.body?.vehicleId === 'string' ? req.body.vehicleId : '';
    const spec = SERVER_VEHICLE_MAP.get(vehicleId);
    if (!spec) {
      res.status(404).json({ ok: false, code: 'UNKNOWN_VEHICLE', message: 'Unknown vehicle ID.' });
      return;
    }

    const owned = db.get<{ vehicle_id: string }>(
      `SELECT vehicle_id FROM owned_vehicles WHERE user_id = ? AND vehicle_id = ?`,
      auth.userId,
      vehicleId,
    );
    if (!owned) {
      res.status(403).json({ ok: false, code: 'VEHICLE_NOT_OWNED', message: 'Unlock this vehicle before customizing it.' });
      return;
    }

    const cleanCustom = sanitizeCustomization(req.body?.customization, spec.defaultCustomization);
    db.runInTransaction(() => {
      db.run(
        `UPDATE owned_vehicles SET customization_json = ? WHERE user_id = ? AND vehicle_id = ?`,
        JSON.stringify(cleanCustom),
        auth.userId,
        vehicleId,
      );
      if (req.body?.setActive === true) {
        db.run(
          `UPDATE player_profiles SET selected_vehicle_id = ?, updated_at = ? WHERE user_id = ?`,
          vehicleId,
          Date.now(),
          auth.userId,
        );
      }
    });

    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true, customization: cleanCustom });
  });

  // =========================================================================
  // SERVER-VERIFIED MISSIONS & REWARDS
  // =========================================================================
  app.post('/api/missions/board', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const missions = Array.isArray(req.body?.missions) ? req.body.missions.slice(0, 6) : [];
    db.run(
      `UPDATE player_profiles SET available_missions_json = ?, updated_at = ? WHERE user_id = ?`,
      JSON.stringify(missions),
      Date.now(),
      auth.userId,
    );
    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true });
  });

  app.post('/api/missions/accept', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const mission = req.body?.mission;
    if (!mission || typeof mission !== 'object' || typeof mission.instanceId !== 'string') {
      res.status(400).json({ ok: false, code: 'INVALID_MISSION', message: 'Valid mission object is required.' });
      return;
    }

    const difficulty = String(mission.difficulty ?? 'Medium');
    const cap = VALID_MISSION_DIFFICULTY_CAPS[difficulty] ?? VALID_MISSION_DIFFICULTY_CAPS.Medium;
    const rawBase = Number(mission.baseRewardCoins ?? cap.min);
    const baseRewardCoins = Math.max(cap.min, Math.min(cap.max, Math.round(Number.isFinite(rawBase) ? rawBase : cap.min)));
    const timeLimitSec =
      typeof mission.timeLimitSec === 'number' && Number.isFinite(mission.timeLimitSec) && mission.timeLimitSec > 0
        ? Math.min(7200, Math.round(mission.timeLimitSec))
        : null;

    const now = Date.now();
    db.runInTransaction(() => {
      // Cancel any stale previously active session for this player
      db.run(
        `UPDATE mission_sessions SET status = 'cancelled', completed_at = ? WHERE user_id = ? AND status = 'active'`,
        now,
        auth.userId,
      );

      db.run(
        `INSERT OR REPLACE INTO mission_sessions (
          instance_id, user_id, template_key, title, category, category_label, difficulty,
          location_id, location_name, base_reward_coins, time_limit_sec, cargo_fragile,
          min_cargo_integrity_pct, started_at, status, completed_at, coins_awarded, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, 0, NULL)`,
        String(mission.instanceId).slice(0, 80),
        auth.userId,
        String(mission.templateKey ?? 'custom').slice(0, 120),
        String(mission.title ?? 'Expedition').slice(0, 120),
        String(mission.category ?? 'exploration').slice(0, 40),
        String(mission.categoryLabel ?? 'Exploration').slice(0, 60),
        difficulty,
        String(mission.locationId ?? 'basecamp-depot').slice(0, 80),
        String(mission.locationName ?? 'Highland Pass').slice(0, 100),
        baseRewardCoins,
        timeLimitSec,
        mission.cargoFragile ? 1 : 0,
        Number(mission.minCargoIntegrityPct ?? 0),
        now,
      );

      db.run(
        `UPDATE player_profiles SET active_mission_id = ?, updated_at = ? WHERE user_id = ?`,
        String(mission.instanceId).slice(0, 80),
        now,
        auth.userId,
      );
    });

    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true, instanceId: mission.instanceId, verifiedBaseRewardCoins: baseRewardCoins });
  });

  app.post('/api/missions/complete', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const instanceId = typeof req.body?.instanceId === 'string' ? req.body.instanceId.trim() : '';
    if (!instanceId) {
      res.status(400).json({ ok: false, code: 'MISSING_INSTANCE_ID', message: 'Mission instanceId is required.' });
      return;
    }

    const headerKey = req.headers['x-idempotency-key'];
    const idempotencyKey =
      typeof headerKey === 'string' && headerKey.length >= 8
        ? headerKey.slice(0, 96)
        : `mission_complete:${instanceId}`;

    const succeeded = Boolean(req.body?.succeeded);
    const elapsedSec = Math.max(0, Math.min(86400, Math.round(Number(req.body?.elapsedSec ?? 0))));
    const bodyHealthPct = Math.max(0, Math.min(100, Number(req.body?.bodyHealthPct ?? 100)));
    const cargoIntegrityPct = Math.max(0, Math.min(100, Number(req.body?.cargoIntegrityPct ?? 100)));
    const failureReason =
      typeof req.body?.failureReason === 'string' ? req.body.failureReason.slice(0, 200) : undefined;

    const outcome = db.runInTransaction<{ status: number; body: Record<string, unknown> }>(() => {
      const existingTx = db.get<{ tx_id: string; amount_coins: number; balance_after: number }>(
        `SELECT tx_id, amount_coins, balance_after FROM economy_transactions
         WHERE user_id = ? AND idempotency_key = ?`,
        auth.userId,
        idempotencyKey,
      );
      if (existingTx) {
        return {
          status: 200,
          body: {
            ok: true,
            duplicate: true,
            txId: existingTx.tx_id,
            coinsAwarded: existingTx.amount_coins,
            wildCoins: existingTx.balance_after,
          },
        };
      }

      const session = db.get<{
        instance_id: string;
        template_key: string;
        title: string;
        category: string;
        category_label: string;
        difficulty: string;
        location_id: string;
        location_name: string;
        base_reward_coins: number;
        time_limit_sec: number | null;
        cargo_fragile: number;
        min_cargo_integrity_pct: number;
        status: string;
      }>(`SELECT * FROM mission_sessions WHERE instance_id = ? AND user_id = ?`, instanceId, auth.userId);

      if (!session) {
        return {
          status: 404,
          body: { ok: false, code: 'MISSION_SESSION_NOT_FOUND', message: 'Mission must be accepted on server first.' },
        };
      }

      if (session.status !== 'active') {
        return {
          status: 409,
          body: { ok: false, code: 'MISSION_ALREADY_SETTLED', message: 'Mission reward was already processed.' },
        };
      }

      const profile = db.get<ProfileRow>(`SELECT * FROM player_profiles WHERE user_id = ?`, auth.userId);
      if (!profile) {
        return { status: 404, body: { ok: false, code: 'PROFILE_NOT_FOUND', message: 'Player profile missing.' } };
      }

      const discovered = new Set<string>(
        safeJsonParse<string[]>(profile.discovered_locations_json, ['basecamp-depot']),
      );

      let baseCoins = 0;
      let timeBonusCoins = 0;
      let cleanDrivingBonusCoins = 0;
      let explorationBonusCoins = 0;
      let streakBonusCoins = 0;
      let performanceRating: 'S' | 'A' | 'B' | 'C' | 'FAILED' = 'FAILED';

      const passedCargo = !session.cargo_fragile || cargoIntegrityPct >= session.min_cargo_integrity_pct;
      const passedTime = session.time_limit_sec === null || elapsedSec <= session.time_limit_sec + 5;
      const verifiedSuccess = succeeded && passedCargo && passedTime;

      if (verifiedSuccess) {
        baseCoins = session.base_reward_coins;
        if (session.time_limit_sec !== null && session.time_limit_sec > 0) {
          const ratioRemaining = Math.max(0, Math.min(1, (session.time_limit_sec - elapsedSec) / session.time_limit_sec));
          timeBonusCoins = Math.round((baseCoins * 0.25 * ratioRemaining) / 5) * 5;
        }
        if (bodyHealthPct >= 92 && (!session.cargo_fragile || cargoIntegrityPct >= 88)) {
          cleanDrivingBonusCoins = Math.round((baseCoins * 0.15) / 5) * 5;
        }
        if (!discovered.has(session.location_id)) {
          explorationBonusCoins = session.difficulty === 'Very Hard' ? 100 : 50;
          discovered.add(session.location_id);
        }
        if (profile.current_streak >= 1) {
          streakBonusCoins = Math.min(200, profile.current_streak * 35);
        }

        const bonusTotal = timeBonusCoins + cleanDrivingBonusCoins;
        if (bonusTotal >= baseCoins * 0.22) performanceRating = 'S';
        else if (cleanDrivingBonusCoins > 0 || timeBonusCoins > 0) performanceRating = 'A';
        else if (bodyHealthPct >= 65) performanceRating = 'B';
        else performanceRating = 'C';
      }

      const totalCoinsEarned =
        baseCoins + timeBonusCoins + cleanDrivingBonusCoins + explorationBonusCoins + streakBonusCoins;
      const now = Date.now();
      const nextStreak = verifiedSuccess ? profile.current_streak + 1 : 0;
      const nextBestStreak = Math.max(profile.best_streak, nextStreak);
      const nextWildCoins = profile.wild_coins + totalCoinsEarned;
      const nextTotalCoins = profile.total_coins_earned + totalCoinsEarned;

      const historyEntry = {
        instanceId: session.instance_id,
        templateKey: session.template_key,
        title: session.title,
        category: session.category,
        categoryLabel: session.category_label,
        difficulty: session.difficulty,
        locationId: session.location_id,
        locationName: session.location_name,
        succeeded: verifiedSuccess,
        failureReason: verifiedSuccess ? undefined : failureReason ?? 'Mission criteria not met.',
        elapsedSec,
        baseCoins,
        timeBonusCoins,
        cleanDrivingBonusCoins,
        explorationBonusCoins,
        streakBonusCoins,
        totalCoinsEarned,
        performanceRating,
        completedAt: now,
      };

      const history = [historyEntry, ...safeJsonParse<unknown[]>(profile.mission_history_json, [])].slice(0, 40);

      db.run(
        `UPDATE mission_sessions
         SET status = ?, completed_at = ?, coins_awarded = ?, idempotency_key = ?
         WHERE instance_id = ?`,
        verifiedSuccess ? 'completed' : 'failed',
        now,
        totalCoinsEarned,
        idempotencyKey,
        session.instance_id,
      );

      db.run(
        `UPDATE player_profiles
         SET wild_coins = ?, total_coins_earned = ?, discovered_locations_json = ?,
             mission_history_json = ?, active_mission_id = NULL,
             missions_completed = missions_completed + ?, missions_failed = missions_failed + ?,
             current_streak = ?, best_streak = ?, updated_at = ?
         WHERE user_id = ?`,
        nextWildCoins,
        nextTotalCoins,
        JSON.stringify(Array.from(discovered)),
        JSON.stringify(history),
        verifiedSuccess ? 1 : 0,
        verifiedSuccess ? 0 : 1,
        nextStreak,
        nextBestStreak,
        now,
        auth.userId,
      );

      const txId = `tx_${crypto.randomUUID()}`;
      db.run(
        `INSERT INTO economy_transactions
         (tx_id, user_id, tx_type, amount_coins, balance_after, reference_id, idempotency_key, metadata_json, created_at)
         VALUES (?, ?, 'mission_reward', ?, ?, ?, ?, ?, ?)`,
        txId,
        auth.userId,
        totalCoinsEarned,
        nextWildCoins,
        session.instance_id,
        idempotencyKey,
        JSON.stringify({
          title: session.title,
          succeeded: verifiedSuccess,
          performanceRating,
        }),
        now,
      );

      return {
        status: 200,
        body: {
          ok: true,
          txId,
          result: historyEntry,
          wildCoins: nextWildCoins,
          totalCoinsEarned: nextTotalCoins,
        },
      };
    });

    profileCache.del(`profile:${auth.userId}`);
    leaderboardCache.clear();
    if (outcome.status === 200) {
      res.json({ ...outcome.body, profile: buildProfileResponse(auth.userId) });
    } else {
      res.status(outcome.status).json(outcome.body);
    }
  });

  app.post('/api/missions/cancel', apiWriteLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const now = Date.now();
    db.runInTransaction(() => {
      db.run(
        `UPDATE mission_sessions SET status = 'cancelled', completed_at = ? WHERE user_id = ? AND status = 'active'`,
        now,
        auth.userId,
      );
      db.run(`UPDATE player_profiles SET active_mission_id = NULL, updated_at = ? WHERE user_id = ?`, now, auth.userId);
    });
    profileCache.del(`profile:${auth.userId}`);
    res.json({ ok: true });
  });

  // =========================================================================
  // AUDIT TRANSACTIONS & LEADERBOARD
  // =========================================================================
  app.get('/api/transactions', apiReadLimiter.middleware(), requireAuth, (req: AuthedRequest, res: Response) => {
    const auth = req.auth!;
    const rows = db.all<{
      tx_id: string;
      tx_type: string;
      amount_coins: number;
      balance_after: number;
      reference_id: string;
      metadata_json: string;
      created_at: number;
    }>(
      `SELECT tx_id, tx_type, amount_coins, balance_after, reference_id, metadata_json, created_at
       FROM economy_transactions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      auth.userId,
    );

    res.json({
      ok: true,
      transactions: rows.map((r) => ({
        txId: r.tx_id,
        txType: r.tx_type,
        amountCoins: r.amount_coins,
        balanceAfter: r.balance_after,
        referenceId: r.reference_id,
        metadata: safeJsonParse(r.metadata_json, {}),
        createdAt: r.created_at,
      })),
    });
  });

  app.get('/api/leaderboard', apiReadLimiter.middleware(), (_req: Request, res: Response) => {
    let entries = leaderboardCache.get('top50');
    if (!entries) {
      const rows = db.all<{
        user_id: string;
        username: string;
        total_coins_earned: number;
        missions_completed: number;
        distance_driven_km: number;
        best_streak: number;
        selected_vehicle_id: string;
      }>(
        `SELECT p.user_id, u.username, p.total_coins_earned, p.missions_completed, p.distance_driven_km, p.best_streak, p.selected_vehicle_id
         FROM player_profiles p
         JOIN users u ON u.id = p.user_id
         ORDER BY p.total_coins_earned DESC, p.missions_completed DESC, p.distance_driven_km DESC
         LIMIT 50`,
      );
      entries = rows.map((r, idx) => ({
        rank: idx + 1,
        playerHash: sha256Hex(r.user_id).slice(0, 12),
        username: r.username,
        totalCoinsEarned: r.total_coins_earned,
        missionsCompleted: r.missions_completed,
        distanceDrivenKm: Number(r.distance_driven_km.toFixed(1)),
        bestStreak: r.best_streak,
        selectedVehicleName: SERVER_VEHICLE_MAP.get(r.selected_vehicle_id)?.shortName ?? 'LC 70 Series',
      }));
      leaderboardCache.set('top50', entries);
    }

    res.json({ ok: true, leaderboard: entries });
  });

  // Fallback 404 for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  let maintenanceTimer: ReturnType<typeof setInterval> | null = null;
  let backupTimer: ReturnType<typeof setInterval> | null = null;

  if (options.enableBackgroundMaintenance !== false) {
    maintenanceTimer = setInterval(() => {
      const now = Date.now();
      db.run(`DELETE FROM sessions WHERE expires_at <= ?`, now);
      db.run(`DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL`, now - 3600_000);
      apiReadLimiter.prune();
      apiWriteLimiter.prune();
      authLimiter.prune();
      profileCache.pruneExpired();
      leaderboardCache.pruneExpired();
    }, 60_000);
    maintenanceTimer.unref();

    backupTimer = setInterval(() => {
      void (async () => {
        try {
          fs.mkdirSync(backupDir, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          const dest = path.join(backupDir, `offroad-${stamp}.db`);
          await db.backupTo(dest);
          monitor.recordBackup(true);

          // Keep latest 5 rotating snapshots
          const files = fs
            .readdirSync(backupDir)
            .filter((f) => f.startsWith('offroad-') && f.endsWith('.db'))
            .sort();
          while (files.length > 5) {
            const oldest = files.shift();
            if (oldest) fs.rmSync(path.join(backupDir, oldest), { force: true });
          }
        } catch {
          monitor.recordBackup(false);
        }
      })();
    }, 15 * 60_000);
    backupTimer.unref();
  }

  return {
    app,
    db,
    monitor,
    shutdown: () => {
      if (maintenanceTimer) clearInterval(maintenanceTimer);
      if (backupTimer) clearInterval(backupTimer);
      db.close();
    },
  };
}
