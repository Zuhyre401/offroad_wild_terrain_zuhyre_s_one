import * as THREE from 'three';
import { fbm2D, ridgedFbm2D } from '../utils/noise';

export type TerrainSurfaceType =
  | 'dirt'
  | 'rock'
  | 'grass'
  | 'mud'
  | 'sand'
  | 'snow'
  | 'gravel'
  | 'asphalt';

export type WorldBiomeType = 'alpine' | 'forest' | 'canyon' | 'river' | 'summit';

export const WORLD_SIZE = 2048;
export const HALF_WORLD = WORLD_SIZE / 2;
export const WATER_LEVEL = -4.2;

export interface Waypoint {
  x: number;
  z: number;
}

export interface TrailRoute {
  id: string;
  name: string;
  waypoints: Waypoint[];
}

export type BridgeStyle = 'timber' | 'stone-arch' | 'steel-truss' | 'suspension';

export interface BridgeSpec {
  id: string;
  name: string;
  style: BridgeStyle;
  x: number;
  z: number;
  length: number;
  width: number;
  deckY: number;
  rotationY: number; // 0 aligns bridge length along X
}

export const WATERFALL_SPEC = {
  upperLakeX: 305,
  upperLakeZ: -285,
  upperLakeRadius: 42,
  upperWaterY: 16.5,
  cliffTopX: 266,
  cliffTopZ: -258,
  poolX: 218,
  poolZ: -232,
  poolRadius: 34,
  poolWaterY: WATER_LEVEL,
};

export function getRiverCenterX(z: number): number {
  return -118 + Math.sin(z * 0.0055) * 92 + Math.cos(z * 0.013) * 26;
}

export function getRiverDistance(x: number, z: number): number {
  return Math.abs(x - getRiverCenterX(z));
}

export const BRIDGE_SPECS: BridgeSpec[] = [
  {
    id: 'south-timber-bridge',
    name: 'South Valley Timber Bridge',
    style: 'timber',
    x: getRiverCenterX(110),
    z: 110,
    length: 62,
    width: 7.4,
    deckY: 0.4,
    rotationY: 0,
  },
  {
    id: 'central-arch-bridge',
    name: 'Central Stone-Arch River Bridge',
    style: 'stone-arch',
    x: getRiverCenterX(-35),
    z: -35,
    length: 62,
    width: 7.4,
    deckY: 1.1,
    rotationY: 0,
  },
  {
    id: 'north-steel-bridge',
    name: 'North Timberline Truss Bridge',
    style: 'steel-truss',
    x: getRiverCenterX(-460),
    z: -460,
    length: 64,
    width: 7.4,
    deckY: 1.2,
    rotationY: 0,
  },
  {
    id: 'south-gorge-bridge',
    name: 'Southern Gorge Suspension Bridge',
    style: 'suspension',
    x: getRiverCenterX(535),
    z: 535,
    length: 66,
    width: 7.4,
    deckY: 1.8,
    rotationY: 0,
  },
];

const SOUTH_BRIDGE_X = BRIDGE_SPECS[0].x;
const CENTRAL_BRIDGE_X = BRIDGE_SPECS[1].x;
const NORTH_BRIDGE_X = BRIDGE_SPECS[2].x;
const GORGE_BRIDGE_X = BRIDGE_SPECS[3].x;

