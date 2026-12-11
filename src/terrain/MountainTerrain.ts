import * as THREE from 'three';
import { mulberry32 } from '../utils/noise';
import {
  BRIDGE_SPECS,
  HALF_WORLD,
  TRAIL_ROUTES,
  WATER_LEVEL,
  WATERFALL_SPEC,
  WORLD_SIZE,
  getRiverCenterX,
  getRiverDistance,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainSurfaceType,
  getTrailFactor,
  getWaterSurfaceLevelAt,
  getWorldBiome,
} from './TerrainSampler';
import { ProceduralTextureSet } from '../utils/proceduralTextures';

export const TERRAIN_SEGMENTS = 264; // 265x265 grid across 2048m -> ~7.75m cell + high-freq normal map

export interface StaticRockColliderData {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface StaticBoxColliderData {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  friction?: number;
  rotY?: number;
  isOverhead?: boolean;
}

export interface StaticTreeColliderData {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

export interface WinchAnchorData {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'tree' | 'boulder' | 'bridge' | 'post';
  label: string;
}

export interface MountainWorldAssets {
  group: THREE.Group;
  heightsColumnMajor: Float32Array;
  rockColliders: StaticRockColliderData[];
  treeColliders: StaticTreeColliderData[];
  boxColliders: StaticBoxColliderData[];
  winchAnchors: WinchAnchorData[];
  waterMesh: THREE.Mesh;
  waterfallMaterial: THREE.ShaderMaterial;
  foliageWindMaterials: THREE.MeshStandardMaterial[];
  updateAnimation: (
    elapsedSec: number,
    dt: number,
    vehicleWaterPos?: { x: number; z: number; active: boolean },
    camUnderwater?: boolean,
  ) => void;
  dispose: () => void;
}

function addWindShader(mat: THREE.MeshStandardMaterial, swayAmp: number, heightPivot: number): void {
  mat.userData.uTime = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = mat.userData.uTime;
    shader.vertexShader =
      `uniform float uWindTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hMask = clamp((position.y - ${heightPivot.toFixed(2)}) * 0.18, 0.0, 1.0);
        float sway = sin(uWindTime * 1.9 + position.x * 0.6 + position.z * 0.4) * ${swayAmp.toFixed(3)};
        transformed.x += sway * hMask;
        transformed.z += sway * 0.45 * hMask;`,
      );
  };
}

