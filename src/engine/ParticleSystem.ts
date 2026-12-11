import * as THREE from 'three';
import { VehicleController } from '../vehicles/VehicleController';

const DEFAULT_MAX_PARTICLES = 240;
const _spawnPos = new THREE.Vector3();
const _exhaustPos = new THREE.Vector3();
const _exhaustDir = new THREE.Vector3();
const _vehQuat = new THREE.Quaternion();

export class ParticleSystem {
  public readonly points: THREE.Points;
  private maxParticles: number;
  private positions: Float32Array;
  private velocities: Float32Array;
  private ages: Float32Array;
  private lifetimes: Float32Array;
  private colors: Float32Array;
  private isBubbles: Uint8Array;
  private cursor = 0;
  private exhaustTimer = 0;
  private activeCount = 0;
  private buffersDirty = false;

  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private geometry: THREE.BufferGeometry;
  private material: THREE.PointsMaterial;

  constructor(maxParticles = DEFAULT_MAX_PARTICLES) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.ages = new Float32Array(maxParticles);
    this.lifetimes = new Float32Array(maxParticles);
    this.colors = new Float32Array(maxParticles * 3);
    this.isBubbles = new Uint8Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.ages[i] = 999;
      this.lifetimes[i] = 1;
      this.positions[i * 3 + 1] = -9999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);

    this.material = new THREE.PointsMaterial({
      size: 0.72,
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  public emitImpactBurst(x: number, y: number, z: number, inWater: boolean, count = 14): void {
    for (let i = 0; i < count; i++) {
      const r = inWater ? 0.84 : 0.44 + Math.random() * 0.16;
      const g = inWater ? 0.93 : 0.34 + Math.random() * 0.14;
      const b = inWater ? 0.98 : 0.22 + Math.random() * 0.1;
      this.emit(
        x + (Math.random() - 0.5) * 1.4,
        y + 0.5 + Math.random() * 0.7,
        z + (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * 4.5,
        1.8 + Math.random() * 3.2,
        (Math.random() - 0.5) * 4.5,
        r,
        g,
        b,
        0.5 + Math.random() * 0.45,
      );
    }
  }

  private emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life: number,
    isBubble = false,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;

    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;

    this.velocities[i * 3] = vx;
    this.velocities[i * 3 + 1] = vy;
    this.velocities[i * 3 + 2] = vz;

    this.colors[i * 3] = r;
    this.colors[i * 3 + 1] = g;
    this.colors[i * 3 + 2] = b;

    if (this.ages[i] >= this.lifetimes[i]) {
      this.activeCount++;
    }
    this.ages[i] = 0;
    this.lifetimes[i] = life;
    this.isBubbles[i] = isBubble ? 1 : 0;
    this.buffersDirty = true;
  }

  public update(dt: number, vehicle: VehicleController, rainWetness = 0): void {
    const tel = vehicle.telemetry;

    // Live tailpipe exhaust gas / diesel puff emission scaled by RPM & throttle load
    const throttleLoad = vehicle.getThrottleLoad();
    const exhaustInterval = throttleLoad > 0.35 ? 0.065 : 0.16;
    this.exhaustTimer += dt;
    if (this.exhaustTimer >= exhaustInterval && (tel.waterDepthCm ?? 0) < 42) {
      this.exhaustTimer = 0;
      vehicle.getTailpipeWorld(_exhaustPos);
      vehicle.getWorldQuaternion(_vehQuat);
      _exhaustDir.set(-0.22, 0.25, -1).normalize().applyQuaternion(_vehQuat);

      const isDiesel =
        vehicle.config.bodyStyle === 'j70' ||
        vehicle.config.bodyStyle === 'j80' ||
        vehicle.config.bodyStyle === 'hilux' ||
        vehicle.config.bodyStyle === 'prado';
      const sootFactor = isDiesel && throttleLoad > 0.45 ? 0.24 : 0.56;
      const tone = THREE.MathUtils.clamp(sootFactor + (rainWetness > 0.25 ? 0.18 : 0), 0.18, 0.78);
      const speedMult = 1.4 + throttleLoad * 2.2 + (tel.rpm / vehicle.config.redlineRpm) * 1.4;

      this.emit(
        _exhaustPos.x + (Math.random() - 0.5) * 0.05,
        _exhaustPos.y + (Math.random() - 0.5) * 0.04,
        _exhaustPos.z + (Math.random() - 0.5) * 0.05,
        _exhaustDir.x * speedMult + (Math.random() - 0.5) * 0.35,
        _exhaustDir.y * speedMult + 0.55 + Math.random() * 0.4,
        _exhaustDir.z * speedMult + (Math.random() - 0.5) * 0.35,
        tone,
        tone + 0.01,
        tone + 0.02,
        0.42 + Math.random() * 0.35,
        true, // uses gentle upward drift like warm exhaust plume
      );
    }

    // Emit dust/mud/water spray from contacting wheels when moving, wading, or slipping
    if (tel.speedKmh > 4 || tel.wheelSlip > 0.22 || (tel.inWater && tel.speedKmh > 1.5)) {
      const waterDepthFactor = Math.min(1.6, 0.5 + (tel.waterDepthCm ?? 0) / 55);
      const emitChance = Math.min(1, tel.speedKmh / 24 + tel.wheelSlip * 0.65 + (tel.inWater ? 0.62 : 0));
      for (let w = 0; w < 4; w++) {
        if (!tel.wheelContacts[w] && !tel.inWater) continue;
        if (Math.random() > emitChance * 0.76) continue;

        vehicle.getHardPointWorld(w, _spawnPos);
        const yGround = _spawnPos.y - vehicle.config.suspensionRestLength * 0.85;

        let r = 0.68;
        let g = 0.6;
        let b = 0.48;
        let upVel = 0.9 + Math.random() * 1.4;
        let spread = 1.4;
        if (tel.inWater) {
          r = 0.84;
          g = 0.92;
          b = 0.96;
          upVel = (2.1 + Math.random() * 2.6) * waterDepthFactor;
          spread = 2.4 * waterDepthFactor;
        } else if (tel.surface === 'Deep Mud' || tel.surface === 'River Mud' || rainWetness > 0.55) {
          r = 0.32;
          g = 0.24;
          b = 0.17;
          upVel = 1.4 + Math.random() * 1.9;
        } else if (tel.surface === 'Canyon Sand' || tel.surface === 'Loose Sand') {
          r = 0.76;
          g = 0.52;
          b = 0.34;
          upVel = 1.2 + Math.random() * 1.5;
        } else if (tel.surface === 'Mountain Gravel') {
          r = 0.56;
          g = 0.54;
          b = 0.5;
          upVel = 1.1 + Math.random() * 1.2;
        } else if (tel.surface === 'Alpine Snow') {
          r = 0.9;
          g = 0.94;
          b = 0.98;
          upVel = 1.3 + Math.random() * 1.6;
        } else if (tel.surface === 'Asphalt' || tel.surface === 'Mountain Rock') {
          if (tel.wheelSlip < 0.3 && rainWetness < 0.5) continue;
          r = 0.65;
          g = 0.66;
          b = 0.68;
        }

        this.emit(
          _spawnPos.x + (Math.random() - 0.5) * 0.42,
          yGround + (tel.inWater ? 0.12 : 0),
          _spawnPos.z + (Math.random() - 0.5) * 0.42,
          (Math.random() - 0.5) * spread,
          upVel,
          (Math.random() - 0.5) * spread,
          r,
          g,
          b,
          0.55 + Math.random() * 0.55,
          false,
        );
      }
    }

    // Slow-rising underwater bubbles/silt when deeply submerged in a river pool
    if (tel.inWater && (tel.waterDepthCm ?? 0) > 28 && Math.random() < 0.45) {
      const wheelIdx = Math.floor(Math.random() * 4);
      vehicle.getHardPointWorld(wheelIdx, _spawnPos);
      this.emit(
        _spawnPos.x + (Math.random() - 0.5) * 0.6,
        _spawnPos.y - vehicle.config.suspensionRestLength * 0.65,
        _spawnPos.z + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.25,
        0.75 + Math.random() * 0.85,
        (Math.random() - 0.5) * 0.25,
        0.72,
        0.93,
        0.98,
        0.7 + Math.random() * 0.65,
        true,
      );
    }

    // Advance active particles only when at least one particle is alive
    if (this.activeCount > 0) {
      let remaining = 0;
      for (let i = 0; i < this.maxParticles; i++) {
        if (this.ages[i] >= this.lifetimes[i]) continue;
        this.ages[i] += dt;
        if (this.ages[i] >= this.lifetimes[i]) {
          this.positions[i * 3 + 1] = -9999;
          this.buffersDirty = true;
          continue;
        }

        remaining++;
        if (this.isBubbles[i]) {
          this.velocities[i * 3 + 1] += 0.45 * dt; // gentle underwater buoyancy rise
        } else {
          this.velocities[i * 3 + 1] -= 2.6 * dt; // mild gravity
        }
        this.positions[i * 3] += this.velocities[i * 3] * dt;
        this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
        this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
        this.buffersDirty = true;
      }
      this.activeCount = remaining;
    }

    if (this.buffersDirty) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      this.buffersDirty = false;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