// Connected 5-corridor expedition trail network across the 2048x2048 world
export const TRAIL_ROUTES: TrailRoute[] = [
  {
    id: 'main-highland-pass',
    name: 'Highland Spine & Summit Pass',
    waypoints: [
      { x: 0, z: -18 },
      { x: 0, z: 58 },
      { x: SOUTH_BRIDGE_X + 54, z: 110 },
      { x: SOUTH_BRIDGE_X - 54, z: 110 },
      { x: -205, z: 145 }, // Timberline Expedition Camp
      { x: -215, z: 270 },
      { x: -165, z: 385 },
      { x: getRiverCenterX(360) - 34, z: 360 }, // Mid-Valley Ford W approach
      { x: getRiverCenterX(360) + 34, z: 360 }, // Mid-Valley Ford E exit
      { x: 65, z: 430 },
      { x: 225, z: 485 },
      { x: 390, z: 505 },
      { x: 525, z: 415 }, // Alpine Snow Saddle
      { x: 562, z: 342 }, // Highland Stone Arch Pass
      { x: 585, z: 272 },
      { x: 635, z: 185 }, // Summit Lookout Beacon
    ],
  },
  {
    id: 'village-waterfall-loop',
    name: 'Village & Cascade Creek Loop',
    waypoints: [
      { x: 0, z: -18 },
      { x: 65, z: -72 },
      { x: 138, z: -112 }, // Highland Timber Village
      { x: 184, z: -185 },
      { x: 192, z: -265 }, // Waterfall Plunge Overlook
      { x: 142, z: -365 },
      { x: 40, z: -445 },
      { x: NORTH_BRIDGE_X + 54, z: -460 },
      { x: NORTH_BRIDGE_X - 54, z: -460 },
      { x: -320, z: -485 },
      { x: -415, z: -445 }, // Pine Ridge Saddle Basin
      { x: -345, z: -275 },
      { x: getRiverCenterX(-180) - 34, z: -180 }, // West Creek Ford W
      { x: getRiverCenterX(-180) + 34, z: -180 }, // West Creek Ford E
      { x: -35, z: -95 },
      { x: 0, z: -18 },
    ],
  },
  {
    id: 'western-canyon-wash',
    name: 'Red Canyon & Arid Wash',
    waypoints: [
      { x: -205, z: 145 },
      { x: -355, z: 175 },
      { x: -510, z: 185 }, // Canyon Sand Wash
      { x: -645, z: 70 },
      { x: -685, z: -90 }, // Western Mesa Overlook
      { x: -615, z: -265 },
      { x: -535, z: -405 },
      { x: -415, z: -445 },
    ],
  },
  {
    id: 'eastern-logging-bog',
    name: 'Deep Forest Mud & Logging Track',
    waypoints: [
      { x: 138, z: -112 },
      { x: 265, z: -135 },
      { x: 405, z: -185 },
      { x: 545, z: -145 }, // Deep Logging Mud Bog
      { x: 645, z: -30 },
      { x: 645, z: 95 },
      { x: 635, z: 185 },
    ],
  },
  {
    id: 'central-gorge-connectors',
    name: 'Central Arch & Southern Gorge Link',
    waypoints: [
      { x: 0, z: -18 },
      { x: CENTRAL_BRIDGE_X + 54, z: -35 },
      { x: CENTRAL_BRIDGE_X - 54, z: -35 },
      { x: -215, z: 45 },
      { x: -205, z: 145 },
      { x: -165, z: 385 },
      { x: -155, z: 515 },
      { x: GORGE_BRIDGE_X - 54, z: 535 },
      { x: GORGE_BRIDGE_X + 54, z: 535 },
      { x: 105, z: 520 },
      { x: 225, z: 485 },
    ],
  },
];

// Primary spine kept exported for legacy compatibility
export const MOUNTAIN_TRAIL_WAYPOINTS: Waypoint[] = TRAIL_ROUTES[0].waypoints;

function distanceToSegmentClosest(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { distSq: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return { distSq: wx * wx + wz * wz, t: 0 };
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, t };
}

export function getTrailDistance(x: number, z: number): number {
  let minSq = Infinity;
  for (const route of TRAIL_ROUTES) {
    const wps = route.waypoints;
    for (let i = 0; i < wps.length - 1; i++) {
      const a = wps[i];
      const b = wps[i + 1];
      const { distSq } = distanceToSegmentClosest(x, z, a.x, a.z, b.x, b.z);
      if (distSq < minSq) minSq = distSq;
    }
  }
  return Math.sqrt(minSq);
}

export function getTrailFactor(x: number, z: number): number {
  const dist = getTrailDistance(x, z);
  const roadHalfWidth = 5.6;
  const blendWidth = 5.2;
  if (dist <= roadHalfWidth) return 1;
  if (dist >= roadHalfWidth + blendWidth) return 0;
  const t = (dist - roadHalfWidth) / blendWidth;
  return 1 - t * t * (3 - 2 * t);
}

