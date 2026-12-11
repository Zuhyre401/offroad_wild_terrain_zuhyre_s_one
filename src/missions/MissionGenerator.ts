import { HIGHLAND_LANDMARKS, HighlandLandmark, getLandmarkById, getLandmarkElevationAndSlope } from './locations';
import {
  MISSION_CATEGORY_LABELS,
  MissionCategory,
  MissionCheckpoint,
  MissionDefinition,
  MissionDifficulty,
} from './types';

export const DIFFICULTY_REWARD_CONFIG: Record<MissionDifficulty, { min: number; max: number }> = {
  Easy: { min: 100, max: 300 },
  Medium: { min: 300, max: 700 },
  Hard: { min: 700, max: 1400 },
  'Very Hard': { min: 1500, max: 2000 },
};

export const DIFFICULTY_DISTANCE_RANGE_M: Record<MissionDifficulty, { min: number; max: number }> = {
  Easy: { min: 1000, max: 3000 },
  Medium: { min: 3000, max: 7000 },
  Hard: { min: 7000, max: 15000 },
  'Very Hard': { min: 15000, max: 25000 },
};

// Connected road adjacency between landmarks along real TRAIL_ROUTES corridors
const LANDMARK_GRAPH: Record<string, string[]> = {
  'basecamp-depot': ['timber-village', 'central-arch-bridge', 'south-timber-bridge', 'creek-shoals'],
  'timber-village': ['basecamp-depot', 'cascade-waterfall-pool', 'logging-mud-bog'],
  'south-timber-bridge': ['basecamp-depot', 'timberline-turnout'],
  'central-arch-bridge': ['basecamp-depot', 'timberline-turnout', 'creek-shoals'],
  'creek-shoals': ['basecamp-depot', 'central-arch-bridge', 'pine-ridge-basin', 'timberline-turnout'],
  'timberline-turnout': ['central-arch-bridge', 'south-timber-bridge', 'mid-valley-ford', 'canyon-sand-wash', 'creek-shoals'],
  'cascade-waterfall-pool': ['timber-village', 'north-steel-bridge', 'logging-mud-bog'],
  'mid-valley-ford': ['timberline-turnout', 'south-gorge-bridge', 'alpine-snow-saddle'],
  'south-gorge-bridge': ['mid-valley-ford', 'alpine-snow-saddle'],
  'canyon-sand-wash': ['timberline-turnout', 'red-mesa-overlook'],
  'north-steel-bridge': ['cascade-waterfall-pool', 'pine-ridge-basin'],
  'red-mesa-overlook': ['canyon-sand-wash', 'pine-ridge-basin'],
  'logging-mud-bog': ['timber-village', 'summit-radio-beacon', 'cascade-waterfall-pool'],
  'pine-ridge-basin': ['north-steel-bridge', 'red-mesa-overlook', 'creek-shoals'],
  'alpine-snow-saddle': ['south-gorge-bridge', 'mid-valley-ford', 'summit-radio-beacon'],
  'summit-radio-beacon': ['alpine-snow-saddle', 'logging-mud-bog'],
};

interface SignatureTemplate {
  key: string;
  title: string;
  category: MissionCategory;
  difficulty: MissionDifficulty;
  targetDistanceM: number;
  rewardCoins: number;
  landmarkSequence: string[];
  description: string;
  briefing: string;
  cargoFragile?: boolean;
  timedSpeedMs?: number | null;
}

