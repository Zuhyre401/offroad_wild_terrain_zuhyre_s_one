import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  SUSPENSION_LIFT_OPTIONS,
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
} from './configs/types';
import { VehicleVisualRig } from './OffroadVehicleModel';
import {
  BRIDGE_SPECS,
  SURFACE_FRICTION_PARAMS,
  TerrainSurfaceType,
  WATERFALL_SPEC,
  getRiverCenterX,
  getRiverDistance,
  getTerrainHeight,
  getTerrainSurfaceType,
  getWaterSurfaceLevelAt,
  getWorldBiome,
} from '../terrain/TerrainSampler';

export type DriveMode = '2H' | '4H' | '4L';
export type GearSelectionMode = 'AUTO' | 'R' | '1' | '2' | '3';

export interface VehicleInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  reverse?: number;
}

export interface WinchTelemetry {
  modeActive: boolean;
  attached: boolean;
  action: 'hold' | 'reel' | 'payout';
  inRangeCount: number;
  selectedAnchorLabel: string | null;
  selectedAnchorKind: string | null;
  selectedAnchorDistM: number;
  selectedAnchorBlocked: boolean;
  cableLengthM: number;
  maxRangeM: number;
  tensionPct: number;
  statusText: string;
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  gearLabel: string;
  gearSelection: GearSelectionMode;
  driveMode: DriveMode;
  diffLock: boolean;
  headlightsOn: boolean;
  surface: string;
  locationLabel: string;
  altitudeM: number;
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  wheelSlip: number;
  inWater: boolean;
  waterDepthCm: number;
  waterWarning: boolean;
  fuelPct: number;
  engineTempC: number;
  bodyHealthPct: number;
  tireConditionPct: number;
  cargoIntegrityPct: number;
  overheated: boolean;
  distanceDrivenM: number;
  posX: number;
  posZ: number;
  wheelContacts: boolean[];
  suspensionCompression: number[];
  winch: WinchTelemetry;
}