export function getWorldBiome(x: number, z: number, height?: number): WorldBiomeType {
  const riverDist = getRiverDistance(x, z);
  if (riverDist < 42 && z > -860 && z < 860) return 'river';
  if (height !== undefined && height > 44) return 'summit';
  if (x < -310 && z > -450 && z < 440) return 'canyon';
  if (x > 220 && z < 160) return 'forest';
  return 'alpine';
}

function getRawMountainHeight(x: number, z: number): number {
  const r = Math.sqrt(x * x + z * z);

  // Broad mountain massifs + ridged alpine peaks
  const macroHills = fbm2D(x * 0.0021, z * 0.0021, 4, 2.05, 0.5, 101) * 34;
  const ridges = ridgedFbm2D(x * 0.0029 + 4.2, z * 0.0029 - 1.7, 4, 2.1, 0.52, 307) * 60;
  const mediumUndulation = fbm2D(x * 0.011, z * 0.011, 3, 2.0, 0.45, 709) * 3.8;
  const rockBumps = fbm2D(x * 0.048, z * 0.048, 2, 2.0, 0.4, 911) * 0.48;

  // Higher alpine peaks in the southeast/east highlands (summit around 635, 185) + western mesa
  const summitBoost = Math.max(0, (x - 180) * 0.088 + (z - 20) * 0.042);
  const summitPeakDom = Math.exp(-(Math.pow(x - 635, 2) + Math.pow(z - 185, 2)) / (185 * 185)) * 18;
  const mesaLift = x < -420 ? Math.min(28, Math.max(0, (-x - 420) * 0.09)) : 0;

  // Outer perimeter mountain ring keeping player inside playable 1750x1750 valley bowl
  const perimeterRing = Math.max(0, (r - 780) / 210);
  const outerMountainWall = perimeterRing * perimeterRing * 115;

  return (
    macroHills +
    ridges * 0.8 +
    mediumUndulation +
    rockBumps +
    summitBoost +
    summitPeakDom +
    mesaLift +
    outerMountainWall -
    11
  );
}

/**
 * Natural landscape elevation before road/bridge profile grading.
 */
