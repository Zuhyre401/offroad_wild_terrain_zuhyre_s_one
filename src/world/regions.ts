export interface WorldRegion {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  terrainType: string;
  difficulty: 'Moderate' | 'Challenging' | 'Extreme';
  weather: string;
  status: 'Available' | 'Coming Soon';
  playable: boolean;
  image: string;
  elevationRange: string;
}

export const WORLD_REGIONS: WorldRegion[] = [
  {
    id: 'highland',
    name: 'HIGHLAND',
    subtitle: '2.0 km Alpine Passes, Canyon, Waterfall & Woodland',
    description:
      'Expanded 2048m wilderness featuring granite mountain switchbacks, a cascading waterfall tarn, timber river bridges, red-rock canyon washes, highland village cabins, and deep forest mud bogs.',
    terrainType: 'Dirt · Granite · Mud Bog · Canyon Sand · Snow',
    difficulty: 'Challenging',
    weather: 'Clear Alpine · Mist · Alpine Rain',
    status: 'Available',
    playable: true,
    image: '/src/assets/images/world_highland_1796819875191.jpg',
    elevationRange: '2m – 115m ASL',
  },
  {
    id: 'green-valley',
    name: 'GREEN VALLEY',
    subtitle: 'Dense Fir Forests & River Crossings',
    description:
      'Timber logging roads, deep mud ruts, rustic wooden river bridges, and remote backcountry settlements.',
    terrainType: 'Deep Mud · Wet Loam · River Gravel',
    difficulty: 'Moderate',
    weather: 'Morning Mist · Light Rain',
    status: 'Coming Soon',
    playable: false,
    image: '/src/assets/images/world_green_valley_1796819875237.jpg',
    elevationRange: 'Planned Expansion',
  },
  {
    id: 'desert-frontier',
    name: 'DESERT FRONTIER',
    subtitle: 'Sand Dunes & Sandstone Canyons',
    description:
      'Sweeping wind-carved dunes, dry rocky riverbeds, and steep red-rock canyon shelves requiring low tire pressures.',
    terrainType: 'Soft Sand · Sandstone · Dry Wash',
    difficulty: 'Challenging',
    weather: 'Dry Heat · Crosswinds',
    status: 'Coming Soon',
    playable: false,
    image: '/src/assets/images/world_desert_frontier_1796819875266.jpg',
    elevationRange: 'Planned Expansion',
  },
  {
    id: 'snowline',
    name: 'SNOWLINE',
    subtitle: 'Glacial Passes & Frozen Lakes',
    description:
      'High-elevation snowfields, ice-crusted hairpins, frosted conifer ridges, and low-traction winter crossings.',
    terrainType: 'Packed Snow · Black Ice · Frozen Shale',
    difficulty: 'Extreme',
    weather: 'Sub-Zero Twilight · Snowfall',
    status: 'Coming Soon',
    playable: false,
    image: '/src/assets/images/world_snowline_1796819875585.jpg',
    elevationRange: 'Planned Expansion',
  },
  {
    id: 'wilderness',
    name: 'WILDERNESS',
    subtitle: 'Uncharted Backcountry Lakes & Trails',
    description:
      'Overgrown single-track routes winding past calm glacial lakes, fallen cedar logs, and abandoned ranger camps.',
    terrainType: 'Moss Rock · Forest Track · Bog',
    difficulty: 'Extreme',
    weather: 'Low Fog · Overcast',
    status: 'Coming Soon',
    playable: false,
    image: '/src/assets/images/world_wilderness_1796819876307.jpg',
    elevationRange: 'Planned Expansion',
  },
];
