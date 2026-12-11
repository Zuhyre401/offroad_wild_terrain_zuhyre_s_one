import fs from 'node:fs';
import { createApiRuntime } from '../src/server/app.ts';

interface StageReport {
  concurrentUsers: number;
  totalRequests: number;
  succeeded: number;
  failed: number;
  errorRatePct: number;
  durationSec: number;
  rps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  rssMb: number;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

async function runStage(
  baseUrl: string,
  tokens: { token: string; ip: string }[],
  concurrency: number,
): Promise<StageReport> {
  const latencies: number[] = [];
  let succeeded = 0;
  let failed = 0;
  const startedAt = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async (_, idx) => {
      const user = tokens[idx % tokens.length];
      const headers = {
        Authorization: `Bearer ${user.token}`,
        'Content-Type': 'application/json',
        'X-Forwarded-For': user.ip,
      };

      // Each virtual user runs 3 realistic game actions sequentially:
      // 1. Read profile, 2. Read leaderboard or catalog, 3. Record distance delta
      const actions = [
        () => fetch(`${baseUrl}/api/profile`, { headers }),
        () =>
          idx % 2 === 0
            ? fetch(`${baseUrl}/api/leaderboard`, { headers: { 'X-Forwarded-For': user.ip } })
            : fetch(`${baseUrl}/api/vehicles/catalog`, { headers: { 'X-Forwarded-For': user.ip } }),
        () =>
          fetch(`${baseUrl}/api/profile/distance`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ deltaMeters: 75 }),
          }),
      ];

      for (const act of actions) {
        const reqStart = performance.now();
        try {
          const res = await act();
          await res.arrayBuffer();
          const dt = performance.now() - reqStart;
          latencies.push(dt);
          if (res.ok) succeeded++;
          else failed++;
        } catch {
          latencies.push(performance.now() - reqStart);
          failed++;
        }
      }
    }),
  );

  const durationSec = Math.max(0.001, (performance.now() - startedAt) / 1000);
  const totalRequests = succeeded + failed;

  return {
    concurrentUsers: concurrency,
    totalRequests,
    succeeded,
    failed,
    errorRatePct: Number(((failed / Math.max(1, totalRequests)) * 100).toFixed(3)),
    durationSec: Number(durationSec.toFixed(3)),
    rps: Number((totalRequests / durationSec).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    rssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  };
}