function getBaseLandscapeHeight(x: number, z: number): number {
  let height = getRawMountainHeight(x, z);

  // 1. Flat staging meadow at Basecamp (0, 0)
  const basecampDist = Math.hypot(x, z);
  if (basecampDist < 54) {
    const t = Math.max(0, Math.min(1, (basecampDist - 20) / 34));
    const smooth = t * t * (3 - 2 * t);
    const basecampTarget = 2.6 + Math.sin(x * 0.05) * 0.1;
    height = THREE.MathUtils.lerp(basecampTarget, height, smooth);
  }

  // 2. Highland Timber Village flat plateau around (138, -112)
  const villageDist = Math.hypot(x - 138, z + 112);
  if (villageDist < 42) {
    const t = Math.max(0, Math.min(1, (villageDist - 18) / 24));
    const smooth = t * t * (3 - 2 * t);
    height = THREE.MathUtils.lerp(4.6, height, smooth);
  }

  // 3. Carve Upper Tarn Lake & Waterfall Plunge Pool
  const upperDist = Math.hypot(x - WATERFALL_SPEC.upperLakeX, z - WATERFALL_SPEC.upperLakeZ);
  if (upperDist < WATERFALL_SPEC.upperLakeRadius + 24) {
    const ut = Math.max(0, Math.min(1, (upperDist - WATERFALL_SPEC.upperLakeRadius * 0.6) / 30));
    const targetUpper = WATERFALL_SPEC.upperWaterY - 2.3 + ut * 6.5;
    const blend = 1 - ut * ut * (3 - 2 * ut);
    height = THREE.MathUtils.lerp(height, targetUpper, blend * 0.96);
  }

  const poolDist = Math.hypot(x - WATERFALL_SPEC.poolX, z - WATERFALL_SPEC.poolZ);
  if (poolDist < WATERFALL_SPEC.poolRadius + 24) {
    const pt = Math.max(0, Math.min(1, poolDist / (WATERFALL_SPEC.poolRadius + 24)));
    const innerFlat = Math.max(
      0,
      Math.min(1, (poolDist - WATERFALL_SPEC.poolRadius * 0.42) / (WATERFALL_SPEC.poolRadius * 0.58 + 24)),
    );
    const carve = 1 - innerFlat * innerFlat * (3 - 2 * innerFlat);
    const poolBed = WATER_LEVEL - 2.15 + pt * 5.8;
    height = THREE.MathUtils.lerp(height, Math.min(height, poolBed), carve);
  }

  // 4. Carve Deep Mud Logging Bog around (545, -145)
  const bogDist = Math.hypot(x - 545, z + 145);
  if (bogDist < 44) {
    const bt = Math.max(0, Math.min(1, bogDist / 44));
    const bogBed = WATER_LEVEL + 0.1 + bt * 5.4 + Math.sin(x * 0.28) * Math.cos(z * 0.28) * 0.18;
    height = THREE.MathUtils.lerp(height, bogBed, (1 - bt * bt) * 0.88);
  }

  // 5. Carve Main Winding River Valley + Shallow Fords
  const riverDist = getRiverDistance(x, z);
  if (riverDist < 48 && z > -860 && z < 860) {
    const bankT = Math.max(0, Math.min(1, (riverDist - 15) / 33));
    const valleyCarve = 1 - bankT * bankT * (3 - 2 * bankT);

    // Shallow driveable river ford shelves around z=-180, z=360, z=620 (~0.45m-0.6m deep)
    const fordDepthW =
      Math.exp(-Math.pow((z + 180) / 38, 2)) +
      Math.exp(-Math.pow((z - 360) / 44, 2)) +
      Math.exp(-Math.pow((z - 620) / 40, 2));
    const fordLift = Math.min(1, fordDepthW) * 1.42;
    const bankProfile = Math.pow(Math.max(0, (riverDist - 10) / 38), 1.45) * 6.8;
    const riverBedHeight =
      WATER_LEVEL - 1.9 + fordLift + bankProfile + Math.sin(x * 0.22 + z * 0.18) * 0.12;

    height = THREE.MathUtils.lerp(height, Math.min(height, riverBedHeight), valleyCarve);
  }

  return height;
}

// Precomputed graded elevation segments for every trail route so roads have smooth grades <= ~18°
interface GradedSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ah: number;
  bh: number;
  isBridgeSpan: boolean;
}

// Shared junction coordinates visited by multiple routes so intersecting trails meet at identical heights
const SHARED_JUNCTIONS: { x: number; z: number; h: number }[] = [
  { x: 0, z: -18, h: 2.6 },
  { x: 138, z: -112, h: 4.6 },
  { x: -205, z: 145, h: 17.5 },
  { x: -165, z: 385, h: 12.0 },
  { x: -415, z: -445, h: 18.0 },
  { x: 225, z: 485, h: 26.0 },
  { x: 635, z: 185, h: 52.5 },
];

