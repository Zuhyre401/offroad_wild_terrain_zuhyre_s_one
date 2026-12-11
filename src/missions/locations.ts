import { getRiverCenterX, getTerrainHeight, getTerrainNormal } from '../terrain/TerrainSampler';
import { MissionDifficulty } from './types';

export interface HighlandLandmark {
  id: string;
  name: string;
  zone: string;
  x: number;
  z: number;
  terrainNote: string;
  difficulty: MissionDifficulty;
}

export const HIGHLAND_LANDMARKS: HighlandLandmark[] = [
  {
    id: 'basecamp-depot',
    name: 'Highland Basecamp Depot',
    zone: 'Staging Meadow',
    x: 0,
    z: -6,
    terrainNote: 'Asphalt staging pad, service sheds, and expedition dispatch hub',
    difficulty: 'Easy',
  },
  {
    id: 'timber-village',
    name: 'Highland Timber Village',
    zone: 'Eastern Valley Settlement',
    x: 138,
    z: -112,
    terrainNote: 'Mountain timber settlement with gravel yard, supply cabins, and bridge junction',
    difficulty: 'Easy',
  },
  {
    id: 'south-timber-bridge',
    name: 'South Valley Timber Bridge',
    zone: 'Main River Crossing',
    x: Math.round(getRiverCenterX(110)),
    z: 110,
    terrainNote: 'Heavy timber & steel bridge crossing the main rushing valley river',
    difficulty: 'Easy',
  },
  {
    id: 'central-arch-bridge',
    name: 'Central Stone-Arch Bridge',
    zone: 'Highland Gorge Crossing',
    x: Math.round(getRiverCenterX(-35)),
    z: -35,
    terrainNote: 'Granite triple-arch masonry bridge linking Basecamp valley to Timberline Ridge',
    difficulty: 'Easy',
  },
  {
    id: 'creek-shoals',
    name: 'West Creek Shallow Ford',
    zone: 'North-West Riverbank',
    x: Math.round(getRiverCenterX(-180)),
    z: -180,
    terrainNote: 'Rocky gravel river ford requiring low-speed 4WD crossing',
    difficulty: 'Easy',
  },
  {
    id: 'timberline-turnout',
    name: 'Timberline Expedition Camp',
    zone: 'West Ridge Switchbacks',
    x: -205,
    z: 145,
    terrainNote: 'Packed dirt camp linking the alpine pass to the arid western canyon',
    difficulty: 'Medium',
  },
  {
    id: 'cascade-waterfall-pool',
    name: 'Cascade Waterfall Overlook',
    zone: 'Tarn Gorge & Plunge Pool',
    x: 192,
    z: -265,
    terrainNote: 'Rocky spray overlook beneath the high alpine waterfall and tarn cliff',
    difficulty: 'Medium',
  },
  {
    id: 'mid-valley-ford',
    name: 'Mid-Valley River Ford',
    zone: 'Southern River Gorge',
    x: Math.round(getRiverCenterX(360)),
    z: 360,
    terrainNote: 'Wide gravel cobble water crossing with strong current drag and muddy banks',
    difficulty: 'Medium',
  },
  {
    id: 'south-gorge-bridge',
    name: 'South Gorge Suspension Bridge',
    zone: 'Southern Alpine Canyon',
    x: Math.round(getRiverCenterX(535)),
    z: 535,
    terrainNote: 'Steel suspension bridge spanning the southern canyon between Mid-Valley Ford and Alpine Snow Saddle',
    difficulty: 'Medium',
  },
  {
    id: 'canyon-sand-wash',
    name: 'Red Canyon Sand Wash',
    zone: 'Western Arid Badlands',
    x: -510,
    z: 185,
    terrainNote: 'Deep ochre sandbars and wind-scoured canyon washes that sap momentum',
    difficulty: 'Medium',
  },
  {
    id: 'north-steel-bridge',
    name: 'North Truss River Bridge',
    zone: 'Upper Timberline Gorge',
    x: Math.round(getRiverCenterX(-460)),
    z: -460,
    terrainNote: 'High northern timber-truss bridge linking the mountain loop to Pine Ridge',
    difficulty: 'Hard',
  },
  {
    id: 'red-mesa-overlook',
    name: 'Red Mesa Outcrop',
    zone: 'Far Western Escarpment',
    x: -685,
    z: -90,
    terrainNote: 'Steep sandstone ledges, dry boulders, and remote desert overlook camp',
    difficulty: 'Hard',
  },
  {
    id: 'logging-mud-bog',
    name: 'Deep Forest Mud Bog',
    zone: 'Eastern Dense Woodland',
    x: 545,
    z: -145,
    terrainNote: 'Saturated logging ruts and axle-deep mud requiring Diff Lock and 4L crawl',
    difficulty: 'Hard',
  },
  {
    id: 'pine-ridge-basin',
    name: 'Pine Ridge Saddle Basin',
    zone: 'North-West Alpine Bowl',
    x: -415,
    z: -445,
    terrainNote: 'Remote pine-rimmed mountain junction between northern gorge and canyon wash',
    difficulty: 'Hard',
  },
  {
    id: 'alpine-snow-saddle',
    name: 'Alpine Snow Saddle',
    zone: 'Sub-Summit Switchbacks',
    x: 525,
    z: 415,
    terrainNote: 'Icy high-altitude snow ledges and steep loose granite above the treeline',
    difficulty: 'Very Hard',
  },
  {
    id: 'summit-radio-beacon',
    name: 'Summit Lookout Beacon',
    zone: 'Highland Peak',
    x: 635,
    z: 185,
    terrainNote: 'Exposed rocky mountain peak beacon at maximum expedition elevation',
    difficulty: 'Very Hard',
  },
];

export function getLandmarkElevationAndSlope(landmark: HighlandLandmark): {
  altitudeM: number;
  slopeDeg: number;
} {
  const y = getTerrainHeight(landmark.x, landmark.z);
  const n = getTerrainNormal(landmark.x, landmark.z);
  const slopeDeg = Math.round((Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI);
  return { altitudeM: Math.round(y), slopeDeg };
}

export function getLandmarkById(id: string): HighlandLandmark | undefined {
  return HIGHLAND_LANDMARKS.find((l) => l.id === id);
}