const SIGNATURE_EXPEDITIONS: SignatureTemplate[] = [
  {
    key: 'mountain-supply-run',
    title: 'Mountain Supply Run',
    category: 'cargo-delivery',
    difficulty: 'Hard',
    targetDistanceM: 8000,
    rewardCoins: 1000,
    landmarkSequence: [
      'timber-village',
      'cascade-waterfall-pool',
      'north-steel-bridge',
      'pine-ridge-basin',
      'creek-shoals',
      'central-arch-bridge',
      'timberline-turnout',
      'mid-valley-ford',
      'south-gorge-bridge',
      'alpine-snow-saddle',
      'summit-radio-beacon',
    ],
    description:
      'Haul essential generator & medical crates from Highland Timber Village across bridges and alpine switchbacks to Summit Camp.',
    briefing:
      '8 km fragile cargo expedition. Use 4H/4L over rocky shelves and keep impacts smooth to preserve freight integrity.',
    cargoFragile: true,
    timedSpeedMs: 4.5,
  },
  {
    key: 'river-crossing-challenge',
    title: 'River Crossing Challenge',
    category: 'trail-challenge',
    difficulty: 'Hard',
    targetDistanceM: 7400,
    rewardCoins: 1200,
    landmarkSequence: [
      'creek-shoals',
      'pine-ridge-basin',
      'north-steel-bridge',
      'cascade-waterfall-pool',
      'timber-village',
      'central-arch-bridge',
      'timberline-turnout',
      'south-timber-bridge',
      'mid-valley-ford',
      'south-gorge-bridge',
    ],
    description:
      'Thread rushing valley fords, narrow pine ridges, and all four mountain bridges without stranding or rolling your 4x4.',
    briefing:
      'Multiple river crossings ahead. Maintain steady momentum through water and watch intake depth.',
    timedSpeedMs: 4.8,
  },
  {
    key: 'offroad-cargo-transport',
    title: 'Off-Road Cargo Transport',
    category: 'cargo-delivery',
    difficulty: 'Very Hard',
    targetDistanceM: 15400,
    rewardCoins: 1800,
    landmarkSequence: [
      'south-timber-bridge',
      'timberline-turnout',
      'canyon-sand-wash',
      'red-mesa-overlook',
      'pine-ridge-basin',
      'north-steel-bridge',
      'cascade-waterfall-pool',
      'timber-village',
      'logging-mud-bog',
      'summit-radio-beacon',
      'alpine-snow-saddle',
      'mid-valley-ford',
      'timberline-turnout',
      'basecamp-depot',
    ],
    description:
      'Collect heavy expedition cargo and haul it 15 km across canyon sands, deep forest mud bogs, and sub-summit switchbacks.',
    briefing:
      'Long-haul 15 km contract. Engage Diff Lock in Deep Mud & Canyon Sand and protect cargo integrity above 40%.',
    cargoFragile: true,
    timedSpeedMs: null,
  },
  {
    key: 'deep-forest-rescue',
    title: 'Deep Forest Rescue',
    category: 'rescue',
    difficulty: 'Very Hard',
    targetDistanceM: 18000,
    rewardCoins: 2000,
    landmarkSequence: [
      'timber-village',
      'logging-mud-bog',
      'summit-radio-beacon',
      'alpine-snow-saddle',
      'mid-valley-ford',
      'timberline-turnout',
      'canyon-sand-wash',
      'red-mesa-overlook',
      'pine-ridge-basin',
      'creek-shoals',
      'basecamp-depot',
    ],
    description:
      'Drive through dense eastern woodland trails, cross rushing river fords, reach the stranded crew, and evacuate them home.',
    briefing:
      '18 km Very Hard rescue loop. Equip Mud-Terrain tires or 4L crawl in the eastern logging bog.',
    timedSpeedMs: null,
  },
  {
    key: 'remote-mountain-expedition',
    title: 'Remote Mountain Expedition',
    category: 'exploration',
    difficulty: 'Very Hard',
    targetDistanceM: 22000,
    rewardCoins: 2000,
    landmarkSequence: [
      'central-arch-bridge',
      'timberline-turnout',
      'mid-valley-ford',
      'south-gorge-bridge',
      'alpine-snow-saddle',
      'summit-radio-beacon',
      'logging-mud-bog',
      'cascade-waterfall-pool',
      'north-steel-bridge',
      'pine-ridge-basin',
      'red-mesa-overlook',
      'canyon-sand-wash',
      'timberline-turnout',
      'south-timber-bridge',
      'basecamp-depot',
    ],
    description:
      'Chart an epic 22 km circuit spanning every biome: river gorge, desert canyon, deep forest, mud bog, and snowy mountain peak.',
    briefing:
      'Ultimate 22 km overland endurance expedition. Manage fuel, tire grip in weather changes, and alpine descents.',
    timedSpeedMs: null,
  },
];