const GRADED_SEGMENTS: GradedSegment[] = (() => {
  const result: GradedSegment[] = [];
  const stepM = 8;

  for (const route of TRAIL_ROUTES) {
    const wps = route.waypoints;
    const pts: { x: number; z: number; h: number; fixed: boolean; isBridgeSpan: boolean }[] = [];

    for (let i = 0; i < wps.length - 1; i++) {
      const a = wps[i];
      const b = wps[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(2, Math.round(segLen / stepM));

      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        pts.push({ x: px, z: pz, h: getBaseLandscapeHeight(px, pz), fixed: false, isBridgeSpan: false });
      }
    }
    const last = wps[wps.length - 1];
    pts.push({ x: last.x, z: last.z, h: getBaseLandscapeHeight(last.x, last.z), fixed: false, isBridgeSpan: false });

    // Pin known landmark elevations, shared junctions, bridge abutments, waterfall overlook, summit & shallow river fords
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let pinned = false;

      if (Math.hypot(p.x, p.z + 6) < 23) {
        p.h = 2.6;
        p.fixed = true;
        pinned = true;
      } else if (Math.hypot(p.x - 138, p.z + 112) < 23) {
        p.h = 4.6;
        p.fixed = true;
        pinned = true;
      } else if (Math.hypot(p.x - 192, p.z + 265) < 16) {
        // Stable scenic bench overlooking the Cascade Waterfall Plunge Pool
        p.h = 9.5;
        p.fixed = true;
        pinned = true;
      } else if (Math.hypot(p.x - 545, p.z + 145) < 18) {
        p.h = WATER_LEVEL + 0.15;
        p.fixed = true;
        pinned = true;
      } else if (Math.hypot(p.x - 525, p.z - 415) < 18) {
        p.h = 46.5;
        p.fixed = true;
        pinned = true;
      } else if (Math.hypot(p.x - 635, p.z - 185) < 18) {
        p.h = 52.5;
        p.fixed = true;
        pinned = true;
      } else if (
        (Math.abs(p.z + 180) < 14 || Math.abs(p.z - 360) < 14) &&
        getRiverDistance(p.x, p.z) < 22
      ) {
        p.h = WATER_LEVEL - 0.45;
        p.fixed = true;
        pinned = true;
      }

      if (!pinned) {
        for (const junc of SHARED_JUNCTIONS) {
          if (Math.hypot(p.x - junc.x, p.z - junc.z) < 12) {
            p.h = junc.h;
            p.fixed = true;
            pinned = true;
            break;
          }
        }
      }

      if (!pinned) {
        for (const br of BRIDGE_SPECS) {
          const dx = Math.abs(p.x - br.x);
          const dz = Math.abs(p.z - br.z);
          if (dz < br.width * 0.9 && dx <= br.length * 0.5 + 16) {
            p.h = br.deckY;
            p.fixed = true;
            if (dx < br.length * 0.44) {
              p.isBridgeSpan = true;
            }
            break;
          }
        }
      }
    }

    // Smooth pass + iterative bi-directional slope clamp (<= 17.5 degrees along every trail!)
    const maxSlopeTan = Math.tan((17.5 * Math.PI) / 180); // ~0.315
    for (let iter = 0; iter < 24; iter++) {
      // Gentle Laplacian relaxation
      for (let i = 1; i < pts.length - 1; i++) {
        if (pts[i].fixed) continue;
        pts[i].h = pts[i].h * 0.5 + (pts[i - 1].h + pts[i + 1].h) * 0.25;
      }
      // Forward slope clamp
      for (let i = 1; i < pts.length; i++) {
        if (pts[i].fixed) continue;
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        const maxDiff = d * maxSlopeTan;
        if (pts[i].h - pts[i - 1].h > maxDiff) pts[i].h = pts[i - 1].h + maxDiff;
        if (pts[i - 1].h - pts[i].h > maxDiff) pts[i].h = pts[i - 1].h - maxDiff;
      }
      // Backward slope clamp
      for (let i = pts.length - 2; i >= 0; i--) {
        if (pts[i].fixed) continue;
        const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        const maxDiff = d * maxSlopeTan;
        if (pts[i].h - pts[i + 1].h > maxDiff) pts[i].h = pts[i + 1].h + maxDiff;
        if (pts[i + 1].h - pts[i].h > maxDiff) pts[i].h = pts[i + 1].h - maxDiff;
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      result.push({
        ax: pts[i].x,
        az: pts[i].z,
        bx: pts[i + 1].x,
        bz: pts[i + 1].z,
        ah: pts[i].h,
        bh: pts[i + 1].h,
        isBridgeSpan: pts[i].isBridgeSpan && pts[i + 1].isBridgeSpan,
      });
    }
  }

  return result;
})();

