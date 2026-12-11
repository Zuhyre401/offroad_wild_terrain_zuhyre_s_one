import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export class SlidingRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly name: string;

  constructor(name: string, windowMs: number, maxRequests: number) {
    this.name = name;
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  public check(key: string): { allowed: boolean; remaining: number; resetAt: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    const allowed = bucket.count <= this.maxRequests;
    const remaining = Math.max(0, this.maxRequests - bucket.count);
    return { allowed, remaining, resetAt: bucket.resetAt };
  }

  public middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const ip = getClientIp(req);
      const key = `${this.name}:${ip}`;
      const result = this.check(key);
      res.setHeader('X-RateLimit-Limit', String(this.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));
      if (!result.allowed) {
        const retrySec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many requests on ${this.name}. Retry in ${retrySec}s.`,
          retryAfterSec: retrySec,
        });
        return;
      }
      next();
    };
  }

  public prune(): number {
    const now = Date.now();
    let cleaned = 0;
    for (const [key, bucket] of this.buckets.entries()) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(key);
        cleaned++;
      }
    }
    return cleaned;
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}