interface ProceduralMissionStyle {
  key: string;
  category: MissionCategory;
  titlePrefix: string;
  buildCopy: (dest: HighlandLandmark, kmLabel: string) => { description: string; briefing: string };
}

const PROCEDURAL_STYLES: ProceduralMissionStyle[] = [
  {
    key: 'cargo-supply-run',
    category: 'cargo-delivery',
    titlePrefix: 'Supply Drop',
    buildCopy: (dest, km) => ({
      description: `Haul fragile survey crates ${km} across connected mountain passes finishing at ${dest.name}.`,
      briefing: `${dest.terrainNote}. Avoid violent rock impacts to keep cargo integrity above 40%.`,
    }),
  },
  {
    key: 'rescue-stranded-hiker',
    category: 'rescue',
    titlePrefix: 'Wilderness Rescue',
    buildCopy: (dest, km) => ({
      description: `Execute a ${km} search-and-evac dispatch through ${dest.zone} and extract the stranded team from ${dest.name}.`,
      briefing: `Watch water intake depths at river crossings and navigate back along flagged corridors.`,
    }),
  },
  {
    key: 'climb-ridge-ascent',
    category: 'mountain-climbing',
    titlePrefix: 'Highland Ascent',
    buildCopy: (dest, km) => ({
      description: `Climb multi-biome trails across a ${km} highland route ending at ${dest.name}.`,
      briefing: `Use 4L low-range and Diff Lock on loose rock & snow shelves around ${dest.zone}.`,
    }),
  },
  {
    key: 'explore-survey-route',
    category: 'exploration',
    titlePrefix: 'Long-Range Recon',
    buildCopy: (dest, km) => ({
      description: `Survey ${km} of interconnected alpine valleys, river crossings, and canyons to ${dest.name}.`,
      briefing: `No countdown timer. Enjoy methodical trail navigation and terrain mastery.`,
    }),
  },
  {
    key: 'time-trial-sprint',
    category: 'time-trial',
    titlePrefix: 'Dispatch Rally',
    buildCopy: (dest, km) => ({
      description: `Cover a demanding ${km} multi-gate dispatch sprint to ${dest.name} before time expires.`,
      briefing: `Maintain pace across bridges and packed dirt while braking early for hairpin washouts.`,
    }),
  },
  {
    key: 'trail-challenge-loop',
    category: 'trail-challenge',
    titlePrefix: 'Overland Circuit',
    buildCopy: (dest, km) => ({
      description: `Complete every checkpoint along a ${km} technical off-road loop concluding at ${dest.name}.`,
      briefing: `All terrain types tested: mud patches, canyon sand, gravel climbs, and river fords.`,
    }),
  },
];

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(bx - ax, bz - az);
}

const TRAIL_WINDING_FACTOR = 1.12;
const KEY_CROSSING_IDS = new Set([
  'south-timber-bridge',
  'central-arch-bridge',
  'north-steel-bridge',
  'south-gorge-bridge',
  'creek-shoals',
  'mid-valley-ford',
]);

function thinCheckpointsPreservingCrossings(nodes: HighlandLandmark[], maxCount = 14): HighlandLandmark[] {
  if (nodes.length <= maxCount) return nodes;
  const stride = Math.ceil(nodes.length / (maxCount - 1));
  const kept = new Set<number>([nodes.length - 1]);
  for (let i = 0; i < nodes.length - 1; i++) {
    if (i % stride === stride - 1) kept.add(i);
  }
  // Preserve distinct river bridge/ford checkpoints where space allows without exceeding maxCount
  for (let i = 0; i < nodes.length - 1 && kept.size < maxCount; i++) {
    if (KEY_CROSSING_IDS.has(nodes[i].id)) {
      kept.add(i);
    }
  }
  return nodes.filter((_, idx) => kept.has(idx));
}

