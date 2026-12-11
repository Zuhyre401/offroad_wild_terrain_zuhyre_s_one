import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  SUSPENSION_LIFT_OPTIONS,
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
} from './configs/types';
import { buildOffroadVehicleModel } from './OffroadVehicleModel';
import { createProceduralTextures, ProceduralTextureSet } from '../utils/proceduralTextures';

export type StudioAngle = 'front34' | 'side' | 'rear34' | 'elevated';

const ANGLE_PRESETS: Record<StudioAngle, { pos: [number, number, number]; target: [number, number, number] }> = {
  front34: { pos: [4.6, 2.05, 4.7], target: [0, 0.72, 0.1] },
  side: { pos: [5.6, 1.35, 0.0], target: [0, 0.72, 0.0] },
  rear34: { pos: [-4.5, 2.1, -4.8], target: [0, 0.72, -0.1] },
  elevated: { pos: [3.9, 3.3, 3.8], target: [0, 0.65, 0.0] },
};

class StudioSnapshotService {
  private renderer: THREE.WebGLRenderer | null = null;
  private textures: ProceduralTextureSet | null = null;
  private scene: THREE.Scene | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);
  private cache = new Map<string, string>();
  private queue: (() => void)[] = [];
  private flushing = false;
  private webglUnavailable = false;

  private ensureInit(): void {
    if (this.renderer || this.webglUnavailable) return;
    try {
      const width = 640;
      const height = 360;
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        stencil: false,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#161a17');
    scene.fog = new THREE.Fog('#161a17', 10, 26);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = this.envTarget.texture;
    scene.environmentIntensity = 0.75;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#c5d9e2', '#262b27', 0.8);
    const key = new THREE.DirectionalLight('#fff2da', 2.1);
    key.position.set(6, 9, 7);
    const rim = new THREE.DirectionalLight('#9ab8c4', 0.8);
    rim.position.set(-7, 5, -6);
    scene.add(hemi, key, rim);

    // Subtle dark concrete studio floor disc
    const floorGeo = new THREE.CircleGeometry(14, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#1b201c',
      roughness: 0.76,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    scene.add(floor);

      this.textures = createProceduralTextures(1);
      this.renderer = renderer;
      this.scene = scene;
    } catch {
      this.webglUnavailable = true;
      this.renderer = null;
      this.scene = null;
    }
  }

  private cacheKey(vehicleId: string, angle: StudioAngle, custom: VehicleCustomization): string {
    return `${vehicleId}|${angle}|${custom.paintColor}|${custom.wheelStyle}|${custom.tireType}|${custom.suspensionLift}|${custom.bumperOption}|${custom.bullBar}|${custom.roofRack}|${custom.auxLights}|${custom.snorkel}|${custom.sideSteps}|${custom.spareAccessory}`;
  }

  public getCached(vehicle: VehicleConfig, angle: StudioAngle, custom: VehicleCustomization): string | null {
    return this.cache.get(this.cacheKey(vehicle.id, angle, custom)) ?? null;
  }

  public renderSnapshot(
    vehicle: VehicleConfig,
    angle: StudioAngle,
    custom: VehicleCustomization,
  ): string {
    const key = this.cacheKey(vehicle.id, angle, custom);
    const hit = this.cache.get(key);
    if (hit) return hit;

    this.ensureInit();
    if (!this.renderer || !this.scene || !this.textures) return '';

    const rig = buildOffroadVehicleModel(vehicle, custom, this.textures, false);
    const tireOpt = TIRE_TYPE_OPTIONS.find((t) => t.id === custom.tireType) ?? TIRE_TYPE_OPTIONS[0];
    const liftOpt = SUSPENSION_LIFT_OPTIONS.find((l) => l.id === custom.suspensionLift) ?? SUSPENSION_LIFT_OPTIONS[0];
    const effRadius = vehicle.wheelRadius + tireOpt.radiusBonus;
    const effRest = vehicle.suspensionRestLength + liftOpt.liftMeters;
    const chassisY = effRadius + effRest * 0.78 - vehicle.wheels[0].connectionPoint.y;

    rig.chassisGroup.position.set(0, chassisY, 0);
    this.scene.add(rig.chassisGroup);

    vehicle.wheels.forEach((w, i) => {
      const wg = rig.wheelGroups[i];
      wg.position.set(w.connectionPoint.x, effRadius, w.connectionPoint.z);
      if (w.isFront && angle === 'front34') wg.rotation.y = 0.24;
      this.scene!.add(wg);
    });

    const preset = ANGLE_PRESETS[angle];
    this.camera.position.set(...preset.pos);
    this.camera.lookAt(...preset.target);
    this.renderer.render(this.scene, this.camera);

    const dataUrl = this.renderer.domElement.toDataURL('image/webp', 0.88);
    this.cache.set(key, dataUrl);

    this.scene.remove(rig.chassisGroup);
    rig.wheelGroups.forEach((wg) => this.scene!.remove(wg));
    rig.dispose();

    return dataUrl;
  }

  public requestSnapshotAsync(
    vehicle: VehicleConfig,
    angle: StudioAngle,
    custom: VehicleCustomization,
    cb: (dataUrl: string) => void,
  ): void {
    const hit = this.getCached(vehicle, angle, custom);
    if (hit) {
      cb(hit);
      return;
    }
    this.queue.push(() => {
      const url = this.renderSnapshot(vehicle, angle, custom);
      cb(url);
    });
    if (!this.flushing) {
      this.flushing = true;
      const step = () => {
        const job = this.queue.shift();
        if (job) {
          job();
          window.setTimeout(step, 8);
        } else {
          this.flushing = false;
        }
      };
      window.setTimeout(step, 8);
    }
  }
}

export const vehicleSnapshotService = new StudioSnapshotService();
