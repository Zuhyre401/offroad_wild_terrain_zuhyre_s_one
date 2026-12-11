import * as THREE from 'three';
import { getTerrainHeight } from '../terrain/TerrainSampler';
import { VehicleController } from '../vehicles/VehicleController';
import { MissionDefinition, MissionResult, MissionRuntimeSnapshot } from './types';

export interface MissionRuntimeCallbacks {
  onSnapshot: (snapshot: MissionRuntimeSnapshot) => void;
  onComplete: (result: MissionResult) => void;
}

export class MissionRuntime {
  private group = new THREE.Group();
  private callbacks: MissionRuntimeCallbacks;
  private mission: MissionDefinition | null = null;
  private status: 'idle' | 'active' | 'completed' | 'failed' = 'idle';
  private checkpointIdx = 0;
  private elapsedSec = 0;
  private upsideDownTimer = 0;
  private streakBeforeMission = 0;
  private isNewLocation = false;
  private clock = 0;

  private beaconMesh: THREE.Mesh;
  private ringMesh: THREE.Mesh;
  private propGroup = new THREE.Group();
  private beaconMat: THREE.MeshBasicMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private propCrateMat: THREE.MeshStandardMaterial;

  private vehPos = new THREE.Vector3();
  private vehUp = new THREE.Vector3();
  private vehQuat = new THREE.Quaternion();

