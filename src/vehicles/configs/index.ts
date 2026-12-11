import { VehicleConfig } from './types';
import { LAND_CRUISER_70_CONFIG } from './landCruiser70';
import { LAND_CRUISER_80_CONFIG } from './landCruiser80';
import { LAND_CRUISER_100_CONFIG } from './landCruiser100';
import { LAND_CRUISER_200_CONFIG } from './landCruiser200';
import { LAND_CRUISER_300_CONFIG } from './landCruiser300';
import { LAND_CRUISER_PRADO_CONFIG } from './landCruiserPrado';
import { HILUX_CONFIG } from './hilux';

export const ALL_VEHICLES: VehicleConfig[] = [
  LAND_CRUISER_70_CONFIG,
  LAND_CRUISER_80_CONFIG,
  LAND_CRUISER_100_CONFIG,
  LAND_CRUISER_200_CONFIG,
  LAND_CRUISER_300_CONFIG,
  LAND_CRUISER_PRADO_CONFIG,
  HILUX_CONFIG,
];

export function getVehicleById(id: string): VehicleConfig {
  return ALL_VEHICLES.find((v) => v.id === id) ?? LAND_CRUISER_70_CONFIG;
}
