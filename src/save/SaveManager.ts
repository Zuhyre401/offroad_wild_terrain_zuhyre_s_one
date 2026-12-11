import { generateMissionBoard } from '../missions/MissionGenerator';
import { MissionDefinition, MissionResult } from '../missions/types';
import { ALL_VEHICLES } from '../vehicles/configs';
import { VehicleCustomization } from '../vehicles/configs/types';

export type GraphicsQuality = 'Low' | 'Medium' | 'High' | 'Ultra';
export type TouchControlsMode = 'auto' | 'always' | 'off';
export type SteeringControlType = 'buttons' | 'wheel';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  audioMuted: boolean;
  showHudByDefault: boolean;
  touchControlsMode: TouchControlsMode;
  steeringControlType: SteeringControlType;
}

export interface CareerStats {
  missionsCompleted: number;
  missionsFailed: number;
  distanceDrivenKm: number;
  currentStreak: number;
  bestStreak: number;
}

export interface SaveState {
  selectedVehicleId: string;
  selectedRegionId: string;
  wildCoins: number;
  totalCoinsEarned: number;
  ownedVehicleIds: string[];
  discoveredLocationIds: string[];
  missionHistory: MissionResult[];
  claimedMissionInstanceIds: string[];
  availableMissions: MissionDefinition[];
  activeMissionId: string | null;
  stats: CareerStats;
  customizations: Record<string, VehicleCustomization>;
  settings: GameSettings;
}

const DB_NAME = 'offroad_wild_terrain_db';
const STORE_NAME = 'player_state';
const RECORD_KEY = 'profile_v1';

function getRecommendedQuality(): GraphicsQuality {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'High';
  const cores = navigator.hardwareConcurrency ?? 4;
  const isTouch = (navigator.maxTouchPoints ?? 0) > 0 || /Android|iPhone|iPad/i.test(navigator.userAgent || '');
  if (isTouch && cores <= 4) return 'Medium';
  if (cores >= 8 && !isTouch) return 'High';
  return isTouch ? 'Medium' : 'High';
}

export function createDefaultSaveState(): SaveState {
  const customizations: Record<string, VehicleCustomization> = {};
  for (const v of ALL_VEHICLES) {
    customizations[v.id] = { ...v.defaultCustomization };
  }
  return {
    selectedVehicleId: 'land-cruiser-70',
    selectedRegionId: 'highland',
    wildCoins: 0,
    totalCoinsEarned: 0,
    ownedVehicleIds: ['land-cruiser-70'],
    discoveredLocationIds: ['basecamp-depot'],
    missionHistory: [],
    claimedMissionInstanceIds: [],
    availableMissions: generateMissionBoard(4),
    activeMissionId: null,
    stats: {
      missionsCompleted: 0,
      missionsFailed: 0,
      distanceDrivenKm: 0,
      currentStreak: 0,
      bestStreak: 0,
    },
    customizations,
    settings: {
      graphicsQuality: getRecommendedQuality(),
      audioMuted: false,
      showHudByDefault: true,
      touchControlsMode: 'auto',
      steeringControlType: 'buttons',
    },
  };
}

export function normalizeSaveState(stored: Partial<SaveState> | undefined | null): SaveState {
  const defaults = createDefaultSaveState();
  if (!stored || typeof stored !== 'object') return defaults;

  const ownedSet = new Set<string>(['land-cruiser-70']);
  if (Array.isArray(stored.ownedVehicleIds)) {
    for (const id of stored.ownedVehicleIds) {
      if (typeof id === 'string' && ALL_VEHICLES.some((v) => v.id === id)) {
        ownedSet.add(id);
      }
    }
  }
  const ownedVehicleIds = Array.from(ownedSet);
  const selectedVehicleId =
    typeof stored.selectedVehicleId === 'string' && ownedSet.has(stored.selectedVehicleId)
      ? stored.selectedVehicleId
      : 'land-cruiser-70';

  const customizations: Record<string, VehicleCustomization> = {};
  for (const v of ALL_VEHICLES) {
    customizations[v.id] = {
      ...v.defaultCustomization,
      ...(stored.customizations?.[v.id] ?? {}),
    };
  }

  const storedMissions =
    Array.isArray(stored.availableMissions) && stored.availableMissions.length > 0
      ? stored.availableMissions
      : defaults.availableMissions;

  const hasValidActiveMission =
    typeof stored.activeMissionId === 'string' &&
    storedMissions.some((m) => m.instanceId === stored.activeMissionId);

  const isLegacyShortBoard = !hasValidActiveMission && storedMissions.every((m) => (m.distanceM ?? 0) < 900);
  const availableMissions = isLegacyShortBoard ? defaults.availableMissions : storedMissions;

  const activeMissionId = hasValidActiveMission ? stored.activeMissionId! : null;

  return {
    selectedVehicleId,
    selectedRegionId: typeof stored.selectedRegionId === 'string' ? stored.selectedRegionId : 'highland',
    wildCoins:
      typeof stored.wildCoins === 'number' && Number.isFinite(stored.wildCoins) && stored.wildCoins >= 0
        ? Math.floor(stored.wildCoins)
        : 0,
    totalCoinsEarned:
      typeof stored.totalCoinsEarned === 'number' &&
      Number.isFinite(stored.totalCoinsEarned) &&
      stored.totalCoinsEarned >= 0
        ? Math.floor(stored.totalCoinsEarned)
        : 0,
    ownedVehicleIds,
    discoveredLocationIds:
      Array.isArray(stored.discoveredLocationIds) && stored.discoveredLocationIds.length > 0
        ? Array.from(new Set(['basecamp-depot', ...stored.discoveredLocationIds]))
        : defaults.discoveredLocationIds,
    missionHistory: Array.isArray(stored.missionHistory) ? stored.missionHistory : [],
    claimedMissionInstanceIds: Array.isArray(stored.claimedMissionInstanceIds)
      ? stored.claimedMissionInstanceIds
      : [],
    availableMissions,
    activeMissionId,
    stats: {
      missionsCompleted:
        typeof stored.stats?.missionsCompleted === 'number' ? Math.max(0, stored.stats.missionsCompleted) : 0,
      missionsFailed:
        typeof stored.stats?.missionsFailed === 'number' ? Math.max(0, stored.stats.missionsFailed) : 0,
      distanceDrivenKm:
        typeof stored.stats?.distanceDrivenKm === 'number' && Number.isFinite(stored.stats.distanceDrivenKm)
          ? Math.max(0, stored.stats.distanceDrivenKm)
          : 0,
      currentStreak:
        typeof stored.stats?.currentStreak === 'number' ? Math.max(0, stored.stats.currentStreak) : 0,
      bestStreak:
        typeof stored.stats?.bestStreak === 'number' ? Math.max(0, stored.stats.bestStreak) : 0,
    },
    customizations,
    settings: {
      ...defaults.settings,
      ...(stored.settings ?? {}),
    },
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSaveState(): Promise<SaveState> {
  try {
    const db = await openDB();
    return await new Promise<SaveState>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(RECORD_KEY);
      getReq.onsuccess = () => {
        resolve(normalizeSaveState(getReq.result as Partial<SaveState> | undefined));
      };
      getReq.onerror = () => resolve(createDefaultSaveState());
    });
  } catch {
    return createDefaultSaveState();
  }
}

export async function persistSaveState(state: SaveState): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(state, RECORD_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
  } catch {
    // Graceful no-op in restricted storage environments
  }
}