export function createDefaultWinchTelemetry(): WinchTelemetry {
  return {
    modeActive: false,
    attached: false,
    action: 'hold',
    inRangeCount: 0,
    selectedAnchorLabel: null,
    selectedAnchorKind: null,
    selectedAnchorDistM: 0,
    selectedAnchorBlocked: false,
    cableLengthM: 0,
    maxRangeM: 34,
    tensionPct: 0,
    statusText: 'Winch standby',
  };
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _fwd = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _cornerPos = new THREE.Vector3();
const _hardPoint = { x: 0, y: 0, z: 0 };
const _contactPt = { x: 0, y: 0, z: 0 };

function computeLocationLabel(x: number, z: number, alt: number, waterDepthCm: number): string {
  if (Math.hypot(x, z + 6) < 40) return 'Highland Basecamp';
  if (Math.hypot(x - 138, z + 112) < 46) return 'Highland Timber Village';
  if (Math.hypot(x - getRiverCenterX(110), z - 110) < 38) return 'South Timber Bridge';
  if (Math.hypot(x - getRiverCenterX(-35), z + 35) < 38) return 'Central Stone-Arch Bridge';
  if (Math.hypot(x - getRiverCenterX(-460), z + 460) < 38) return 'North Truss Bridge';
  if (Math.hypot(x - getRiverCenterX(535), z - 535) < 38) return 'South Gorge Suspension Bridge';
  if (Math.hypot(x - 562, z - 342) < 28) return 'Highland Stone Arch Tunnel';
  if (Math.hypot(x - WATERFALL_SPEC.poolX, z - WATERFALL_SPEC.poolZ) < 45) return 'Cascade Waterfall Pool';
  if (Math.hypot(x - WATERFALL_SPEC.upperLakeX, z - WATERFALL_SPEC.upperLakeZ) < 55) return 'Upper Alpine Tarn';
  if (Math.hypot(x - 545, z + 145) < 52) return 'Deep Forest Mud Bog';
  if (Math.hypot(x - 635, z - 185) < 62) return 'Summit Lookout Beacon';
  if (waterDepthCm > 8 && Math.abs(z + 180) < 45) return 'West Creek River Ford';
  if (waterDepthCm > 8 && Math.abs(z - 360) < 45) return 'Mid-Valley River Ford';
  if (waterDepthCm > 8) return 'River Ford Crossing';

  const biome = getWorldBiome(x, z, alt);
  if (biome === 'summit' || alt > 46) return 'Alpine Snow Ridge';
  if (biome === 'canyon') return 'Red Canyon Wash';
  if (biome === 'forest') return 'Deep Pine Forest';
  if (biome === 'river') return 'River Valley Basin';
  return 'Highland Switchbacks';
}

export class VehicleController {
  public readonly config: VehicleConfig;
  public readonly customization: VehicleCustomization;
  public readonly rigidBody: RAPIER.RigidBody;
  public readonly rapierVehicle: RAPIER.DynamicRayCastVehicleController;
  public readonly visualRig: VehicleVisualRig;

  private effectiveWheelRadius: number;
  private effectiveRestLength: number;
  private tireGripMultiplier: number;

  private prevPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currPos = new THREE.Vector3();
  private currQuat = new THREE.Quaternion();
  private prevLinvel = new THREE.Vector3();
  private lastRecordedPos = new THREE.Vector3();

  private currentSteer = 0;
  private currentRpm = 800;
  private currentSpeedKmh = 0;
  private currentThrottleLoad = 0;
  private currentGear = 1;
  private gearSelection: GearSelectionMode = 'AUTO';
  private isReversing = false;
  private driveMode: DriveMode = '4H';
  private diffLock = false;
  private headlightsOn = true;
  private lastSuspensionLengths: number[];
  private maxImpactImpulse = 0;
  private pendingCollisionImpulse = 0;
  private gearChanged = false;

  private fuelPct = 98.4;
  private engineTempC = 86;
  private bodyHealthPct = 100;
  private tireConditionPct = 100;
  private cargoIntegrityPct = 100;
  private overheated = false;
  private distanceDrivenM = 0;
  private blinkClock = 0;
  private dirtLevel = 0.04;
  private surfaceWetness = 0;
  private mudTintHex = '#4a3726';

  public telemetry: VehicleTelemetry;

  constructor(
    world: RAPIER.World,
    config: VehicleConfig,
    customization: VehicleCustomization,
    visualRig: VehicleVisualRig,
    spawnX: number,
    spawnZ: number,
  ) {
    this.config = config;
    this.customization = customization;
    this.visualRig = visualRig;

    const tireOpt = TIRE_TYPE_OPTIONS.find((t) => t.id === customization.tireType) ?? TIRE_TYPE_OPTIONS[0];
    const liftOpt = SUSPENSION_LIFT_OPTIONS.find((l) => l.id === customization.suspensionLift) ?? SUSPENSION_LIFT_OPTIONS[0];

    this.effectiveWheelRadius = config.wheelRadius + tireOpt.radiusBonus;
    this.effectiveRestLength = config.suspensionRestLength + liftOpt.liftMeters;
    this.tireGripMultiplier = tireOpt.gripMult;
    this.lastSuspensionLengths = [
      this.effectiveRestLength,
      this.effectiveRestLength,
      this.effectiveRestLength,
      this.effectiveRestLength,
    ];

    const spawnY = getTerrainHeight(spawnX, spawnZ) + 1.25;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnX, spawnY, spawnZ)
      .setLinearDamping(0.08)
      .setAngularDamping(0.38)
      .setCcdEnabled(true)
      .setCanSleep(false);

    this.rigidBody = world.createRigidBody(bodyDesc);

    const hullCollider = RAPIER.ColliderDesc.cuboid(
      config.dimensions.width * 0.47,
      0.31,
      config.dimensions.length * 0.45,
    )
      .setTranslation(0, 0.04, 0)
      .setMass(config.massKg * 0.8)
      .setFriction(0.55)
      .setRestitution(0.06);
    world.createCollider(hullCollider, this.rigidBody);

    // Front & rear high-clearance off-road bumper / frame rail coverage (stops trees/boulders without digging into steep ramps)
    const bumperZ = config.dimensions.length * 0.45;
    const frontBumperCollider = RAPIER.ColliderDesc.cuboid(
      config.dimensions.width * 0.45,
      0.16,
      0.24,
    )
      .setTranslation(0, -0.02, bumperZ)
      .setMass(config.massKg * 0.04)
      .setFriction(0.45)
      .setRestitution(0.08);
    world.createCollider(frontBumperCollider, this.rigidBody);

    const rearBumperCollider = RAPIER.ColliderDesc.cuboid(
      config.dimensions.width * 0.45,
      0.16,
      0.22,
    )
      .setTranslation(0, -0.02, -bumperZ)
      .setMass(config.massKg * 0.04)
      .setFriction(0.45)
      .setRestitution(0.08);
    world.createCollider(rearBumperCollider, this.rigidBody);

    const cabinCollider = RAPIER.ColliderDesc.cuboid(
      config.dimensions.width * 0.41,
      0.29,
      config.dimensions.length * 0.29,
    )
      .setTranslation(0, 0.58, -0.58)
      .setMass(config.massKg * 0.12)
      .setFriction(0.5)
      .setRestitution(0.05);
    world.createCollider(cabinCollider, this.rigidBody);

    this.rapierVehicle = world.createVehicleController(this.rigidBody);
    this.rapierVehicle.indexUpAxis = 1;
    this.rapierVehicle.setIndexForwardAxis = 2;

    config.wheels.forEach((w, idx) => {
      this.rapierVehicle.addWheel(
        w.connectionPoint,
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        this.effectiveRestLength,
        this.effectiveWheelRadius,
      );
      this.rapierVehicle.setWheelSuspensionStiffness(idx, config.suspensionStiffness * liftOpt.stiffnessMult);
      this.rapierVehicle.setWheelSuspensionCompression(idx, config.suspensionCompression);
      this.rapierVehicle.setWheelSuspensionRelaxation(idx, config.suspensionRelaxation);
      this.rapierVehicle.setWheelMaxSuspensionTravel(idx, config.suspensionMaxTravel + liftOpt.liftMeters * 0.5);
      this.rapierVehicle.setWheelMaxSuspensionForce(idx, config.maxSuspensionForce);
      this.rapierVehicle.setWheelFrictionSlip(idx, config.baseTireGrip * this.tireGripMultiplier);
      this.rapierVehicle.setWheelSideFrictionStiffness(idx, 1.3);
    });

    this.currPos.set(spawnX, spawnY, spawnZ);
    this.prevPos.copy(this.currPos);
    this.currQuat.set(0, 0, 0, 1);
    this.prevQuat.copy(this.currQuat);
    this.lastRecordedPos.set(spawnX, spawnY, spawnZ);

    this.telemetry = {
      speedKmh: 0,
      rpm: config.idleRpm,
      gearLabel: '1',
      gearSelection: 'AUTO',
      driveMode: '4H',
      diffLock: false,
      headlightsOn: true,
      surface: 'Asphalt',
      locationLabel: 'Highland Basecamp',
      altitudeM: Math.round(spawnY),
      pitchDeg: 0,
      rollDeg: 0,
      headingDeg: 0,
      wheelSlip: 0,
      inWater: false,
      waterDepthCm: 0,
      waterWarning: false,
      fuelPct: 98,
      engineTempC: 86,
      bodyHealthPct: 100,
      tireConditionPct: 100,
      cargoIntegrityPct: 100,
      overheated: false,
      distanceDrivenM: 0,
      posX: spawnX,
      posZ: spawnZ,
      wheelContacts: [true, true, true, true],
      suspensionCompression: [0, 0, 0, 0],
      winch: createDefaultWinchTelemetry(),
    };

    this.applyHeadlightsVisual();
  }

  public setDriveMode(mode: DriveMode): DriveMode {
    if (this.driveMode !== mode) {
      this.driveMode = mode;
      this.gearChanged = true;
    }
    return this.driveMode;
  }

  public cycleDriveMode(): DriveMode {
    const order: DriveMode[] = ['2H', '4H', '4L'];
    const idx = order.indexOf(this.driveMode);
    const next = order[(idx + 1) % order.length];
    return this.setDriveMode(next);
  }

  public getDriveMode(): DriveMode {
    return this.driveMode;
  }

  public toggleDiffLock(): boolean {
    this.diffLock = !this.diffLock;
    this.gearChanged = true;
    return this.diffLock;
  }

  public toggleHeadlights(): boolean {
    this.headlightsOn = !this.headlightsOn;
    this.applyHeadlightsVisual();
    return this.headlightsOn;
  }

  public setGearSelection(mode: GearSelectionMode): GearSelectionMode {
    if (this.gearSelection !== mode) {
      this.gearSelection = mode;
      this.gearChanged = true;
    }
    return this.gearSelection;
  }

  public cycleGearSelection(): GearSelectionMode {
    const order: GearSelectionMode[] = ['AUTO', 'R', '1', '2', '3'];
    const idx = order.indexOf(this.gearSelection);
    return this.setGearSelection(order[(idx + 1) % order.length]);
  }

  public getGearSelection(): GearSelectionMode {
    return this.gearSelection;
  }

  public repairVehicle(): void {
    this.bodyHealthPct = 100;
    this.tireConditionPct = 100;
    this.engineTempC = 85;
    this.overheated = false;
    this.fuelPct = 100;
    this.dirtLevel = 0.02;
  }

  public resetCargoIntegrity(): void {
    this.cargoIntegrityPct = 100;
  }

  public resetDistanceCounter(): void {
    this.distanceDrivenM = 0;
  }

  private applyHeadlightsVisual(): void {
    for (const spot of this.visualRig.headlightSpots) {
      spot.visible = this.headlightsOn;
    }
    if (this.visualRig.auxSpot) {
      this.visualRig.auxSpot.visible = this.headlightsOn;
    }
    this.visualRig.headlightMaterial.emissiveIntensity = this.headlightsOn ? 1.8 : 0.08;
  }

  public resetVehicle(toBasecamp = false): void {
    const t = this.rigidBody.translation();
    const targetX = toBasecamp ? 0 : t.x;
    const targetZ = toBasecamp ? -6 : t.z;
    const safeY = getTerrainHeight(targetX, targetZ) + 1.4;

    let yaw = 0;
    if (!toBasecamp) {
      const q = this.rigidBody.rotation();
      _quat.set(q.x, q.y, q.z, q.w);
      _euler.setFromQuaternion(_quat, 'YXZ');
      yaw = _euler.y;
    }
    _quat.setFromEuler(_euler.set(0, yaw, 0, 'YXZ'));

    this.rigidBody.setTranslation({ x: targetX, y: safeY, z: targetZ }, true);
    this.rigidBody.setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w }, true);
    this.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.prevPos.set(targetX, safeY, targetZ);
    this.currPos.copy(this.prevPos);
    this.prevQuat.copy(_quat);
    this.currQuat.copy(_quat);
    this.prevLinvel.set(0, 0, 0);
    this.lastRecordedPos.set(targetX, safeY, targetZ);
    this.currentGear = 1;
    this.isReversing = false;
  }

  public consumeImpactImpulse(): number {
    const val = this.maxImpactImpulse;
    this.maxImpactImpulse = 0;
    return val;
  }

  public consumeCollisionImpulse(): number {
    const val = this.pendingCollisionImpulse;
    this.pendingCollisionImpulse = 0;
    return val;
  }

  public consumeGearChanged(): boolean {
    const changed = this.gearChanged;
    this.gearChanged = false;
    return changed;
  }

  public fixedUpdate(dt: number, input: VehicleInput, rainWetness = 0): void {
    const t = this.rigidBody.translation();
    const r = this.rigidBody.rotation();
    this.prevPos.set(t.x, t.y, t.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);

    const lv = this.rigidBody.linvel();
    const speedDelta = Math.hypot(lv.x - this.prevLinvel.x, lv.y - this.prevLinvel.y, lv.z - this.prevLinvel.z);
    this.prevLinvel.set(lv.x, lv.y, lv.z);

    // Significant collision detection from sudden velocity change
    if (speedDelta > 3.8) {
      const severity = Math.min(14, speedDelta - 2.9);
      this.pendingCollisionImpulse = Math.max(this.pendingCollisionImpulse, severity);
      this.bodyHealthPct = Math.max(15, this.bodyHealthPct - severity * 1.2);
      this.tireConditionPct = Math.max(25, this.tireConditionPct - severity * 0.48);
      this.cargoIntegrityPct = Math.max(0, this.cargoIntegrityPct - severity * 2.25);
    }

    // Real water submergence & ford physics (bridges keep vehicles dry above the river channel)
    const waterSurfaceY = getWaterSurfaceLevelAt(t.x, t.z);
    const onBridgeDeck = BRIDGE_SPECS.some(
      (b) =>
        Math.abs(t.x - b.x) < b.length * 0.52 &&
        Math.abs(t.z - b.z) < b.width * 0.58 &&
        t.y > b.deckY - 0.25,
    );
    const submergenceM =
      !onBridgeDeck && waterSurfaceY !== null
        ? THREE.MathUtils.clamp(waterSurfaceY - (t.y - 0.72), 0, 2.2)
        : 0;
    const inWater = submergenceM > 0.06;
    const waterDepthCm = Math.round(submergenceM * 100);
    const safeIntakeDepthM = this.customization.snorkel ? 1.25 : 0.78;
    const waterWarning = submergenceM > safeIntakeDepthM * 0.85;
    const waterPowerPenalty =
      submergenceM > safeIntakeDepthM
        ? 0.34
        : submergenceM > 0.35
          ? 0.78
          : 1.0;

    const speedMs = this.rapierVehicle.currentVehicleSpeed();
    const absSpeedMs = Math.abs(speedMs);
    const speedKmh = absSpeedMs * 3.6;
    this.currentSpeedKmh = speedKmh;

    const speedSteerFactor = THREE.MathUtils.clamp(1 - speedKmh / 74, 0.28, 1.0);
    const diffSteerPenalty = this.diffLock ? 0.84 : 1.0;
    const targetSteer = input.steer * this.config.maxSteerAngleRad * speedSteerFactor * diffSteerPenalty;
    this.currentSteer = THREE.MathUtils.damp(this.currentSteer, targetSteer, this.config.steerSpeed * 2.2, dt);

    let driveCommand = 0;
    let brakeCommand = 0;
    const revInput = input.reverse ?? 0;

    if (input.brake > 0.05) {
      brakeCommand = input.brake;
      if (this.gearSelection === 'AUTO' && speedMs <= 1.2 && revInput <= 0.05) {
        this.isReversing = true;
        driveCommand = -input.brake;
        brakeCommand = 0;
      }
    } else if (revInput > 0.05) {
      if (speedMs > 1.2 && !this.isReversing) {
        brakeCommand = revInput;
      } else {
        this.isReversing = true;
        driveCommand = -revInput;
      }
    } else if (input.throttle > 0.05) {
      if (this.gearSelection === 'R') {
        if (speedMs > 1.2 && !this.isReversing) {
          brakeCommand = input.throttle;
        } else {
          this.isReversing = true;
          driveCommand = -input.throttle;
        }
      } else if (speedMs < -1.2 && this.isReversing) {
        brakeCommand = input.throttle;
      } else {
        this.isReversing = false;
        driveCommand = input.throttle;
      }
    } else if (absSpeedMs < 0.8) {
      this.isReversing = this.gearSelection === 'R';
    }

    const prevGear = this.currentGear;
    const isLowRange = this.driveMode === '4L';
    const manualGearMax =
      this.gearSelection === '1'
        ? 1
        : this.gearSelection === '2'
          ? 2
          : this.gearSelection === '3'
            ? 3
            : this.config.gearRatios.length;
    const maxGearAllowed = Math.min(
      manualGearMax,
      isLowRange ? Math.min(4, this.config.gearRatios.length) : this.config.gearRatios.length,
    );

    if (this.isReversing || this.gearSelection === 'R') {
      this.currentGear = -1;
    } else {
      if (this.currentGear <= 0) this.currentGear = 1;
      if (this.currentGear > maxGearAllowed) this.currentGear = maxGearAllowed;
      const wheelCirc = 2 * Math.PI * this.effectiveWheelRadius;
      const wheelRpm = (absSpeedMs / wheelCirc) * 60;
      const gearRatio = this.config.gearRatios[Math.min(this.currentGear - 1, this.config.gearRatios.length - 1)];
      const lowRatioScale = isLowRange ? 1.55 : 1.0;
      const computedRpm = wheelRpm * gearRatio * this.config.finalDrive * lowRatioScale;

      if (computedRpm > this.config.redlineRpm * 0.85 && this.currentGear < maxGearAllowed) {
        this.currentGear++;
      } else if (computedRpm < this.config.idleRpm + 850 && this.currentGear > 1) {
        this.currentGear--;
      }
    }

    if (prevGear !== this.currentGear) {
      this.gearChanged = true;
    }

    const activeRatio =
      this.currentGear === -1
        ? this.config.reverseRatio
        : this.config.gearRatios[Math.max(0, this.currentGear - 1)];

    const wheelRpm = (absSpeedMs / (2 * Math.PI * this.effectiveWheelRadius)) * 60;
    const targetRpm = THREE.MathUtils.clamp(
      Math.max(
        this.config.idleRpm + Math.abs(driveCommand) * (isLowRange ? 1400 : 1150),
        wheelRpm * activeRatio * this.config.finalDrive * (isLowRange ? 1.55 : 1.0),
      ),
      this.config.idleRpm,
      this.config.redlineRpm,
    );
    this.currentRpm = THREE.MathUtils.damp(this.currentRpm, targetRpm, 7.5, dt);

    this.currentThrottleLoad = Math.abs(driveCommand);

    const rpmNorm = THREE.MathUtils.clamp(
      (this.currentRpm - this.config.idleRpm) / Math.max(1000, this.config.redlineRpm - this.config.idleRpm),
      0,
      1,
    );
    const isDieselTorque =
      this.config.bodyStyle === 'j70' ||
      this.config.bodyStyle === 'j80' ||
      this.config.bodyStyle === 'prado' ||
      this.config.bodyStyle === 'hilux' ||
      this.config.bodyStyle === 'j200';
    // Diesel turbo engines deliver 90-100% peak torque early (0.18-0.62 RPM); petrol/twin-turbo builds smoothly toward midrange
    const torqueBandFactor = isDieselTorque
      ? 0.78 + 0.24 * Math.sin(Math.pow(rpmNorm, 0.72) * Math.PI * 0.88)
      : 0.68 + 0.34 * Math.sin(Math.pow(rpmNorm, 0.95) * Math.PI * 0.9);
    const lowRangeTorqueMult = isLowRange ? 2.48 : 1.0;
    const overheatPowerLimit = this.overheated ? 0.65 : 1.0;

    const maxAllowedSpeed = isLowRange ? 46 : this.diffLock ? 66 : this.config.topSpeedKmh;
    const speedLimiter = speedKmh > maxAllowedSpeed ? 0 : 1;

    // Blend mechanical drivetrain wheel torque (peakTorqueNm * gearRatio * finalDrive / wheelRadius) with calibrated Rapier maxEngineForce
    const wheelTorqueForce =
      (this.config.peakTorqueNm * torqueBandFactor * activeRatio * this.config.finalDrive * 0.42) /
      Math.max(0.32, this.effectiveWheelRadius);
    const baseForce = THREE.MathUtils.lerp(this.config.maxEngineForce * (activeRatio / 2.1), wheelTorqueForce, 0.4);

    // Subtle hill-start torque boost when launching forward against gravity on a steep incline
    const hillAntiRollback =
      !input.handbrake &&
      brakeCommand < 0.05 &&
      ((driveCommand > 0.08 && speedMs < -0.12) || (driveCommand < -0.08 && speedMs > 0.12));

    const totalEngineForce =
      driveCommand *
      (baseForce / 4) *
      lowRangeTorqueMult *
      (hillAntiRollback ? 1.18 : 1.0) *
      overheatPowerLimit *
      waterPowerPenalty *
      speedLimiter;

    // Count grounded wheels BEFORE torque allocation so locked diffs transfer force from unloaded/airborne wheels
    let groundedCount = 0;
    for (let i = 0; i < 4; i++) {
      if (this.rapierVehicle.wheelIsInContact(i)) groundedCount++;
    }
    const diffTorqueTransfer = this.diffLock
      ? Math.min(2.0, 4 / Math.max(1, groundedCount))
      : groundedCount < 3
        ? 0.86
        : 1.0;

    let dominantSurface: TerrainSurfaceType = onBridgeDeck ? 'dirt' : 'dirt';
    let totalSlip = 0;
    let mudOrSandWheels = 0;
    const wheelContacts: boolean[] = [false, false, false, false];
    const suspCompression: number[] = [0, 0, 0, 0];

    const tireWearGripFactor = 0.74 + 0.26 * (this.tireConditionPct / 100);

    _quat.set(r.x, r.y, r.z, r.w);
    _fwd.set(0, 0, 1).applyQuaternion(_quat);
    _upVec.set(0, 1, 0).applyQuaternion(_quat);

    for (let i = 0; i < 4; i++) {
      const wCfg = this.config.wheels[i];
      const inContact = this.rapierVehicle.wheelIsInContact(i);
      wheelContacts[i] = inContact;

      this.rapierVehicle.setWheelSteering(i, wCfg.isFront ? this.currentSteer : 0);

      let surfaceType: TerrainSurfaceType = 'dirt';
      if (inContact && !onBridgeDeck) {
        const cp = this.rapierVehicle.wheelContactPoint(i, _contactPt);
        if (cp) {
          surfaceType = getTerrainSurfaceType(cp.x, cp.z);
          if (i === 0) dominantSurface = surfaceType;
        }
      }
      if (inContact && (surfaceType === 'mud' || surfaceType === 'sand' || surfaceType === 'snow')) {
        mudOrSandWheels++;
      }

      const surf = SURFACE_FRICTION_PARAMS[surfaceType];
      // Rain wetness lowers grip noticeably on mud, dirt, grass & rock
      const rainGripLoss =
        rainWetness *
        (surfaceType === 'mud' || surfaceType === 'grass'
          ? 0.28
          : surfaceType === 'dirt' || surfaceType === 'snow'
            ? 0.22
            : surfaceType === 'rock' || surfaceType === 'gravel'
              ? 0.16
              : 0.08);
      const wetGripMult = Math.max(0.65, 1 - rainGripLoss);

      const diffGripBoost = this.diffLock ? 1.38 : isLowRange ? 1.16 : 1.0;
      const handbrakeSlip = input.handbrake && !wCfg.isFront ? 0.52 : 1.0;
      const tireSurfaceBonus =
        customizationCheck(this.customization.tireType, surfaceType) *
        this.tireGripMultiplier *
        tireWearGripFactor *
        wetGripMult;

      this.rapierVehicle.setWheelFrictionSlip(i, surf.grip * tireSurfaceBonus * diffGripBoost * handbrakeSlip);
      this.rapierVehicle.setWheelSideFrictionStiffness(
        i,
        surf.sideGrip * wetGripMult * (input.handbrake && !wCfg.isFront ? 0.5 : 1.0),
      );

      // 2H drives only rear wheels; 4H & 4L drive all 4 wheels; Diff Lock redistributes torque cleanly
      let wheelForce = 0;
      if (this.driveMode === '2H') {
        wheelForce = wCfg.isFront ? 0 : totalEngineForce * 1.14 * (this.diffLock ? 1.25 : 1.0);
      } else {
        wheelForce = totalEngineForce * diffTorqueTransfer;
      }

      const mudPenalty =
        surfaceType === 'mud' || surfaceType === 'sand' || surfaceType === 'snow'
          ? this.diffLock
            ? 0.99
            : isLowRange
              ? 0.92
              : 0.78
          : 1.0;

      this.rapierVehicle.setWheelEngineForce(i, wheelForce * mudPenalty);

      let wheelBrakeVal = brakeCommand * this.config.maxBrakeForce;
      if (input.handbrake && !wCfg.isFront) {
        wheelBrakeVal = Math.max(wheelBrakeVal, this.config.handbrakeForce);
      }
      if (hillAntiRollback) {
        wheelBrakeVal = Math.max(wheelBrakeVal, this.config.maxBrakeForce * 0.72);
      }
      // Realistic engine braking in 4L / low gears + surface rolling resistance
      if (Math.abs(driveCommand) < 0.05 && brakeCommand < 0.05) {
        const engineBrake =
          isLowRange && speedKmh > 4
            ? Math.min(440, 140 + (speedKmh - 4) * 26)
            : this.gearSelection === '1' && speedKmh > 9
              ? Math.min(240, 80 + (speedKmh - 9) * 16)
              : speedKmh > 10
                ? 16
                : 0;
        wheelBrakeVal += (surf.drag + rainWetness * 0.08) * 22 + engineBrake;
      }
      this.rapierVehicle.setWheelBrake(i, wheelBrakeVal);

      const suspLen = this.rapierVehicle.wheelSuspensionLength(i) ?? this.effectiveRestLength;
      const compression = THREE.MathUtils.clamp(1 - suspLen / this.effectiveRestLength, 0, 1);
      suspCompression[i] = compression;

      // Progressive hydraulic bump-stop protection when suspension compresses past 78%
      if (inContact && compression > 0.78) {
        const bumpRatio = (compression - 0.78) / 0.22;
        const bumpImpulse = this.config.massKg * (2.6 + bumpRatio * 5.2) * bumpRatio * dt;
        _cornerPos.set(wCfg.connectionPoint.x, wCfg.connectionPoint.y, wCfg.connectionPoint.z).applyQuaternion(_quat).add(this.prevPos);
        this.rigidBody.applyImpulseAtPoint(
          { x: _upVec.x * bumpImpulse, y: _upVec.y * bumpImpulse, z: _upVec.z * bumpImpulse },
          { x: _cornerPos.x, y: _cornerPos.y, z: _cornerPos.z },
          true,
        );
      }

      const suspVel = Math.abs(this.lastSuspensionLengths[i] - suspLen) / dt;
      if (inContact && suspVel > 1.8) {
        this.maxImpactImpulse = Math.max(this.maxImpactImpulse, suspVel);
      }
      if (inContact && suspVel > 5.8) {
        const hardHit = Math.min(8, suspVel - 5.2);
        this.bodyHealthPct = Math.max(15, this.bodyHealthPct - hardHit * 0.45);
        this.tireConditionPct = Math.max(25, this.tireConditionPct - hardHit * 0.35);
        this.cargoIntegrityPct = Math.max(0, this.cargoIntegrityPct - hardHit * 1.3);
      }
      this.lastSuspensionLengths[i] = suspLen;

      const sideImp = Math.abs(this.rapierVehicle.wheelSideImpulse(i) ?? 0);
      if (inContact) {
        totalSlip += THREE.MathUtils.clamp(
          sideImp / 900 + (Math.abs(driveCommand) > 0.7 && speedKmh < 8 ? 0.6 : 0),
          0,
          1,
        );
      }
    }

    // Mud / loose sand sink viscous drag when multiple tires plow through soft terrain
    if (mudOrSandWheels > 0 && absSpeedMs > 0.6) {
      const mudDragRate = (mudOrSandWheels / 4) * (dominantSurface === 'mud' ? 0.85 : 0.48);
      const m = this.config.massKg;
      this.rigidBody.applyImpulse(
        {
          x: -lv.x * m * Math.min(0.28, mudDragRate * dt),
          y: 0,
          z: -lv.z * m * Math.min(0.28, mudDragRate * dt),
        },
        true,
      );
    }

    const frontRollDiff = suspCompression[0] - suspCompression[1];
    const rearRollDiff = suspCompression[2] - suspCompression[3];
    const antiRollTorque = (frontRollDiff + rearRollDiff) * this.config.antiRollStiffness * dt;
    if (wheelContacts[0] || wheelContacts[1] || wheelContacts[2] || wheelContacts[3]) {
      this.rigidBody.applyTorqueImpulse(
        {
          x: _fwd.x * antiRollTorque,
          y: _fwd.y * antiRollTorque,
          z: _fwd.z * antiRollTorque,
        },
        true,
      );
    }

    // Hydrodynamic water resistance, river current push, physical buoyancy & deep intake damage without snorkel
    if (inWater) {
      const m = this.config.massKg;
      const depthNorm = THREE.MathUtils.clamp(submergenceM / 1.4, 0, 1);
      const dragRate = 0.72 + submergenceM * 2.1;
      const dragImpulseX = -lv.x * m * Math.min(0.65, dragRate * dt);
      const dragImpulseZ = -lv.z * m * Math.min(0.65, dragRate * dt);

      const waveBob = Math.sin(this.blinkClock * 3.1 + t.x * 0.25 + t.z * 0.2) * 0.08 * depthNorm;
      const upwardBuoyancy = m * 9.81 * THREE.MathUtils.clamp(depthNorm * 0.58 + waveBob, 0, 0.68) * dt;
      const verticalDamp = -lv.y * m * Math.min(0.55, (1.4 + depthNorm * 2.4) * dt);

      const inMainRiver = getRiverDistance(t.x, t.z) < 34;
      const currentPushZ =
        inMainRiver && submergenceM > 0.16 ? m * Math.min(1.6, submergenceM * 1.35) * dt : 0;

      this.rigidBody.applyImpulse(
        {
          x: dragImpulseX,
          y: upwardBuoyancy + verticalDamp,
          z: dragImpulseZ + currentPushZ,
        },
        true,
      );

      if (submergenceM > safeIntakeDepthM) {
        const overDepth = submergenceM - safeIntakeDepthM;
        this.bodyHealthPct = Math.max(15, this.bodyHealthPct - (1.8 + overDepth * 4.5) * dt);
      }
    }

    // Dynamic body dirt/mud accumulation & river/rain washing
    if (inWater && absSpeedMs > 0.4) {
      this.dirtLevel = Math.max(0.02, this.dirtLevel - dt * 0.14);
    } else if (absSpeedMs > 0.6 && !onBridgeDeck) {
      const dirtRate =
        dominantSurface === 'mud'
          ? 0.045
          : dominantSurface === 'sand' || dominantSurface === 'dirt'
            ? 0.018
            : dominantSurface === 'gravel'
              ? 0.012
              : 0.002;
      this.dirtLevel = Math.min(0.95, this.dirtLevel + dt * (dirtRate + (totalSlip / 4) * 0.03));
      if (dominantSurface === 'sand') this.mudTintHex = '#9a714a';
      else if (dominantSurface === 'snow') this.mudTintHex = '#cfd9df';
      else if (dominantSurface === 'mud') this.mudTintHex = '#3a2a1c';
      else this.mudTintHex = '#594533';
    }
    const targetWet = inWater ? 0.95 : rainWetness * 0.85;
    this.surfaceWetness = THREE.MathUtils.damp(this.surfaceWetness, targetWet, inWater ? 3.5 : 0.45, dt);

    // Engine thermal, overheat, and fuel simulation (rain/water helps cool radiator slightly)
    const load = Math.abs(driveCommand) * 0.7 + (isLowRange ? 0.25 : 0) + (this.diffLock ? 0.15 : 0);
    this.fuelPct = Math.max(8, this.fuelPct - (0.002 + load * 0.008) * dt);
    const highSlipHeat = totalSlip > 1.6 && speedKmh < 10 ? 11 : 0;
    const coolingOffset = inWater ? -5 : -rainWetness * 3;
    const targetTemp = 84 + load * 16 + highSlipHeat + (speedKmh < 12 ? 3 : 0) + coolingOffset;
    this.engineTempC = THREE.MathUtils.damp(this.engineTempC, targetTemp, 0.28, dt);
    if (this.engineTempC >= 108) this.overheated = true;
    else if (this.engineTempC < 96) this.overheated = false;

    this.rapierVehicle.updateVehicle(dt);

    // Braking, reverse & turn-signal visual lamps
    const brakingNow = brakeCommand > 0.1 || input.handbrake;
    this.visualRig.taillightMaterial.emissiveIntensity = brakingNow ? 2.4 : 0.35;
    this.visualRig.reverseLightMaterial.emissiveIntensity = this.currentGear === -1 ? 2.6 : 0.06;

    this.blinkClock += dt;
    const blinkHigh = Math.sin(this.blinkClock * 11) > 0;
    this.visualRig.leftIndicatorMaterial.emissiveIntensity = input.steer > 0.25 && blinkHigh ? 2.2 : 0.08;
    this.visualRig.rightIndicatorMaterial.emissiveIntensity = input.steer < -0.25 && blinkHigh ? 2.2 : 0.08;

    // Transfer lever animation in cockpit
    this.visualRig.transferLeverMesh.rotation.x =
      this.driveMode === '2H' ? -0.18 : this.driveMode === '4H' ? 0.04 : 0.28;

    const tAfter = this.rigidBody.translation();
    const rAfter = this.rigidBody.rotation();
    this.currPos.set(tAfter.x, tAfter.y, tAfter.z);
    this.currQuat.set(rAfter.x, rAfter.y, rAfter.z, rAfter.w);

    const stepDist = Math.hypot(tAfter.x - this.lastRecordedPos.x, tAfter.z - this.lastRecordedPos.z);
    if (stepDist < 15) {
      this.distanceDrivenM += stepDist;
    }
    this.lastRecordedPos.set(tAfter.x, tAfter.y, tAfter.z);

    _euler.setFromQuaternion(this.currQuat, 'YXZ');
    const pitchDeg = Math.round(THREE.MathUtils.radToDeg(-_euler.x));
    const rollDeg = Math.round(THREE.MathUtils.radToDeg(_euler.z));
    const headingRad = Math.atan2(-_fwd.x, _fwd.z);
    const headingDeg = (Math.round(THREE.MathUtils.radToDeg(headingRad)) + 360) % 360;

    this.telemetry = {
      speedKmh: Math.round(speedKmh),
      rpm: Math.round(this.currentRpm),
      gearLabel: this.currentGear === -1 ? 'R' : String(this.currentGear),
      gearSelection: this.gearSelection,
      driveMode: this.driveMode,
      diffLock: this.diffLock,
      headlightsOn: this.headlightsOn,
      surface: onBridgeDeck ? 'Timber Bridge' : SURFACE_FRICTION_PARAMS[dominantSurface].label,
      locationLabel: computeLocationLabel(tAfter.x, tAfter.z, tAfter.y, waterDepthCm),
      altitudeM: Math.round(tAfter.y),
      pitchDeg,
      rollDeg,
      headingDeg,
      wheelSlip: Math.min(1, totalSlip / 4),
      inWater,
      waterDepthCm,
      waterWarning,
      fuelPct: Math.round(this.fuelPct),
      engineTempC: Math.round(this.engineTempC),
      bodyHealthPct: Math.round(this.bodyHealthPct),
      tireConditionPct: Math.round(this.tireConditionPct),
      cargoIntegrityPct: Math.round(this.cargoIntegrityPct),
      overheated: this.overheated,
      distanceDrivenM: Math.round(this.distanceDrivenM),
      posX: tAfter.x,
      posZ: tAfter.z,
      wheelContacts,
      suspensionCompression: suspCompression,
      winch: this.telemetry?.winch ?? createDefaultWinchTelemetry(),
    };
  }

  public syncVisuals(alpha: number): void {
    _pos.lerpVectors(this.prevPos, this.currPos, alpha);
    _quat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    this.visualRig.chassisGroup.position.copy(_pos);
    this.visualRig.chassisGroup.quaternion.copy(_quat);
    this.visualRig.steeringWheelMesh.rotation.z = this.currentSteer * 2.4;

    // Live 3D cockpit tachometer & speedometer needle sweeps (-2.2 rad left -> +2.2 rad right)
    const rpmNorm = THREE.MathUtils.clamp((this.currentRpm - 700) / Math.max(1000, this.config.redlineRpm - 500), 0, 1);
    const speedNorm = THREE.MathUtils.clamp(this.currentSpeedKmh / 120, 0, 1);
    this.visualRig.rpmNeedlePivot.rotation.z = -2.2 + rpmNorm * 4.4;
    this.visualRig.speedNeedlePivot.rotation.z = -2.2 + speedNorm * 4.4;

    this.visualRig.updateSurfaceWear?.(this.dirtLevel, this.surfaceWetness, this.mudTintHex);
    this.visualRig.updateCockpitDisplay?.(
      this.currentGear === -1 ? 'R' : String(this.currentGear),
      this.driveMode,
      this.diffLock,
    );

    const rotAngleWheel0 = this.rapierVehicle.wheelRotation(2) ?? 0;
    if (this.visualRig.driveshafts) {
      for (const shaft of this.visualRig.driveshafts) {
        shaft.rotation.y = rotAngleWheel0 * this.config.finalDrive;
      }
    }

    for (let i = 0; i < 4; i++) {
      const wCfg = this.config.wheels[i];
      const steerGroup = this.visualRig.wheelGroups[i];
      const spinGroup = this.visualRig.wheelSpinMeshes[i];

      const suspLen = this.rapierVehicle.wheelSuspensionLength(i) ?? this.effectiveRestLength;
      const steerAngle = this.rapierVehicle.wheelSteering(i) ?? 0;
      const rotAngle = this.rapierVehicle.wheelRotation(i) ?? 0;

      _pos.set(wCfg.connectionPoint.x, wCfg.connectionPoint.y - suspLen, wCfg.connectionPoint.z);
      _pos.applyQuaternion(this.visualRig.chassisGroup.quaternion);
      _pos.add(this.visualRig.chassisGroup.position);

      steerGroup.position.copy(_pos);
      steerGroup.quaternion.copy(this.visualRig.chassisGroup.quaternion);
      steerGroup.rotateY(steerAngle);
      spinGroup.rotation.x = rotAngle;
    }
  }

  public getWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.visualRig.chassisGroup.position);
  }

  public getWorldQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    return out.copy(this.visualRig.chassisGroup.quaternion);
  }

  public getHardPointWorld(index: number, out: THREE.Vector3): THREE.Vector3 {
    const hp = this.rapierVehicle.wheelHardPoint(index, _hardPoint);
    if (hp) out.set(hp.x, hp.y, hp.z);
    return out;
  }

  public getTailpipeWorld(out: THREE.Vector3): THREE.Vector3 {
    const local = this.visualRig.tailpipeLocalPos;
    if (local) {
      out.copy(local);
    } else {
      out.set(-0.49, -0.11, -this.config.dimensions.length * 0.48);
    }
    return out.applyQuaternion(this.visualRig.chassisGroup.quaternion).add(this.visualRig.chassisGroup.position);
  }

  public getWinchMountWorld(out: THREE.Vector3): THREE.Vector3 {
    const local = this.visualRig.winchMountLocalPos;
    if (local) {
      out.copy(local);
    } else {
      out.set(0, 0.02, this.config.dimensions.length * 0.5);
    }
    const t = this.rigidBody.translation();
    const r = this.rigidBody.rotation();
    _quat.set(r.x, r.y, r.z, r.w);
    return out.applyQuaternion(_quat).add(_pos.set(t.x, t.y, t.z));
  }

  public setWinchTelemetry(winch: WinchTelemetry): void {
    this.telemetry.winch = winch;
  }

  public getThrottleLoad(): number {
    return this.currentThrottleLoad;
  }
}

function customizationCheck(tireType: VehicleCustomization['tireType'], surface: TerrainSurfaceType): number {
  if (tireType === 'mud-terrain' && (surface === 'mud' || surface === 'rock' || surface === 'sand')) return 1.16;
  if (tireType === 'expedition-snow' && surface === 'snow') return 1.26;
  if (tireType === 'all-terrain' && (surface === 'gravel' || surface === 'dirt')) return 1.08;
  return 1.0;
}