function buildGraphRouteCheckpoints(
  startPos: { x: number; z: number },
  targetDistanceM: number,
  seedOffset = 0,
  preferredStartNode?: string,
  preferredEndNode?: string,
): { checkpoints: MissionCheckpoint[]; routeDistanceM: number; finalLandmark: HighlandLandmark } {
  const basecamp = HIGHLAND_LANDMARKS[0];
  let currentId = preferredStartNode ?? 'basecamp-depot';
  if (!preferredStartNode) {
    // Pick nearest landmark to player start
    let bestD = Infinity;
    for (const lm of HIGHLAND_LANDMARKS) {
      const d = dist2D(startPos.x, startPos.z, lm.x, lm.z);
      if (d < bestD) {
        bestD = d;
        currentId = lm.id;
      }
    }
  }

  const visitedNodes: HighlandLandmark[] = [];
  let prevNodeId = '';
  let totalDist = 0;
  let cursor = { x: startPos.x, z: startPos.z };

  // Walk connected edges in the landmark road graph until curved route length meets targetDistanceM
  let stepGuard = 0;
  while (totalDist * TRAIL_WINDING_FACTOR < targetDistanceM * 0.92 && stepGuard < 95) {
    stepGuard++;
    const neighbors = LANDMARK_GRAPH[currentId] ?? ['basecamp-depot'];
    const filtered = neighbors.filter((n) => n !== prevNodeId);
    const pool = filtered.length > 0 ? filtered : neighbors;

    // Slight bias toward unvisited or high-elevation nodes matching seedOffset
    const unvisited = pool.filter((id) => !visitedNodes.some((v) => v.id === id));
    const pickPool = unvisited.length > 0 && Math.random() < 0.72 ? unvisited : pool;
    const nextId =
      pickPool[Math.floor((Math.random() + seedOffset * 0.17) * pickPool.length) % pickPool.length] ??
      pickPool[0];

    const lm = getLandmarkById(nextId) ?? basecamp;
    const segDist = dist2D(cursor.x, cursor.z, lm.x, lm.z);
    if (segDist > 20) {
      visitedNodes.push(lm);
      totalDist += segDist;
      cursor = { x: lm.x, z: lm.z };
    }
    prevNodeId = currentId;
    currentId = lm.id;
  }

  if (preferredEndNode && currentId !== preferredEndNode) {
    const endLm = getLandmarkById(preferredEndNode);
    if (endLm) {
      totalDist += dist2D(cursor.x, cursor.z, endLm.x, endLm.z);
      visitedNodes.push(endLm);
    }
  }

  // Fallback safeguard if loop somehow came up empty
  if (visitedNodes.length === 0) {
    const lm = HIGHLAND_LANDMARKS[1];
    visitedNodes.push(lm);
    totalDist = dist2D(startPos.x, startPos.z, lm.x, lm.z);
  }

  const selectedCheckpoints = thinCheckpointsPreservingCrossings(visitedNodes, 14);

  const checkpoints: MissionCheckpoint[] = selectedCheckpoints.map((lm, i) => ({
    id: `cp-${i + 1}-${lm.id}`,
    label: i === selectedCheckpoints.length - 1 ? `${lm.name} (Finish)` : lm.name,
    x: lm.x,
    z: lm.z,
    radiusM: i === selectedCheckpoints.length - 1 ? 14 : 18,
  }));

  const finalLandmark = selectedCheckpoints[selectedCheckpoints.length - 1];
  return {
    checkpoints,
    routeDistanceM: Math.round(totalDist * TRAIL_WINDING_FACTOR),
    finalLandmark,
  };
}

