export type MissionCategory =
  | 'cargo-delivery'
  | 'rescue'
  | 'mountain-climbing'
  | 'exploration'
  | 'time-trial'
  | 'vehicle-recovery'
  | 'trail-challenge';

export type MissionDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Very Hard';

export interface MissionCheckpoint {
  id: string;
  label: string;
  x: number;
  z: number;
  radiusM: number;
}

export interface MissionDefinition {
  instanceId: string;
  templateKey: string;
  category: MissionCategory;
  categoryLabel: string;
  title: string;
  description: string;
  briefing: string;
  difficulty: MissionDifficulty;
  locationId: string;
  locationName: string;
  distanceM: number;
  estimatedSlopeDeg: number;
  recommendedDriveMode: '4H' | '4L';
  timeLimitSec: number | null;
  cargoFragile: boolean;
  minCargoIntegrityPct: number;
  baseRewardCoins: number;
  checkpoints: MissionCheckpoint[];
  startPos: { x: number; z: number };
  targetPos: { x: number; z: number };
}

export interface MissionRuntimeSnapshot {
  active: boolean;
  mission: MissionDefinition | null;
  status: 'idle' | 'active' | 'completed' | 'failed';
  currentCheckpointIdx: number;
  totalCheckpoints: number;
  nextCheckpointLabel: string;
  nextCheckpointX: number;
  nextCheckpointZ: number;
  distanceToNextM: number;
  relativeBearingDeg: number;
  elapsedSec: number;
  timeRemainingSec: number | null;
  cargoIntegrityPct: number;
  failureReason?: string;
}

export interface MissionResult {
  instanceId: string;
  templateKey: string;
  title: string;
  category: MissionCategory;
  categoryLabel: string;
  difficulty: MissionDifficulty;
  locationId: string;
  locationName: string;
  succeeded: boolean;
  failureReason?: string;
  elapsedSec: number;
  baseCoins: number;
  timeBonusCoins: number;
  cleanDrivingBonusCoins: number;
  explorationBonusCoins: number;
  streakBonusCoins: number;
  totalCoinsEarned: number;
  performanceRating: 'S' | 'A' | 'B' | 'C' | 'FAILED';
  completedAt: number;
}

export const MISSION_CATEGORY_LABELS: Record<MissionCategory, string> = {
  'cargo-delivery': 'Cargo Delivery',
  rescue: 'Rescue Mission',
  'mountain-climbing': 'Mountain Climbing',
  exploration: 'Off-Road Exploration',
  'time-trial': 'Time Trial',
  'vehicle-recovery': 'Vehicle Recovery',
  'trail-challenge': 'Trail Challenge',
};