async function main() {
  const dbPath = '/tmp/offroad-loadtest.db';
  fs.rmSync(dbPath, { force: true });
  fs.rmSync(`${dbPath}-wal`, { force: true });
  fs.rmSync(`${dbPath}-shm`, { force: true });

  const runtime = createApiRuntime({
    dbPath,
    enableBackgroundMaintenance: false,
  });

  const server = runtime.app.listen(0);
  server.keepAliveTimeout = 65_000;
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3199;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Pre-register 1,000 real user accounts in batches of 50 (each with its own scrypt hash & session)
    const totalUsers = 1000;
    const users: { token: string; ip: string }[] = [];
    const regStart = performance.now();

    for (let batch = 0; batch < totalUsers; batch += 50) {
      const slice = Array.from({ length: 50 }, (_, j) => {
        const id = batch + j + 1;
        const ip = `10.${Math.floor(id / 250)}.${id % 250}.${((id * 7) % 240) + 10}`;
        return fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': ip,
          },
          body: JSON.stringify({
            username: `Driver_${id}`,
            email: `driver.${id}@offroad.test`,
            password: 'Expedition4x4!Pass',
          }),
        })
          .then((r) => r.json())
          .then((j) => {
            const payload = j as { ok: boolean; sessionToken?: string };
            if (!payload.ok || !payload.sessionToken) {
              throw new Error(`Registration failed for user ${id}`);
            }
            users.push({ token: payload.sessionToken, ip });
          });
      });
      await Promise.all(slice);
    }

    const regDurationSec = Number(((performance.now() - regStart) / 1000).toFixed(2));

    // Verify race condition & duplicate purchase / reward protection
    const tester = users[0];
    const missionId = `mis_race_${Date.now()}`;
    await fetch(`${baseUrl}/api/missions/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tester.token}`,
        'X-Forwarded-For': tester.ip,
      },
      body: JSON.stringify({
        mission: {
          instanceId: missionId,
          templateKey: 'race-test',
          title: 'Race Condition Guard Test',
          category: 'cargo-delivery',
          categoryLabel: 'Cargo Delivery',
          difficulty: 'Very Hard',
          locationId: 'summit-radio-beacon',
          locationName: 'Summit Camp',
          baseRewardCoins: 2000,
          timeLimitSec: null,
          cargoFragile: false,
          minCargoIntegrityPct: 0,
        },
      }),
    });

    // Fire 10 simultaneous mission-complete requests for the exact same mission
    const raceRewardResults = await Promise.all(
      Array.from({ length: 10 }, (_, k) =>
        fetch(`${baseUrl}/api/missions/complete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tester.token}`,
            'X-Forwarded-For': tester.ip,
            'X-Idempotency-Key': `race_key_${k}`,
          },
          body: JSON.stringify({
            instanceId: missionId,
            succeeded: true,
            elapsedSec: 200,
            bodyHealthPct: 98,
            cargoIntegrityPct: 100,
          }),
        }).then((r) => r.status),
      ),
    );
    const reward200Count = raceRewardResults.filter((s) => s === 200).length;

    // Give LC80 (2,500 WC) check via second mission so tester has >= 2,500 WC, then fire 10 parallel LC80 purchases
    const missionId2 = `mis_race2_${Date.now()}`;
    await fetch(`${baseUrl}/api/missions/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tester.token}`,
        'X-Forwarded-For': tester.ip,
      },
      body: JSON.stringify({
        mission: {
          instanceId: missionId2,
          templateKey: 'race-test-2',
          title: 'Second Coin Grant',
          category: 'exploration',
          categoryLabel: 'Off-Road Exploration',
          difficulty: 'Medium',
          locationId: 'timber-village',
          locationName: 'Highland Timber Village',
          baseRewardCoins: 600,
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
        Authorization: `Bearer ${tester.token}`,
        'X-Forwarded-For': tester.ip,
      },
      body: JSON.stringify({
        instanceId: missionId2,
        succeeded: true,
        elapsedSec: 180,
        bodyHealthPct: 99,
        cargoIntegrityPct: 100,
      }),
    });

    const raceBuyResults = await Promise.all(
      Array.from({ length: 10 }, (_, k) =>
        fetch(`${baseUrl}/api/vehicles/purchase`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tester.token}`,
            'X-Forwarded-For': tester.ip,
            'X-Idempotency-Key': `buy_race_${k}`,
          },
          body: JSON.stringify({ vehicleId: 'land-cruiser-80' }),
        }).then((r) => r.status),
      ),
    );
    const buy200Count = raceBuyResults.filter((s) => s === 200).length;

    // Run staged concurrency benchmarks: 100 -> 250 -> 500 -> 750 -> 1000 concurrent users
    const stages: StageReport[] = [];
    for (const c of [100, 250, 500, 750, 1000]) {
      stages.push(await runStage(baseUrl, users, c));
    }

    // Security check: account brute-force lockout after 5 wrong passwords
    const lockIp = '198.51.100.77';
    const lockStatuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': lockIp },
        body: JSON.stringify({ email: 'driver.1@offroad.test', password: 'WrongPassword1!' }),
      });
      lockStatuses.push(r.status);
    }

    console.log(
      JSON.stringify(
        {
          registrationBenchmark: { users: totalUsers, durationSec: regDurationSec },
          securityAndEconomyGuards: {
            concurrentDuplicateMissionComplete200Count: reward200Count,
            concurrentDuplicatePurchase200Count: buy200Count,
            bruteForceLockoutStatuses: lockStatuses,
          },
          stagedConcurrencyResults: stages,
          serverMonitorSnapshot: runtime.monitor.snapshot(),
        },
        null,
        2,
      ),
    );
  } finally {
    server.close();
    runtime.shutdown();
    fs.rmSync(dbPath, { force: true });
    fs.rmSync(`${dbPath}-wal`, { force: true });
    fs.rmSync(`${dbPath}-shm`, { force: true });
  }
}

void main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
