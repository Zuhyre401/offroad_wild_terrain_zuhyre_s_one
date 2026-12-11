import { MissionResult } from '../missions/types';
import { SaveState } from '../save/SaveManager';
import { VehicleConfig } from '../vehicles/configs/types';

export interface PurchaseResult {
  ok: boolean;
  reason?: string;
  nextState: SaveState;
}

export interface RewardClaimResult {
  claimed: boolean;
  coinsAwarded: number;
  nextState: SaveState;
}

export function canPurchaseVehicle(
  state: SaveState,
  vehicle: VehicleConfig,
): { canBuy: boolean; reason?: string } {
  if (state.ownedVehicleIds.includes(vehicle.id)) {
    return { canBuy: false, reason: 'Already in your garage.' };
  }
  if (state.wildCoins < vehicle.priceCoins) {
    const deficit = vehicle.priceCoins - state.wildCoins;
    return {
      canBuy: false,
      reason: `Need ${deficit.toLocaleString()} more WILD COINS (${vehicle.priceCoins.toLocaleString()} required).`,
    };
  }
  return { canBuy: true };
}

export function purchaseVehicle(state: SaveState, vehicle: VehicleConfig): PurchaseResult {
  const check = canPurchaseVehicle(state, vehicle);
  if (!check.canBuy) {
    return { ok: false, reason: check.reason, nextState: state };
  }

  const nextState: SaveState = {
    ...state,
    wildCoins: state.wildCoins - vehicle.priceCoins,
    ownedVehicleIds: [...state.ownedVehicleIds, vehicle.id],
    selectedVehicleId: vehicle.id,
  };

  return { ok: true, nextState };
}

export function awardMissionReward(state: SaveState, result: MissionResult): RewardClaimResult {
  // Prevent duplicate payout on identical mission instance
  if (state.claimedMissionInstanceIds.includes(result.instanceId)) {
    return { claimed: false, coinsAwarded: 0, nextState: state };
  }

  const coinsToAward = result.succeeded ? Math.max(0, result.totalCoinsEarned) : 0;
  const discovered = new Set(state.discoveredLocationIds);
  if (result.succeeded) {
    discovered.add(result.locationId);
  }

  const nextStreak = result.succeeded ? state.stats.currentStreak + 1 : 0;
  const nextBestStreak = Math.max(state.stats.bestStreak, nextStreak);

  const nextState: SaveState = {
    ...state,
    wildCoins: state.wildCoins + coinsToAward,
    totalCoinsEarned: state.totalCoinsEarned + coinsToAward,
    claimedMissionInstanceIds: [...state.claimedMissionInstanceIds, result.instanceId].slice(-120),
    discoveredLocationIds: Array.from(discovered),
    missionHistory: [result, ...state.missionHistory].slice(0, 40),
    activeMissionId: null,
    stats: {
      ...state.stats,
      missionsCompleted: result.succeeded
        ? state.stats.missionsCompleted + 1
        : state.stats.missionsCompleted,
      missionsFailed: !result.succeeded
        ? state.stats.missionsFailed + 1
        : state.stats.missionsFailed,
      currentStreak: nextStreak,
      bestStreak: nextBestStreak,
    },
  };

  return { claimed: true, coinsAwarded: coinsToAward, nextState };
}