export function buildMountainWorld(
  textures: ProceduralTextureSet,
  mobileOptimized = false,
): MountainWorldAssets {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const vertsPerSide = TERRAIN_SEGMENTS + 1;
  const vertexCount = vertsPerSide * vertsPerSide;

  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const heightsColumnMajor = new Float32Array(vertexCount);

  // Biome & surface palette
  const cGrass = new THREE.Color('#3b5b31');
  const cDryGrass = new THREE.Color('#5a6738');
  const cForestMoss = new THREE.Color('#28462a');
  const cDirt = new THREE.Color('#6f553b');
  const cGravel = new THREE.Color('#77736a');
  const cSand = new THREE.Color('#c2a577');
  const cCanyonSand = new THREE.Color('#b67247');
  const cCanyonRock = new THREE.Color('#8e5339');
  const cAsphalt = new THREE.Color('#353a3d');
  const cMud = new THREE.Color('#3a2c1e');
  const cRock = new THREE.Color('#5d6166');
  const cDarkRock = new THREE.Color('#3b3e42');
  const cSnow = new THREE.Color('#e1e8ee');
  const cWork = new THREE.Color();
  const tmpNormal = new THREE.Vector3();

  for (let row = 0; row < vertsPerSide; row++) {
    const z = -HALF_WORLD + (row / TERRAIN_SEGMENTS) * WORLD_SIZE;
    for (let col = 0; col < vertsPerSide; col++) {
      const x = -HALF_WORLD + (col / TERRAIN_SEGMENTS) * WORLD_SIZE;
      const y = getTerrainHeight(x, z);

      const vIdx = row * vertsPerSide + col;
      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;

      uvs[vIdx * 2] = col / TERRAIN_SEGMENTS;
      uvs[vIdx * 2 + 1] = row / TERRAIN_SEGMENTS;
      heightsColumnMajor[col * vertsPerSide + row] = y;

      getTerrainNormal(x, z, tmpNormal);
      const slope = 1 - tmpNormal.y;
      const trail = getTrailFactor(x, z);
      const riverDist = getRiverDistance(x, z);
      const poolDist = Math.hypot(x - WATERFALL_SPEC.poolX, z - WATERFALL_SPEC.poolZ);
      const bogDist = Math.hypot(x - 545, z + 145);
      const biome = getWorldBiome(x, z, y);

      const grassMix = Math.sin(x * 0.035) * Math.cos(z * 0.035) * 0.5 + 0.5;
      if (biome === 'canyon') {
        cWork.copy(cCanyonSand).lerp(cDryGrass, grassMix * 0.25);
      } else if (biome === 'forest') {
        cWork.copy(cForestMoss).lerp(cGrass, grassMix * 0.45);
      } else {
        cWork.copy(cGrass).lerp(cDryGrass, grassMix * 0.5);
      }

      if (trail > 0.01 && trail <= 0.55) {
        cWork.lerp(biome === 'canyon' ? cCanyonRock : cGravel, Math.min(1, trail * 1.4));
      }
      if (trail > 0.25) {
        cWork.lerp(biome === 'canyon' ? cCanyonSand : cDirt, Math.min(1, (trail - 0.15) * 1.05));
      }

      // Basecamp asphalt staging pad
      const padDist = Math.hypot(x, z + 6);
      if (padDist < 16) {
        const padT = Math.max(0, Math.min(1, (16 - padDist) / 2.8));
        cWork.lerp(cAsphalt, padT * 0.92);
      }

      // Riverbanks, Waterfall Plunge Pool & Deep Mud Bog
      if (y < WATER_LEVEL + 2.0 && (riverDist < 38 || poolDist < 36)) {
        const sandT = Math.max(0, Math.min(1, (WATER_LEVEL + 2.0 - y) / 1.5));
        cWork.lerp(cSand, sandT * 0.85);
      }
      if ((y < WATER_LEVEL + 0.7 && (riverDist < 28 || poolDist < 30)) || bogDist < 34) {
        const mudWeight = bogDist < 34 ? Math.max(0, 1 - bogDist / 34) : Math.max(0, Math.min(1, (WATER_LEVEL + 0.7 - y) / 1.1));
        cWork.lerp(cMud, mudWeight * 0.94);
      }

      if (slope > 0.14) {
        const rockT = Math.min(1, (slope - 0.14) / 0.18);
        const cliffTone = biome === 'canyon' ? cCanyonRock : y > 36 ? cDarkRock : cRock;
        cWork.lerp(cliffTone, rockT);
      }

      if (y > 46 && slope < 0.36) {
        const snowT = Math.min(1, (y - 46) / 14) * (1 - Math.max(0, (slope - 0.16) / 0.2));
        cWork.lerp(cSnow, snowT * 0.94);
      }

      colors[vIdx * 3] = cWork.r;
      colors[vIdx * 3 + 1] = cWork.g;
      colors[vIdx * 3 + 2] = cWork.b;
    }
  }

  const indices = new Uint32Array(TERRAIN_SEGMENTS * TERRAIN_SEGMENTS * 6);
  let idx = 0;
  for (let row = 0; row < TERRAIN_SEGMENTS; row++) {
    for (let col = 0; col < TERRAIN_SEGMENTS; col++) {
      const a = row * vertsPerSide + col;
      const b = a + 1;
      const c = (row + 1) * vertsPerSide + col;
      const d = c + 1;

      indices[idx++] = a;
      indices[idx++] = c;
      indices[idx++] = b;

      indices[idx++] = b;
      indices[idx++] = c;
      indices[idx++] = d;
    }
  }

  const terrainGeo = track(new THREE.BufferGeometry());
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  terrainGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrainDetailMap,
      normalMap: textures.terrainNormalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: textures.terrainRoughnessMap,
      roughness: 0.9,
      metalness: 0.03,
    }),
  );

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  // =====================================================================
  // 2. ANIMATED RIVER WATER, DEPTH ABSORPTION, FOAM, WAKE & WATERFALL SHADER
  // =====================================================================
  const depthRes = 256;
  const depthBytes = new Uint8Array(depthRes * depthRes * 4);
  for (let row = 0; row < depthRes; row++) {
    const wz = -HALF_WORLD + (row / (depthRes - 1)) * WORLD_SIZE;
    for (let col = 0; col < depthRes; col++) {
      const wx = -HALF_WORLD + (col / (depthRes - 1)) * WORLD_SIZE;
      const surfY = getWaterSurfaceLevelAt(wx, wz);
      const bedY = getTerrainHeight(wx, wz);
      const waterSurface = surfY ?? WATER_LEVEL;
      const depthM = Math.max(0, waterSurface - bedY);
      const px = (row * depthRes + col) * 4;
      depthBytes[px] = Math.min(255, Math.round((depthM / 6.0) * 255));
      depthBytes[px + 1] = surfY !== null ? 255 : 0;
      depthBytes[px + 2] = 0;
      depthBytes[px + 3] = 255;
    }
  }
  const waterDepthTex = track(
    new THREE.DataTexture(depthBytes, depthRes, depthRes, THREE.RGBAFormat, THREE.UnsignedByteType),
  );
  waterDepthTex.minFilter = THREE.LinearFilter;
  waterDepthTex.magFilter = THREE.LinearFilter;
  waterDepthTex.wrapS = THREE.ClampToEdgeWrapping;
  waterDepthTex.wrapT = THREE.ClampToEdgeWrapping;
  waterDepthTex.needsUpdate = true;

  const waterCorridorWidth = 640;
  const waterGeo = track(
    new THREE.PlaneGeometry(
      waterCorridorWidth,
      WORLD_SIZE,
      mobileOptimized ? 44 : 84,
      mobileOptimized ? 64 : 112,
    ),
  );
  waterGeo.rotateX(-Math.PI / 2);
  const waterTimeUniform = { value: 0 };
  const waterVehicleUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  const waterCamSubmergedUniform = { value: 0 };

  const waterMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#1d5866'),
      normalMap: textures.waterNormalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.08,
      metalness: 0.12,
      envMapIntensity: mobileOptimized ? 1.15 : 1.45,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
      clearcoat: mobileOptimized ? 0 : 0.75,
      clearcoatRoughness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterTimeUniform;
    shader.uniforms.uWaterDepthTex = { value: waterDepthTex };
    shader.uniforms.uWaterVehicle = waterVehicleUniform;
    shader.uniforms.uCamSubmerged = waterCamSubmergedUniform;

    shader.vertexShader =
      `uniform float uWaterTime;\nvarying vec3 vWaterWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosTmp = modelMatrix * vec4(transformed, 1.0);
        float wave = sin(wPosTmp.x * 0.22 + uWaterTime * 1.9) * cos(wPosTmp.z * 0.18 + uWaterTime * 1.5) * 0.048;
        float swell = sin((wPosTmp.x + wPosTmp.z) * 0.08 - uWaterTime * 1.1) * 0.024;
        transformed.y += wave + swell;
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader =
      `uniform float uWaterTime;\nuniform sampler2D uWaterDepthTex;\nuniform vec4 uWaterVehicle;\nuniform float uCamSubmerged;\nvarying vec3 vWaterWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 dUv = clamp((vWaterWorldPos.xz + 1024.0) / 2048.0, 0.001, 0.999);
        vec2 dSample = texture2D(uWaterDepthTex, dUv).rg;
        float waterDepthM = dSample.r * 6.0;

        // Beer-Lambert depth tint: clear turquoise shallows -> deep alpine river teal
        vec3 shallowTint = vec3(0.22, 0.56, 0.58);
        vec3 deepTint = vec3(0.04, 0.19, 0.26);
        float beerFactor = 1.0 - exp(-waterDepthM * 0.78);
        vec3 depthColor = mix(shallowTint, deepTint, beerFactor);

        // Animated shoreline foam & mid-depth caustics
        float ripplePattern = sin(vWaterWorldPos.x * 2.4 + uWaterTime * 2.6) * cos(vWaterWorldPos.z * 2.2 - uWaterTime * 2.1);
        float shoreBand = (1.0 - smoothstep(0.03, 0.44, waterDepthM)) * smoothstep(0.0, 0.04, waterDepthM);
        float foamMask = shoreBand * smoothstep(-0.15, 0.65, ripplePattern + 0.35);

        float caustic = sin(vWaterWorldPos.x * 1.85 + uWaterTime * 2.3) * sin(vWaterWorldPos.z * 1.95 - uWaterTime * 1.9);
        float causticMask = smoothstep(0.35, 0.95, caustic) * (1.0 - smoothstep(0.4, 2.4, waterDepthM)) * 0.18;

        // Vehicle water wake expanding rings when wading
        float wakeMask = 0.0;
        if (uWaterVehicle.w > 0.5) {
          float dVeh = length(vWaterWorldPos.xz - uWaterVehicle.xz);
          if (dVeh < 12.0) {
            float ringWave = sin(dVeh * 3.8 - uWaterTime * 7.5);
            float falloff = (1.0 - smoothstep(1.2, 12.0, dVeh)) * smoothstep(0.9, 2.0, dVeh);
            wakeMask = smoothstep(0.25, 0.92, ringWave) * falloff * 0.55;
          }
        }

        diffuseColor.rgb = mix(depthColor + vec3(causticMask * 0.45, causticMask * 0.85, causticMask), vec3(0.84, 0.93, 0.96), clamp(foamMask * 0.72 + wakeMask, 0.0, 0.92));

        // Realistic opacity curve: transparent shallows -> rich opaque deep channels
        float depthOpacity = mix(0.42, 0.92, clamp(beerFactor * 1.05, 0.0, 1.0));
        diffuseColor.a = clamp(max(depthOpacity, foamMask * 0.85 + wakeMask * 0.65), 0.38, 0.95);

        // When viewing upward from underwater, illuminate Snell's window surface sheen
        if (!gl_FrontFacing || uCamSubmerged > 0.5) {
          diffuseColor.rgb = mix(vec3(0.14, 0.44, 0.52), vec3(0.45, 0.82, 0.88), clamp(0.35 + caustic * 0.25 + wakeMask, 0.0, 1.0));
          diffuseColor.a = 0.72;
        }`,
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(-10, WATER_LEVEL, 0);
  waterMesh.receiveShadow = !mobileOptimized;
  waterMesh.renderOrder = 1;
  waterMesh.frustumCulled = true;
  group.add(waterMesh);

  // Upper Cascade Tarn Water Disc
  const upperWaterGeo = track(new THREE.CircleGeometry(WATERFALL_SPEC.upperLakeRadius + 4, mobileOptimized ? 24 : 36));
  upperWaterGeo.rotateX(-Math.PI / 2);
  const upperWaterMesh = new THREE.Mesh(upperWaterGeo, waterMat);
  upperWaterMesh.position.set(
    WATERFALL_SPEC.upperLakeX,
    WATERFALL_SPEC.upperWaterY,
    WATERFALL_SPEC.upperLakeZ,
  );
  upperWaterMesh.receiveShadow = !mobileOptimized;
  upperWaterMesh.renderOrder = 1;
  upperWaterMesh.frustumCulled = true;
  group.add(upperWaterMesh);

  // Cascading Waterfall Mesh connecting Upper Tarn lip to Lower Plunge Pool
  const wfTop = new THREE.Vector3(
    WATERFALL_SPEC.cliffTopX,
    WATERFALL_SPEC.upperWaterY + 0.1,
    WATERFALL_SPEC.cliffTopZ,
  );
  const wfBot = new THREE.Vector3(
    WATERFALL_SPEC.poolX + 12,
    WATER_LEVEL - 0.15,
    WATERFALL_SPEC.poolZ - 8,
  );
  const wfMid = wfTop.clone().lerp(wfBot, 0.5);
  wfMid.y += 3.2;

  const wfCurve = new THREE.CatmullRomCurve3([wfTop, wfMid, wfBot]);
  const wfSegs = 22;
  const wfWidth = 11.5;
  const wfPositions: number[] = [];
  const wfUvs: number[] = [];
  const wfIndices: number[] = [];
  const rightDir = new THREE.Vector3().subVectors(wfBot, wfTop).cross(new THREE.Vector3(0, 1, 0)).normalize();

  for (let i = 0; i <= wfSegs; i++) {
    const t = i / wfSegs;
    const p = wfCurve.getPoint(t);
    const spread = 1 + t * 0.45;
    const hw = wfWidth * 0.5 * spread;
    wfPositions.push(
      p.x - rightDir.x * hw, p.y, p.z - rightDir.z * hw,
      p.x + rightDir.x * hw, p.y, p.z + rightDir.z * hw,
    );
    wfUvs.push(0, t * 4, 1, t * 4);
    if (i < wfSegs) {
      const a = i * 2;
      wfIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const wfGeo = track(new THREE.BufferGeometry());
  wfGeo.setAttribute('position', new THREE.Float32BufferAttribute(wfPositions, 3));
  wfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wfUvs, 2));
  wfGeo.setIndex(wfIndices);
  wfGeo.computeVertexNormals();

  const waterfallMaterial = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        void main() {
          float flow = vUv.y - uTime * 2.4;
          float n1 = noise(vec2(vUv.x * 7.0, flow * 3.5));
          float n2 = noise(vec2(vUv.x * 14.0 - 0.5, flow * 6.5));
          float streak = smoothstep(0.35, 0.85, n1 * 0.6 + n2 * 0.55);
          float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float bottomFoam = smoothstep(3.1, 4.0, vUv.y) * 0.55;
          vec3 waterCol = mix(vec3(0.18, 0.48, 0.56), vec3(0.88, 0.95, 0.98), clamp(streak + bottomFoam, 0.0, 1.0));
          float alpha = clamp((0.52 + streak * 0.42 + bottomFoam) * edgeFade, 0.0, 0.92);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    }),
  );
  const waterfallMesh = new THREE.Mesh(wfGeo, waterfallMaterial);
  waterfallMesh.renderOrder = 2;
  group.add(waterfallMesh);

  // Subtle foaming ring on plunge pool base + river ford rapid foam streaks
  const foamRingGeo = track(new THREE.RingGeometry(4.5, 13.5, 28));
  foamRingGeo.rotateX(-Math.PI / 2);
  const foamRingMat = track(
    new THREE.MeshBasicMaterial({
      color: '#dceff4',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const foamRing = new THREE.Mesh(foamRingGeo, foamRingMat);
  foamRing.position.set(wfBot.x - 2, WATER_LEVEL + 0.08, wfBot.z + 2);
  foamRing.renderOrder = 2;
  group.add(foamRing);

  const fordFoamGeo = track(new THREE.RingGeometry(1.8, 7.2, 20));
  fordFoamGeo.rotateX(-Math.PI / 2);
  for (const fordZ of [-180, 360, 620]) {
    const fx = getRiverCenterX(fordZ);
    const fFoam = new THREE.Mesh(fordFoamGeo, foamRingMat);
    fFoam.position.set(fx, WATER_LEVEL + 0.06, fordZ);
    fFoam.scale.set(1.9, 1, 0.9);
    fFoam.renderOrder = 2;
    group.add(fFoam);
  }

  // =====================================================================
  // 3. ARCHITECTURAL RIVER BRIDGES (4 DISTINCT TYPES + RAPIER COLLIDERS)
  // =====================================================================
  const rockColliders: StaticRockColliderData[] = [];
  const treeColliders: StaticTreeColliderData[] = [];
  const boxColliders: StaticBoxColliderData[] = [];
  const winchAnchors: WinchAnchorData[] = [];

  const timberMat = track(new THREE.MeshStandardMaterial({ color: '#5c4128', roughness: 0.88 }));
  const darkTimberMat = track(new THREE.MeshStandardMaterial({ color: '#3b2919', roughness: 0.92 }));
  const steelBeamMat = track(new THREE.MeshStandardMaterial({ color: '#2b3235', roughness: 0.56, metalness: 0.68 }));
  const galvanizedSteelMat = track(new THREE.MeshStandardMaterial({ color: '#475259', roughness: 0.45, metalness: 0.74 }));
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: '#707375', roughness: 0.9, metalness: 0.05 }));
  const stoneMasonryMat = track(new THREE.MeshStandardMaterial({ color: '#645e56', roughness: 0.92, metalness: 0.04 }));
  const cableSteelMat = track(new THREE.MeshStandardMaterial({ color: '#8f98a0', roughness: 0.32, metalness: 0.86 }));

  for (const b of BRIDGE_SPECS) {
    const bridgeGrp = new THREE.Group();
    bridgeGrp.position.set(b.x, b.deckY, b.z);
    const halfLen = b.length * 0.5;
    const halfW = b.width * 0.5;

    // Shared Masonry / Concrete End-Abutment Blocks grounded into both riverbanks
    const abutGeo = track(new THREE.BoxGeometry(4.2, 4.8, b.width + 1.4));
    for (const sx of [-1, 1]) {
      const abut = new THREE.Mesh(abutGeo, b.style === 'timber' || b.style === 'stone-arch' ? stoneMasonryMat : concreteMat);
      abut.position.set(sx * (halfLen - 0.8), -2.4, 0);
      abut.receiveShadow = true;
      abut.castShadow = true;
      bridgeGrp.add(abut);

      // Register winch anchors at bridge portals
      winchAnchors.push({
        id: `bridge-${b.id}-${sx < 0 ? 'w' : 'e'}`,
        x: b.x + sx * (halfLen - 2.2),
        y: b.deckY + 0.95,
        z: b.z - halfW - 0.1,
        kind: 'bridge',
        label: `${b.name} (${sx < 0 ? 'West' : 'East'} Portal)`,
      });
    }

    if (b.style === 'timber') {
      // Heavy Timber Deck + Steel I-Beam Stringers + Timber Guardrails + Riverbed Pilings
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.42, b.width)), timberMat);
      deck.position.y = -0.21;
      deck.receiveShadow = true;
      deck.castShadow = true;
      bridgeGrp.add(deck);

      // Cross-plank rib cues
      const plankRibGeo = track(new THREE.BoxGeometry(0.32, 0.03, b.width - 0.4));
      for (let px = -halfLen + 1.2; px <= halfLen - 1.2; px += 1.6) {
        const rib = new THREE.Mesh(plankRibGeo, darkTimberMat);
        rib.position.set(px, 0.01, 0);
        rib.receiveShadow = true;
        bridgeGrp.add(rib);
      }

      for (const sz of [-1, 1]) {
        const girder = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.55, 0.3)), steelBeamMat);
        girder.position.set(0, -0.25, sz * (halfW + 0.05));
        girder.castShadow = true;
        bridgeGrp.add(girder);

        const rail = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.15, 0.16)), timberMat);
        rail.position.set(0, 0.78, sz * (halfW + 0.08));
        rail.castShadow = true;
        bridgeGrp.add(rail);

        for (let px = -halfLen + 2; px <= halfLen - 2; px += 4.2) {
          const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.96, 0.2)), darkTimberMat);
          post.position.set(px, 0.38, sz * (halfW + 0.08));
          post.castShadow = true;
          bridgeGrp.add(post);
        }

        for (const px of [-b.length * 0.32, 0, b.length * 0.32]) {
          const piling = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.4, 6.8, 8)), darkTimberMat);
          piling.position.set(px, -3.5, sz * (halfW * 0.78));
          piling.castShadow = true;
          bridgeGrp.add(piling);
        }
      }
    } else if (b.style === 'stone-arch') {
      // Granite Masonry Deck + Triple Segmented Stone Arches + Parapet Walls + Cutwater Piers
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.44, b.width)), concreteMat);
      deck.position.y = -0.22;
      deck.receiveShadow = true;
      deck.castShadow = true;
      bridgeGrp.add(deck);

      const bayOffsets = [-b.length * 0.31, 0, b.length * 0.31];
      const archRadius = b.length * 0.145;
      for (const bayX of bayOffsets) {
        // Segmented masonry arch ring beneath deck
        for (let aIdx = 0; aIdx < 9; aIdx++) {
          const ang = (aIdx / 8) * Math.PI;
          const vx = bayX - Math.cos(ang) * archRadius;
          const vy = -4.2 + Math.sin(ang) * 3.85;
          const voussoir = new THREE.Mesh(
            track(new THREE.BoxGeometry(2.05, 0.72, b.width + 0.2)),
            stoneMasonryMat,
          );
          voussoir.position.set(vx, vy, 0);
          voussoir.rotation.z = Math.PI * 0.5 - ang;
          voussoir.castShadow = true;
          voussoir.receiveShadow = true;
          bridgeGrp.add(voussoir);
        }
      }

      // Twin mid-river masonry cutwater piers
      for (const pierX of [-b.length * 0.16, b.length * 0.16]) {
        const pier = new THREE.Mesh(
          track(new THREE.BoxGeometry(2.4, 7.2, b.width + 1.0)),
          stoneMasonryMat,
        );
        pier.position.set(pierX, -3.8, 0);
        pier.castShadow = true;
        pier.receiveShadow = true;
        bridgeGrp.add(pier);
      }

      // Low granite parapet walls + steel cap handrail
      for (const sz of [-1, 1]) {
        const parapet = new THREE.Mesh(
          track(new THREE.BoxGeometry(b.length, 0.68, 0.34)),
          stoneMasonryMat,
        );
        parapet.position.set(0, 0.24, sz * (halfW + 0.15));
        parapet.castShadow = true;
        parapet.receiveShadow = true;
        bridgeGrp.add(parapet);

        const capRail = new THREE.Mesh(
          track(new THREE.BoxGeometry(b.length, 0.1, 0.12)),
          steelBeamMat,
        );
        capRail.position.set(0, 0.76, sz * (halfW + 0.15));
        bridgeGrp.add(capRail);
      }
    } else if (b.style === 'steel-truss') {
      // Heavy Steel Deck + Pratt Overhead Truss Portal & Diagonal Web Struts + Concrete Piers
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.42, b.width)), steelBeamMat);
      deck.position.y = -0.21;
      deck.receiveShadow = true;
      deck.castShadow = true;
      bridgeGrp.add(deck);

      // Asphalt/concrete driving surface slab on steel deck
      const roadSlab = new THREE.Mesh(track(new THREE.BoxGeometry(b.length - 0.2, 0.06, b.width - 0.3)), concreteMat);
      roadSlab.position.y = 0.01;
      roadSlab.receiveShadow = true;
      bridgeGrp.add(roadSlab);

      const trussHeight = 4.5;
      const bays = 8;
      const bayLen = (b.length - 4) / bays;
      const startX = -(b.length - 4) * 0.5;

      for (const sz of [-1, 1]) {
        const railZ = sz * (halfW + 0.14);
        const topChord = new THREE.Mesh(track(new THREE.BoxGeometry(b.length - 4, 0.24, 0.24)), galvanizedSteelMat);
        topChord.position.set(0, trussHeight, railZ);
        topChord.castShadow = true;
        bridgeGrp.add(topChord);

        const botChord = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.45, 0.28)), galvanizedSteelMat);
        botChord.position.set(0, -0.15, railZ);
        botChord.castShadow = true;
        bridgeGrp.add(botChord);

        const guard = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.16, 0.16)), galvanizedSteelMat);
        guard.position.set(0, 0.72, railZ);
        bridgeGrp.add(guard);

        for (let bi = 0; bi <= bays; bi++) {
          const px = startX + bi * bayLen;
          const vert = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, trussHeight, 0.22)), galvanizedSteelMat);
          vert.position.set(px, trussHeight * 0.5, railZ);
          vert.castShadow = true;
          bridgeGrp.add(vert);

          if (bi < bays) {
            const diagLen = Math.hypot(bayLen, trussHeight);
            const diag = new THREE.Mesh(track(new THREE.BoxGeometry(diagLen, 0.15, 0.15)), steelBeamMat);
            diag.position.set(px + bayLen * 0.5, trussHeight * 0.5, railZ);
            const dir = bi < bays / 2 ? 1 : -1;
            diag.rotation.z = dir * Math.atan2(trussHeight, bayLen);
            diag.castShadow = true;
            bridgeGrp.add(diag);
          }
        }
      }

      // Overhead portal & cross-tie beams (well above 4.3m clearance)
      for (let bi = 0; bi <= bays; bi += 2) {
        const px = startX + bi * bayLen;
        const crossTie = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, b.width + 0.5)), galvanizedSteelMat);
        crossTie.position.set(px, trussHeight, 0);
        crossTie.castShadow = true;
        bridgeGrp.add(crossTie);
      }

      for (const pierX of [-b.length * 0.26, b.length * 0.26]) {
        const pier = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.68, 7.2, 10)), concreteMat);
        pier.position.set(pierX, -3.8, 0);
        pier.castShadow = true;
        bridgeGrp.add(pier);
      }
    } else {
      // 'suspension': Twin Tall Steel A-Frame Towers + Catenary Main Cables + Vertical Suspenders
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.42, b.width)), timberMat);
      deck.position.y = -0.21;
      deck.receiveShadow = true;
      deck.castShadow = true;
      bridgeGrp.add(deck);

      const towerXOffsets = [-b.length * 0.28, b.length * 0.28];
      const towerHeight = 6.9;

      for (const sz of [-1, 1]) {
        const railZ = sz * (halfW + 0.14);
        const girder = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.48, 0.26)), steelBeamMat);
        girder.position.set(0, -0.18, railZ);
        girder.castShadow = true;
        bridgeGrp.add(girder);

        const rail = new THREE.Mesh(track(new THREE.BoxGeometry(b.length, 0.14, 0.14)), galvanizedSteelMat);
        rail.position.set(0, 0.78, railZ);
        bridgeGrp.add(rail);

        for (let px = -halfLen + 2; px <= halfLen - 2; px += 4) {
          const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.9, 0.16)), galvanizedSteelMat);
          post.position.set(px, 0.36, railZ);
          bridgeGrp.add(post);
        }

        // Main catenary suspension cable spanning bank-to-tower-to-tower-to-bank
        const cableCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-halfLen - 1.2, 0.65, railZ),
          new THREE.Vector3(towerXOffsets[0], towerHeight, railZ),
          new THREE.Vector3(0, 2.25, railZ),
          new THREE.Vector3(towerXOffsets[1], towerHeight, railZ),
          new THREE.Vector3(halfLen + 1.2, 0.65, railZ),
        ]);
        const cableGeo = track(new THREE.TubeGeometry(cableCurve, 32, 0.085, 6, false));
        const cableMesh = new THREE.Mesh(cableGeo, cableSteelMat);
        cableMesh.castShadow = true;
        bridgeGrp.add(cableMesh);

        // Vertical hanger suspender rods dropping from main cable to deck girder
        for (let s = 1; s < 16; s++) {
          const pt = cableCurve.getPoint(s / 16);
          const rodH = Math.max(0.2, pt.y - 0.1);
          const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, rodH, 5)), cableSteelMat);
          rod.position.set(pt.x, 0.1 + rodH * 0.5, railZ);
          bridgeGrp.add(rod);
        }

        // Tower legs & concrete footings
        for (const tx of towerXOffsets) {
          const towerCol = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, towerHeight + 5.2, 0.46)), galvanizedSteelMat);
          towerCol.position.set(tx, towerHeight * 0.5 - 2.6, railZ);
          towerCol.castShadow = true;
          bridgeGrp.add(towerCol);
        }
      }

      // High tower portal crossbeams (5.1m and 6.7m clearance)
      for (const tx of towerXOffsets) {
        for (const cy of [5.1, 6.7]) {
          const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.35, b.width + 0.6)), galvanizedSteelMat);
          beam.position.set(tx, cy, 0);
          beam.castShadow = true;
          bridgeGrp.add(beam);
        }
      }
    }

    group.add(bridgeGrp);

    // Physics deck & curb rail colliders (deck extends +7.5m onto flush bank apron to bridge heightfield cell gap seamlessly)
    boxColliders.push({
      x: b.x,
      y: b.deckY - 0.21,
      z: b.z,
      hx: halfLen + 7.5,
      hy: 0.21,
      hz: halfW,
      friction: 0.96,
    });
    for (const sz of [-1, 1]) {
      boxColliders.push({
        x: b.x,
        y: b.deckY + 0.45,
        z: b.z + sz * (halfW + 0.1),
        hx: halfLen,
        hy: 0.45,
        hz: 0.14,
        friction: 0.35,
      });
    }
  }

  // =====================================================================
  // 3B. HIGHLAND STONE ARCH PASS / ROCK TUNNEL (x=562, z=342)
  // =====================================================================
  {
    const tx = 562;
    const tz = 342;
    const ty = getTerrainHeight(tx, tz);
    // Align tunnel corridor cleanly along route segment (525, 415) -> (585, 272)
    const tunnelRotY = Math.atan2(585 - 525, 272 - 415);
    const tunnelGrp = new THREE.Group();
    tunnelGrp.position.set(tx, ty, tz);
    tunnelGrp.rotation.y = tunnelRotY;

    const tunnelStoneMat = track(new THREE.MeshStandardMaterial({ color: '#4f4e52', roughness: 0.94, metalness: 0.04 }));
    const lanternMat = track(
      new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 1.4,
        roughness: 0.3,
      }),
    );

    const wallOffsetX = 6.2; // Leaves 9.8m wide drivable inner lane between stone faces
    const tunnelLen = 19.0;
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 6.4, tunnelLen)), tunnelStoneMat);
      wall.position.set(sx * wallOffsetX, 3.0, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      tunnelGrp.add(wall);

      // Rugged outcrop buttress boulders along tunnel flanks
      for (const lz of [-6.8, 0, 6.8]) {
        const buttress = new THREE.Mesh(track(new THREE.DodecahedronGeometry(2.15, 0)), tunnelStoneMat);
        buttress.position.set(sx * (wallOffsetX + 0.6), 2.1, lz);
        buttress.scale.set(1.0, 1.35, 1.25);
        buttress.castShadow = true;
        tunnelGrp.add(buttress);
      }

      // Warm amber clearance lantern sconces at tunnel portals
      for (const lz of [-tunnelLen * 0.42, tunnelLen * 0.42]) {
        const lantern = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.42, 0.26)), lanternMat);
        lantern.position.set(sx * (wallOffsetX - 1.38), 3.15, lz);
        tunnelGrp.add(lantern);
      }

      // Rotated Rapier wall colliders strictly outside the 9.8m driving lane
      const localX = sx * wallOffsetX;
      const worldWallX = tx + localX * Math.cos(tunnelRotY);
      const worldWallZ = tz - localX * Math.sin(tunnelRotY);
      boxColliders.push({
        x: worldWallX,
        y: ty + 3.0,
        z: worldWallZ,
        hx: 1.3,
        hy: 3.1,
        hz: tunnelLen * 0.5,
        rotY: tunnelRotY,
        friction: 0.5,
      });
    }

    // Overhead Granite Stone Arch Lintel (>= 5.0m clear headroom)
    const archRoof = new THREE.Mesh(track(new THREE.BoxGeometry(15.2, 2.6, tunnelLen + 1.2)), tunnelStoneMat);
    archRoof.position.set(0, 6.4, 0);
    archRoof.castShadow = true;
    archRoof.receiveShadow = true;
    tunnelGrp.add(archRoof);

    // Sculpted craggy crest boulders crowning the rock arch
    for (const cx of [-4.2, -1.2, 1.8, 4.4]) {
      const cap = new THREE.Mesh(track(new THREE.DodecahedronGeometry(2.4, 0)), tunnelStoneMat);
      cap.position.set(cx, 7.9, (cx % 2) * 1.6);
      cap.scale.set(1.2, 0.8, 2.2);
      cap.castShadow = true;
      tunnelGrp.add(cap);
    }

    boxColliders.push({
      x: tx,
      y: ty + 6.4,
      z: tz,
      hx: 7.4,
      hy: 1.3,
      hz: tunnelLen * 0.5,
      rotY: tunnelRotY,
      isOverhead: true,
    });

    group.add(tunnelGrp);
  }

  // =====================================================================
  // 4. HIGHLAND TIMBER VILLAGE, BASECAMP SHED & EXPEDITION CAMPSITES
  // =====================================================================
  const wallWoodMat = track(new THREE.MeshStandardMaterial({ color: '#6b523b', roughness: 0.88 }));
  const roofMetalMat = track(new THREE.MeshStandardMaterial({ color: '#2b4036', roughness: 0.55, metalness: 0.45 }));
  const rustMetalMat = track(new THREE.MeshStandardMaterial({ color: '#5d3428', roughness: 0.7, metalness: 0.35 }));
  const tentMat = track(new THREE.MeshStandardMaterial({ color: '#d4872a', roughness: 0.85 }));
  const tentGreenMat = track(new THREE.MeshStandardMaterial({ color: '#4c6844', roughness: 0.88 }));

  const addCabin = (cx: number, cz: number, rotY: number, w: number, h: number, d: number, useRustRoof = false) => {
    const cy = getTerrainHeight(cx, cz);
    const cabin = new THREE.Group();
    cabin.position.set(cx, cy, cz);
    cabin.rotation.y = rotY;

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4)), steelBeamMat);
    base.position.y = 0.2;
    const walls = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), wallWoodMat);
    walls.position.y = 0.45 + h * 0.5;
    walls.castShadow = true;
    walls.receiveShadow = true;

    const roofGeo = track(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 1.85, 4));
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, useRustRoof ? rustMetalMat : roofMetalMat);
    roof.position.y = 0.45 + h + 0.88;
    roof.castShadow = true;

    cabin.add(base, walls, roof);
    group.add(cabin);

    boxColliders.push({
      x: cx,
      y: cy + 0.45 + h * 0.5,
      z: cz,
      hx: Math.max(w, d) * 0.48,
      hy: h * 0.55,
      hz: Math.max(w, d) * 0.48,
    });
  };

  // Basecamp Depot Service Garage Hut (well clear of spawn pad (0, -6)!)
  addCabin(-19, -15, 0.4, 6.5, 3.2, 5.2, false);
  addCabin(20, -18, -0.35, 5.4, 2.8, 4.4, true);

  // Highland Timber Village at (138, -112)
  addCabin(124, -104, 0.3, 6.2, 3.0, 5.0, false);
  addCabin(154, -102, -0.45, 5.8, 2.9, 4.8, true);
  addCabin(146, -132, 0.15, 7.2, 3.4, 5.5, false);
  addCabin(122, -128, 1.1, 4.8, 2.6, 4.4, true);

  // Remote Campsites (Timberline, Waterfall Plunge Overlook, Mesa Rim, Alpine Saddle)
  const campCoords: [number, number][] = [
    [-218, 134],
    [176, -248],
    [-695, -75],
    [515, 405],
  ];
  campCoords.forEach(([tx, tz], idxC) => {
    const ty = getTerrainHeight(tx, tz);
    const camp = new THREE.Group();
    camp.position.set(tx, ty, tz);

    const tent = new THREE.Mesh(
      track(new THREE.ConeGeometry(2.1, 1.85, 6)),
      idxC % 2 === 0 ? tentMat : tentGreenMat,
    );
    tent.position.set(0, 0.9, 0);
    tent.castShadow = true;

    const crate = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.75, 0.85)), timberMat);
    crate.position.set(2.6, 0.38, 1.1);
    crate.castShadow = true;

    const fireRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.55, 0.12, 6, 10)),
      steelBeamMat,
    );
    fireRing.rotation.x = Math.PI / 2;
    fireRing.position.set(2.2, 0.1, -1.4);

    camp.add(tent, crate, fireRing);
    group.add(camp);

    // Solid colliders for expedition tents and wooden supply crates
    boxColliders.push({
      x: tx,
      y: ty + 0.95,
      z: tz,
      hx: 1.55,
      hy: 1.05,
      hz: 1.55,
    });
    boxColliders.push({
      x: tx + 2.6,
      y: ty + 0.4,
      z: tz + 1.1,
      hx: 0.65,
      hy: 0.45,
      hz: 0.55,
    });
  });

  // =====================================================================
  // 5. VARIED MULTI-SPECIES INSTANCED FORESTS, BUSHES, LOGS & BOULDERS
  // =====================================================================
  const rand = mulberry32(4242);
  const foliageWindMaterials: THREE.MeshStandardMaterial[] = [];

  // A. Tall Alpine Pine Trees
  const maxPines = mobileOptimized ? 680 : 1250;
  const pineData: { x: number; y: number; z: number; scale: number; rotY: number; tint: THREE.Color }[] = [];
  // B. Broadleaf / River Valley & Forest Canopy Trees
  const maxBroadleaf = mobileOptimized ? 260 : 520;
  const broadData: { x: number; y: number; z: number; scale: number; rotY: number; tint: THREE.Color }[] = [];
  // C. Ground Bushes / Ferns
  const maxBushes = mobileOptimized ? 420 : 880;
  const bushData: { x: number; y: number; z: number; scale: number; rotY: number; tint: THREE.Color }[] = [];

  const isNearClearing = (x: number, z: number): boolean => {
    if (Math.hypot(x, z + 6) < 25) return true; // Basecamp pad
    if (Math.hypot(x - 138, z + 112) < 28) return true; // Timber Village
    if (Math.hypot(x - 562, z - 342) < 20) return true; // Highland Stone Arch Tunnel
    if (Math.hypot(x - 635, z - 185) < 16) return true; // Summit Beacon
    for (const b of BRIDGE_SPECS) {
      if (Math.abs(x - b.x) < b.length * 0.72 && Math.abs(z - b.z) < 15) return true;
    }
    return false;
  };

  for (let i = 0; i < 6200 && (pineData.length < maxPines || broadData.length < maxBroadleaf); i++) {
    const x = (rand() - 0.5) * 1680;
    const z = (rand() - 0.5) * 1680;
    if (isNearClearing(x, z)) continue;
    if (getTrailFactor(x, z) > 0.04) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.7 || y > 47) continue;

    getTerrainNormal(x, z, tmpNormal);
    if (tmpNormal.y < 0.84) continue;

    const biome = getWorldBiome(x, z, y);
    if (biome === 'canyon' && rand() > 0.14) continue; // Arid canyon has sparse hardy scrub/pines

    const shade = 0.78 + rand() * 0.42;
    const isWetZone = biome === 'river' || biome === 'forest';
    if (isWetZone && broadData.length < maxBroadleaf && rand() < 0.62) {
      broadData.push({
        x,
        y,
        z,
        scale: 0.78 + rand() * 0.82,
        rotY: rand() * Math.PI * 2,
        tint: new THREE.Color(0.2 * shade, 0.4 * shade, 0.17 * shade),
      });
    } else if (pineData.length < maxPines) {
      pineData.push({
        x,
        y,
        z,
        scale: 0.72 + rand() * 0.85,
        rotY: rand() * Math.PI * 2,
        tint: new THREE.Color(0.22 * shade, 0.36 * shade, 0.2 * shade),
      });
    }
  }

  for (let i = 0; i < 3600 && bushData.length < maxBushes; i++) {
    const x = (rand() - 0.5) * 1580;
    const z = (rand() - 0.5) * 1580;
    if (isNearClearing(x, z)) continue;
    if (getTrailFactor(x, z) > 0.12) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.25 || y > 42) continue;
    getTerrainNormal(x, z, tmpNormal);
    if (tmpNormal.y < 0.8) continue;

    const biome = getWorldBiome(x, z, y);
    const shade = 0.8 + rand() * 0.38;
    const tint =
      biome === 'canyon'
        ? new THREE.Color(0.45 * shade, 0.44 * shade, 0.26 * shade)
        : new THREE.Color(0.26 * shade, 0.44 * shade, 0.21 * shade);
    bushData.push({ x, y, z, scale: 0.65 + rand() * 0.95, rotY: rand() * Math.PI * 2, tint });
  }

  const dummy = new THREE.Object3D();

  // Pine Trees InstancedMeshes
  const pineTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.34, 3.4, 7));
  pineTrunkGeo.translate(0, 1.7, 0);
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.92 }));
  const foliageMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 }));
  addWindShader(foliageMat, 0.16, 2.2);
  foliageWindMaterials.push(foliageMat);

  const tier1Geo = track(new THREE.ConeGeometry(2.35, 4.4, 7));
  tier1Geo.translate(0, 4.4, 0);
  const tier2Geo = track(new THREE.ConeGeometry(1.78, 3.7, 7));
  tier2Geo.translate(0, 6.6, 0);
  const tier3Geo = track(new THREE.ConeGeometry(1.15, 2.9, 7));
  tier3Geo.translate(0, 8.6, 0);

  const pTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, pineData.length);
  const pT1Inst = new THREE.InstancedMesh(tier1Geo, foliageMat, pineData.length);
  const pT2Inst = new THREE.InstancedMesh(tier2Geo, foliageMat, pineData.length);
  const pT3Inst = new THREE.InstancedMesh(tier3Geo, foliageMat, pineData.length);
  pTrunkInst.castShadow = true;
  pT1Inst.castShadow = true;
  pT2Inst.castShadow = !mobileOptimized;
  pT3Inst.castShadow = !mobileOptimized;
  pT1Inst.receiveShadow = true;

  pineData.forEach((t, i) => {
    dummy.position.set(t.x, t.y - 0.25, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    pTrunkInst.setMatrixAt(i, dummy.matrix);
    pT1Inst.setMatrixAt(i, dummy.matrix);
    pT2Inst.setMatrixAt(i, dummy.matrix);
    pT3Inst.setMatrixAt(i, dummy.matrix);
    pT1Inst.setColorAt(i, t.tint);
    pT2Inst.setColorAt(i, t.tint);
    pT3Inst.setColorAt(i, t.tint);

    treeColliders.push({
      x: t.x,
      y: t.y - 0.55,
      z: t.z,
      radius: Math.max(0.32, 0.34 * t.scale),
      height: 4.1 * t.scale,
    });
    winchAnchors.push({
      id: `pine-${i}`,
      x: t.x,
      y: t.y + 0.95,
      z: t.z,
      kind: 'tree',
      label: 'Pine Trunk',
    });
  });
  [pTrunkInst, pT1Inst, pT2Inst, pT3Inst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  group.add(pTrunkInst, pT1Inst, pT2Inst, pT3Inst);

  // Broadleaf Woodland Trees InstancedMeshes
  if (broadData.length > 0) {
    const bTrunkGeo = track(new THREE.CylinderGeometry(0.22, 0.42, 4.2, 8));
    bTrunkGeo.translate(0, 2.1, 0);
    const canopyGeo1 = track(new THREE.DodecahedronGeometry(2.35, 1));
    canopyGeo1.translate(0, 5.4, 0);
    const canopyGeo2 = track(new THREE.DodecahedronGeometry(1.75, 1));
    canopyGeo2.translate(0.95, 6.2, 0.65);

    const bTrunkInst = new THREE.InstancedMesh(bTrunkGeo, trunkMat, broadData.length);
    const bCan1Inst = new THREE.InstancedMesh(canopyGeo1, foliageMat, broadData.length);
    const bCan2Inst = new THREE.InstancedMesh(canopyGeo2, foliageMat, broadData.length);
    bTrunkInst.castShadow = true;
    bCan1Inst.castShadow = true;
    bCan2Inst.castShadow = !mobileOptimized;
    bCan1Inst.receiveShadow = true;

    broadData.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.25, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      bTrunkInst.setMatrixAt(i, dummy.matrix);
      bCan1Inst.setMatrixAt(i, dummy.matrix);
      bCan2Inst.setMatrixAt(i, dummy.matrix);
      bCan1Inst.setColorAt(i, t.tint);
      bCan2Inst.setColorAt(i, t.tint);

      treeColliders.push({
        x: t.x,
        y: t.y - 0.55,
        z: t.z,
        radius: Math.max(0.38, 0.41 * t.scale),
        height: 4.9 * t.scale,
      });
      winchAnchors.push({
        id: `broad-${i}`,
        x: t.x,
        y: t.y + 1.05,
        z: t.z,
        kind: 'tree',
        label: 'Woodland Tree',
      });
    });
    [bTrunkInst, bCan1Inst, bCan2Inst].forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    });
    group.add(bTrunkInst, bCan1Inst, bCan2Inst);
  }

  // Instanced Ferns & Shrubs with wind sway
  if (bushData.length > 0) {
    const bushGeo = track(new THREE.DodecahedronGeometry(0.75, 1));
    bushGeo.scale(1.2, 0.72, 1.2);
    bushGeo.translate(0, 0.42, 0);
    const bushMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
    addWindShader(bushMat, 0.12, 0.1);
    foliageWindMaterials.push(bushMat);

    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushData.length);
    bushInst.receiveShadow = true;
    bushData.forEach((b, i) => {
      dummy.position.set(b.x, b.y - 0.08, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
      bushInst.setColorAt(i, b.tint);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.computeBoundingSphere();
    group.add(bushInst);
  }

  // Fallen Logs & Multi-scale Boulders
  const rockGeo = track(new THREE.DodecahedronGeometry(1.0, 1));
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = 0.82 + 0.34 * Math.sin(vx * 3.1 + vy * 2.4 + vz * 4.2);
    rPos.setXYZ(i, vx * n, vy * n * 0.76, vz * n);
  }
  rockGeo.computeVertexNormals();
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: textures.terrainNormalMap,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );

  const rockCount = mobileOptimized ? 260 : 440;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = !mobileOptimized;
  rockInst.receiveShadow = true;

  let placedRocks = 0;
  for (let i = 0; i < 2400 && placedRocks < rockCount; i++) {
    const x = (rand() - 0.5) * 1580;
    const z = (rand() - 0.5) * 1580;
    if (isNearClearing(x, z)) continue;
    // Keep trails and river crossing approaches completely clear of obstructing boulders
    if (getTrailFactor(x, z) > 0.04) continue;

    const surface = getTerrainSurfaceType(x, z);
    if (surface === 'grass' && rand() > 0.28) continue;

    const y = getTerrainHeight(x, z);
    const biome = getWorldBiome(x, z, y);
    const scale = 0.75 + rand() * 2.6;
    dummy.position.set(x, y + scale * 0.22, z);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.set(scale * (0.9 + rand() * 0.38), scale * (0.68 + rand() * 0.32), scale * (0.9 + rand() * 0.38));
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);

    const shade = 0.7 + rand() * 0.38;
    const col =
      biome === 'canyon'
        ? new THREE.Color(0.56 * shade, 0.34 * shade, 0.23 * shade)
        : new THREE.Color(0.42 * shade, 0.44 * shade, 0.46 * shade);
    rockInst.setColorAt(placedRocks, col);

    if (scale > 0.88) {
      rockColliders.push({ x, y: y + scale * 0.2, z, radius: scale * 0.72 });
      if (scale > 1.35) {
        winchAnchors.push({
          id: `boulder-${placedRocks}`,
          x,
          y: y + scale * 0.45,
          z,
          kind: 'boulder',
          label: 'Heavy Boulder',
        });
      }
    }
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // Fallen Mossy Logs scattered in forest & river valleys (kept strictly off trails & bridge zones)
  const logGeo = track(new THREE.CylinderGeometry(0.24, 0.3, 4.6, 8));
  logGeo.rotateZ(Math.PI / 2);
  const logInst = new THREE.InstancedMesh(logGeo, trunkMat, 48);
  logInst.castShadow = !mobileOptimized;
  logInst.receiveShadow = true;
  let placedLogs = 0;
  for (let i = 0; i < 600 && placedLogs < 48; i++) {
    const x = (rand() - 0.5) * 1400;
    const z = (rand() - 0.5) * 1400;
    if (isNearClearing(x, z) || getTrailFactor(x, z) > 0.04) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.5 || y > 32) continue;
    const logRotY = rand() * Math.PI;
    const logScale = 0.85 + rand() * 0.4;
    dummy.position.set(x, y + 0.18, z);
    dummy.rotation.set(0, logRotY, (rand() - 0.5) * 0.12);
    dummy.scale.setScalar(logScale);
    dummy.updateMatrix();
    logInst.setMatrixAt(placedLogs++, dummy.matrix);

    // 3 overlapping low cylinders along the fallen log give realistic crawl-over or bump physics
    const cosL = Math.cos(logRotY);
    const sinL = Math.sin(logRotY);
    for (const off of [-1.45, 0, 1.45]) {
      rockColliders.push({
        x: x + cosL * off * logScale,
        y: y + 0.18,
        z: z - sinL * off * logScale,
        radius: 0.28 * logScale,
      });
    }
  }
  logInst.count = placedLogs;
  logInst.instanceMatrix.needsUpdate = true;
  logInst.computeBoundingSphere();
  group.add(logInst);

  // Dedicated Heavy-Duty Trail Winch Recovery Anchor Posts at tricky mud, ford & alpine zones
  const recoveryPosts: { x: number; z: number; label: string }[] = [
    { x: 14, z: -16, label: 'Basecamp Practice Anchor' },
    { x: 518, z: -155, label: 'Mud Bog West Anchor' },
    { x: 545, z: -129, label: 'Deep Mud Center Anchor' },
    { x: 572, z: -152, label: 'Mud Bog East Anchor' },
    { x: 604, z: -108, label: 'Logging Climb Anchor' },
    { x: getRiverCenterX(-180) - 24, z: -187, label: 'West Ford West Anchor' },
    { x: getRiverCenterX(-180) + 24, z: -173, label: 'West Ford East Anchor' },
    { x: getRiverCenterX(360) - 24, z: 353, label: 'Mid-Valley Ford West Anchor' },
    { x: getRiverCenterX(360) + 24, z: 367, label: 'Mid-Valley Ford East Anchor' },
    { x: 180, z: -252, label: 'Cascade Slope Anchor' },
    { x: 199, z: -279, label: 'Cascade Overlook Anchor' },
    { x: 512, z: 425, label: 'Alpine Snow Saddle Anchor' },
    { x: 552, z: 356, label: 'Stone Arch South Anchor' },
    { x: 574, z: 326, label: 'Stone Arch North Anchor' },
    { x: 606, z: 226, label: 'Summit Ridge Anchor' },
    { x: -362, z: 184, label: 'Canyon Climb Anchor' },
    { x: -518, z: 174, label: 'Canyon Wash Anchor' },
  ];
  const wPostGeo = track(new THREE.CylinderGeometry(0.16, 0.2, 1.55, 8));
  wPostGeo.translate(0, 0.775, 0);
  const wCapGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 8));
  wCapGeo.translate(0, 1.44, 0);
  const wCapMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    }),
  );
  const wPostInst = new THREE.InstancedMesh(wPostGeo, steelBeamMat, recoveryPosts.length);
  const wCapInst = new THREE.InstancedMesh(wCapGeo, wCapMat, recoveryPosts.length);
  wPostInst.castShadow = !mobileOptimized;
  recoveryPosts.forEach((rp, idxRp) => {
    const ry = getTerrainHeight(rp.x, rp.z);
    dummy.position.set(rp.x, ry - 0.12, rp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    wPostInst.setMatrixAt(idxRp, dummy.matrix);
    wCapInst.setMatrixAt(idxRp, dummy.matrix);
    treeColliders.push({
      x: rp.x,
      y: ry - 0.25,
      z: rp.z,
      radius: 0.24,
      height: 1.65,
    });
    winchAnchors.push({
      id: `post-${idxRp}`,
      x: rp.x,
      y: ry + 1.05,
      z: rp.z,
      kind: 'post',
      label: rp.label,
    });
  });
  wPostInst.instanceMatrix.needsUpdate = true;
  wCapInst.instanceMatrix.needsUpdate = true;
  wPostInst.computeBoundingSphere();
  wCapInst.computeBoundingSphere();
  group.add(wPostInst, wCapInst);

  // Trail Marker Reflector Posts placed cleanly on roadside shoulders (perpendicular to road tangent, never in lanes/bridges)
  const markerPoints: { x: number; z: number }[] = [];
  for (const r of TRAIL_ROUTES) {
    const wps = r.waypoints;
    for (let idxWp = 0; idxWp < wps.length; idxWp++) {
      if (idxWp % 2 !== 0 && idxWp !== wps.length - 1) continue;
      const prev = wps[Math.max(0, idxWp - 1)];
      const next = wps[Math.min(wps.length - 1, idxWp + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz);
      if (tLen < 1) {
        tx = 0;
        tz = 1;
      } else {
        tx /= tLen;
        tz /= tLen;
      }
      const side = idxWp % 4 === 0 ? 1 : -1;
      const px = wps[idxWp].x + -tz * side * 5.8;
      const pz = wps[idxWp].z + tx * side * 5.8;

      if (getTrailFactor(px, pz) > 0.16) continue;
      if (Math.hypot(px - 562, pz - 342) < 22) continue;
      if (BRIDGE_SPECS.some((b) => Math.abs(px - b.x) < b.length * 0.56 + 6 && Math.abs(pz - b.z) < 9.5)) continue;
      if (getTerrainHeight(px, pz) < WATER_LEVEL + 0.35) continue;

      markerPoints.push({ x: px, z: pz });
    }
  }
  const postGeo = track(new THREE.CylinderGeometry(0.07, 0.08, 1.35, 8));
  postGeo.translate(0, 0.675, 0);
  const postMat = track(new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.88 }));
  const reflectorGeo = track(new THREE.BoxGeometry(0.16, 0.1, 0.16));
  reflectorGeo.translate(0, 1.2, 0);
  const reflectorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.5,
      roughness: 0.3,
    }),
  );

  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, markerPoints.length));
  const reflInst = new THREE.InstancedMesh(reflectorGeo, reflectorMat, Math.max(1, markerPoints.length));
  postInst.castShadow = false;
  markerPoints.forEach((mp, i) => {
    const py = getTerrainHeight(mp.x, mp.z);
    dummy.position.set(mp.x, py - 0.1, mp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
    reflInst.setMatrixAt(i, dummy.matrix);
    treeColliders.push({
      x: mp.x,
      y: py - 0.2,
      z: mp.z,
      radius: 0.16,
      height: 1.5,
    });
  });
  postInst.instanceMatrix.needsUpdate = true;
  reflInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  reflInst.computeBoundingSphere();
  group.add(postInst, reflInst);

  // Summit Lookout Radio Beacon at peak (635, 185)
  const sy = getTerrainHeight(635, 185);
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(635, sy, 185);
  const pad = new THREE.Mesh(
    track(new THREE.CylinderGeometry(4.5, 5.0, 0.38, 14)),
    track(new THREE.MeshStandardMaterial({ color: '#4d463e', roughness: 0.9 })),
  );
  pad.position.y = 0.15;
  pad.receiveShadow = true;
  const mast = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.09, 0.15, 8.2, 8)),
    track(new THREE.MeshStandardMaterial({ color: '#b8bec2', metalness: 0.72, roughness: 0.28 })),
  );
  mast.position.set(3.4, 4.1, 0);
  mast.castShadow = true;
  const flag = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.5, 0.9, 0.05)),
    track(new THREE.MeshStandardMaterial({ color: '#A5C96B', roughness: 0.65 })),
  );
  flag.position.set(4.15, 7.5, 0);
  beaconGroup.add(pad, mast, flag);
  group.add(beaconGroup);

  // Solid colliders for Summit Radio Beacon mast & pad step
  treeColliders.push({
    x: 638.4,
    y: sy - 0.3,
    z: 185,
    radius: 0.28,
    height: 8.4,
  });

  const updateAnimation = (
    elapsedSec: number,
    dt: number,
    vehicleWaterPos?: { x: number; z: number; active: boolean },
    camUnderwater = false,
  ) => {
    // Scroll river normal ripples downstream (+Z direction) & advance vertex wave ripples
    textures.waterNormalMap.offset.x = (elapsedSec * 0.028) % 1;
    textures.waterNormalMap.offset.y = (elapsedSec * 0.068) % 1;
    waterTimeUniform.value = elapsedSec;
    if (vehicleWaterPos) {
      waterVehicleUniform.value.set(
        vehicleWaterPos.x,
        0,
        vehicleWaterPos.z,
        vehicleWaterPos.active ? 1 : 0,
      );
    }
    waterCamSubmergedUniform.value = camUnderwater ? 1 : 0;

    waterfallMaterial.uniforms.uTime.value = elapsedSec;
    foamRing.scale.setScalar(1 + Math.sin(elapsedSec * 3.2) * 0.06);
    foamRing.rotation.y += dt * 0.25;

    for (const fm of foliageWindMaterials) {
      if (fm.userData.uTime) {
        fm.userData.uTime.value = elapsedSec;
      }
    }
  };

  return {
    group,
    heightsColumnMajor,
    rockColliders,
    treeColliders,
    boxColliders,
    winchAnchors,
    waterMesh,
    waterfallMaterial,
    foliageWindMaterials,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// Re-export helper so callers don't need extra imports
export { getRiverCenterX };
