import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Hand, Minus, Plus } from 'lucide-react';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  SUSPENSION_LIFT_OPTIONS,
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
} from '../../vehicles/configs/types';
import { buildOffroadVehicleModel, VehicleVisualRig } from '../../vehicles/OffroadVehicleModel';
import { createProceduralTextures, ProceduralTextureSet } from '../../utils/proceduralTextures';
import { detectDeviceProfile } from '../../utils/deviceDetection';

export type GarageCameraPreset = 'front34' | 'side' | 'rear34' | 'suspension' | 'top';

const CAMERA_PRESETS: Record<GarageCameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  front34: { pos: [4.8, 2.0, 5.0], target: [0, 0.72, 0.1] },
  side: { pos: [6.2, 1.45, 0.0], target: [0, 0.72, 0.0] },
  rear34: { pos: [-4.7, 2.1, -5.0], target: [0, 0.72, -0.1] },
  suspension: { pos: [2.8, 0.75, 2.2], target: [0.65, 0.48, 1.3] },
  top: { pos: [0.2, 7.2, 2.4], target: [0, 0.4, 0] },
};

interface GarageViewport3DProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
  cameraPreset: GarageCameraPreset;
  headlightsOn: boolean;
  autoRotate?: boolean;
  className?: string;
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const GarageViewport3D: React.FC<GarageViewport3DProps> = ({
  vehicle,
  customization,
  cameraPreset,
  headlightsOn,
  autoRotate = false,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [freeOrbit, setFreeOrbit] = useState(false);
  const isTouchHardware = detectDeviceProfile().isTouchDevice;
  const sceneStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    canvas: HTMLCanvasElement;
    textures: ProceduralTextureSet;
    rig: VehicleVisualRig | null;
    isSoftwareGl: boolean;
    desiredPos: THREE.Vector3;
    desiredTarget: THREE.Vector3;
    transitioning: boolean;
    requestRender: () => void;
  } | null>(null);

  // Initialize workshop 3D scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    const maxDpr = isTouchHardware ? 1.5 : 2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131714');
    scene.fog = new THREE.Fog('#131714', 14, 34);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmrem.dispose();

    // Industrial Garage Lighting Rig
    const hemi = new THREE.HemisphereLight('#c8d8de', '#1e221f', 0.65);
    scene.add(hemi);

    const overheadKey = new THREE.DirectionalLight('#fff4e0', 2.0);
    overheadKey.position.set(4.5, 9.5, 5.5);
    overheadKey.castShadow = !isSoftwareGl;
    overheadKey.shadow.mapSize.set(1024, 1024);
    overheadKey.shadow.camera.left = -5;
    overheadKey.shadow.camera.right = 5;
    overheadKey.shadow.camera.top = 5;
    overheadKey.shadow.camera.bottom = -5;
    overheadKey.shadow.bias = -0.0005;
    scene.add(overheadKey);

    const rimLight = new THREE.DirectionalLight('#9abfd6', 0.85);
    rimLight.position.set(-6, 5, -6);
    scene.add(rimLight);

    // Industrial concrete floor + turntable bay markings
    const floorGeo = new THREE.CircleGeometry(22, 64);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#181c19',
      roughness: 0.78,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(3.2, 3.28, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#394638', side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.01;
    scene.add(ring);

    // Subtle overhead light gantry bars & industrial pillars
    const pillarGeo = new THREE.BoxGeometry(0.35, 6.5, 0.35);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#222823', roughness: 0.75, metalness: 0.45 });
    const gantryGeo = new THREE.BoxGeometry(11, 0.14, 0.25);
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#e9efe7',
      emissive: '#dbe6d5',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const gantry = new THREE.Mesh(gantryGeo, pillarMat);
    gantry.position.set(0, 5.4, 0);
    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.06, 0.14), ledMat);
    lightStrip.position.set(0, 5.3, 0);
    scene.add(gantry, lightStrip);

    for (const px of [-5.5, 5.5]) {
      for (const pz of [-5.5, 5.5]) {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.set(px, 3.25, pz);
        scene.add(p);
      }
    }

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.front34.pos);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.enableZoom = false; // Enabled dynamically when 360 Touch Orbit is toggled
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    controls.minDistance = 3.2;
    controls.maxDistance = 10.5;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.autoRotate = !isSoftwareGl && autoRotate;
    controls.autoRotateSpeed = 0.85;
    controls.target.set(...CAMERA_PRESETS.front34.target);
    controls.update();
    canvas.style.touchAction = 'pan-y';

    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastMs = performance.now();

    const desiredPos = new THREE.Vector3(...CAMERA_PRESETS.front34.pos);
    const desiredTarget = new THREE.Vector3(...CAMERA_PRESETS.front34.target);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastMs) / 1000, 0.1);
        lastMs = now;

        const st = sceneStateRef.current;
        if (st && st.transitioning) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, st.desiredPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, st.desiredPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, st.desiredPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, st.desiredTarget.x, 8, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, st.desiredTarget.y, 8, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, st.desiredTarget.z, 8, dt);

          if (camera.position.distanceTo(st.desiredPos) < 0.03) {
            st.transitioning = false;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        if (controls.autoRotate) {
          renderDirty = true;
        }
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      if (sceneStateRef.current) sceneStateRef.current.transitioning = false;
    });

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    sceneStateRef.current = {
      scene,
      camera,
      controls,
      canvas,
      textures,
      rig: null,
      isSoftwareGl,
      desiredPos,
      desiredTarget,
      transitioning: false,
      requestRender,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      if (sceneStateRef.current?.rig) {
        sceneStateRef.current.rig.dispose();
      }
      textures.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      pillarGeo.dispose();
      pillarMat.dispose();
      gantryGeo.dispose();
      ledMat.dispose();
      lightStrip.geometry.dispose();
      envRT.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      sceneStateRef.current = null;
    };
  }, [autoRotate]);

  // Rebuild 3D vehicle rig whenever vehicle or customization changes
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;

    if (st.rig) {
      st.scene.remove(st.rig.chassisGroup);
      st.rig.wheelGroups.forEach((wg) => st.scene.remove(wg));
      st.rig.dispose();
      st.rig = null;
    }

    const rig = buildOffroadVehicleModel(vehicle, customization, st.textures, false);
    const tireOpt = TIRE_TYPE_OPTIONS.find((t) => t.id === customization.tireType) ?? TIRE_TYPE_OPTIONS[0];
    const liftOpt = SUSPENSION_LIFT_OPTIONS.find((l) => l.id === customization.suspensionLift) ?? SUSPENSION_LIFT_OPTIONS[0];
    const effRadius = vehicle.wheelRadius + tireOpt.radiusBonus;
    const effRest = vehicle.suspensionRestLength + liftOpt.liftMeters;
    const chassisY = effRadius + effRest * 0.78 - vehicle.wheels[0].connectionPoint.y;

    rig.chassisGroup.position.set(0, chassisY, 0);
    st.scene.add(rig.chassisGroup);

    vehicle.wheels.forEach((w, i) => {
      const wg = rig.wheelGroups[i];
      wg.position.set(w.connectionPoint.x, effRadius, w.connectionPoint.z);
      if (w.isFront) wg.rotation.y = 0.22;
      st.scene.add(wg);
    });

    rig.headlightSpots.forEach((s) => (s.visible = headlightsOn));
    if (rig.auxSpot) rig.auxSpot.visible = headlightsOn;
    rig.headlightMaterial.emissiveIntensity = headlightsOn ? 1.8 : 0.08;

    st.rig = rig;
    st.requestRender();
  }, [vehicle, customization, headlightsOn]);

  // Smooth camera preset transitions
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;
    const preset = CAMERA_PRESETS[cameraPreset];
    st.desiredPos.set(...preset.pos);
    st.desiredTarget.set(...preset.target);
    st.transitioning = true;
    st.requestRender();
  }, [cameraPreset]);

  // Toggle touch orbit mode cleanly between vertical-scroll friendly and full 360+pinch inspection
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;
    st.canvas.style.touchAction = freeOrbit ? 'none' : 'pan-y';
    st.controls.enableZoom = freeOrbit;
  }, [freeOrbit]);

  const handleStepZoom = (factor: number) => {
    const st = sceneStateRef.current;
    if (!st) return;
    const offset = st.camera.position.clone().sub(st.controls.target);
    const nextLen = THREE.MathUtils.clamp(offset.length() * factor, 3.2, 10.5);
    offset.setLength(nextLen);
    st.camera.position.copy(st.controls.target).add(offset);
    st.desiredPos.copy(st.camera.position);
    st.transitioning = false;
    st.controls.update();
    st.requestRender();
  };

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5">
        {isTouchHardware && (
          <button
            type="button"
            onClick={() => setFreeOrbit((v) => !v)}
            aria-pressed={freeOrbit}
            className={`flex h-9 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              freeOrbit
                ? 'border-[#A5C96B] bg-[#A5C96B] text-[#101311]'
                : 'border-white/15 bg-[#101311]/90 text-[#F3F4EF]'
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
            <span>{freeOrbit ? '360° Lock ON' : '360° Orbit'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => handleStepZoom(0.84)}
          aria-label="Zoom in 3D view"
          className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-[#101311]/90 text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => handleStepZoom(1.18)}
          aria-label="Zoom out 3D view"
          className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-[#101311]/90 text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