function buildFromSignature(
  sig: SignatureTemplate,
  startPos: { x: number; z: number },
): MissionDefinition {
  const waypoints: HighlandLandmark[] = [];
  for (const id of sig.landmarkSequence) {
    const lm = getLandmarkById(id);
    if (lm) waypoints.push(lm);
  }

  // Compute natural loop repeats along the landmark sequence if needed to reach targetDistanceM
  const expanded: HighlandLandmark[] = [];
  let cursor = { x: startPos.x, z: startPos.z };
  let totalDist = 0;
  let loopIdx = 0;
  while (
    totalDist * TRAIL_WINDING_FACTOR < sig.targetDistanceM * 0.96 &&
    loopIdx < 75 &&
    waypoints.length > 0
  ) {
    const lm = waypoints[loopIdx % waypoints.length];
    const segD = dist2D(cursor.x, cursor.z, lm.x, lm.z);
    if (segD > 20) {
      expanded.push(lm);
      totalDist += segD;
      cursor = { x: lm.x, z: lm.z };
    }
    loopIdx++;
  }

  const gated = thinCheckpointsPreservingCrossings(expanded, 14);

  const finalLm = gated[gated.length - 1] ?? HIGHLAND_LANDMARKS[HIGHLAND_LANDMARKS.length - 1];
  const checkpoints: MissionCheckpoint[] = gated.map((lm, i) => ({
    id: `cp-${i + 1}-${lm.id}`,
    label: i === gated.length - 1 ? `${lm.name} (Finish)` : lm.name,
    x: lm.x,
    z: lm.z,
    radiusM: i === gated.length - 1 ? 14 : 18,
  }));

  const routeDistanceM = Math.round(totalDist * TRAIL_WINDING_FACTOR);
  const { slopeDeg } = getLandmarkElevationAndSlope(finalLm);
  const { min, max } = DIFFICULTY_REWARD_CONFIG[sig.difficulty];
  const baseRewardCoins = Math.max(min, Math.min(max, sig.rewardCoins));

  const timeLimitSec =
    sig.timedSpeedMs && sig.timedSpeedMs > 0
      ? Math.round(routeDistanceM / sig.timedSpeedMs)
      : null;

  return {
    instanceId: `mis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    templateKey: `sig:${sig.key}`,
    category: sig.category,
    categoryLabel: MISSION_CATEGORY_LABELS[sig.category],
    title: sig.title,
    description: sig.description,
    briefing: sig.briefing,
    difficulty: sig.difficulty,
    locationId: finalLm.id,
    locationName: finalLm.name,
    distanceM: routeDistanceM,
    estimatedSlopeDeg: slopeDeg,
    recommendedDriveMode: sig.difficulty === 'Easy' ? '4H' : '4L',
    timeLimitSec,
    cargoFragile: Boolean(sig.cargoFragile),
    minCargoIntegrityPct: sig.cargoFragile ? 40 : 0,
    baseRewardCoins,
    checkpoints,
    startPos,
    targetPos: { x: finalLm.x, z: finalLm.z },
  };
}

export function generateSingleMission(
  options: {
    playerPos?: { x: number; z: number };
    excludeTemplateKeys?: string[];
    preferredCategory?: MissionCategory;
    preferredDifficulty?: MissionDifficulty;
    seedOffset?: number;
  } = {},
): MissionDefinition {
  const basecamp = HIGHLAND_LANDMARKS[0];
  const startPos = options.playerPos ?? { x: basecamp.x, z: basecamp.z };
  const exclude = new Set(options.excludeTemplateKeys ?? []);

  const difficulty: MissionDifficulty =
    options.preferredDifficulty ??
    (['Easy', 'Medium', 'Hard', 'Very Hard'][Math.floor(Math.random() * 4)] as MissionDifficulty);

  // Offer signature named expeditions ~50% of the time for Hard & Very Hard slots when not excluded
  if (difficulty === 'Hard' || difficulty === 'Very Hard') {
    const matchingSigs = SIGNATURE_EXPEDITIONS.filter(
      (s) =>
        s.difficulty === difficulty &&
        !exclude.has(`sig:${s.key}`) &&
        (!options.preferredCategory || s.category === options.preferredCategory),
    );
    if (matchingSigs.length > 0 && Math.random() < 0.72) {
      const sig = matchingSigs[Math.floor(Math.random() * matchingSigs.length)];
      return buildFromSignature(sig, startPos);
    }
  }

  const distRange = DIFFICULTY_DISTANCE_RANGE_M[difficulty];
  const targetDistanceM = Math.round(
    distRange.min + Math.random() * (distRange.max - distRange.min),
  );

  const endPool = HIGHLAND_LANDMARKS.filter((lm) => lm.difficulty === difficulty);
  const preferredEnd =
    endPool.length > 0 ? endPool[Math.floor(Math.random() * endPool.length)].id : undefined;

  const { checkpoints, routeDistanceM, finalLandmark } = buildGraphRouteCheckpoints(
    startPos,
    targetDistanceM,
    options.seedOffset ?? 0,
    undefined,
    preferredEnd,
  );

  let styleCandidates = PROCEDURAL_STYLES.filter((s) => {
    if (options.preferredCategory && s.category !== options.preferredCategory) return false;
    return !exclude.has(`${s.key}:${finalLandmark.id}:${difficulty}`);
  });
  if (styleCandidates.length === 0) {
    styleCandidates = options.preferredCategory
      ? PROCEDURAL_STYLES.filter((s) => s.category === options.preferredCategory)
      : PROCEDURAL_STYLES;
  }
  const style = styleCandidates[Math.floor(Math.random() * styleCandidates.length)] ?? PROCEDURAL_STYLES[0];

  const { min, max } = DIFFICULTY_REWARD_CONFIG[difficulty];
  const distNorm = Math.max(
    0,
    Math.min(1, (routeDistanceM - distRange.min) / Math.max(1, distRange.max - distRange.min)),
  );
  const rawCoins = Math.round((min + (max - min) * (0.25 + distNorm * 0.75)) / 25) * 25;
  const baseRewardCoins = Math.max(min, Math.min(max, rawCoins));

  const timeLimitSec =
    style.category === 'exploration' || difficulty === 'Very Hard'
      ? null
      : style.category === 'time-trial'
        ? Math.max(150, Math.round(routeDistanceM / 5.4))
        : Math.max(240, Math.round(routeDistanceM / 4.2));

  const kmLabel = `${(routeDistanceM / 1000).toFixed(1)} km`;
  const { slopeDeg } = getLandmarkElevationAndSlope(finalLandmark);
  const { description, briefing } = style.buildCopy(finalLandmark, kmLabel);

  return {
    instanceId: `mis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    templateKey: `${style.key}:${finalLandmark.id}:${difficulty}`,
    category: style.category,
    categoryLabel: MISSION_CATEGORY_LABELS[style.category],
    title: `${style.titlePrefix}: ${finalLandmark.name}`,
    description,
    briefing,
    difficulty,
    locationId: finalLandmark.id,
    locationName: finalLandmark.name,
    distanceM: routeDistanceM,
    estimatedSlopeDeg: slopeDeg,
    recommendedDriveMode: difficulty === 'Easy' ? '4H' : '4L',
    timeLimitSec,
    cargoFragile: style.category === 'cargo-delivery',
    minCargoIntegrityPct: style.category === 'cargo-delivery' ? 40 : 0,
    baseRewardCoins,
    checkpoints,
    startPos,
    targetPos: { x: finalLandmark.x, z: finalLandmark.z },
  };
}

export function generateMissionBoard(
  count = 4,
  recentTemplateKeys: string[] = [],
  playerPos?: { x: number; z: number },
): MissionDefinition[] {
  const usedTemplates = new Set(recentTemplateKeys.slice(-8));
  const usedCategories = new Set<MissionCategory>();
  const difficulties: MissionDifficulty[] = ['Easy', 'Medium', 'Hard', 'Very Hard'];
  const missions: MissionDefinition[] = [];

  for (let i = 0; i < count; i++) {
    const targetDifficulty = difficulties[i % difficulties.length];
    const availableCats = (Object.keys(MISSION_CATEGORY_LABELS) as MissionCategory[]).filter(
      (c) => !usedCategories.has(c),
    );
    const chosenCat =
      availableCats.length > 0
        ? availableCats[Math.floor(Math.random() * availableCats.length)]
        : undefined;

    const mission = generateSingleMission({
      playerPos,
      excludeTemplateKeys: Array.from(usedTemplates),
      preferredCategory: chosenCat,
      preferredDifficulty: targetDifficulty,
      seedOffset: i,
    });

    usedTemplates.add(mission.templateKey);
    usedCategories.add(mission.category);
    missions.push(mission);
  }

  return missions;
}