function sampleNearestGradedRoad(x: number, z: number): {
  dist: number;
  roadY: number;
  isBridgeSpan: boolean;
} {
  let minSq = Infinity;
  let bestY = 0;
  let bestBridge = false;

  for (let i = 0; i < GRADED_SEGMENTS.length; i++) {
    const seg = GRADED_SEGMENTS[i];
    const { distSq, t } = distanceToSegmentClosest(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    if (distSq < minSq) {
      minSq = distSq;
      bestY = seg.ah + (seg.bh - seg.ah) * t;
      bestBridge = seg.isBridgeSpan;
    }
  }

  return {
    dist: Math.sqrt(minSq),
    roadY: bestY,
    isBridgeSpan: bestBridge,
  };
}

/**
 * Computes deterministic terrain height at world (x, z) in meters.
 */
export function getTerrainHeight(x: number, z: number): number {
  let height = getBaseLandscapeHeight(x, z);

  // Check if we are directly inside an open-water river bridge span (keep channel clear underneath!)
  let underBridgeSpan = false;
  for (const b of BRIDGE_SPECS) {
    const dx = Math.abs(x - b.x);
    const dz = Math.abs(z - b.z);
    if (dx < b.length * 0.48 && dz < b.width * 1.35) {
      underBridgeSpan = true;
      // Ensure natural riverbank never pokes above the bridge deck underside
      const underCap = b.deckY - 0.9;
      if (height > underCap) {
        const latFactor = Math.max(0, Math.min(1, (b.width * 1.35 - dz) / 3.0));
        height = THREE.MathUtils.lerp(height, underCap, latFactor);
      }
      break;
    }
  }

  // Smoothly blend terrain onto graded trail profile along every off-road corridor
  if (!underBridgeSpan) {
    const roadSample = sampleNearestGradedRoad(x, z);
    if (roadSample.dist < 16.5 && !roadSample.isBridgeSpan) {
      const roadHalfWidth = 5.4;
      const shoulderWidth = 11.1;
      let roadWeight = 0;
      if (roadSample.dist <= roadHalfWidth) {
        roadWeight = 1.0;
      } else {
        const t = (roadSample.dist - roadHalfWidth) / shoulderWidth;
        roadWeight = 1 - t * t * (3 - 2 * t);
      }

      // Subtle off-road surface micro-rut detail inside flat road bed (non-bridge)
      const rutRipple =
        roadSample.dist < 5.0
          ? fbm2D(x * 0.14, z * 0.14, 2) * 0.08
          : 0;
      height = THREE.MathUtils.lerp(height, roadSample.roadY + rutRipple, roadWeight);
    }
  }

  // Dedicated Bridge Abutment & Gradual Approach Embankment so ends align EXACTLY at b.deckY
  for (const b of BRIDGE_SPECS) {
    const dz = Math.abs(z - b.z);
    const dx = Math.abs(x - b.x);
    const endX = b.length * 0.5 - 0.8;
    if (dz < 9.5 && dx >= b.length * 0.45 && dx < b.length * 0.5 + 26) {
      const latT = Math.max(0, Math.min(1, (9.5 - dz) / 5.5));
      const latSmooth = latT * latT * (3 - 2 * latT);

      if (dx < endX) {
        // Taper steep abutment face cleanly from underCap up to deckY right under the bridge lip
        const abutT = Math.max(0, Math.min(1, (dx - b.length * 0.45) / (endX - b.length * 0.45)));
        const targetH = THREE.MathUtils.lerp(b.deckY - 0.9, b.deckY, abutT * abutT * (3 - 2 * abutT));
        height = THREE.MathUtils.lerp(height, targetH, latSmooth);
      } else if (dx <= endX + 9.0) {
        // Firm embankment flush with bridge abutment lip spanning past the 7.75m heightfield cell
        height = THREE.MathUtils.lerp(height, b.deckY, latSmooth);
      } else {
        const rampT = Math.max(0, Math.min(1, (dx - (endX + 9.0)) / 17.0));
        const blend = (1 - rampT * rampT * (3 - 2 * rampT)) * latSmooth;
        height = THREE.MathUtils.lerp(height, b.deckY, blend * 0.94);
      }
    }
  }

  // Keep Basecamp Staging Pad & Timber Village Yard cleanly level inside their pinned 23m zones
  const basecampDist = Math.hypot(x, z + 6);
  if (basecampDist < 22) {
    const t = Math.max(0, Math.min(1, (basecampDist - 14) / 8));
    const smooth = 1 - t * t * (3 - 2 * t);
    height = THREE.MathUtils.lerp(height, 2.6, smooth);
  }

  const villageDist = Math.hypot(x - 138, z + 112);
  if (villageDist < 22) {
    const t = Math.max(0, Math.min(1, (villageDist - 14) / 8));
    const smooth = 1 - t * t * (3 - 2 * t);
    height = THREE.MathUtils.lerp(height, 4.6, smooth);
  }

  return height;
}

/**
 * Returns water surface elevation if position (x, z) is within main river, plunge pool, or upper tarn lake.
 */
export function getWaterSurfaceLevelAt(x: number, z: number): number | null {
  const upperDist = Math.hypot(x - WATERFALL_SPEC.upperLakeX, z - WATERFALL_SPEC.upperLakeZ);
  if (upperDist < WATERFALL_SPEC.upperLakeRadius + 6) {
    return WATERFALL_SPEC.upperWaterY;
  }
  const poolDist = Math.hypot(x - WATERFALL_SPEC.poolX, z - WATERFALL_SPEC.poolZ);
  if (poolDist < WATERFALL_SPEC.poolRadius + 6) {
    return WATERFALL_SPEC.poolWaterY;
  }
  const riverDist = getRiverDistance(x, z);
  if (riverDist < 38 && z > -880 && z < 880) {
    return WATER_LEVEL;
  }
  return null;
}

export function getTerrainNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.9;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  out.set(hL - hR, 2 * eps, hD - hU).normalize();
  return out;
}

