import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  BRIDGE_SPECS,
  TRAIL_ROUTES,
  Waypoint,
  getTerrainHeight,
  getTerrainSurfaceType,
  getWaterSurfaceLevelAt,
} from '../terrain/TerrainSampler';
import {
  StaticBoxColliderData,
  StaticRockColliderData,
  StaticTreeColliderData,
} from '../terrain/MountainTerrain';
import { ProceduralTextureSet } from '../utils/proceduralTextures';
import { LAND_CRUISER_70_CONFIG } from './configs/landCruiser70';
import { LAND_CRUISER_PRADO_CONFIG } from './configs/landCruiserPrado';
import { HILUX_CONFIG } from './configs/hilux';
import { VehicleConfig, VehicleCustomization } from './configs/types';
import { buildOffroadVehicleModel, VehicleVisualRig } from './OffroadVehicleModel';

interface SpatialObstacle {
  x: number;
  z: number;
  radius: number;
}

interface AIVehicleUnit {
  id: string;
  config: VehicleConfig;
  rig: VehicleVisualRig;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  waypoints: Waypoint[];
  isLoop: boolean;
  wpIndex: number;
  direction: 1 | -1;
  laneOffset: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speedMs: number;
  steerAngle: number;
  wheelRot: number;
  stuckTimer: number;
  recoverTimer: number;
  recoverDir: 1 | -1;
  lastCheckX: number;
  lastCheckZ: number;
  checkAccum: number;
  blinkPhase: number;
  braking: boolean;
  reversing: boolean;
  dirtLevel: number;
}

const CELL_SIZE = 28;

// Pre-allocated scratch math objects (zero per-frame heap allocations)
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _wheelPos = new THREE.Vector3();
const _wheelOffset = new THREE.Vector3();

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function sampleDriveSurfaceY(x: number, z: number): number {
  let y = getTerrainHeight(x, z);
  for (const b of BRIDGE_SPECS) {
    if (Math.abs(x - b.x) <= b.length * 0.5 && Math.abs(z - b.z) <= b.width * 0.52) {
      if (b.deckY > y) y = b.deckY;
    }
  }
  return y;
}

export class VehicleAIManager {
  private units: AIVehicleUnit[] = [];
  private obstacleGrid = new Map<string, SpatialObstacle[]>();
  private scene: THREE.Scene;
  private world: RAPIER.World;
  private nearbyScratch: SpatialObstacle[] = [];

