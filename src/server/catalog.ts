export interface ServerVehicleEntry {
  id: string;
  name: string;
  shortName: string;
  priceCoins: number;
  defaultCustomization: {
    paintColor: string;
    paintName: string;
    wheelStyle: 'steel-beadlock' | 'alloy-6spoke' | 'forged-rally';
    tireType: 'all-terrain' | 'mud-terrain' | 'expedition-snow';
    suspensionLift: 'stock' | 'trail-2in' | 'expedition-4in';
    bumperOption: 'stock' | 'steel-bullbar' | 'expedition-winch';
    bullBar: boolean;
    roofRack: boolean;
    auxLights: boolean;
    snorkel: boolean;
    sideSteps: boolean;
    spareAccessory: 'standard' | 'covered' | 'jerrycan-carrier';
  };
}

export const SERVER_VEHICLE_CATALOG: ServerVehicleEntry[] = [
  {
    id: 'land-cruiser-70',
    name: 'Toyota Land Cruiser 70 Series',
    shortName: 'LC 70 Series',
    priceCoins: 0,
    defaultCustomization: {
      paintColor: '#d5ccb8',
      paintName: 'Sandy Taupe',
      wheelStyle: 'steel-beadlock',
      tireType: 'mud-terrain',
      suspensionLift: 'trail-2in',
      bumperOption: 'steel-bullbar',
      bullBar: true,
      roofRack: true,
      auxLights: true,
      snorkel: true,
      sideSteps: true,
      spareAccessory: 'jerrycan-carrier',
    },
  },
  {
    id: 'land-cruiser-80',
    name: 'Toyota Land Cruiser 80 Series',
    shortName: 'LC 80 Series',
    priceCoins: 2500,
    defaultCustomization: {
      paintColor: '#2e4c3b',
      paintName: 'Forest Pine',
      wheelStyle: 'alloy-6spoke',
      tireType: 'mud-terrain',
      suspensionLift: 'trail-2in',
      bumperOption: 'expedition-winch',
      bullBar: true,
      roofRack: true,
      auxLights: false,
      snorkel: true,
      sideSteps: true,
      spareAccessory: 'standard',
    },
  },
  {
    id: 'land-cruiser-100',
    name: 'Toyota Land Cruiser 100 Series',
    shortName: 'LC 100 Series',
    priceCoins: 4000,
    defaultCustomization: {
      paintColor: '#a9b2b5',
      paintName: 'Glacier Silver',
      wheelStyle: 'alloy-6spoke',
      tireType: 'all-terrain',
      suspensionLift: 'stock',
      bumperOption: 'stock',
      bullBar: false,
      roofRack: true,
      auxLights: false,
      snorkel: false,
      sideSteps: true,
      spareAccessory: 'standard',
    },
  },
  {
    id: 'land-cruiser-prado',
    name: 'Toyota Land Cruiser Prado',
    shortName: 'LC Prado',
    priceCoins: 5000,
    defaultCustomization: {
      paintColor: '#5c6649',
      paintName: 'Olive Expedition',
      wheelStyle: 'alloy-6spoke',
      tireType: 'all-terrain',
      suspensionLift: 'trail-2in',
      bumperOption: 'steel-bullbar',
      bullBar: false,
      roofRack: true,
      auxLights: true,
      snorkel: true,
      sideSteps: true,
      spareAccessory: 'covered',
    },
  },
  {
    id: 'hilux',
    name: 'Toyota Hilux',
    shortName: 'Hilux Double Cab',
    priceCoins: 6000,
    defaultCustomization: {
      paintColor: '#8c4c36',
      paintName: 'Canyon Clay',
      wheelStyle: 'forged-rally',
      tireType: 'mud-terrain',
      suspensionLift: 'trail-2in',
      bumperOption: 'expedition-winch',
      bullBar: true,
      roofRack: false,
      auxLights: true,
      snorkel: true,
      sideSteps: true,
      spareAccessory: 'standard',
    },
  },
  {
    id: 'land-cruiser-200',
    name: 'Toyota Land Cruiser 200 Series',
    shortName: 'LC 200 Series',
    priceCoins: 8000,
    defaultCustomization: {
      paintColor: '#343938',
      paintName: 'Charcoal Metallic',
      wheelStyle: 'alloy-6spoke',
      tireType: 'all-terrain',
      suspensionLift: 'stock',
      bumperOption: 'stock',
      bullBar: false,
      roofRack: false,
      auxLights: false,
      snorkel: false,
      sideSteps: true,
      spareAccessory: 'standard',
    },
  },
  {
    id: 'land-cruiser-300',
    name: 'Toyota Land Cruiser 300 Series',
    shortName: 'LC 300 Series',
    priceCoins: 12000,
    defaultCustomization: {
      paintColor: '#e7eae6',
      paintName: 'Alpine White',
      wheelStyle: 'forged-rally',
      tireType: 'all-terrain',
      suspensionLift: 'stock',
      bumperOption: 'stock',
      bullBar: false,
      roofRack: false,
      auxLights: true,
      snorkel: false,
      sideSteps: true,
      spareAccessory: 'standard',
    },
  },
];

