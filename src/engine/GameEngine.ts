import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createProceduralTextures, ProceduralTextureSet } from '../utils/proceduralTextures';
import { buildMountainWorld, MountainWorldAssets } from '../terrain/MountainTerrain';
import { getWaterSurfaceLevelAt } from '../terrain/TerrainSampler';
import { ensureRapierInit, PhysicsWorld } from '../physics/PhysicsWorld';
import { VehicleConfig, VehicleCustomization } from '../vehicles/configs/types';
import { buildOffroadVehicleModel, VehicleVisualRig } from '../vehicles/OffroadVehicleModel';
import { DriveMode, GearSelectionMode, VehicleController, VehicleTelemetry } from '../vehicles/VehicleController';
import { VehicleAIManager } from '../vehicles/VehicleAIManager';
import { WinchAction, WinchSystem } from '../vehicles/WinchSystem';
import { CameraManager, CameraMode } from '../camera/CameraManager';
import { InputManager, TouchVehicleControls } from '../controls/InputManager';
import { OffroadAudio } from '../audio/OffroadAudio';
import { ParticleSystem } from './ParticleSystem';
import { TireTrackSystem } from './TireTrackSystem';
import { AtmosphereSnapshot, EnvironmentAtmosphere, WeatherCondition } from './EnvironmentAtmosphere';
import { MissionRuntime } from '../missions/MissionRuntime';
import { MissionDefinition, MissionResult, MissionRuntimeSnapshot } from '../missions/types';
import { GraphicsQuality } from '../save/SaveManager';
import { detectDeviceProfile } from '../utils/deviceDetection';

export interface EngineCallbacks {
  onProgress?: (percent: number, stage: string) => void;
  onReady: () => void;
  onError: (msg: string) => void;
  onTelemetry: (telemetry: VehicleTelemetry) => void;
  onAtmosphere?: (atmosphere: AtmosphereSnapshot) => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onPauseToggle: () => void;
  onToggleHud?: () => void;
  onToggleMissionBoard?: () => void;
  onToggleMap?: () => void;
  onMissionSnapshot?: (snapshot: MissionRuntimeSnapshot) => void;
  onMissionComplete?: (result: MissionResult) => void;
  onDistanceDelta?: (metersDelta: number) => void;
}