  constructor(scene: THREE.Scene, callbacks: MissionRuntimeCallbacks) {
    this.callbacks = callbacks;

    const beaconGeo = new THREE.CylinderGeometry(0.45, 1.35, 34, 16, 1, true);
    beaconGeo.translate(0, 17, 0);
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: '#a5c96b',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconMesh = new THREE.Mesh(beaconGeo, this.beaconMat);

    const ringGeo = new THREE.RingGeometry(4.4, 5.2, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: '#d97706',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);

    // Physical expedition supply crate / beacon prop placed at target zone
    this.propCrateMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      roughness: 0.45,
      metalness: 0.2,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.9), this.propCrateMat);
    crate.position.set(1.6, 0.375, 0);
    crate.castShadow = true;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.3, metalness: 0.8 }),
    );
    pole.position.set(1.6, 1.1, 0);
    this.propGroup.add(crate, pole);

    this.group.add(this.beaconMesh, this.ringMesh, this.propGroup);
    this.group.visible = false;
    scene.add(this.group);
  }

  public startMission(
    mission: MissionDefinition,
    currentStreak: number,
    locationAlreadyDiscovered: boolean,
    vehicle: VehicleController,
  ): void {
    this.mission = mission;
    this.status = 'active';
    this.checkpointIdx = 0;
    this.elapsedSec = 0;
    this.upsideDownTimer = 0;
    this.streakBeforeMission = currentStreak;
    this.isNewLocation = !locationAlreadyDiscovered;
    vehicle.resetCargoIntegrity();

    this.positionMarkerAtCurrentCheckpoint();
    this.group.visible = true;
    this.emitSnapshot(vehicle);
  }

  public cancelMission(vehicle?: VehicleController): void {
    this.mission = null;
    this.status = 'idle';
    this.checkpointIdx = 0;
    this.elapsedSec = 0;
    this.group.visible = false;
    if (vehicle) {
      this.emitSnapshot(vehicle);
    } else {
      this.callbacks.onSnapshot({
        active: false,
        mission: null,
        status: 'idle',
        currentCheckpointIdx: 0,
        totalCheckpoints: 0,
        nextCheckpointLabel: '',
        nextCheckpointX: 0,
        nextCheckpointZ: 0,
        distanceToNextM: 0,
        relativeBearingDeg: 0,
        elapsedSec: 0,
        timeRemainingSec: null,
        cargoIntegrityPct: 100,
      });
    }
  }

  public isActive(): boolean {
    return this.status === 'active' && this.mission !== null;
  }

  public getActiveMission(): MissionDefinition | null {
    return this.mission;
  }

  private positionMarkerAtCurrentCheckpoint(): void {
    if (!this.mission) return;
    const cp = this.mission.checkpoints[this.checkpointIdx];
    if (!cp) return;
    const y = getTerrainHeight(cp.x, cp.z);
    this.beaconMesh.position.set(cp.x, y, cp.z);
    this.ringMesh.position.set(cp.x, y + 0.14, cp.z);
    const scale = cp.radiusM / 5.0;
    this.ringMesh.scale.set(scale, 1, scale);
    this.propGroup.position.set(cp.x, y, cp.z);

    const isFinal = this.checkpointIdx === this.mission.checkpoints.length - 1;
    this.beaconMat.color.set(isFinal ? '#a5c96b' : '#f59e0b');
    this.ringMat.color.set(isFinal ? '#a5c96b' : '#f59e0b');
  }

  public update(dt: number, vehicle: VehicleController): void {
    if (this.status !== 'active' || !this.mission) return;

    this.clock += dt;
    this.elapsedSec += dt;

    // Gentle beacon pulse
    const pulse = 1 + Math.sin(this.clock * 3.4) * 0.08;
    this.beaconMesh.scale.set(pulse, 1, pulse);
    this.beaconMesh.rotation.y += dt * 0.7;

    vehicle.getWorldPosition(this.vehPos);
    vehicle.getWorldQuaternion(this.vehQuat);
    this.vehUp.set(0, 1, 0).applyQuaternion(this.vehQuat);

    // Upside-down / rollover detection (> 7.5 seconds inverted)
    if (this.vehUp.y < 0.15) {
      this.upsideDownTimer += dt;
      if (this.upsideDownTimer > 7.5) {
        this.finishMission(false, 'Vehicle rolled over and could not self-recover.', vehicle);
        return;
      }
    } else {
      this.upsideDownTimer = Math.max(0, this.upsideDownTimer - dt * 2);
    }

    // Check cargo integrity failure
    if (
      this.mission.cargoFragile &&
      vehicle.telemetry.cargoIntegrityPct < this.mission.minCargoIntegrityPct
    ) {
      this.finishMission(
        false,
        `Cargo integrity dropped below ${this.mission.minCargoIntegrityPct}% minimum.`,
        vehicle,
      );
      return;
    }

    // Check countdown expiry
    if (this.mission.timeLimitSec !== null && this.elapsedSec >= this.mission.timeLimitSec) {
      this.finishMission(false, 'Mission dispatch clock expired before reaching destination.', vehicle);
      return;
    }

    // Check checkpoint arrival
    const cp = this.mission.checkpoints[this.checkpointIdx];
    const dist = Math.hypot(cp.x - this.vehPos.x, cp.z - this.vehPos.z);
    if (dist <= cp.radiusM) {
      if (this.checkpointIdx + 1 < this.mission.checkpoints.length) {
        this.checkpointIdx++;
        this.positionMarkerAtCurrentCheckpoint();
      } else {
        this.finishMission(true, undefined, vehicle);
        return;
      }
    }

    this.emitSnapshot(vehicle);
  }

  private finishMission(succeeded: boolean, failureReason: string | undefined, vehicle: VehicleController): void {
    if (!this.mission) return;
    const mission = this.mission;
    this.status = succeeded ? 'completed' : 'failed';
    this.group.visible = false;

    let baseCoins = 0;
    let timeBonusCoins = 0;
    let cleanDrivingBonusCoins = 0;
    let explorationBonusCoins = 0;
    let streakBonusCoins = 0;
    let performanceRating: MissionResult['performanceRating'] = 'FAILED';

    if (succeeded) {
      baseCoins = mission.baseRewardCoins;
      if (mission.timeLimitSec !== null) {
        const ratioRemaining = Math.max(0, (mission.timeLimitSec - this.elapsedSec) / mission.timeLimitSec);
        timeBonusCoins = Math.round((baseCoins * 0.25 * ratioRemaining) / 5) * 5;
      }
      if (vehicle.telemetry.bodyHealthPct >= 92 && (!mission.cargoFragile || vehicle.telemetry.cargoIntegrityPct >= 88)) {
        cleanDrivingBonusCoins = Math.round((baseCoins * 0.15) / 5) * 5;
      }
      if (this.isNewLocation) {
        explorationBonusCoins = mission.difficulty === 'Very Hard' ? 100 : 50;
      }
      if (this.streakBeforeMission >= 1) {
        streakBonusCoins = Math.min(200, this.streakBeforeMission * 35);
      }

      const bonusTotal = timeBonusCoins + cleanDrivingBonusCoins;
      if (bonusTotal >= baseCoins * 0.22) performanceRating = 'S';
      else if (cleanDrivingBonusCoins > 0 || timeBonusCoins > 0) performanceRating = 'A';
      else if (vehicle.telemetry.bodyHealthPct >= 65) performanceRating = 'B';
      else performanceRating = 'C';
    }

    const totalCoinsEarned =
      baseCoins + timeBonusCoins + cleanDrivingBonusCoins + explorationBonusCoins + streakBonusCoins;

    const result: MissionResult = {
      instanceId: mission.instanceId,
      templateKey: mission.templateKey,
      title: mission.title,
      category: mission.category,
      categoryLabel: mission.categoryLabel,
      difficulty: mission.difficulty,
      locationId: mission.locationId,
      locationName: mission.locationName,
      succeeded,
      failureReason,
      elapsedSec: Math.round(this.elapsedSec),
      baseCoins,
      timeBonusCoins,
      cleanDrivingBonusCoins,
      explorationBonusCoins,
      streakBonusCoins,
      totalCoinsEarned,
      performanceRating,
      completedAt: Date.now(),
    };

    this.mission = null;
    this.emitSnapshot(vehicle);
    this.callbacks.onComplete(result);
  }

  private emitSnapshot(vehicle: VehicleController): void {
    const cp = this.mission?.checkpoints[this.checkpointIdx];
    const dist = cp ? Math.round(Math.hypot(cp.x - vehicle.telemetry.posX, cp.z - vehicle.telemetry.posZ)) : 0;

    let relativeBearingDeg = 0;
    if (cp) {
      const worldAngleDeg =
        (Math.atan2(-(cp.x - vehicle.telemetry.posX), cp.z - vehicle.telemetry.posZ) * 180) / Math.PI;
      relativeBearingDeg = ((worldAngleDeg - vehicle.telemetry.headingDeg + 540) % 360) - 180;
    }

    const timeRemainingSec =
      this.mission && this.mission.timeLimitSec !== null
        ? Math.max(0, Math.ceil(this.mission.timeLimitSec - this.elapsedSec))
        : null;

    this.callbacks.onSnapshot({
      active: this.status === 'active' && this.mission !== null,
      mission: this.mission,
      status: this.status,
      currentCheckpointIdx: this.checkpointIdx,
      totalCheckpoints: this.mission?.checkpoints.length ?? 0,
      nextCheckpointLabel: cp?.label ?? '',
      nextCheckpointX: cp?.x ?? 0,
      nextCheckpointZ: cp?.z ?? 0,
      distanceToNextM: dist,
      relativeBearingDeg,
      elapsedSec: Math.round(this.elapsedSec),
      timeRemainingSec,
      cargoIntegrityPct: vehicle.telemetry.cargoIntegrityPct,
    });
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
