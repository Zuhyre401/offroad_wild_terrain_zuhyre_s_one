import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 } as const;

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(
      password,
      salt,
      SCRYPT_PARAMS.keylen,
      { N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(`scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derivedKey.toString('hex')}`);
      },
    );
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4];
    const hashHex = parts[5];
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !hashHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(hashHex, 'hex');
    crypto.scrypt(password, salt, expectedBuf.length, { N, r, p }, (err, derived) => {
      if (err || derived.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derived, expectedBuf));
    });
  });
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 160) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 32) return null;
  if (!/^[a-zA-Z0-9 _.-]+$/.test(clean)) return null;
  return clean;
}

export function validatePasswordStrength(raw: unknown): { ok: boolean; reason?: string } {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { ok: false, reason: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { ok: false, reason: 'Password must not exceed 128 characters.' };
  }
  const hasLetter = /[a-zA-Z]/.test(raw);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(raw);
  if (!hasLetter || !hasDigitOrSymbol) {
    return { ok: false, reason: 'Password must include letters and at least one number or symbol.' };
  }
  return { ok: true };
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_]{24,128})$/.exec(auth.trim());
  return match ? match[1] : null;
}

export function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    if (host.endsWith('.run.app') && parsed.protocol === 'https:') {
      return true;
    }
    if (process.env.APP_URL) {
      const appUrlOrigin = new URL(process.env.APP_URL).origin;
      if (parsed.origin === appUrlOrigin) return true;
    }
    if (process.env.ALLOWED_ORIGINS) {
      const extra = process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
      if (extra.includes(parsed.origin)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function securityAndCorsMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      if (isAllowedOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Idempotency-Key',
        );
        res.setHeader('Access-Control-Max-Age', '600');
      } else if (req.path.startsWith('/api/')) {
        res.status(403).json({
          ok: false,
          code: 'CORS_ORIGIN_FORBIDDEN',
          message: 'Origin is not permitted for API requests.',
        });
        return;
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