export const SERVER_VEHICLE_MAP = new Map<string, ServerVehicleEntry>(
  SERVER_VEHICLE_CATALOG.map((v) => [v.id, v]),
);

export const VALID_MISSION_DIFFICULTY_CAPS: Record<string, { min: number; max: number }> = {
  Easy: { min: 100, max: 300 },
  Medium: { min: 300, max: 700 },
  Hard: { min: 700, max: 1400 },
  'Very Hard': { min: 1500, max: 2000 },
};

export const VALID_WHEEL_STYLES = new Set(['steel-beadlock', 'alloy-6spoke', 'forged-rally']);
export const VALID_TIRE_TYPES = new Set(['all-terrain', 'mud-terrain', 'expedition-snow']);
export const VALID_LIFTS = new Set(['stock', 'trail-2in', 'expedition-4in']);
export const VALID_BUMPERS = new Set(['stock', 'steel-bullbar', 'expedition-winch']);
export const VALID_SPARES = new Set(['standard', 'covered', 'jerrycan-carrier']);

export function sanitizeCustomization(
  raw: unknown,
  fallback: ServerVehicleEntry['defaultCustomization'],
): ServerVehicleEntry['defaultCustomization'] {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const input = raw as Record<string, unknown>;
  const paintColor =
    typeof input.paintColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.paintColor)
      ? input.paintColor
      : fallback.paintColor;
  const paintName =
    typeof input.paintName === 'string' && input.paintName.trim().length > 0 && input.paintName.length <= 40
      ? input.paintName.trim()
      : fallback.paintName;

  return {
    paintColor,
    paintName,
    wheelStyle: VALID_WHEEL_STYLES.has(String(input.wheelStyle))
      ? (input.wheelStyle as ServerVehicleEntry['defaultCustomization']['wheelStyle'])
      : fallback.wheelStyle,
    tireType: VALID_TIRE_TYPES.has(String(input.tireType))
      ? (input.tireType as ServerVehicleEntry['defaultCustomization']['tireType'])
      : fallback.tireType,
    suspensionLift: VALID_LIFTS.has(String(input.suspensionLift))
      ? (input.suspensionLift as ServerVehicleEntry['defaultCustomization']['suspensionLift'])
      : fallback.suspensionLift,
    bumperOption: VALID_BUMPERS.has(String(input.bumperOption))
      ? (input.bumperOption as ServerVehicleEntry['defaultCustomization']['bumperOption'])
      : fallback.bumperOption,
    bullBar: typeof input.bullBar === 'boolean' ? input.bullBar : fallback.bullBar,
    roofRack: typeof input.roofRack === 'boolean' ? input.roofRack : fallback.roofRack,
    auxLights: typeof input.auxLights === 'boolean' ? input.auxLights : fallback.auxLights,
    snorkel: typeof input.snorkel === 'boolean' ? input.snorkel : fallback.snorkel,
    sideSteps: typeof input.sideSteps === 'boolean' ? input.sideSteps : fallback.sideSteps,
    spareAccessory: VALID_SPARES.has(String(input.spareAccessory))
      ? (input.spareAccessory as ServerVehicleEntry['defaultCustomization']['spareAccessory'])
      : fallback.spareAccessory,
  };
}
