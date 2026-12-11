import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApiRuntime } from '../src/server/app.ts';

async function verifyBackupAndRestore() {
  const workDir = '/tmp/offroad-backup-verify';
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  const sourceDbPath = path.join(workDir, 'primary.db');
  const backupDbPath = path.join(workDir, 'snapshot.db');

  const runtime = createApiRuntime({
    dbPath: sourceDbPath,
    enableBackgroundMaintenance: false,
  });

  const server = runtime.app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 3198;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Seed real user + mission + reward
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'BackupTester',
        email: 'backup.tester@offroad.test',
        password: 'StrongPassword99!',
      }),
    });
    const regJson = (await regRes.json()) as { ok: boolean; sessionToken: string };
    if (!regJson.ok) throw new Error('Failed to register seed user for backup check');

    const missionId = `mis_backup_${Date.now()}`;
    await fetch(`${baseUrl}/api/missions/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.sessionToken}`,
      },
      body: JSON.stringify({
        mission: {
          instanceId: missionId,
          templateKey: 'backup-check',
          title: 'Backup Integrity Trail',
          category: 'exploration',
          categoryLabel: 'Off-Road Exploration',
          difficulty: 'Medium',
          locationId: 'cascade-waterfall-pool',
          locationName: 'Cascade Waterfall Pool',
          baseRewardCoins: 500,
          timeLimitSec: null,
          cargoFragile: false,
          minCargoIntegrityPct: 0,
        },
      }),
    });

    await fetch(`${baseUrl}/api/missions/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.sessionToken}`,
        'X-Idempotency-Key': `idem_${missionId}`,
      },
      body: JSON.stringify({
        instanceId: missionId,
        succeeded: true,
        elapsedSec: 120,
        bodyHealthPct: 98,
        cargoIntegrityPct: 100,
      }),
    });

    // Execute native SQLite online backup
    const pagesCopied = await runtime.db.backupTo(backupDbPath);
    if (!fs.existsSync(backupDbPath)) {
      throw new Error('Backup file was not created');
    }

    // Open backed-up snapshot independently to verify restore integrity
    const restored = new DatabaseSync(backupDbPath, { readOnly: true });
    const usersCount = restored.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
    const profileRow = restored
      .prepare('SELECT wild_coins, missions_completed FROM player_profiles LIMIT 1')
      .get() as { wild_coins: number; missions_completed: number };
    const txCount = restored
      .prepare('SELECT COUNT(*) AS c FROM economy_transactions')
      .get() as { c: number };
    restored.close();

    console.log(
      JSON.stringify(
        {
          ok: true,
          pagesCopied,
          backupSizeBytes: fs.statSync(backupDbPath).size,
          verifiedUsers: usersCount.c,
          verifiedWildCoins: profileRow.wild_coins,
          verifiedMissionsCompleted: profileRow.missions_completed,
          verifiedTransactions: txCount.c,
        },
        null,
        2,
      ),
    );
  } finally {
    server.close();
    runtime.shutdown();
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

void verifyBackupAndRestore().catch((err) => {
  console.error('Backup verification failed:', err);
  process.exit(1);
});