  constructor(
    scene: THREE.Scene,
    world: RAPIER.World,
    textures: ProceduralTextureSet,
    rockColliders: StaticRockColliderData[],
    boxColliders: StaticBoxColliderData[],
    treeColliders: StaticTreeColliderData[],
    mobileOptimized = false,
  ) {
    this.scene = scene;
    this.world = world;

    this.buildSpatialGrid(rockColliders, boxColliders, treeColliders);
    this.spawnPatrolFleet(textures, mobileOptimized);
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private insertObstacle(obs: SpatialObstacle): void {
    const cx = Math.floor(obs.x / CELL_SIZE);
    const cz = Math.floor(obs.z / CELL_SIZE);
    const k = this.cellKey(cx, cz);
    let list = this.obstacleGrid.get(k);
    if (!list) {
      list = [];
      this.obstacleGrid.set(k, list);
    }
    list.push(obs);
  }

  private buildSpatialGrid(
    rocks: StaticRockColliderData[],
    boxes: StaticBoxColliderData[],
    trees: StaticTreeColliderData[],
  ): void {
    for (const t of trees) {
      this.insertObstacle({ x: t.x, z: t.z, radius: t.radius + 0.55 });
    }
    for (const r of rocks) {
      this.insertObstacle({ x: r.x, z: r.z, radius: r.radius + 0.55 });
    }
    for (const b of boxes) {
      // Skip wide flat bridge decks & overhead rock tunnel roofs so AI drives cleanly underneath/across!
      if ((b.hx > 8 && b.hy < 0.35) || b.isOverhead) continue;
      this.insertObstacle({
        x: b.x,
        z: b.z,
        radius: Math.min(4.5, Math.hypot(b.hx, b.hz) + 0.35),
      });
    }
  }

  private gatherNearbyObstacles(x: number, z: number): SpatialObstacle[] {
    this.nearbyScratch.length = 0;
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.obstacleGrid.get(this.cellKey(cx + dx, cz + dz));
        if (list) {
          for (let i = 0; i < list.length; i++) {
            this.nearbyScratch.push(list[i]);
          }
        }
      }
    }
    return this.nearbyScratch;
  }

  private spawnPatrolFleet(textures: ProceduralTextureSet, mobileOptimized: boolean): void {
    const fleetSpecs: {
      id: string;
      config: VehicleConfig;
      customization: VehicleCustomization;
      routeIdx: number;
      startWp: number;
      isLoop: boolean;
      laneOffset: number;
    }[] = [
      {
        id: 'ai-ranger-j70',
        config: LAND_CRUISER_70_CONFIG,
        customization: {
          ...LAND_CRUISER_70_CONFIG.defaultCustomization,
          paintColor: '#5c6649',
          paintName: 'Olive Expedition',
          auxLights: false,
        },
        routeIdx: 0,
        startWp: 3, // West side of South Timber Bridge, well clear of Basecamp
        isLoop: false,
        laneOffset: 1.05,
      },
      {
        id: 'ai-survey-prado',
        config: LAND_CRUISER_PRADO_CONFIG,
        customization: {
          ...LAND_CRUISER_PRADO_CONFIG.defaultCustomization,
          paintColor: '#e7eae6',
          paintName: 'Alpine White',
          auxLights: false,
        },
        routeIdx: 1,
        startWp: 2, // Highland Timber Village
        isLoop: true,
        laneOffset: -0.95,
      },
      {
        id: 'ai-timber-hilux',
        config: HILUX_CONFIG,
        customization: {
          ...HILUX_CONFIG.defaultCustomization,
          paintColor: '#8c4c36',
          paintName: 'Canyon Clay',
          auxLights: false,
        },
        routeIdx: 3,
        startWp: 1, // Eastern forest logging corridor
        isLoop: false,
        laneOffset: 0.9,
      },
    ];

    const count = mobileOptimized ? 2 : fleetSpecs.length;
    for (let i = 0; i < count; i++) {
      const spec = fleetSpecs[i];
      const route = TRAIL_ROUTES[spec.routeIdx];
      if (!route || route.waypoints.length < 2) continue;

      const wp0 = route.waypoints[spec.startWp];
      const wp1 = route.waypoints[Math.min(route.waypoints.length - 1, spec.startWp + 1)];
      const yaw = Math.atan2(wp1.x - wp0.x, wp1.z - wp0.z);
      const rig = buildOffroadVehicleModel(spec.config, spec.customization, textures, false, 'ai');

      this.scene.add(rig.chassisGroup);
      for (const wg of rig.wheelGroups) {
        this.scene.add(wg);
      }

      const groundY = sampleDriveSurfaceY(wp0.x, wp0.z);
      const rideY = groundY + spec.config.wheelRadius + spec.config.suspensionRestLength * 0.42;

      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(wp0.x, rideY, wp0.z);
      const body = this.world.createRigidBody(bodyDesc);
      const colliderDesc = RAPIER.ColliderDesc.cuboid(
        spec.config.dimensions.width * 0.46,
        0.58,
        spec.config.dimensions.length * 0.46,
      )
        .setTranslation(0, 0.34, 0)
        .setFriction(0.6)
        .setRestitution(0.08);
      const collider = this.world.createCollider(colliderDesc, body);

      const unit: AIVehicleUnit = {
        id: spec.id,
        config: spec.config,
        rig,
        body,
        collider,
        waypoints: route.waypoints,
        isLoop: spec.isLoop,
        wpIndex: spec.startWp + 1,
        direction: 1,
        laneOffset: spec.laneOffset,
        x: wp0.x,
        y: rideY,
        z: wp0.z,
        yaw,
        pitch: 0,
        roll: 0,
        speedMs: 5.5,
        steerAngle: 0,
        wheelRot: 0,
        stuckTimer: 0,
        recoverTimer: 0,
        recoverDir: 1,
        lastCheckX: wp0.x,
        lastCheckZ: wp0.z,
        checkAccum: 0,
        blinkPhase: i * 1.7,
        braking: false,
        reversing: false,
        dirtLevel: 0.12,
      };

      this.poseUnitOnTerrain(unit, 0.016);
      this.units.push(unit);
    }
  }

  private advanceWaypoint(unit: AIVehicleUnit): void {
    const len = unit.waypoints.length;
    if (unit.isLoop) {
      unit.wpIndex = (unit.wpIndex + 1) % len;
      return;
    }
    unit.wpIndex += unit.direction;
    if (unit.wpIndex >= len) {
      unit.direction = -1;
      unit.wpIndex = len - 2;
    } else if (unit.wpIndex < 0) {
      unit.direction = 1;
      unit.wpIndex = 1;
    }
  }

  private poseUnitOnTerrain(unit: AIVehicleUnit, dt: number): void {
    const hw = unit.config.trackWidth * 0.5;
    const fz = unit.config.wheels[0].connectionPoint.z;
    const rz = unit.config.wheels[2].connectionPoint.z;

    const sinY = Math.sin(unit.yaw);
    const cosY = Math.cos(unit.yaw);

    // Sample 4 wheel ground heights for authentic suspension pitch, roll & ride height
    const hFL = sampleDriveSurfaceY(unit.x + hw * cosY + fz * sinY, unit.z - hw * sinY + fz * cosY);
    const hFR = sampleDriveSurfaceY(unit.x - hw * cosY + fz * sinY, unit.z + hw * sinY + fz * cosY);
    const hRL = sampleDriveSurfaceY(unit.x + hw * cosY + rz * sinY, unit.z - hw * sinY + rz * cosY);
    const hRR = sampleDriveSurfaceY(unit.x - hw * cosY + rz * sinY, unit.z + hw * sinY + rz * cosY);

    const avgGround = (hFL + hFR + hRL + hRR) * 0.25;
    const frontAvg = (hFL + hFR) * 0.5;
    const rearAvg = (hRL + hRR) * 0.5;
    const leftAvg = (hFL + hRL) * 0.5;
    const rightAvg = (hFR + hRR) * 0.5;

    const targetPitch = Math.atan2(rearAvg - frontAvg, Math.max(1.2, fz - rz));
    const targetRoll = Math.atan2(leftAvg - rightAvg, Math.max(1.0, unit.config.trackWidth));
    const targetY = avgGround + unit.config.wheelRadius + unit.config.suspensionRestLength * 0.44;

    const dampFactor = Math.min(1, dt * 10);
    unit.y = THREE.MathUtils.lerp(unit.y, targetY, dampFactor);
    unit.pitch = THREE.MathUtils.lerp(unit.pitch, targetPitch, dampFactor);
    unit.roll = THREE.MathUtils.lerp(unit.roll, targetRoll, dampFactor);

    _euler.set(unit.pitch, unit.yaw, unit.roll, 'YXZ');
    _quat.setFromEuler(_euler);

    unit.rig.chassisGroup.position.set(unit.x, unit.y, unit.z);
    unit.rig.chassisGroup.quaternion.copy(_quat);

    unit.body.setNextKinematicTranslation({ x: unit.x, y: unit.y, z: unit.z });
    unit.body.setNextKinematicRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });

    const wheelHeights = [hFL, hFR, hRL, hRR];
    for (let i = 0; i < 4; i++) {
      const wCfg = unit.config.wheels[i];
      const steerGroup = unit.rig.wheelGroups[i];
      const spinGroup = unit.rig.wheelSpinMeshes[i];

      _wheelOffset.set(wCfg.connectionPoint.x, wCfg.connectionPoint.y - unit.config.suspensionRestLength * 0.44, wCfg.connectionPoint.z);
      _wheelPos.copy(_wheelOffset).applyQuaternion(_quat).add(unit.rig.chassisGroup.position);

      // Clamp wheel hub cleanly to sampled ground + wheelRadius so tires hug ruts naturally
      const minWheelY = wheelHeights[i] + unit.config.wheelRadius * 0.96;
      if (_wheelPos.y < minWheelY) _wheelPos.y = minWheelY;

      steerGroup.position.copy(_wheelPos);
      steerGroup.quaternion.copy(_quat);
      if (wCfg.isFront) steerGroup.rotateY(unit.steerAngle);
      spinGroup.rotation.x = unit.wheelRot;
    }

    // Brake, reverse & blinker lights
    unit.rig.taillightMaterial.emissiveIntensity = unit.braking ? 2.2 : 0.36;
    unit.rig.reverseLightMaterial.emissiveIntensity = unit.reversing ? 2.4 : 0.06;
    const blinkHigh = Math.sin(unit.blinkPhase * 10) > 0;
    unit.rig.leftIndicatorMaterial.emissiveIntensity = unit.steerAngle > 0.18 && blinkHigh ? 2.0 : 0.1;
    unit.rig.rightIndicatorMaterial.emissiveIntensity = unit.steerAngle < -0.18 && blinkHigh ? 2.0 : 0.1;
  }

  public update(dt: number, playerX: number, playerZ: number, rainWetness = 0): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    for (let idx = 0; idx < this.units.length; idx++) {
      const unit = this.units[idx];
      unit.blinkPhase += safeDt;

      // Waypoint target with subtle lateral trail variation so rigs track organically
      const targetWp = unit.waypoints[unit.wpIndex];
      const prevIdx = Math.max(0, Math.min(unit.waypoints.length - 1, unit.wpIndex - unit.direction));
      const prevWp = unit.waypoints[prevIdx];
      const segDx = targetWp.x - prevWp.x;
      const segDz = targetWp.z - prevWp.z;
      const segLen = Math.hypot(segDx, segDz) || 1;
      const perpX = -segDz / segLen;
      const perpZ = segDx / segLen;

      const laneSway = unit.laneOffset + Math.sin(unit.blinkPhase * 0.25) * 0.35;
      const goalX = targetWp.x + perpX * laneSway;
      const goalZ = targetWp.z + perpZ * laneSway;

      const distToGoal = Math.hypot(goalX - unit.x, goalZ - unit.z);
      if (distToGoal < 9.5) {
        this.advanceWaypoint(unit);
      }

      // Compute corner curvature braking from next trail turn angle
      const nextIdx = unit.isLoop
        ? (unit.wpIndex + 1) % unit.waypoints.length
        : Math.max(0, Math.min(unit.waypoints.length - 1, unit.wpIndex + unit.direction));
      const nextWp = unit.waypoints[nextIdx];
      const toCurrAngle = Math.atan2(targetWp.x - unit.x, targetWp.z - unit.z);
      const nextAngle = Math.atan2(nextWp.x - targetWp.x, nextWp.z - targetWp.z);
      const turnSeverity = Math.abs(wrapAngle(nextAngle - toCurrAngle));

      const fwdX = Math.sin(unit.yaw);
      const fwdZ = Math.cos(unit.yaw);
      const rightX = Math.cos(unit.yaw);
      const rightZ = -Math.sin(unit.yaw);

      // Surface & slope speed adaptation
      const surface = getTerrainSurfaceType(unit.x, unit.z);
      let targetSpeedMs =
        surface === 'mud'
          ? 5.2
          : surface === 'sand' || surface === 'snow'
            ? 6.6
            : surface === 'rock'
              ? 7.0
              : 10.2;

      if (turnSeverity > 0.45 && distToGoal < 26) {
        targetSpeedMs *= THREE.MathUtils.clamp(1.1 - turnSeverity * 0.45, 0.42, 0.9);
      }
      if (unit.pitch < -0.14) targetSpeedMs *= 0.72; // Downhill engine braking caution
      if (rainWetness > 0.4) targetSpeedMs *= 0.88;

      // Forward Spatial Avoidance (static obstacles + deep water + player + other AI rigs)
      let avoidBias = 0;
      let emergencyBrake = false;
      let slowFactor = 1.0;

      const obstacles = this.gatherNearbyObstacles(unit.x + fwdX * 6, unit.z + fwdZ * 6);
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        const dx = obs.x - unit.x;
        const dz = obs.z - unit.z;
        const fwdProj = dx * fwdX + dz * fwdZ;
        if (fwdProj < 0.5 || fwdProj > 18.5) continue;
        const latProj = dx * rightX + dz * rightZ;
        const clearance = obs.radius + unit.config.dimensions.width * 0.68;
        if (Math.abs(latProj) < clearance) {
          const urgency = 1 - fwdProj / 18.5;
          avoidBias += (latProj >= 0 ? -1 : 1) * (1.2 + urgency * 2.2);
          slowFactor = Math.min(slowFactor, 0.62);
          if (fwdProj < 4.5 && Math.abs(latProj) < obs.radius + 0.75) {
            emergencyBrake = true;
          }
        }
      }

      // Avoid deep non-ford water ahead
      const probeX = unit.x + fwdX * 8.5;
      const probeZ = unit.z + fwdZ * 8.5;
      const probeWaterY = getWaterSurfaceLevelAt(probeX, probeZ);
      if (probeWaterY !== null) {
        const probeBedY = sampleDriveSurfaceY(probeX, probeZ);
        const depthM = probeWaterY - probeBedY;
        if (depthM > 0.78) {
          // Steer toward shallower bank
          const leftDepth = (getWaterSurfaceLevelAt(unit.x + fwdX * 7 - rightX * 4, unit.z + fwdZ * 7 - rightZ * 4) ?? -999) -
            sampleDriveSurfaceY(unit.x + fwdX * 7 - rightX * 4, unit.z + fwdZ * 7 - rightZ * 4);
          const rightDepth = (getWaterSurfaceLevelAt(unit.x + fwdX * 7 + rightX * 4, unit.z + fwdZ * 7 + rightZ * 4) ?? -999) -
            sampleDriveSurfaceY(unit.x + fwdX * 7 + rightX * 4, unit.z + fwdZ * 7 + rightZ * 4);
          avoidBias += leftDepth < rightDepth ? -1.8 : 1.8;
          slowFactor = Math.min(slowFactor, 0.5);
        } else if (depthM > 0.1) {
          slowFactor = Math.min(slowFactor, 0.65); // Wade shallow river ford carefully
        }
      }

      // Yield / dodge player vehicle cleanly
      const pDx = playerX - unit.x;
      const pDz = playerZ - unit.z;
      const pFwd = pDx * fwdX + pDz * fwdZ;
      const pLat = pDx * rightX + pDz * rightZ;
      const pDist = Math.hypot(pDx, pDz);
      if (pDist < 16 && pFwd > -1) {
        if (Math.abs(pLat) < 3.6 && pFwd < 13) {
          avoidBias += (pLat >= 0 ? -1 : 1) * 2.2;
          slowFactor = Math.min(slowFactor, pFwd < 7.5 ? 0.0 : 0.45);
          if (pFwd < 7.2 && Math.abs(pLat) < 2.4) emergencyBrake = true;
        }
      }

      // Avoid other AI vehicles
      for (let j = 0; j < this.units.length; j++) {
        if (j === idx) continue;
        const other = this.units[j];
        const oDx = other.x - unit.x;
        const oDz = other.z - unit.z;
        const oFwd = oDx * fwdX + oDz * fwdZ;
        const oLat = oDx * rightX + oDz * rightZ;
        if (oFwd > 0 && oFwd < 14 && Math.abs(oLat) < 3.2) {
          avoidBias += (oLat >= 0 ? -1 : 1) * 1.8;
          slowFactor = Math.min(slowFactor, oFwd < 7 ? 0 : 0.5);
          if (oFwd < 6.5) emergencyBrake = true;
        }
      }

      // Stuck detection & automatic reverse-turn recovery
      unit.checkAccum += safeDt;
      if (unit.checkAccum >= 1.2) {
        const moved = Math.hypot(unit.x - unit.lastCheckX, unit.z - unit.lastCheckZ);
        unit.lastCheckX = unit.x;
        unit.lastCheckZ = unit.z;
        unit.checkAccum = 0;
        if (!emergencyBrake && unit.recoverTimer <= 0 && moved < 0.75 && targetSpeedMs > 2) {
          unit.stuckTimer += 1.2;
          if (unit.stuckTimer >= 2.4) {
            unit.recoverTimer = 1.45;
            unit.recoverDir = avoidBias >= 0 ? 1 : -1;
            unit.stuckTimer = 0;
          }
        } else {
          unit.stuckTimer = 0;
        }
      }

      if (unit.recoverTimer > 0) {
        unit.recoverTimer -= safeDt;
        unit.reversing = true;
        unit.braking = false;
        const desiredSteer = unit.recoverDir * 0.42;
        unit.steerAngle = THREE.MathUtils.damp(unit.steerAngle, desiredSteer, 6, safeDt);
        unit.speedMs = THREE.MathUtils.damp(unit.speedMs, -3.2, 4.5, safeDt);
      } else {
        unit.reversing = false;
        const finalTargetSpeed = emergencyBrake ? 0 : targetSpeedMs * slowFactor;
        unit.braking = emergencyBrake || finalTargetSpeed < unit.speedMs - 1.4;

        const desiredHeading = Math.atan2(goalX - unit.x, goalZ - unit.z) + THREE.MathUtils.clamp(avoidBias * 0.28, -0.75, 0.75);
        const headingErr = wrapAngle(desiredHeading - unit.yaw);
        const desiredSteer = THREE.MathUtils.clamp(headingErr * 0.9, -unit.config.maxSteerAngleRad, unit.config.maxSteerAngleRad);
        unit.steerAngle = THREE.MathUtils.damp(unit.steerAngle, desiredSteer, 5.5, safeDt);

        const accelLambda = unit.braking ? 6.5 : 2.2;
        unit.speedMs = THREE.MathUtils.damp(unit.speedMs, finalTargetSpeed, accelLambda, safeDt);
      }

      // Bicycle kinematic steering integration along terrain
      const turnRate = (unit.speedMs / Math.max(1.8, unit.config.wheelbase)) * Math.tan(unit.steerAngle);
      unit.yaw = wrapAngle(unit.yaw + turnRate * safeDt);
      unit.x += Math.sin(unit.yaw) * unit.speedMs * safeDt;
      unit.z += Math.cos(unit.yaw) * unit.speedMs * safeDt;
      unit.wheelRot += (unit.speedMs / Math.max(0.25, unit.config.wheelRadius)) * safeDt;

      const playerDistSq = (playerX - unit.x) * (playerX - unit.x) + (playerZ - unit.z) * (playerZ - unit.z);
      if (playerDistSq < 220 * 220) {
        if (surface === 'mud' || surface === 'sand') {
          unit.dirtLevel = Math.min(0.85, unit.dirtLevel + safeDt * 0.02);
        }
        unit.rig.updateSurfaceWear?.(unit.dirtLevel, rainWetness * 0.85);
        this.poseUnitOnTerrain(unit, safeDt);
      } else {
        const groundY = sampleDriveSurfaceY(unit.x, unit.z);
        unit.y = groundY + unit.config.wheelRadius + unit.config.suspensionRestLength * 0.44;
        _euler.set(0, unit.yaw, 0, 'YXZ');
        _quat.setFromEuler(_euler);
        unit.rig.chassisGroup.position.set(unit.x, unit.y, unit.z);
        unit.rig.chassisGroup.quaternion.copy(_quat);
        unit.body.setNextKinematicTranslation({ x: unit.x, y: unit.y, z: unit.z });
        unit.body.setNextKinematicRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      }
    }
  }

  public getUnitCount(): number {
    return this.units.length;
  }

  public getUnitSnapshots(): { id: string; x: number; y: number; z: number; speedMs: number }[] {
    return this.units.map((u) => ({
      id: u.id,
      x: u.x,
      y: u.y,
      z: u.z,
      speedMs: u.speedMs,
    }));
  }

  public dispose(): void {
    for (const unit of this.units) {
      this.scene.remove(unit.rig.chassisGroup);
      for (const wg of unit.rig.wheelGroups) {
        this.scene.remove(wg);
      }
      unit.rig.dispose();
      try {
        this.world.removeRigidBody(unit.body);
      } catch {
        // Ignore if Rapier world is already freed
      }
    }
    this.units.length = 0;
  }
}
