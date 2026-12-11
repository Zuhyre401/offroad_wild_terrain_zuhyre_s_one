import * as THREE from 'three';
import { VehicleController } from '../vehicles/VehicleController';
import { getTerrainHeight } from '../terrain/TerrainSampler';

export type CameraMode = 'third-person' | 'first-person';

const _vehPos = new THREE.Vector3();
const _vehQuat = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'third-person';

  private chaseDistance = 7.4;
  private chaseHeight = 2.65;
  private orbitYaw = 0;
  private orbitPitch = 0.16;
  private userOrbitIdleTimer = 0;
  private menuOrbitAngle = 0.65;

  private currentCamPos = new THREE.Vector3(0, 8, -10);
  private currentLookAt = new THREE.Vector3(0, 3, 0);
  private initialized = false;
  private impactShake = 0;
  private shakeClock = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.15, 2400);
  }

  public addImpactShake(intensity: number): void {
    this.impactShake = Math.min(0.18, Math.max(this.impactShake, intensity * 0.014));
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public toggleMode(): CameraMode {
    this.mode = this.mode === 'third-person' ? 'first-person' : 'third-person';
    this.orbitYaw = 0;
    this.orbitPitch = this.mode === 'third-person' ? 0.16 : 0.0;
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    this.orbitYaw = 0;
    this.orbitPitch = mode === 'third-person' ? 0.16 : 0.0;
  }

  public getCameraPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.camera.position);
  }

  public addOrbitDelta(dx: number, dy: number): void {
    this.orbitYaw -= dx * 0.0055;
    this.orbitPitch = THREE.MathUtils.clamp(
      this.orbitPitch + dy * 0.0045,
      this.mode === 'third-person' ? -0.22 : -0.35,
      this.mode === 'third-person' ? 0.85 : 0.45,
    );
    this.userOrbitIdleTimer = 2.6;
  }

  public addZoomDelta(delta: number): void {
    if (this.mode === 'third-person') {
      this.chaseDistance = THREE.MathUtils.clamp(this.chaseDistance + delta, 4.6, 13.5);
    }
  }

  public update(dt: number, vehicle: VehicleController, isMenuMode: boolean): void {
    vehicle.getWorldPosition(_vehPos);
    vehicle.getWorldQuaternion(_vehQuat);

    this.shakeClock += dt;
    this.impactShake = THREE.MathUtils.damp(this.impactShake, 0, 8.5, dt);

    const roughnessScale =
      vehicle.telemetry.surface === 'Mountain Rock' || vehicle.telemetry.surface === 'Mountain Gravel'
        ? 0.012
        : vehicle.telemetry.surface === 'Asphalt'
          ? 0.001
          : 0.006;
    const speedNorm = Math.min(1, vehicle.telemetry.speedKmh / 55);
    const vibrationAmp = speedNorm * roughnessScale + this.impactShake;
    const shakeX = Math.sin(this.shakeClock * 37.0) * vibrationAmp * 0.7;
    const shakeY = Math.cos(this.shakeClock * 43.0) * vibrationAmp;

    if (isMenuMode) {
      // Slow scenic orbit around parked 4x4 at mountain basecamp
      this.menuOrbitAngle += dt * 0.14;
      const radius = 6.8;
      _desiredPos.set(
        _vehPos.x + Math.sin(this.menuOrbitAngle) * radius,
        _vehPos.y + 2.35,
        _vehPos.z + Math.cos(this.menuOrbitAngle) * radius,
      );
      const minH = getTerrainHeight(_desiredPos.x, _desiredPos.z) + 0.85;
      if (_desiredPos.y < minH) _desiredPos.y = minH;

      _lookTarget.set(_vehPos.x, _vehPos.y + 0.75, _vehPos.z);

      if (!this.initialized) {
        this.currentCamPos.copy(_desiredPos);
        this.currentLookAt.copy(_lookTarget);
        this.initialized = true;
      } else {
        const lambda = 4.5;
        this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, _desiredPos.x, lambda, dt);
        this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, _desiredPos.y, lambda, dt);
        this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, _desiredPos.z, lambda, dt);
        this.currentLookAt.copy(_lookTarget);
      }

      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 5, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'first-person') {
      const cfg = vehicle.config.cockpitCameraOffset;
      _offset.set(cfg.x + shakeX * 0.45, cfg.y + shakeY * 0.55, cfg.z).applyQuaternion(_vehQuat);
      this.camera.position.copy(_vehPos).add(_offset);

      // Look straight ahead along vehicle +Z with optional mouse look-around
      _fwd.set(0, 0, 1).applyQuaternion(_vehQuat);
      _up.set(0, 1, 0).applyQuaternion(_vehQuat);

      if (Math.abs(this.orbitYaw) > 0.001 || Math.abs(this.orbitPitch) > 0.001) {
        if (this.userOrbitIdleTimer > 0) {
          this.userOrbitIdleTimer -= dt;
        } else {
          this.orbitYaw = THREE.MathUtils.damp(this.orbitYaw, 0, 3.5, dt);
          this.orbitPitch = THREE.MathUtils.damp(this.orbitPitch, 0, 3.5, dt);
        }
        _euler.set(-this.orbitPitch, this.orbitYaw, 0, 'YXZ');
        _fwd.set(0, 0, 1).applyEuler(_euler).applyQuaternion(_vehQuat);
      }

      _lookTarget.copy(this.camera.position).addScaledVector(_fwd, 14);
      this.camera.up.copy(_up);
      this.camera.lookAt(_lookTarget);
      const narrowFovBonus = this.camera.aspect < 1.1 ? 8 : 0;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 72 + narrowFovBonus, 6, dt);
      this.camera.updateProjectionMatrix();
      this.currentCamPos.copy(this.camera.position);
      this.initialized = true;
      return;
    }

    // Third-person chase camera
    this.camera.up.set(0, 1, 0);
    _fwd.set(0, 0, 1).applyQuaternion(_vehQuat);
    const vehicleYaw = Math.atan2(_fwd.x, _fwd.z);

    // Gently auto-recenter manual orbit when driving
    if (this.userOrbitIdleTimer > 0) {
      this.userOrbitIdleTimer -= dt;
    } else if (vehicle.telemetry.speedKmh > 6) {
      this.orbitYaw = THREE.MathUtils.damp(this.orbitYaw, 0, 2.2, dt);
      this.orbitPitch = THREE.MathUtils.damp(this.orbitPitch, 0.16, 2.2, dt);
    }

    // Aspect-aware distance & pitch compensation so portrait/mobile screens keep vehicle and trail framed naturally
    const aspect = this.camera.aspect || 1.6;
    const portraitDistBoost = aspect < 1.0 ? THREE.MathUtils.clamp((1.0 - aspect) * 4.1, 0, 2.35) : 0;
    const effectiveChaseDist = this.chaseDistance + portraitDistBoost;
    const effectivePitch =
      this.orbitPitch + (this.userOrbitIdleTimer <= 0 && aspect < 0.9 ? 0.05 : 0);

    const totalYaw = vehicleYaw + this.orbitYaw;
    const horizDist = Math.cos(effectivePitch) * effectiveChaseDist;
    const vertDist = Math.sin(effectivePitch) * effectiveChaseDist + this.chaseHeight * 0.48;

    _desiredPos.set(
      _vehPos.x - Math.sin(totalYaw) * horizDist,
      _vehPos.y + vertDist,
      _vehPos.z - Math.cos(totalYaw) * horizDist,
    );

    // Camera terrain collision guard (keep at least 0.85m above ground)
    const groundY = getTerrainHeight(_desiredPos.x, _desiredPos.z) + 0.85;
    if (_desiredPos.y < groundY) {
      _desiredPos.y = groundY;
    }

    // Also sample midpoint between vehicle and camera to prevent hill crest clipping
    const midX = (_vehPos.x + _desiredPos.x) * 0.5;
    const midZ = (_vehPos.z + _desiredPos.z) * 0.5;
    const midGroundY = getTerrainHeight(midX, midZ) + 0.9;
    if (_desiredPos.y < midGroundY) {
      _desiredPos.y = midGroundY;
    }

    _lookTarget.set(
      _vehPos.x + _fwd.x * 1.4,
      _vehPos.y + 1.05,
      _vehPos.z + _fwd.z * 1.4,
    );

    if (!this.initialized) {
      this.currentCamPos.copy(_desiredPos);
      this.currentLookAt.copy(_lookTarget);
      this.initialized = true;
    } else {
      const posLambda = 7.5;
      const lookLambda = 11.0;
      this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, _desiredPos.x, posLambda, dt);
      this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, _desiredPos.y, posLambda, dt);
      this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, _desiredPos.z, posLambda, dt);

      this.currentLookAt.x = THREE.MathUtils.damp(this.currentLookAt.x, _lookTarget.x, lookLambda, dt);
      this.currentLookAt.y = THREE.MathUtils.damp(this.currentLookAt.y, _lookTarget.y, lookLambda, dt);
      this.currentLookAt.z = THREE.MathUtils.damp(this.currentLookAt.z, _lookTarget.z, lookLambda, dt);
    }

    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      this.currentCamPos.y + shakeY,
      this.currentCamPos.z,
    );
    this.camera.lookAt(this.currentLookAt);

    // Subtle speed-sensitive FOV widening (+ narrow/portrait comfort boost without distortion)
    const narrowFovBonus = aspect < 1.05 ? THREE.MathUtils.clamp((1.05 - aspect) * 14, 0, 8) : 0;
    const targetFov = 60 + narrowFovBonus + Math.min(10, vehicle.telemetry.speedKmh * 0.09);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
  }
}