const _tmpNormal = new THREE.Vector3();

export function getTerrainSurfaceType(x: number, z: number): TerrainSurfaceType {
  if (Math.hypot(x, z + 6) < 14.5) return 'asphalt';
  if (Math.hypot(x - 138, z + 112) < 14) return 'gravel';

  const h = getTerrainHeight(x, z);
  const normal = getTerrainNormal(x, z, _tmpNormal);
  const slope = 1 - normal.y;
  const trailDist = getTrailDistance(x, z);
  const trail = getTrailFactor(x, z);
  const riverDist = getRiverDistance(x, z);
  const poolDist = Math.hypot(x - WATERFALL_SPEC.poolX, z - WATERFALL_SPEC.poolZ);
  const bogDist = Math.hypot(x - 545, z + 145);
  const biome = getWorldBiome(x, z, h);

  if (bogDist < 28) return 'mud';
  if (h < WATER_LEVEL + 0.55 && (riverDist < 28 || poolDist < 30)) return 'mud';
  if (h < WATER_LEVEL + 1.85 && (riverDist < 36 || poolDist < 34)) return 'sand';

  if (trail > 0.62) {
    if (h > 47.2 && slope < 0.34) return 'snow';
    if (biome === 'canyon') return slope > 0.26 ? 'rock' : 'sand';
    return slope > 0.25 ? 'rock' : 'dirt';
  }
  if (trailDist < 12 && slope < 0.28) return 'gravel';
  if (h > 48 && slope < 0.34) return 'snow';
  if (slope > 0.23 || h > 42) return 'rock';
  if (biome === 'canyon') return 'sand';
  if (trail > 0.15) return 'dirt';
  return 'grass';
}

export const SURFACE_FRICTION_PARAMS: Record<
  TerrainSurfaceType,
  { grip: number; sideGrip: number; drag: number; label: string }
> = {
  asphalt: { grip: 2.55, sideGrip: 1.85, drag: 0.02, label: 'Asphalt' },
  dirt: { grip: 2.15, sideGrip: 1.25, drag: 0.08, label: 'Packed Dirt' },
  gravel: { grip: 1.92, sideGrip: 1.12, drag: 0.11, label: 'Mountain Gravel' },
  rock: { grip: 2.38, sideGrip: 1.38, drag: 0.05, label: 'Mountain Rock' },
  grass: { grip: 1.82, sideGrip: 1.08, drag: 0.12, label: 'Alpine Grass' },
  mud: { grip: 1.15, sideGrip: 0.8, drag: 0.38, label: 'Deep Mud' },
  sand: { grip: 1.36, sideGrip: 0.92, drag: 0.28, label: 'Canyon Sand' },
  snow: { grip: 1.12, sideGrip: 0.8, drag: 0.2, label: 'Alpine Snow' },
};
