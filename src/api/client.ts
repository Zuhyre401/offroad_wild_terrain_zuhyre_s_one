import type { MissionDefinition, MissionResult } from '../missions/types';
import type { GameSettings, SaveState } from '../save/SaveManager';
import type { VehicleCustomization } from '../vehicles/configs/types';

export type ConnectionState = 'online' | 'reconnecting' | 'offline';

export interface GuestPlayer {
  id: string;
  guestId: string;
  displayName: string;
  playerHash: string;
  role: string;
}

export interface EconomyTransaction {
  txId: string;
  txType: string;
  amountCoins: number;
  balanceAfter: number;
  referenceId: string;
  metadata: Record<string, unknown>;
  createdAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerHash?: string;
  username: string;
  totalCoinsEarned: number;
  missionsCompleted: number;
  distanceDrivenKm: number;
  bestStreak: number;
  selectedVehicleName: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Strict in-memory token storage (never localStorage or sessionStorage)
let memorySessionToken: string | null = null;
let connectionState: ConnectionState = 'online';
const listeners = new Set<(state: ConnectionState) => void>();

function setConnectionState(next: ConnectionState) {
  if (connectionState === next) return;
  connectionState = next;
  listeners.forEach((fn) => fn(next));
}

export function subscribeConnectionState(fn: (state: ConnectionState) => void): () => void {
  listeners.add(fn);
  fn(connectionState);
  return () => listeners.delete(fn);
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function setSessionToken(token: string | null): void {
  memorySessionToken = token;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    retries?: number;
    timeoutMs?: number;
    requiresAuth?: boolean;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const maxRetries = options.retries ?? (method === 'GET' || options.idempotencyKey ? 2 : 0);
  const timeoutMs = options.timeoutMs ?? 8000;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {};
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (memorySessionToken) {
        headers.Authorization = `Bearer ${memorySessionToken}`;
      }
      if (options.idempotencyKey) {
        headers['X-Idempotency-Key'] = options.idempotencyKey;
      }

      const res = await fetch(path, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      clearTimeout(timer);

      const text = await res.text();
      let json: Record<string, unknown> = {};
      if (text) {
        try {
          json = JSON.parse(text) as Record<string, unknown>;
        } catch {
          json = {};
        }
      }

      if (res.ok) {
        setConnectionState('online');
        return json as T;
      }

      const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
      if (retryable && attempt < maxRetries) {
        setConnectionState('reconnecting');
        const backoff = Math.min(2500, 220 * 2 ** attempt + Math.random() * 140);
        await sleep(backoff);
        continue;
      }

      if (res.status === 401 && options.requiresAuth) {
        memorySessionToken = null;
      }

      throw new ApiError(
        res.status,
        String(json.code ?? 'API_ERROR'),
        String(json.message ?? `Request failed (${res.status})`),
      );
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (err instanceof ApiError) {
        throw err;
      }
      if (attempt < maxRetries) {
        setConnectionState('reconnecting');
        const backoff = Math.min(2500, 250 * 2 ** attempt + Math.random() * 150);
        await sleep(backoff);
        continue;
      }
      setConnectionState('offline');
      throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach game server. Working locally.');
    }
  }

  throw lastError;
}

export const apiClient = {
  async initGuest(guestId: string, displayName: string) {
    const res = await requestJson<{
      ok: true;
      isNew: boolean;
      guest: GuestPlayer;
      sessionToken: string;
      expiresAt: number;
      profile: Partial<SaveState>;
    }>('/api/guest/session', {
      method: 'POST',
      body: { guestId, displayName },
      retries: 1,
    });
    setSessionToken(res.sessionToken);
    return res;
  },

  async updateGuestName(displayName: string) {
    return requestJson<{ ok: true; displayName: string }>('/api/guest/name', {
      method: 'PUT',
      body: { displayName },
      requiresAuth: true,
    });
  },

  async getProfile() {
    return requestJson<{ ok: true; profile: Partial<SaveState> }>('/api/profile', {
      method: 'GET',
      requiresAuth: true,
    });
  },

  async updateSettings(settings: GameSettings) {
    return requestJson<{ ok: true }>('/api/profile/settings', {
      method: 'PUT',
      body: { settings },
      requiresAuth: true,
    });
  },

  async updateSelection(selectedVehicleId?: string, selectedRegionId?: string) {
    return requestJson<{ ok: true }>('/api/profile/selection', {
      method: 'PUT',
      body: { selectedVehicleId, selectedRegionId },
      requiresAuth: true,
    });
  },

  async recordDistance(deltaMeters: number) {
    return requestJson<{ ok: true }>('/api/profile/distance', {
      method: 'POST',
      body: { deltaMeters },
      requiresAuth: true,
      retries: 1,
    });
  },

  async purchaseVehicle(vehicleId: string, idempotencyKey: string) {
    return requestJson<{
      ok: true;
      txId: string;
      vehicleId: string;
      wildCoins: number;
      profile: Partial<SaveState>;
    }>('/api/vehicles/purchase', {
      method: 'POST',
      body: { vehicleId },
      idempotencyKey,
      requiresAuth: true,
    });
  },

  async customizeVehicle(vehicleId: string, customization: VehicleCustomization, setActive: boolean) {
    return requestJson<{ ok: true; customization: VehicleCustomization }>('/api/vehicles/customize', {
      method: 'PUT',
      body: { vehicleId, customization, setActive },
      requiresAuth: true,
    });
  },

  async saveMissionBoard(missions: MissionDefinition[]) {
    return requestJson<{ ok: true }>('/api/missions/board', {
      method: 'POST',
      body: { missions },
      requiresAuth: true,
    });
  },

  async acceptMission(mission: MissionDefinition) {
    return requestJson<{ ok: true; instanceId: string }>('/api/missions/accept', {
      method: 'POST',
      body: { mission },
      requiresAuth: true,
    });
  },

  async completeMission(
    instanceId: string,
    payload: {
      succeeded: boolean;
      elapsedSec: number;
      bodyHealthPct: number;
      cargoIntegrityPct: number;
      failureReason?: string;
    },
    idempotencyKey: string,
  ) {
    return requestJson<{
      ok: true;
      txId: string;
      result: MissionResult;
      wildCoins: number;
      profile: Partial<SaveState>;
    }>('/api/missions/complete', {
      method: 'POST',
      body: { instanceId, ...payload },
      idempotencyKey,
      requiresAuth: true,
    });
  },

  async cancelMission() {
    return requestJson<{ ok: true }>('/api/missions/cancel', {
      method: 'POST',
      requiresAuth: true,
    });
  },

  async getTransactions() {
    return requestJson<{ ok: true; transactions: EconomyTransaction[] }>('/api/transactions', {
      method: 'GET',
      requiresAuth: true,
    });
  },

  async getLeaderboard() {
    return requestJson<{ ok: true; leaderboard: LeaderboardEntry[] }>('/api/leaderboard', {
      method: 'GET',
    });
  },
};
