export type VehicleCategory = 'Utility 4x4' | 'Full-size SUV' | 'Luxury SUV' | 'Pickup truck';

export type VehicleCharacteristic =
  | 'Mountain climbing'
  | 'Mud driving'
  | 'Expedition'
  | 'All-terrain';

export type VehicleBodyStyle = 'j70' | 'j80' | 'j100' | 'j200' | 'j300' | 'prado' | 'hilux';

export type WheelStyleId = 'steel-beadlock' | 'alloy-6spoke' | 'forged-rally';
export type TireTypeId = 'all-terrain' | 'mud-terrain' | 'expedition-snow';
export type SuspensionLiftId = 'stock' | 'trail-2in' | 'expedition-4in';
export type BumperOptionId = 'stock' | 'steel-bullbar' | 'expedition-winch';
export type SpareAccessoryId = 'standard' | 'covered' | 'jerrycan-carrier';

export interface VehicleCustomization {
  paintColor: string;
  paintName: string;
  wheelStyle: WheelStyleId;
  tireType: TireTypeId;
  suspensionLift: SuspensionLiftId;
  bumperOption: BumperOptionId;
  bullBar: boolean;
  roofRack: boolean;
  auxLights: boolean;
  snorkel: boolean;
  sideSteps: boolean;
  spareAccessory: SpareAccessoryId;
}

export interface WheelMountConfig {
  name: string;
  isFront: boolean;
  isLeft: boolean;
  connectionPoint: { x: number; y: number; z: number };
}

export interface VerifiedVehicleSpecs {
  modelDesignation: string;
  productionEra: string;
  engineType: string;
  displacement: string;
  power: string;
  powerHpNumeric: number; // Used for sorting
  torque: string;
  torqueNmNumeric: number; // Used for sorting
  transmission: string;
  drivetrain: string;
  curbWeight: string;
  groundClearance: string;
  wheelbase: string;
  fuelCapacity: string;
  tireConfiguration: string;
  suspensionType: string;
  verificationNote: string;
}

export interface GameBalanceStats {
  climbing: number; // 0..100 (In-game balancing)
  traction: number;
  stability: number;
  offRoad: number;
  handling: number;
  durability: number;
}

export interface VehicleConfig {
  id: string;
  name: string;
  shortName: string;
  bodyStyle: VehicleBodyStyle;
  category: VehicleCategory;
  characteristics: VehicleCharacteristic[];
  description: string;
  priceCoins: number;
  specifications: VerifiedVehicleSpecs;
  gameStats: GameBalanceStats;
  defaultCustomization: VehicleCustomization;

  // Physics & Dimensions
  massKg: number;
  dimensions: {
    width: number;
    height: number;
    length: number;
  };
  wheelbase: number;
  trackWidth: number;
  groundClearance: number;
  wheelRadius: number;
  wheelWidth: number;
  suspensionRestLength: number;
  suspensionMaxTravel: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionForce: number;
  antiRollStiffness: number;
  peakTorqueNm: number;
  maxEngineForce: number;
  maxBrakeForce: number;
  handbrakeForce: number;
  maxSteerAngleRad: number;
  steerSpeed: number;
  topSpeedKmh: number;
  gearRatios: number[];
  reverseRatio: number;
  finalDrive: number;
  idleRpm: number;
  redlineRpm: number;
  baseTireGrip: number;
  paintColor: string;
  wheels: WheelMountConfig[];
  cockpitCameraOffset: { x: number; y: number; z: number };
}

export const PAINT_OPTIONS: { name: string; hex: string }[] = [
  { name: 'Sandy Taupe', hex: '#d5ccb8' },
  { name: 'Olive Expedition', hex: '#5c6649' },
  { name: 'Forest Pine', hex: '#2e4c3b' },
  { name: 'Charcoal Metallic', hex: '#343938' },
  { name: 'Alpine White', hex: '#e7eae6' },
  { name: 'Canyon Clay', hex: '#8c4c36' },
  { name: 'Glacier Silver', hex: '#a9b2b5' },
  { name: 'Obsidian Matte', hex: '#1c1f1e' },
];

export const WHEEL_STYLE_OPTIONS: { id: WheelStyleId; label: string; description: string }[] = [
  { id: 'steel-beadlock', label: 'Steel Beadlock 16"', description: 'Matte steel rim with bolted beadlock ring' },
  { id: 'alloy-6spoke', label: 'Trail 6-Spoke Alloy', description: 'Brushed gunmetal cast alloy wheel' },
  { id: 'forged-rally', label: 'Forged Expedition Gold', description: 'Heavy-duty bronze/gold rally wheel' },
];

export const TIRE_TYPE_OPTIONS: {
  id: TireTypeId;
  label: string;
  gripMult: number;
  radiusBonus: number;
  widthBonus: number;
  description: string;
}[] = [
  {
    id: 'all-terrain',
    label: 'All-Terrain A/T',
    gripMult: 1.0,
    radiusBonus: 0,
    widthBonus: 0,
    description: 'Balanced compound for dirt tracks, gravel, and rock.',
  },
  {
    id: 'mud-terrain',
    label: 'Mud-Terrain M/T 33"',
    gripMult: 1.15,
    radiusBonus: 0.035,
    widthBonus: 0.04,
    description: 'Aggressive deep-lug tread for mud, steep climbs, and loose rock.',
  },
  {
    id: 'expedition-snow',
    label: 'Alpine Winter Sipe',
    gripMult: 1.08,
    radiusBonus: 0.015,
    widthBonus: 0.02,
    description: 'High-sipe compound tuned for snow, wet rock, and cold trails.',
  },
];

export const SUSPENSION_LIFT_OPTIONS: {
  id: SuspensionLiftId;
  label: string;
  liftMeters: number;
  stiffnessMult: number;
  description: string;
}[] = [
  { id: 'stock', label: 'Factory Height', liftMeters: 0, stiffnessMult: 1.0, description: 'Standard factory spring geometry.' },
  { id: 'trail-2in', label: '+50mm Trail Lift', liftMeters: 0.05, stiffnessMult: 1.1, description: 'Moderate lift for improved breakover clearance.' },
  { id: 'expedition-4in', label: '+100mm Long-Travel', liftMeters: 0.1, stiffnessMult: 1.2, description: 'Heavy-duty coil/shock kit for boulder crawling.' },
];

export const BUMPER_OPTIONS: { id: BumperOptionId; label: string; description: string }[] = [
  { id: 'stock', label: 'Factory Bumper', description: 'Clean OEM bumper profile.' },
  { id: 'steel-bullbar', label: 'Steel Expedition Bar', description: 'Heavy-duty steel approach bumper with integrated winch.' },
  { id: 'expedition-winch', label: 'High-Clearance Winch Bar', description: 'Stubby steel approach bar with recovery shackles.' },
];

export const SPARE_ACCESSORY_OPTIONS: { id: SpareAccessoryId; label: string; description: string }[] = [
  { id: 'standard', label: 'Exposed Full-Size Spare', description: 'Rear door mounted matching spare tire.' },
  { id: 'covered', label: 'Armored Tire Cover', description: 'Hard expedition shell spare carrier.' },
  { id: 'jerrycan-carrier', label: 'Swing-Out Jerrycan Rack', description: 'Dual-fuel auxiliary carrier & recovery jack.' },
];