const FIXED_DT = 1 / 60;
const _sunTargetPos = new THREE.Vector3();
const _camPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private vehicleConfig: VehicleConfig;
  private customization: VehicleCustomization;
  private graphicsQuality: GraphicsQuality;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private textures!: ProceduralTextureSet;
  private mountainWorld!: MountainWorldAssets;
  private atmosphere!: EnvironmentAtmosphere;
  private physicsWorld!: PhysicsWorld;
  private vehicleRig!: VehicleVisualRig;
  private vehicle!: VehicleController;
  private aiManager!: VehicleAIManager;
  private winchSystem!: WinchSystem;
  private cameraManager!: CameraManager;
  private inputManager!: InputManager;
  private audio = new OffroadAudio();
  private particles!: ParticleSystem;
  private tireTracks!: TireTrackSystem;
  private missionRuntime!: MissionRuntime;

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private accumulator = 0;
  private telemetryTimer = 0;
  private atmosphereTimer = 0;
  private lastPersistedDistanceM = 0;
  private isPaused = false;
  private isDocumentHidden = false;
  private contextLost = false;
  private isMobileHardware: boolean;
  private adaptiveDprPenalty = 0;
  private slowFrameSampleCount = 0;
  private slowFrameAccumMs = 0;
  private perfMetrics = {
    fps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    speedKmh: 0,
    rpm: 0,
    gearLabel: '1',
    gearSelection: 'AUTO',
    driveMode: '4H',
    diffLock: false,
    headlightsOn: false,
    posX: 0,
    posZ: 0,
    headingDeg: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
  };

  constructor(
    container: HTMLElement,
    vehicleConfig: VehicleConfig,
    customization: VehicleCustomization,
    graphicsQuality: GraphicsQuality,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.vehicleConfig = vehicleConfig;
    this.customization = customization;
    this.graphicsQuality = graphicsQuality;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileHardware = detectDeviceProfile().isTouchDevice;
  }

  private getShadowMapSize(): number {
    if (this.isMobileHardware) {
      switch (this.graphicsQuality) {
        case 'Low':
          return 512;
        case 'Medium':
          return 512;
        case 'Ultra':
          return 1536;
        default:
          return 1024;
      }
    }
    switch (this.graphicsQuality) {
      case 'Low':
        return 512;
      case 'Medium':
        return 1024;
      case 'Ultra':
        return 4096;
      default:
        return 2048;
    }
  }

  private getPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    let maxDpr = 2;
    if (this.isMobileHardware) {
      maxDpr =
        this.graphicsQuality === 'Low'
          ? 1
          : this.graphicsQuality === 'Medium'
            ? 1.25
            : this.graphicsQuality === 'Ultra'
              ? 1.75
              : 1.5;
    } else {
      maxDpr = this.graphicsQuality === 'Low' ? 1 : this.graphicsQuality === 'Medium' ? 1.5 : 2;
    }
    return Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr) - this.adaptiveDprPenalty);
  }

  public async init(): Promise<void> {
    const yieldFrame = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    try {
      this.callbacks.onProgress?.(12, 'Loading Rapier physics engine...');
      await ensureRapierInit();
      if (this.disposed) return;

      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;

      this.callbacks.onProgress?.(28, 'Configuring WebGL PBR pipeline...');
      await yieldFrame();
      if (this.disposed) return;

      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && this.graphicsQuality !== 'Low',
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(this.getPixelRatio());
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.graphicsQuality !== 'Low';
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const canvas = this.renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.addEventListener('webglcontextlost', this.handleContextLost);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
      this.container.appendChild(canvas);

      this.scene = new THREE.Scene();
      const skyColor = new THREE.Color('#8ea8b8');
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2('#8ea8b8', 0.0012);

      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = 0.65;
      roomEnv.dispose();
      pmremGenerator.dispose();

      this.hemiLight = new THREE.HemisphereLight('#b9d6e8', '#464a38', 0.72);
      this.scene.add(this.hemiLight);

      const shadowSize = this.getShadowMapSize();
      this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.1);
      this.sunLight.position.set(65, 95, 45);
      this.sunLight.castShadow = !this.isSoftwareGl && this.graphicsQuality !== 'Low';
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      const d = this.isMobileHardware
        ? 38
        : this.graphicsQuality === 'Ultra'
          ? 76
          : this.graphicsQuality === 'High'
            ? 54
            : 44;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = this.isMobileHardware ? 200 : 250;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.025;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      this.rimLight = new THREE.DirectionalLight('#9ec5e6', 0.45);
      this.rimLight.position.set(-55, 40, -70);
      this.scene.add(this.rimLight);

      this.atmosphere = new EnvironmentAtmosphere(
        this.scene,
        this.sunLight,
        this.hemiLight,
        this.rimLight,
        this.isMobileHardware || this.graphicsQuality === 'Low',
      );

      this.callbacks.onProgress?.(48, 'Generating Highland Pass world, river & forests...');
      await yieldFrame();
      if (this.disposed) return;

      const rawAniso = this.renderer.capabilities.getMaxAnisotropy();
      const maxAniso = this.isMobileHardware ? Math.min(4, rawAniso) : rawAniso;
      this.textures = createProceduralTextures(maxAniso);
      this.mountainWorld = buildMountainWorld(
        this.textures,
        this.isMobileHardware || this.graphicsQuality === 'Low',
      );
      this.scene.add(this.mountainWorld.group);

      this.callbacks.onProgress?.(72, 'Building terrain heightfield, bridges & colliders...');
      await yieldFrame();
      if (this.disposed) return;

      this.physicsWorld = new PhysicsWorld(
        this.mountainWorld.heightsColumnMajor,
        this.mountainWorld.rockColliders,
        this.mountainWorld.boxColliders,
        this.mountainWorld.treeColliders,
      );

      this.callbacks.onProgress?.(88, `Assembling ${this.vehicleConfig.name}...`);
      await yieldFrame();
      if (this.disposed) return;

      this.vehicleRig = buildOffroadVehicleModel(
        this.vehicleConfig,
        this.customization,
        this.textures,
        !this.isSoftwareGl && this.graphicsQuality !== 'Low',
      );
      this.scene.add(this.vehicleRig.chassisGroup);
      for (const wg of this.vehicleRig.wheelGroups) {
        this.scene.add(wg);
      }

      this.vehicle = new VehicleController(
        this.physicsWorld.world,
        this.vehicleConfig,
        this.customization,
        this.vehicleRig,
        0,
        -6,
      );

      this.aiManager = new VehicleAIManager(
        this.scene,
        this.physicsWorld.world,
        this.textures,
        this.mountainWorld.rockColliders,
        this.mountainWorld.boxColliders,
        this.mountainWorld.treeColliders,
        this.isMobileHardware || this.graphicsQuality === 'Low',
      );

      this.winchSystem = new WinchSystem(
        this.mountainWorld.winchAnchors,
        this.physicsWorld.world,
      );
      this.scene.add(this.winchSystem.group);

      this.vehicle.fixedUpdate(FIXED_DT, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      this.vehicle.syncVisuals(1);

      this.cameraManager = new CameraManager(width / height);
      this.particles = new ParticleSystem(this.isMobileHardware ? 120 : 240);
      this.scene.add(this.particles.points);

      this.tireTracks = new TireTrackSystem();
      this.scene.add(this.tireTracks.mesh);

      this.missionRuntime = new MissionRuntime(this.scene, {
        onSnapshot: (snap) => this.callbacks.onMissionSnapshot?.(snap),
        onComplete: (res) => {
          if (res.succeeded) this.audio.playMissionComplete();
          else this.audio.playMissionFail();
          this.callbacks.onMissionComplete?.(res);
        },
      });

      this.inputManager = new InputManager(canvas, {
        onToggleCamera: () => {
          if (this.isPaused) return;
          const next = this.cameraManager.toggleMode();
          this.callbacks.onCameraModeChange(next);
        },
        onToggleHeadlights: () => {
          if (this.isPaused) return;
          this.vehicle.toggleHeadlights();
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onToggleDiffLock: () => {
          if (this.isPaused) return;
          this.vehicle.toggleDiffLock();
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onCycleDriveMode: () => {
          if (this.isPaused) return;
          this.vehicle.cycleDriveMode();
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onCycleGearSelection: () => {
          if (this.isPaused) return;
          this.vehicle.cycleGearSelection();
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onHornChange: (active) => {
          this.audio.setHornActive(active && !this.isPaused);
        },
        onResetVehicle: (toBasecamp) => {
          if (this.isPaused) return;
          this.winchSystem?.detach('Reset - winch detached');
          this.vehicle.resetVehicle(toBasecamp);
          this.tireTracks.clear();
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onToggleHud: () => {
          if (this.isPaused) return;
          this.callbacks.onToggleHud?.();
        },
        onToggleMissionBoard: () => {
          this.callbacks.onToggleMissionBoard?.();
        },
        onToggleMap: () => {
          this.callbacks.onToggleMap?.();
        },
        onToggleWinchMode: () => {
          if (this.isPaused) return;
          this.winchSystem?.toggleWinchMode(this.vehicle);
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onWinchAttachOrDetach: () => {
          if (this.isPaused) return;
          this.winchSystem?.attachOrDetach(this.vehicle);
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onWinchCycleAnchor: () => {
          if (this.isPaused) return;
          this.winchSystem?.cycleAnchor(1, this.vehicle);
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onWinchActionChange: (action) => {
          if (this.isPaused && action !== 'hold') return;
          this.winchSystem?.setAction(action, this.vehicle);
          this.callbacks.onTelemetry(this.vehicle.telemetry);
        },
        onCanvasTapNdc: (ndcX, ndcY) => {
          if (this.isPaused) return;
          if (this.winchSystem?.tryPickAnchorAtNdc(ndcX, ndcY, this.cameraManager.camera, this.vehicle)) {
            this.callbacks.onTelemetry(this.vehicle.telemetry);
          }
        },
        onTogglePause: () => {
          this.callbacks.onPauseToggle();
        },
        onOrbitDelta: (dx, dy) => {
          if (this.isPaused) return;
          this.cameraManager.addOrbitDelta(dx, dy);
        },
        onZoomDelta: (delta) => {
          if (this.isPaused) return;
          this.cameraManager.addZoomDelta(delta);
        },
        onFirstUserGesture: () => {
          this.audio.unlockAndStart();
        },
      });

      window.addEventListener('resize', this.handleResize);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.cameraManager.camera);
      }

      this.callbacks.onProgress?.(100, 'Ready to roll');
      this.callbacks.onTelemetry(this.vehicle.telemetry);
      this.callbacks.onAtmosphere?.(this.atmosphere.getSnapshot());
      if (typeof window !== 'undefined') {
        (window as unknown as Record<string, unknown>).__offroadPerf = this.perfMetrics;
      }
      this.callbacks.onReady();
      this.audio.unlockAndStart();

      this.lastTimeMs = performance.now();
      this.scheduleNextTick();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize 3D driving engine.';
      this.callbacks.onError(msg);
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.inputManager?.clearTouchInput();
      this.audio.setHornActive(false);
    }
  }

  public setTouchInput(partial: Partial<TouchVehicleControls>): void {
    this.audio.unlockAndStart();
    this.inputManager?.setTouchInput(partial);
  }

  public clearTouchInput(): void {
    this.inputManager?.clearTouchInput();
  }

  public unlockAudio(): void {
    this.audio.unlockAndStart();
  }

  public setHornActive(active: boolean): void {
    this.audio.setHornActive(active && !this.isPaused);
  }

  public setGearSelection(mode: GearSelectionMode): GearSelectionMode {
    const next = this.vehicle.setGearSelection(mode);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public cycleGearSelection(): GearSelectionMode {
    const next = this.vehicle.cycleGearSelection();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public toggleCameraMode(): CameraMode {
    const next = this.cameraManager.toggleMode();
    this.callbacks.onCameraModeChange(next);
    return next;
  }

  public resetVehicle(toBasecamp = false): void {
    this.winchSystem?.detach('Reset - winch detached');
    this.vehicle.resetVehicle(toBasecamp);
    this.tireTracks.clear();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
  }

  public repairVehicle(): void {
    this.vehicle.repairVehicle();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
  }

  public setDriveMode(mode: DriveMode): DriveMode {
    const next = this.vehicle.setDriveMode(mode);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public cycleDriveMode(): DriveMode {
    const next = this.vehicle.cycleDriveMode();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public toggleDiffLock(): boolean {
    const next = this.vehicle.toggleDiffLock();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public toggleHeadlights(): boolean {
    const next = this.vehicle.toggleHeadlights();
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return next;
  }

  public toggleWinchMode(): boolean {
    if (!this.winchSystem || !this.vehicle) return false;
    const active = this.winchSystem.toggleWinchMode(this.vehicle);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return active;
  }

  public attachOrDetachWinch(): boolean {
    if (!this.winchSystem || !this.vehicle) return false;
    const attached = this.winchSystem.attachOrDetach(this.vehicle);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
    return attached;
  }

  public cycleWinchAnchor(dir: 1 | -1 = 1): void {
    if (!this.winchSystem || !this.vehicle) return;
    this.winchSystem.cycleAnchor(dir, this.vehicle);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
  }

  public setWinchAction(action: WinchAction): void {
    if (!this.winchSystem || !this.vehicle) return;
    this.winchSystem.setAction(action, this.vehicle);
    this.callbacks.onTelemetry(this.vehicle.telemetry);
  }

  public startMission(
    mission: MissionDefinition,
    currentStreak: number,
    locationDiscovered: boolean,
  ): void {
    this.missionRuntime.startMission(mission, currentStreak, locationDiscovered, this.vehicle);
  }

  public cancelMission(): void {
    this.missionRuntime.cancelMission(this.vehicle);
  }

  public setAudioMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public isAudioMuted(): boolean {
    return this.audio.isMuted();
  }

  public cycleWeather(): WeatherCondition {
    const next = this.atmosphere.cycleWeather();
    this.callbacks.onAtmosphere?.(this.atmosphere.getSnapshot());
    return next;
  }

  public cycleTimeOfDay(): number {
    const next = this.atmosphere.cycleTimePreset();
    this.callbacks.onAtmosphere?.(this.atmosphere.getSnapshot());
    return next;
  }

  public getAtmosphereSnapshot(): AtmosphereSnapshot {
    return this.atmosphere.getSnapshot();
  }

  private handleResize = (): void => {
    if (this.disposed || !this.renderer) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.cameraManager.setAspect(width / height);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.getPixelRatio());
  };

  private handleVisibilityChange = (): void => {
    this.isDocumentHidden = document.hidden;
    if (document.hidden) {
      this.inputManager?.clearTouchInput();
      this.audio.setHornActive(false);
    } else {
      this.lastTimeMs = performance.now();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.lastTimeMs = performance.now();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(rawDt, 0.1);

    if (this.isDocumentHidden) {
      this.audio.update(this.vehicle.telemetry, 0, true);
      this.frameId = window.setTimeout(() => {
        if (!this.disposed) this.scheduleNextTick();
      }, 250);
      return;
    }

    // Adaptive resolution relief if mobile GPU frame times consistently exceed ~42ms
    if (this.isMobileHardware && !this.isSoftwareGl && this.adaptiveDprPenalty < 0.5 && rawDt > 0.01) {
      this.slowFrameSampleCount++;
      this.slowFrameAccumMs += rawDt * 1000;
      if (this.slowFrameSampleCount >= 45) {
        const avgMs = this.slowFrameAccumMs / this.slowFrameSampleCount;
        this.slowFrameSampleCount = 0;
        this.slowFrameAccumMs = 0;
        if (avgMs > 42) {
          this.adaptiveDprPenalty = Math.min(0.75, this.adaptiveDprPenalty + 0.25);
          this.renderer.setPixelRatio(this.getPixelRatio());
        }
      }
    }

    if (!this.contextLost) {
      const input = this.isPaused
        ? { throttle: 0, brake: 0, steer: 0, handbrake: true }
        : this.inputManager.pollVehicleInput(dt);

      const rainWetness = this.atmosphere.getRainWetness();
      if (!this.isPaused) {
        this.elapsedSec += dt;
        this.accumulator += dt;
        // Update kinematic AI traffic once per visual frame rather than per physics substep
        this.aiManager?.update(
          dt,
          this.vehicle.telemetry.posX,
          this.vehicle.telemetry.posZ,
          rainWetness,
        );
        let subSteps = 0;
        while (this.accumulator >= FIXED_DT && subSteps < 4) {
          this.vehicle.fixedUpdate(FIXED_DT, input, rainWetness);
          this.winchSystem?.fixedUpdate(FIXED_DT, this.vehicle);
          this.physicsWorld.step(FIXED_DT);
          this.accumulator -= FIXED_DT;
          subSteps++;
        }

        const alpha = this.accumulator / FIXED_DT;
        this.vehicle.syncVisuals(alpha);
        this.winchSystem?.updateVisuals(this.vehicle, this.elapsedSec);
        this.particles.update(dt, this.vehicle, rainWetness);
        this.tireTracks.update(this.vehicle);
        this.missionRuntime.update(dt, this.vehicle);

        const impact = this.vehicle.consumeImpactImpulse();
        if (impact > 1.8) {
          this.audio.triggerSuspensionImpact(impact);
          this.cameraManager.addImpactShake(impact * 0.5);
        }

        const collision = this.vehicle.consumeCollisionImpulse();
        if (collision > 0.5) {
          this.audio.triggerCollision(collision);
          this.cameraManager.addImpactShake(collision * 1.4);
          this.vehicle.getWorldPosition(_sunTargetPos);
          this.particles.emitImpactBurst(
            _sunTargetPos.x,
            _sunTargetPos.y,
            _sunTargetPos.z,
            this.vehicle.telemetry.inWater,
          );
        }

        if (this.vehicle.consumeGearChanged()) {
          this.audio.triggerGearShift();
        }
      }

      this.cameraManager.update(dt, this.vehicle, false);
      this.cameraManager.getCameraPosition(_camPos);
      const camWaterY = getWaterSurfaceLevelAt(_camPos.x, _camPos.z);
      const camSubmergedM = camWaterY !== null ? Math.max(0, camWaterY - _camPos.y) : 0;

      this.vehicle.getWorldPosition(_sunTargetPos);
      this.mountainWorld.updateAnimation(
        this.elapsedSec,
        this.isPaused ? 0 : dt,
        {
          x: _sunTargetPos.x,
          z: _sunTargetPos.z,
          active: this.vehicle.telemetry.inWater,
        },
        camSubmergedM > 0.05,
      );

      const fogQualityMult =
        this.graphicsQuality === 'Low' ? 1.45 : this.graphicsQuality === 'Medium' ? 1.15 : 1.0;
      this.atmosphere.update(
        this.isPaused ? 0 : dt,
        _sunTargetPos.x,
        _sunTargetPos.y,
        _sunTargetPos.z,
        fogQualityMult,
        camSubmergedM,
      );

      this.audio.update(
        this.vehicle.telemetry,
        input.throttle,
        this.isPaused,
        this.atmosphere.getRainIntensity(),
      );

      this.renderer.render(this.scene, this.cameraManager.camera);

      // Update lightweight zero-allocation performance snapshot
      const frameMs = rawDt > 0 ? rawDt * 1000 : 16.67;
      this.perfMetrics.frameTimeMs = Math.round(frameMs * 10) / 10;
      this.perfMetrics.fps = frameMs > 0 ? Math.round((1000 / frameMs) * 10) / 10 : 0;
      this.perfMetrics.drawCalls = this.renderer.info.render.calls;
      this.perfMetrics.triangles = this.renderer.info.render.triangles;
      const tel = this.vehicle.telemetry;
      this.perfMetrics.speedKmh = tel.speedKmh;
      this.perfMetrics.rpm = tel.rpm;
      this.perfMetrics.gearLabel = tel.gearLabel;
      this.perfMetrics.gearSelection = tel.gearSelection;
      this.perfMetrics.driveMode = tel.driveMode;
      this.perfMetrics.diffLock = tel.diffLock;
      this.perfMetrics.headlightsOn = tel.headlightsOn;
      this.perfMetrics.posX = tel.posX;
      this.perfMetrics.posZ = tel.posZ;
      this.perfMetrics.headingDeg = tel.headingDeg;
      this.perfMetrics.steer = Math.round(input.steer * 100) / 100;
      this.perfMetrics.throttle = Math.round(input.throttle * 100) / 100;
      this.perfMetrics.brake = Math.round(input.brake * 100) / 100;

      // Throttle React UI state updates (~12 Hz telemetry, ~2.5 Hz atmosphere) while keeping physics/WebGL at native FPS
      this.telemetryTimer += dt;
      if (this.telemetryTimer >= 0.085) {
        this.telemetryTimer = 0;
        this.callbacks.onTelemetry(tel);
        const totalDist = tel.distanceDrivenM;
        const delta = totalDist - this.lastPersistedDistanceM;
        if (delta >= 25) {
          this.lastPersistedDistanceM = totalDist;
          this.callbacks.onDistanceDelta?.(delta);
        }
      }
      this.atmosphereTimer += dt;
      if (this.atmosphereTimer >= 0.4) {
        this.atmosphereTimer = 0;
        this.callbacks.onAtmosphere?.(this.atmosphere.getSnapshot());
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const remainingDelta = (this.vehicle?.telemetry?.distanceDrivenM ?? 0) - this.lastPersistedDistanceM;
    if (remainingDelta > 0) {
      this.callbacks.onDistanceDelta?.(remainingDelta);
    }

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }

    this.inputManager?.dispose();
    this.winchSystem?.dispose();
    this.particles?.dispose();
    this.tireTracks?.dispose();
    this.missionRuntime?.dispose();
    this.aiManager?.dispose();
    this.vehicleRig?.dispose();
    this.mountainWorld?.dispose();
    this.atmosphere?.dispose();
    this.textures?.dispose();
    this.physicsWorld?.dispose();
    this.audio.dispose();
    this.envRenderTarget?.dispose();
    this.renderer?.dispose();

    if (typeof window !== 'undefined') {
      delete (window as unknown as Record<string, unknown>).__offroadPerf;
    }
    if (this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
