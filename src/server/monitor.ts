export interface AlertItem {
  timestamp: number;
  level: 'warn' | 'critical';
  code: string;
  message: string;
}

export class ServerMonitor {
  private readonly startedAt = Date.now();
  private readonly latencySamples: number[] = [];
  private readonly dbLatencySamples: number[] = [];
  private readonly maxSamples = 2000;
  private readonly recentRequestTimestamps: number[] = [];
  private readonly alerts: AlertItem[] = [];

  private totalRequests = 0;
  private error4xx = 0;
  private error5xx = 0;
  private activeRequests = 0;
  private peakConcurrentRequests = 0;
  private totalDbQueries = 0;
  private slowDbQueries = 0;
  private lastBackupAt: number | null = null;
  private lastBackupStatus: 'none' | 'ok' | 'failed' = 'none';

  public beginRequest(): () => void {
    const start = performance.now();
    this.activeRequests++;
    if (this.activeRequests > this.peakConcurrentRequests) {
      this.peakConcurrentRequests = this.activeRequests;
    }
    return () => {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
      const durationMs = performance.now() - start;
      this.recordSample(this.latencySamples, durationMs);
      const now = Date.now();
      this.recentRequestTimestamps.push(now);
      const cutoff = now - 10_000;
      while (this.recentRequestTimestamps.length > 0 && this.recentRequestTimestamps[0] < cutoff) {
        this.recentRequestTimestamps.shift();
      }
      if (durationMs > 500) {
        this.pushAlert('warn', 'SLOW_REQUEST', `Request exceeded 500ms (${durationMs.toFixed(1)}ms)`);
      }
    };
  }

  public recordStatus(statusCode: number): void {
    this.totalRequests++;
    if (statusCode >= 500) {
      this.error5xx++;
      this.pushAlert('critical', 'SERVER_ERROR', `HTTP ${statusCode} response recorded`);
    } else if (statusCode >= 400 && statusCode !== 401 && statusCode !== 404) {
      this.error4xx++;
    }
  }

  public recordDbQuery(durationMs: number): void {
    this.totalDbQueries++;
    this.recordSample(this.dbLatencySamples, durationMs);
    if (durationMs > 50) {
      this.slowDbQueries++;
      this.pushAlert('warn', 'SLOW_DB_QUERY', `SQLite query took ${durationMs.toFixed(1)}ms`);
    }
  }

  public recordBackup(ok: boolean): void {
    this.lastBackupAt = Date.now();
    this.lastBackupStatus = ok ? 'ok' : 'failed';
    if (!ok) {
      this.pushAlert('critical', 'BACKUP_FAILED', 'Automated SQLite backup failed');
    }
  }

  private recordSample(arr: number[], value: number): void {
    arr.push(value);
    if (arr.length > this.maxSamples) {
      arr.shift();
    }
  }

  private pushAlert(level: 'warn' | 'critical', code: string, message: string): void {
    const last = this.alerts[0];
    if (last && last.code === code && Date.now() - last.timestamp < 5_000) {
      return;
    }
    this.alerts.unshift({ timestamp: Date.now(), level, code, message });
    if (this.alerts.length > 30) {
      this.alerts.pop();
    }
  }

  private percentile(arr: number[], pct: number): number {
    if (arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
  }

  public snapshot() {
    const now = Date.now();
    const cutoff = now - 10_000;
    while (this.recentRequestTimestamps.length > 0 && this.recentRequestTimestamps[0] < cutoff) {
      this.recentRequestTimestamps.shift();
    }
    const rps10s = Number((this.recentRequestTimestamps.length / 10).toFixed(2));
    const mem = process.memoryUsage();
    const errorRatePct =
      this.totalRequests > 0 ? Number(((this.error5xx / this.totalRequests) * 100).toFixed(3)) : 0;

    return {
      uptimeSec: Math.round((now - this.startedAt) / 1000),
      activeRequests: this.activeRequests,
      peakConcurrentRequests: this.peakConcurrentRequests,
      totalRequests: this.totalRequests,
      error4xx: this.error4xx,
      error5xx: this.error5xx,
      errorRatePct,
      rps10s,
      latencyMs: {
        p50: this.percentile(this.latencySamples, 50),
        p95: this.percentile(this.latencySamples, 95),
        p99: this.percentile(this.latencySamples, 99),
      },
      db: {
        totalQueries: this.totalDbQueries,
        slowQueries: this.slowDbQueries,
        p50Ms: this.percentile(this.dbLatencySamples, 50),
        p95Ms: this.percentile(this.dbLatencySamples, 95),
      },
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
      },
      backup: {
        lastBackupAt: this.lastBackupAt,
        lastBackupStatus: this.lastBackupStatus,
      },
      alerts: this.alerts.slice(0, 10),
    };
  }
}
