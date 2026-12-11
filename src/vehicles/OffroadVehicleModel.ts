import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
} from './configs/types';
import { ProceduralTextureSet } from '../utils/proceduralTextures';

export interface VehicleVisualRig {
  chassisGroup: THREE.Group;
  wheelGroups: THREE.Group[];
  wheelSpinMeshes: THREE.Group[];
  steeringWheelMesh: THREE.Group;
  transferLeverMesh: THREE.Group;
  rpmNeedlePivot: THREE.Group;
  speedNeedlePivot: THREE.Group;
  headlightSpots: THREE.SpotLight[];
  auxSpot: THREE.SpotLight | null;
  headlightGlowMeshes: THREE.Mesh[];
  taillightMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  reverseLightMaterial: THREE.MeshStandardMaterial;
  leftIndicatorMaterial: THREE.MeshStandardMaterial;
  rightIndicatorMaterial: THREE.MeshStandardMaterial;
  tailpipeLocalPos?: THREE.Vector3;
  winchMountLocalPos?: THREE.Vector3;
  driveshafts?: THREE.Mesh[];
  updateSurfaceWear?: (dirtLevel: number, wetness: number, mudTintHex?: string) => void;
  updateCockpitDisplay?: (gearLabel: string, driveMode: string, diffLock: boolean) => void;
  dispose: () => void;
}

function createBeveledRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Generates a contoured 3D compound-curved automotive hood/bonnet BufferGeometry
 * with cross-car camber crown, longitudinal nose slope, and smooth rounded perimeter edge.
 */
function createCompoundHoodGeometry(
  width: number,
  length: number,
  thickness: number,
  noseDrop: number,
  crownHeight: number,
  edgeDrop: number,
): THREE.BufferGeometry {
  const segX = 16;
  const segZ = 14;
  const geo = new THREE.BoxGeometry(width, thickness, length, segX, 2, segZ);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width * 0.5;
  const hl = length * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const nx = THREE.MathUtils.clamp(x / Math.max(0.01, hw), -1, 1); // -1..1 across car width
    const nz = THREE.MathUtils.clamp((z + hl) / Math.max(0.01, length), 0, 1); // 0 (windshield cowl) -> 1 (front nose)

    // Cross-car crown + rounded shoulder roll-off
    const archX = (1 - nx * nx) * crownHeight;
    const shoulderDrop = Math.pow(Math.abs(nx), 2.8) * edgeDrop;
    // Longitudinal nose aerofoil slope + subtle front lip round
    const slopeZ = -Math.pow(nz, 1.45) * noseDrop;
    const frontLipDrop = nz > 0.85 ? -Math.pow((nz - 0.85) / 0.15, 2) * 0.045 : 0;

    // Slight plan-view taper toward nose
    const noseTaper = 1 - Math.pow(nz, 1.8) * 0.045;
    pos.setX(i, x * noseTaper);

    // Taper bottom thickness slightly at leading edge for clean panel gap
    const yOffset = archX - shoulderDrop + slopeZ + frontLipDrop;
    const yScale = y < 0 && nz > 0.78 ? 1 - (nz - 0.78) * 1.4 : 1;
    pos.setY(i, y * yScale + yOffset);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Compound-curved roof cap with cross-car crown, front brow, and smooth rear taper.
 */
function createCompoundRoofGeometry(
  width: number,
  length: number,
  thickness: number,
  crown = 0.048,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, thickness, length, 14, 2, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width * 0.5;
  const hl = length * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = THREE.MathUtils.clamp(x / Math.max(0.01, hw), -1, 1);
    const nz = THREE.MathUtils.clamp(z / Math.max(0.01, hl), -1, 1); // -1 rear .. +1 front

    const crownX = (1 - nx * nx) * crown;
    const crownZ = (1 - nz * nz * 0.85) * 0.028;
    const edgeBevel = Math.pow(Math.abs(nx), 3.2) * 0.035;
    const frontTaper = nz > 0 ? 1 - nz * 0.035 : 1 - Math.abs(nz) * 0.015;

    pos.setX(i, x * frontTaper);
    pos.setY(i, y + crownX + crownZ - edgeBevel);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a sculpted automotive side-body profile in (z, y) extruded along X,
 * complete with circular front & rear wheel well cutouts, rounded nose/tail corners,
 * and sculpted cross-section curvature (tucked sill -> flared hip -> inward beltline bevel).
 */
function createSideBodyGeometry(params: {
  frontZ: number;
  rearZ: number;
  frontWheelZ: number;
  rearWheelZ: number;
  archCenterY: number;
  archRadius: number;
  beltY: number;
  hoodFrontY: number;
  sillY: number;
  cabStartZ: number;
  cabEndZ: number;
  isPickup: boolean;
  isJ70: boolean;
  thickness: number;
  sideSign: 1 | -1;
}): THREE.BufferGeometry {
  const {
    frontZ,
    rearZ,
    frontWheelZ,
    rearWheelZ,
    archCenterY,
    archRadius,
    beltY,
    hoodFrontY,
    sillY,
    cabStartZ,
    cabEndZ,
    isPickup,
    isJ70,
    thickness,
    sideSign,
  } = params;

  const s = new THREE.Shape();

  const dySill = Math.max(-archRadius * 0.9, sillY - archCenterY);
  const dxSill = Math.sqrt(Math.max(0.01, archRadius * archRadius - dySill * dySill));
  const fStartAngle = Math.atan2(dySill, dxSill);
  const fEndAngle = Math.PI - fStartAngle;

  s.moveTo(rearZ + 0.09, sillY + 0.12);
  s.lineTo(rearWheelZ - dxSill, sillY);
  s.absarc(rearWheelZ, archCenterY, archRadius, Math.PI - fStartAngle, fStartAngle, true);
  s.lineTo(frontWheelZ - dxSill, sillY);
  s.absarc(frontWheelZ, archCenterY, archRadius, fEndAngle, fStartAngle, true);

  s.lineTo(frontZ - 0.12, sillY + 0.08);
  s.quadraticCurveTo(frontZ - 0.01, sillY + 0.16, frontZ, hoodFrontY - 0.08);
  s.quadraticCurveTo(frontZ - 0.01, hoodFrontY, frontZ - 0.14, hoodFrontY + 0.02);

  if (isJ70) {
    s.lineTo(cabStartZ + 0.12, beltY - 0.02);
    s.lineTo(cabStartZ, beltY);
  } else {
    s.quadraticCurveTo((frontZ + cabStartZ) * 0.52, beltY - 0.03, cabStartZ, beltY);
  }

  if (isPickup) {
    s.lineTo(cabEndZ + 0.04, beltY);
    s.lineTo(cabEndZ - 0.06, beltY - 0.04);
    s.lineTo(rearZ + 0.1, beltY - 0.03);
  } else {
    s.lineTo(rearZ + 0.12, beltY + 0.01);
  }

  s.quadraticCurveTo(rearZ + 0.01, beltY - 0.02, rearZ, beltY - 0.12);
  s.lineTo(rearZ + 0.02, sillY + 0.2);
  s.quadraticCurveTo(rearZ + 0.03, sillY + 0.12, rearZ + 0.09, sillY + 0.12);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.034,
    bevelSegments: 5,
    curveSegments: 22,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI / 2);

  // Deform extruded slab into realistic compound-curved automotive side body:
  // tucked lower sill, subtle hip swell around mid-door, rounded front/rear quarter plan taper!
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const midHeight = (beltY + sillY) * 0.5;
  const halfHeight = Math.max(0.1, (beltY - sillY) * 0.5);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const isOuter = sideSign > 0 ? x > 0 : x < 0;
    const ny = THREE.MathUtils.clamp((y - midHeight) / halfHeight, -1, 1);

    // Compound vertical barrel curve: tucked lower rocker (-0.042m), flared waist, slightly tucked upper shoulder
    const waistBulge = (1 - ny * ny) * 0.038;
    const lowerTuck = ny < -0.2 ? (ny + 0.2) * 0.055 : 0;
    const upperBevel = ny > 0.35 ? -(ny - 0.35) * 0.045 : 0;

    // Plan-view corner tuck at nose & tail so corners curve smoothly into grille/tailgate
    const noseDist = Math.max(0, z - (frontZ - 0.38));
    const tailDist = Math.max(0, rearZ + 0.36 - z);
    const planTuck = -(noseDist * noseDist * 0.55 + tailDist * tailDist * 0.48);

    if (isOuter) {
      x += sideSign * (waistBulge + lowerTuck + upperBevel + planTuck);
    } else {
      x += sideSign * (planTuck * 0.7);
    }
    pos.setX(i, x);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved wheel arch flare spanning the wheel cutout cleanly.
 */
function createWheelArchFlareGeometry(
  innerR: number,
  flareWidth: number,
  protrusion: number,
  startAng: number,
  endAng: number,
): THREE.BufferGeometry {
  const outerR = innerR + flareWidth;
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, startAng, endAng, false);
  s.absarc(0, 0, innerR, endAng, startAng, true);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: protrusion,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.02,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geo.translate(0, 0, -protrusion * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Tapered sculpted automotive pillar (A, B, C, or D) instead of blocky BoxGeometry.
 */
function createSculptedPillarGeometry(
  widthBottom: number,
  widthTop: number,
  height: number,
  depth: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const wb = widthBottom * 0.5;
  const wt = widthTop * 0.5;
  const hh = height * 0.5;
  s.moveTo(-wb, -hh);
  s.lineTo(wb, -hh);
  s.lineTo(wt, hh);
  s.lineTo(-wt, hh);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Gently curved automotive windshield / rear glass with natural cross-car bow.
 */
function createCurvedGlassGeometry(width: number, height: number, bowDepth: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 12, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = width * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / hw;
    pos.setZ(i, (1 - nx * nx) * bowDepth);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted Lathe tire cross-section with curved sidewall bulge, rim protector lip, and beveled shoulder crown.
 */
function createSculptedTireGeometry(
  outerRadius: number,
  rimRadius: number,
  width: number,
  segments = 36,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const bulge = hw * 1.085;
  const shR = outerRadius * 0.945;
  const beadR = rimRadius * 0.99;

  const pts: THREE.Vector2[] = [
    new THREE.Vector2(beadR, -hw * 0.84),
    new THREE.Vector2(rimRadius + (outerRadius - rimRadius) * 0.34, -hw * 1.02),
    new THREE.Vector2(rimRadius + (outerRadius - rimRadius) * 0.68, -bulge),
    new THREE.Vector2(shR, -hw * 0.95),
    new THREE.Vector2(outerRadius, -hw * 0.77),
    new THREE.Vector2(outerRadius * 1.006, 0),
    new THREE.Vector2(outerRadius, hw * 0.77),
    new THREE.Vector2(shR, hw * 0.95),
    new THREE.Vector2(rimRadius + (outerRadius - rimRadius) * 0.68, bulge),
    new THREE.Vector2(rimRadius + (outerRadius - rimRadius) * 0.34, hw * 1.02),
    new THREE.Vector2(beadR, hw * 0.84),
  ];

  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-step Lathe alloy wheel barrel with outer lip chamfer and recessed inner dish.
 */
function createSteppedRimBarrelGeometry(
  rimRadius: number,
  width: number,
  hubDir: number,
): THREE.BufferGeometry {
  const hw = width * 0.44;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimRadius * 0.98, -hubDir * hw),
    new THREE.Vector2(rimRadius * 0.9, -hubDir * (hw * 0.85)),
    new THREE.Vector2(rimRadius * 0.85, -hubDir * (hw * 0.2)),
    new THREE.Vector2(rimRadius * 0.88, hubDir * (hw * 0.45)),
    new THREE.Vector2(rimRadius * 0.98, hubDir * (hw * 0.9)),
    new THREE.Vector2(rimRadius * 1.01, hubDir * hw),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tapered sculpted wheel spoke extruded with bevels (replaces blocky spoke rectangles).
 */
function createSculptedSpokeGeometry(
  length: number,
  innerW: number,
  outerW: number,
  depth: number,
  isSplit = false,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (isSplit) {
    s.moveTo(-innerW * 0.5, 0);
    s.lineTo(innerW * 0.5, 0);
    s.lineTo(outerW * 0.85, length);
    s.lineTo(outerW * 0.28, length);
    s.lineTo(0, length * 0.36);
    s.lineTo(-outerW * 0.28, length);
    s.lineTo(-outerW * 0.85, length);
    s.closePath();
  } else {
    s.moveTo(-innerW * 0.5, 0);
    s.lineTo(innerW * 0.5, 0);
    s.lineTo(outerW * 0.5, length);
    s.lineTo(-outerW * 0.5, length);
    s.closePath();
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Helical coil spring via TubeGeometry spiral (replaces flat stacked torus rings).
 */
function createHelicalSpringGeometry(
  radius: number,
  height: number,
  coils: number,
  wireRadius: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.round(coils * 14);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * coils * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, t * height, Math.sin(a) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, wireRadius, 6, false);
}

/**
 * Contoured headlight or taillight housing with rounded trapezoidal silhouette.
 */
function createContouredLensShape(width: number, height: number, topInset: number, r = 0.025): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw - topInset, hh - r);
  s.quadraticCurveTo(hw - topInset, hh, hw - topInset - r, hh);
  s.lineTo(-hw + topInset * 0.3 + r, hh);
  s.quadraticCurveTo(-hw + topInset * 0.3, hh, -hw + topInset * 0.2, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Enhances a standard/physical material with world/object-space procedural mud/dust accumulation
 * and rain/water clearcoat sheen using onBeforeCompile (zero unlit ShaderMaterial hacks).
 */
function applyDynamicSurfaceWearShader(
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  mudSplatterMask: THREE.Texture,
  dirtUniform: { value: number },
  wetnessUniform: { value: number },
  mudTintUniform: { value: THREE.Color },
  isPaintedClearcoat: boolean,
): void {
  mat.customProgramCacheKey = () => (isPaintedClearcoat ? 'offroad-paint-wear-v1' : 'offroad-trim-wear-v1');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMudMask = { value: mudSplatterMask };
    shader.uniforms.uDirtLevel = dirtUniform;
    shader.uniforms.uWetness = wetnessUniform;
    shader.uniforms.uMudTint = mudTintUniform;

    shader.vertexShader =
      `varying vec3 vWearLocalPos;\nvarying vec3 vWearNormal;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvWearLocalPos = position;\nvWearNormal = normal;`,
      );

    shader.fragmentShader =
      `uniform sampler2D uMudMask;\nuniform float uDirtLevel;\nuniform float uWetness;\nuniform vec3 uMudTint;\nvarying vec3 vWearLocalPos;\nvarying vec3 vWearNormal;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wearY = clamp(1.0 - (vWearLocalPos.y - 0.02) / 0.86, 0.0, 1.0);
        vec2 splashUv = vec2(vWearLocalPos.z * 0.85 + vWearLocalPos.x * 0.45, vWearLocalPos.y * 1.35);
        float maskSample = texture2D(uMudMask, splashUv).r;
        float splashAmount = clamp((maskSample * 1.18 - 0.18) * (0.28 + wearY * 0.92) * uDirtLevel * 1.45, 0.0, 0.86);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMudTint * (1.0 - uWetness * 0.22), splashAmount);
        diffuseColor.rgb *= mix(1.0, 0.88, uWetness * 0.45);`,
      ).replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float mudRough = clamp((texture2D(uMudMask, vec2(vWearLocalPos.z * 0.85 + vWearLocalPos.x * 0.45, vWearLocalPos.y * 1.35)).r) * uDirtLevel * 1.25, 0.0, 0.85);
        roughnessFactor = mix(roughnessFactor, 0.92 - uWetness * 0.25, mudRough);
        roughnessFactor = mix(roughnessFactor, max(0.08, roughnessFactor * 0.55), uWetness * (1.0 - mudRough));`,
      );
  };
}

export function buildOffroadVehicleModel(
  config: VehicleConfig,
  customization: VehicleCustomization,
  textures: ProceduralTextureSet,
  enableHeadlightShadows: boolean,
  detailMode: 'hero' | 'ai' = 'hero',
): VehicleVisualRig {
  const chassisGroup = new THREE.Group();
  const isAI = detailMode === 'ai';
  const lod = isAI ? new THREE.LOD() : null;
  const heroRoot = new THREE.Group();
  const midRoot = new THREE.Group();
  const lowRoot = new THREE.Group();

  if (lod) {
    lod.addLevel(heroRoot, 0);
    lod.addLevel(midRoot, 58);
    lod.addLevel(lowRoot, 155);
    chassisGroup.add(lod);
  } else {
    chassisGroup.add(heroRoot);
  }

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const style = config.bodyStyle;
  const isJ70 = style === 'j70';
  const isPickup = style === 'hilux';
  const isWide = style === 'j200' || style === 'j300' || style === 'j100';
  const bodyHalfW = config.dimensions.width * 0.445;
  const bodyW = bodyHalfW * 2;
  const frontZ = isPickup ? 2.44 : 2.25;
  const rearZ = isPickup ? -2.54 : -2.25;

  const frontWheelZ = config.wheels[0].connectionPoint.z;
  const rearWheelZ = config.wheels[2].connectionPoint.z;

  const tireOpt = TIRE_TYPE_OPTIONS.find((t) => t.id === customization.tireType) ?? TIRE_TYPE_OPTIONS[0];
  const effectiveRadius = config.wheelRadius + tireOpt.radiusBonus;
  const effectiveWidth = config.wheelWidth + tireOpt.widthBonus;

  // Dynamic Surface Wear Uniforms (updated in-place without shader rebuild or GC)
  const uDirtLevel = { value: 0.04 };
  const uWetness = { value: 0.0 };
  const uMudTint = { value: new THREE.Color('#4a3726') };

  // PBR Automotive Materials with realistic metallic flake, clearcoat & dynamic mud/wetness shader
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.paintColor),
      roughness: style === 'j300' || style === 'j200' ? 0.19 : 0.25,
      metalness: style === 'j300' || style === 'j200' ? 0.36 : 0.2,
      clearcoat: 0.96,
      clearcoatRoughness: 0.07,
      normalMap: textures.paintFlakeNormalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
    }),
  );
  applyDynamicSurfaceWearShader(paintMat, textures.mudSplatterMask, uDirtLevel, uWetness, uMudTint, true);

  const matteSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#191d1c',
      roughness: 0.56,
      metalness: 0.68,
    }),
  );

  const brushedAlloyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c3ccd0',
      roughness: 0.22,
      metalness: 0.92,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.brakeRotorMap,
      color: '#c9d0d4',
      roughness: 0.26,
      metalness: 0.88,
    }),
  );

  const chromeTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e2eaed',
      roughness: 0.1,
      metalness: 0.97,
    }),
  );

  const darkTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1b1f1e',
      roughness: 0.8,
      metalness: 0.08,
    }),
  );
  applyDynamicSurfaceWearShader(darkTrimMat, textures.mudSplatterMask, uDirtLevel, uWetness, uMudTint, false);

  const seamTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0e1110',
      roughness: 0.92,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const checkerMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.checkerPlateMap,
      roughness: 0.38,
      metalness: 0.76,
    }),
  );

  const grilleMeshMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.grilleMeshMap,
      roughness: 0.52,
      metalness: 0.55,
    }),
  );

  const exhaustMat = track(
    new THREE.MeshStandardMaterial({
      color: '#9aa0a4',
      roughness: 0.3,
      metalness: 0.9,
    }),
  );

  const recoveryRedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#bf3428',
      roughness: 0.34,
      metalness: 0.3,
    }),
  );

  const mirrorGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d4e5ec',
      roughness: 0.04,
      metalness: 0.98,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#93b3c1',
      roughness: 0.04,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const lensGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#f2f9fc',
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );

  const interiorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1b1f1e',
      roughness: 0.84,
      metalness: 0.06,
    }),
  );

  const dashAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: isWide ? '#6b4730' : '#4a5256',
      roughness: isWide ? 0.32 : 0.28,
      metalness: isWide ? 0.12 : 0.78,
    }),
  );

  const seatFabricMat = track(
    new THREE.MeshStandardMaterial({
      color: style === 'j300' || style === 'j200' ? '#2c2926' : '#292e2b',
      roughness: 0.9,
      metalness: 0.03,
    }),
  );

  const beltWebbingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#131515',
      roughness: 0.82,
      metalness: 0.04,
    }),
  );

  const dashMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.dashboardGaugeMap,
      roughness: 0.32,
      metalness: 0.12,
      emissive: '#ffffff',
      emissiveMap: textures.dashboardGaugeMap,
      emissiveIntensity: 0.62,
    }),
  );

  const headlightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: '#fff9eb',
      emissive: '#ffefc4',
      emissiveIntensity: 1.75,
      roughness: 0.14,
    }),
  );

  const taillightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: '#9b1c1c',
      emissive: '#dc2626',
      emissiveIntensity: 0.38,
      roughness: 0.22,
    }),
  );

  const reverseLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: '#d9e2e0',
      emissive: '#ffffff',
      emissiveIntensity: 0.06,
      roughness: 0.18,
    }),
  );

  const leftIndicatorMaterial = track(
    new THREE.MeshStandardMaterial({
      color: '#d97706',
      emissive: '#f59e0b',
      emissiveIntensity: 0.15,
      roughness: 0.22,
    }),
  );

  const rightIndicatorMaterial = track(
    new THREE.MeshStandardMaterial({
      color: '#d97706',
      emissive: '#f59e0b',
      emissiveIntensity: 0.15,
      roughness: 0.22,
    }),
  );

  const jerrycanMat = track(
    new THREE.MeshStandardMaterial({
      color: '#465c3e',
      roughness: 0.64,
      metalness: 0.12,
    }),
  );

  const springMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d49408',
      roughness: 0.28,
      metalness: 0.58,
    }),
  );

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    castShadow = true,
  ) => {
    track(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // =====================================================================
  // 1. LADDER FRAME CHASSIS, DRIVESHAFTS, HELICAL SPRINGS, SKID PLATE & EXHAUST
  // =====================================================================
  const frameLen = config.dimensions.length * 0.9;
  addMesh(heroRoot, new THREE.BoxGeometry(0.11, 0.15, frameLen), matteSteelMat, [0.43, -0.07, 0]);
  addMesh(heroRoot, new THREE.BoxGeometry(0.11, 0.15, frameLen), matteSteelMat, [-0.43, -0.07, 0]);
  for (const cz of [frontZ - 0.36, 0.72, -0.48, rearZ + 0.36]) {
    addMesh(heroRoot, new THREE.BoxGeometry(0.86, 0.11, 0.09), matteSteelMat, [0, -0.07, cz]);
  }

  // Ribbed sculpted aluminum skid plate & transfer case housing
  const skidGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.92, 0.74, 0.08), {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  skidGeo.translate(0, 0, -0.02);
  addMesh(heroRoot, skidGeo, brushedAlloyMat, [0, -0.04, frontZ - 0.22], [Math.PI / 2 - 0.36, 0, 0]);
  addMesh(heroRoot, new THREE.CylinderGeometry(0.14, 0.16, 0.44, 12), matteSteelMat, [0.06, -0.11, 0.08], [Math.PI / 2, 0, 0]);

  // Live rotating front & rear propeller driveshafts + U-joint flanges
  const driveshafts: THREE.Mesh[] = [];
  const frontShaft = addMesh(
    heroRoot,
    new THREE.CylinderGeometry(0.032, 0.032, Math.max(0.4, frontWheelZ - 0.25), 10),
    matteSteelMat,
    [-0.08, -0.14, (frontWheelZ + 0.16) * 0.5],
    [Math.PI / 2 - 0.06, 0, 0],
    false,
  );
  const rearShaft = addMesh(
    heroRoot,
    new THREE.CylinderGeometry(0.034, 0.034, Math.max(0.4, Math.abs(rearWheelZ) - 0.25), 10),
    matteSteelMat,
    [0.08, -0.14, (rearWheelZ - 0.1) * 0.5],
    [Math.PI / 2 + 0.05, 0, 0],
    false,
  );
  driveshafts.push(frontShaft, rearShaft);

  // Reusable helical coil spring geometry (true spiral TubeGeometry!)
  const coilGeo = createHelicalSpringGeometry(0.056, 0.24, 5.2, 0.012);
  track(coilGeo);

  for (const [axleZ, isFront] of [
    [frontWheelZ, true],
    [rearWheelZ, false],
  ] as [number, boolean][]) {
    addMesh(
      heroRoot,
      new THREE.CylinderGeometry(0.058, 0.058, config.trackWidth * 0.92, 14),
      matteSteelMat,
      [0, -0.16, axleZ],
      [0, 0, Math.PI / 2],
    );
    addMesh(
      heroRoot,
      new THREE.SphereGeometry(0.14, 16, 14),
      darkTrimMat,
      [isFront ? -0.16 : 0.12, -0.16, axleZ],
    );
    if (isFront) {
      // Steering tie rod + hydraulic steering damper
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.019, 0.019, config.trackWidth * 0.84, 8),
        brushedAlloyMat,
        [0, -0.14, axleZ + 0.11],
        [0, 0, Math.PI / 2],
      );
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.024, 0.024, 0.34, 8),
        recoveryRedMat,
        [0.14, -0.15, axleZ + 0.15],
        [0, 0, Math.PI / 2],
        false,
      );
    }

    for (const sx of [1, -1]) {
      const springX = sx * 0.56;
      addMesh(heroRoot, new THREE.CylinderGeometry(0.036, 0.036, 0.3, 10), brushedAlloyMat, [springX, -0.04, axleZ - 0.05]);
      // Radius / trailing suspension control arm
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.022, 0.022, 0.64, 8),
        matteSteelMat,
        [sx * 0.44, -0.14, axleZ + (isFront ? -0.32 : 0.32)],
        [Math.PI / 2 + (isFront ? -0.14 : 0.14), 0, 0],
        false,
      );

      if (!isFront && (isJ70 || isPickup)) {
        // Authentic arched multi-leaf spring pack on J70 & Hilux rear axle
        const leafCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(springX, -0.02, axleZ + 0.48),
          new THREE.Vector3(springX, -0.15, axleZ),
          new THREE.Vector3(springX, -0.02, axleZ - 0.48),
        ]);
        addMesh(heroRoot, new THREE.TubeGeometry(leafCurve, 14, 0.024, 6, false), matteSteelMat, [0, 0, 0], [0, 0, 0], false);
      } else {
        const coilMesh = new THREE.Mesh(coilGeo, springMat);
        coilMesh.position.set(springX, -0.14, axleZ + 0.06);
        heroRoot.add(coilMesh);
      }
    }
  }

  // Curved stainless steel exhaust pipe via TubeGeometry
  const tailpipeLocalPos = new THREE.Vector3(-0.49, -0.11, rearZ - 0.14);
  const exhaustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.31, -0.12, 0.72),
    new THREE.Vector3(-0.32, -0.13, -0.2),
    new THREE.Vector3(-0.32, -0.13, -0.82),
    new THREE.Vector3(-0.42, -0.06, rearWheelZ + 0.25),
    new THREE.Vector3(-0.46, -0.09, rearZ + 0.1),
    new THREE.Vector3(tailpipeLocalPos.x, tailpipeLocalPos.y, tailpipeLocalPos.z + 0.03),
  ]);
  addMesh(heroRoot, new THREE.TubeGeometry(exhaustCurve, 22, 0.031, 10, false), exhaustMat, [0, 0, 0]);
  addMesh(
    heroRoot,
    new THREE.CylinderGeometry(0.088, 0.088, 0.56, 12),
    exhaustMat,
    [-0.32, -0.13, -0.58],
    [Math.PI / 2, 0, 0],
  );
  addMesh(
    heroRoot,
    new THREE.CylinderGeometry(0.042, 0.038, 0.16, 14, 1, true),
    chromeTrimMat,
    [-0.49, -0.11, rearZ - 0.08],
    [Math.PI / 2 - 0.12, -0.16, 0],
  );

  // Side rock sliders / steps
  if (customization.sideSteps) {
    for (const sx of [1, -1]) {
      const stepShape = createBeveledRectShape(0.18, 0.045, 0.015);
      const stepGeo = new THREE.ExtrudeGeometry(stepShape, {
        depth: 2.08,
        bevelEnabled: true,
        bevelThickness: 0.014,
        bevelSize: 0.014,
        bevelSegments: 2,
      });
      stepGeo.translate(0, 0, -1.04);
      addMesh(heroRoot, stepGeo, matteSteelMat, [sx * (bodyHalfW + 0.07), 0.015, -0.04]);
      addMesh(heroRoot, new THREE.BoxGeometry(0.13, 0.016, 1.92), checkerMat, [sx * (bodyHalfW + 0.07), 0.045, -0.04], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.28, 0.038, 0.055), matteSteelMat, [sx * (bodyHalfW - 0.12), -0.02, 0.64]);
      addMesh(heroRoot, new THREE.BoxGeometry(0.28, 0.038, 0.055), matteSteelMat, [sx * (bodyHalfW - 0.12), -0.02, -0.74]);
    }
  }

  // =====================================================================
  // 2. COMPOUND-CURVED AUTOMOTIVE BODY SHELL, ARCHES & DOORS
  // =====================================================================
  const cabEndZ = isPickup ? -0.36 : rearZ + 0.14;
  const cabStartZ = isPickup ? 1.04 : 0.94;
  const cabLen = cabStartZ - cabEndZ;
  const cabCenterZ = (cabStartZ + cabEndZ) * 0.5;
  const beltY = 0.65;
  const hoodFrontY = isJ70 ? 0.6 : style === 'j100' || isPickup ? 0.54 : 0.58;
  const sillY = 0.05;
  const archRadius = effectiveRadius + 0.145;
  const archCenterY = -0.04;

  const sideGeoL = createSideBodyGeometry({
    frontZ,
    rearZ,
    frontWheelZ,
    rearWheelZ,
    archCenterY,
    archRadius,
    beltY,
    hoodFrontY,
    sillY,
    cabStartZ,
    cabEndZ,
    isPickup,
    isJ70,
    thickness: 0.13,
    sideSign: 1,
  });
  const sideGeoR = createSideBodyGeometry({
    frontZ,
    rearZ,
    frontWheelZ,
    rearWheelZ,
    archCenterY,
    archRadius,
    beltY,
    hoodFrontY,
    sillY,
    cabStartZ,
    cabEndZ,
    isPickup,
    isJ70,
    thickness: 0.13,
    sideSign: -1,
  });

  addMesh(heroRoot, sideGeoL, paintMat, [bodyHalfW - 0.015, 0, 0], [0, 0, 0.025]);
  addMesh(heroRoot, sideGeoR, paintMat, [-(bodyHalfW - 0.015), 0, 0], [0, 0, -0.025]);

  // Floor pan, firewall & inner wheelhouse tubs
  addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.2, 0.075, cabLen + 0.1), darkTrimMat, [0, 0.06, cabCenterZ]);
  addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.12, 0.54, 0.16), paintMat, [0, 0.34, cabStartZ + 0.02]);
  for (const w of config.wheels) {
    const sx = w.isLeft ? 1 : -1;
    addMesh(
      heroRoot,
      new THREE.CylinderGeometry(archRadius - 0.02, archRadius - 0.02, 0.36, 16, 1, false, 0, Math.PI),
      darkTrimMat,
      [sx * (bodyHalfW - 0.14), archCenterY, w.connectionPoint.z],
      [0, Math.PI / 2, Math.PI / 2],
      false,
    );
  }

  // Sculpted body side molding, flush panel shut lines, contoured pull handles & J70 external hinges
  for (const sx of [1, -1]) {
    const outerX = sx * (bodyHalfW + 0.095);
    const trimShape = createBeveledRectShape(0.026, 0.058, 0.01);
    const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
      depth: cabLen - 0.14,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    trimGeo.translate(0, 0, -(cabLen - 0.14) * 0.5);
    addMesh(heroRoot, trimGeo, darkTrimMat, [outerX, 0.29, cabCenterZ], [0, 0, 0], false);

    if (style === 'j80' || style === 'j100' || style === 'j200') {
      const cladGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.028, 0.16, 0.01), {
        depth: cabLen - 0.14,
        bevelEnabled: false,
      });
      cladGeo.translate(0, 0, -(cabLen - 0.14) * 0.5);
      addMesh(heroRoot, cladGeo, darkTrimMat, [outerX - sx * 0.012, 0.15, cabCenterZ], [0, 0, 0], false);
    }

    for (const seamZ of [cabStartZ - 0.05, 0.08, isPickup ? cabEndZ + 0.04 : -0.92]) {
      addMesh(heroRoot, new THREE.CylinderGeometry(0.007, 0.007, 0.54, 6), seamTrimMat, [outerX - sx * 0.005, 0.35, seamZ], [0, 0, 0], false);
    }

    for (const handleZ of [0.22, -0.78]) {
      if (isPickup && handleZ < -0.5) continue;
      const cupGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.018, 0.058, 0.018), { depth: 0.14, bevelEnabled: false });
      cupGeo.translate(0, 0, -0.07);
      addMesh(heroRoot, cupGeo, seamTrimMat, [outerX - sx * 0.004, 0.53, handleZ], [0, 0, 0], false);

      const handleGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.028, 0.036, 0.012), {
        depth: 0.13,
        bevelEnabled: true,
        bevelThickness: 0.007,
        bevelSize: 0.006,
        bevelSegments: 3,
      });
      handleGeo.translate(0, 0, -0.065);
      addMesh(heroRoot, handleGeo, style === 'j300' ? paintMat : chromeTrimMat, [outerX + sx * 0.012, 0.53, handleZ], [0, 0, 0], false);
    }

    if (isJ70) {
      for (const hz of [cabStartZ - 0.03, 0.05]) {
        const hingeGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.03, 0.042, 0.008), {
          depth: 0.05,
          bevelEnabled: true,
          bevelThickness: 0.005,
          bevelSize: 0.005,
          bevelSegments: 2,
        });
        hingeGeo.translate(0, 0, -0.025);
        addMesh(heroRoot, hingeGeo, paintMat, [outerX + sx * 0.006, 0.54, hz], [0, 0, 0], false);
        addMesh(heroRoot, hingeGeo.clone(), paintMat, [outerX + sx * 0.006, 0.24, hz], [0, 0, 0], false);
      }
      addMesh(heroRoot, new THREE.BoxGeometry(0.022, 0.075, 0.22), grilleMeshMat, [outerX - sx * 0.005, 0.52, cabStartZ + 0.24], [0, 0, 0], false);
    }
  }

  // Rear Cargo Bed (Hilux) vs Sculpted Tailgate + Split Barn Doors (J70)
  if (isPickup) {
    const bedStart = cabEndZ - 0.06;
    const bedLen = bedStart - rearZ;
    const bedCenterZ = (bedStart + rearZ) * 0.5;
    addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.14, 0.1, bedLen - 0.08), darkTrimMat, [0, 0.14, bedCenterZ]);
    addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.14, 0.52, 0.09), darkTrimMat, [0, 0.42, bedStart - 0.04]);
    const tailGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW - 0.08, 0.5, 0.05), {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.022,
      bevelSegments: 3,
    });
    tailGeo.translate(0, 0, -0.05);
    addMesh(heroRoot, tailGeo, paintMat, [0, 0.42, rearZ + 0.08]);

    const rollbarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bodyHalfW - 0.12, 0.65, bedStart - 0.16),
      new THREE.Vector3(bodyHalfW - 0.12, 1.2, bedStart - 0.14),
      new THREE.Vector3(0, 1.24, bedStart - 0.14),
      new THREE.Vector3(-(bodyHalfW - 0.12), 1.2, bedStart - 0.14),
      new THREE.Vector3(-(bodyHalfW - 0.12), 0.65, bedStart - 0.16),
    ]);
    addMesh(heroRoot, new THREE.TubeGeometry(rollbarCurve, 22, 0.036, 10, false), matteSteelMat, [0, 0, 0]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.86, 0.07, 0.34), recoveryRedMat, [0, 0.24, bedCenterZ - 0.15]);
  } else {
    const gateGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW - 0.04, 0.58, 0.065), {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.032,
      bevelSegments: 4,
    });
    gateGeo.translate(0, 0, -0.07);
    addMesh(heroRoot, gateGeo, paintMat, [0, 0.36, rearZ + 0.08]);
    if (isJ70) {
      addMesh(heroRoot, new THREE.CylinderGeometry(0.008, 0.008, 1.08, 6), seamTrimMat, [-0.14, 0.62, rearZ - 0.015], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.12, 0.04, 0.03), chromeTrimMat, [-0.26, 0.52, rearZ - 0.02], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.32, 0.16, 0.02), brushedAlloyMat, [-0.46, 0.42, rearZ - 0.015], [0, 0, 0], false);
    } else {
      addMesh(heroRoot, new THREE.BoxGeometry(0.56, 0.045, 0.03), chromeTrimMat, [0, 0.54, rearZ - 0.015], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.34, 0.16, 0.02), brushedAlloyMat, [0, 0.38, rearZ - 0.015], [0, 0, 0], false);
    }
  }

  // =====================================================================
  // 3. COMPOUND-CURVED HOOD, TAPERED FENDERS, MULTI-LAYER GRILLE & LAMPS
  // =====================================================================
  const hoodZStart = cabStartZ + 0.02;
  const hoodLen = frontZ - hoodZStart;
  const hoodCenterZ = (frontZ + hoodZStart) * 0.5;
  const noseDrop = isJ70 ? 0.075 : style === 'j100' || isPickup ? 0.135 : 0.095;

  if (isJ70) {
    const centerHoodGeo = createCompoundHoodGeometry(bodyW * 0.63, hoodLen - 0.03, 0.14, noseDrop, 0.034, 0.026);
    addMesh(heroRoot, centerHoodGeo, paintMat, [0, 0.635, hoodCenterZ]);

    for (const sx of [1, -1]) {
      const fenderGeo = createCompoundHoodGeometry(0.27, hoodLen - 0.06, 0.14, noseDrop * 0.78, 0.024, 0.032);
      addMesh(heroRoot, fenderGeo, paintMat, [sx * (bodyHalfW - 0.115), 0.585, hoodCenterZ - 0.015]);
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.007, 0.007, hoodLen - 0.1, 6),
        seamTrimMat,
        [sx * (bodyW * 0.315), 0.64, hoodCenterZ],
        [Math.PI / 2 + 0.05, 0, 0],
        false,
      );
      // Fender-side amber repeater lamp
      addMesh(
        heroRoot,
        new THREE.ExtrudeGeometry(createBeveledRectShape(0.026, 0.034, 0.008), { depth: 0.08, bevelEnabled: false }),
        sx > 0 ? leftIndicatorMaterial : rightIndicatorMaterial,
        [sx * (bodyHalfW + 0.055), 0.44, hoodCenterZ - 0.04],
        [0, 0, 0],
        false,
      );
    }

    // Beveled V8 Intercooler hood scoop + cowl grille vent
    const scoopGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.52, 0.055, 0.022), {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 4,
    });
    scoopGeo.translate(0, 0, -0.22);
    addMesh(heroRoot, scoopGeo, paintMat, [0, 0.675, hoodCenterZ - 0.06]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.42, 0.04, 0.04), grilleMeshMat, [0, 0.675, hoodCenterZ + 0.16], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(0.88, 0.02, 0.12), darkTrimMat, [0, 0.655, cabStartZ + 0.08], [0, 0, 0], false);
  } else {
    const sculptedHood = createCompoundHoodGeometry(bodyW - 0.06, hoodLen, 0.18, noseDrop, 0.038, 0.035);
    addMesh(heroRoot, sculptedHood, paintMat, [0, 0.625, hoodCenterZ]);
    if (style === 'j300') {
      for (const sx of [1, -1]) {
        const domeGeo = createCompoundHoodGeometry(0.32, hoodLen * 0.78, 0.042, noseDrop * 0.55, 0.018, 0.016);
        addMesh(heroRoot, domeGeo, paintMat, [sx * 0.49, 0.655, hoodCenterZ]);
      }
    } else if (style === 'j200' || isPickup) {
      const bulgeGeo = createCompoundHoodGeometry(0.76, hoodLen * 0.76, 0.04, noseDrop * 0.5, 0.02, 0.018);
      addMesh(heroRoot, bulgeGeo, paintMat, [0, 0.652, hoodCenterZ]);
    }
  }

  // Front Core Support & Contoured Multi-Layer Radiator Grille
  const grilleZ = frontZ - 0.01;
  addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.12, 0.36, 0.12), darkTrimMat, [0, 0.41, grilleZ - 0.06]);
  if (isJ70) {
    const bezelGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.14, 0.32, 0.05), {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 3,
    });
    bezelGeo.translate(0, 0, -0.0275);
    addMesh(heroRoot, bezelGeo, chromeTrimMat, [0, 0.43, grilleZ + 0.005]);
    addMesh(heroRoot, new THREE.BoxGeometry(1.04, 0.25, 0.045), grilleMeshMat, [0, 0.43, grilleZ + 0.018], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(1.04, 0.05, 0.03), brushedAlloyMat, [0, 0.43, grilleZ + 0.036], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(0.36, 0.062, 0.036), chromeTrimMat, [0, 0.43, grilleZ + 0.04], [0, 0, 0], false);
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      addMesh(heroRoot, new THREE.BoxGeometry(0.022, 0.23, 0.024), chromeTrimMat, [i * 0.14, 0.43, grilleZ + 0.032], [0, 0, 0], false);
    }
    const lowerValanceGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW - 0.1, 0.11, 0.03), {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    lowerValanceGeo.translate(0, 0, -0.04);
    addMesh(heroRoot, lowerValanceGeo, paintMat, [0, 0.23, frontZ - 0.03]);
  } else {
    const grilleShape = createContouredLensShape(style === 'j300' ? 1.32 : 1.2, style === 'j300' ? 0.42 : 0.34, 0.08, 0.045);
    const grilleFrameGeo = new THREE.ExtrudeGeometry(grilleShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 3,
    });
    grilleFrameGeo.translate(0, 0, -0.03);
    addMesh(heroRoot, grilleFrameGeo, darkTrimMat, [0, style === 'j300' ? 0.39 : 0.42, grilleZ + 0.01]);
    addMesh(heroRoot, new THREE.BoxGeometry(style === 'j300' ? 1.18 : 1.08, style === 'j300' ? 0.34 : 0.26, 0.03), grilleMeshMat, [0, style === 'j300' ? 0.39 : 0.42, grilleZ + 0.035], [0, 0, 0], false);

    if (style === 'prado') {
      for (let i = -2; i <= 2; i++) {
        addMesh(heroRoot, new THREE.BoxGeometry(0.05, 0.26, 0.032), chromeTrimMat, [i * 0.19, 0.42, grilleZ + 0.045], [0, 0, 0], false);
      }
    } else {
      const slatCount = style === 'j300' ? 4 : 3;
      for (let i = 0; i < slatCount; i++) {
        const sy = (style === 'j300' ? 0.27 : 0.33) + i * 0.09;
        addMesh(heroRoot, new THREE.BoxGeometry(style === 'j300' ? 1.16 : 1.08, 0.036, 0.032), chromeTrimMat, [0, sy, grilleZ + 0.045], [0, 0, 0], false);
      }
    }
  }

  // =====================================================================
  // 4. CURVED CIRCULAR-ARC WHEEL ARCH FLARES & MUD FLAPS
  // =====================================================================
  for (const w of config.wheels) {
    const signX = w.isLeft ? 1 : -1;
    const archX = signX * (bodyHalfW + 0.055);
    const wz = w.connectionPoint.z;

    const flareGeo = createWheelArchFlareGeometry(
      archRadius - 0.01,
      0.088,
      0.12,
      -0.18,
      Math.PI + 0.18,
    );
    addMesh(heroRoot, flareGeo, darkTrimMat, [archX, archCenterY, wz]);

    if (!w.isFront) {
      const flapGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.26, 0.27, 0.025), {
        depth: 0.022,
        bevelEnabled: false,
      });
      flapGeo.translate(0, 0, -0.011);
      addMesh(heroRoot, flapGeo, darkTrimMat, [signX * (bodyHalfW - 0.04), -0.02, wz - archRadius - 0.04], [0.08, 0, 0]);
    }
  }

  // =====================================================================
  // 5. CONTOURED BUMPERS, TUBULAR BULL BAR, WINCH, FOG LAMPS & REAR BUMPER
  // =====================================================================
  const bumperZ = frontZ + 0.12;
  const winchMountLocalPos = new THREE.Vector3(
    0,
    customization.bumperOption === 'stock' ? 0.16 : 0.21,
    customization.bumperOption === 'stock' ? bumperZ + 0.14 : bumperZ + 0.2,
  );
  if (customization.bumperOption === 'stock') {
    const bGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW - 0.02, 0.19, 0.055), {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.034,
      bevelSize: 0.028,
      bevelSegments: 4,
    });
    bGeo.translate(0, 0, -0.08);
    addMesh(heroRoot, bGeo, isWide ? paintMat : darkTrimMat, [0, 0.16, bumperZ]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.46, 0.09, 0.02), grilleMeshMat, [0, 0.15, bumperZ + 0.105], [0, 0, 0], false);
    // Integrated concealed bumper winch fairlead & red recovery hook
    addMesh(heroRoot, new THREE.BoxGeometry(0.28, 0.075, 0.045), brushedAlloyMat, [0, 0.16, bumperZ + 0.115], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10), matteSteelMat, [0, 0.18, bumperZ + 0.05], [0, 0, Math.PI / 2], false);
    addMesh(heroRoot, new THREE.TorusGeometry(0.032, 0.011, 8, 12), recoveryRedMat, [0, 0.16, bumperZ + 0.142], [0, Math.PI / 2, 0], false);
    for (const sx of [1, -1]) {
      // Sculpted lower fog light bezel + illuminated lens
      addMesh(heroRoot, new THREE.CylinderGeometry(0.055, 0.048, 0.04, 14), darkTrimMat, [sx * (bodyHalfW - 0.22), 0.16, bumperZ + 0.09], [Math.PI / 2, 0, 0], false);
      addMesh(heroRoot, new THREE.CylinderGeometry(0.04, 0.04, 0.044, 14), headlightMaterial, [sx * (bodyHalfW - 0.22), 0.16, bumperZ + 0.095], [Math.PI / 2, 0, 0], false);
      addMesh(heroRoot, new THREE.TorusGeometry(0.034, 0.011, 8, 12), recoveryRedMat, [sx * 0.42, 0.11, bumperZ + 0.11], [0, Math.PI / 2, 0]);
    }
  } else {
    const barW = customization.bumperOption === 'steel-bullbar' ? bodyW + 0.06 : 1.38;
    const steelGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(barW, 0.2, 0.04), {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.022,
      bevelSegments: 3,
    });
    steelGeo.translate(0, 0, -0.11);
    addMesh(heroRoot, steelGeo, matteSteelMat, [0, 0.17, bumperZ + 0.04]);
    addMesh(
      heroRoot,
      new THREE.CylinderGeometry(0.082, 0.082, 0.35, 14),
      brushedAlloyMat,
      [0, 0.24, bumperZ + 0.05],
      [0, 0, Math.PI / 2],
    );
    // Winch roller fairlead frame & heavy forged hook
    addMesh(heroRoot, new THREE.BoxGeometry(0.24, 0.065, 0.04), brushedAlloyMat, [0, 0.18, bumperZ + 0.165], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.TorusGeometry(0.036, 0.012, 8, 12), recoveryRedMat, [0, 0.2, bumperZ + 0.195], [0, Math.PI / 2, 0], false);
    for (const sx of [1, -1]) {
      if (customization.bumperOption === 'steel-bullbar') {
        addMesh(heroRoot, new THREE.CylinderGeometry(0.046, 0.046, 0.04, 14), headlightMaterial, [sx * 0.62, 0.18, bumperZ + 0.155], [Math.PI / 2, 0, 0], false);
      }
      addMesh(heroRoot, new THREE.TorusGeometry(0.042, 0.013, 8, 14), recoveryRedMat, [sx * 0.42, 0.12, bumperZ + 0.165], [0, Math.PI / 2, 0]);
    }
  }

  if (customization.bullBar) {
    const bz = bumperZ + 0.07;
    const centerHoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.44, 0.24, bz),
      new THREE.Vector3(0.42, 0.52, bz + 0.03),
      new THREE.Vector3(0.32, 0.68, bz + 0.02),
      new THREE.Vector3(0, 0.71, bz + 0.02),
      new THREE.Vector3(-0.32, 0.68, bz + 0.02),
      new THREE.Vector3(-0.42, 0.52, bz + 0.03),
      new THREE.Vector3(-0.44, 0.24, bz),
    ]);
    addMesh(heroRoot, new THREE.TubeGeometry(centerHoopCurve, 28, 0.03, 10, false), matteSteelMat, [0, 0, 0]);

    for (const sx of [1, -1]) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.42, 0.57, bz + 0.01),
        new THREE.Vector3(sx * (bodyHalfW - 0.12), 0.57, bz - 0.02),
        new THREE.Vector3(sx * (bodyHalfW + 0.02), 0.53, bz - 0.08),
        new THREE.Vector3(sx * (bodyHalfW + 0.02), 0.25, bz - 0.08),
      ]);
      addMesh(heroRoot, new THREE.TubeGeometry(wingCurve, 18, 0.022, 8, false), matteSteelMat, [0, 0, 0]);
    }
  }

  // Rear Steel Bumper with Checkerplate Step Pad & Tow Hitch
  const rearBumperGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW + 0.04, 0.17, 0.04), {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 3,
  });
  rearBumperGeo.translate(0, 0, -0.09);
  addMesh(heroRoot, rearBumperGeo, matteSteelMat, [0, 0.13, rearZ - 0.06]);
  addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.14, 0.02, 0.15), checkerMat, [0, 0.225, rearZ - 0.06], [0, 0, 0], false);
  addMesh(heroRoot, new THREE.BoxGeometry(0.14, 0.09, 0.16), matteSteelMat, [0, 0.04, rearZ - 0.1]);

  // =====================================================================
  // 6. TAPERED TUMBLEHOME GREENHOUSE, CURVED ROOF & GLASS, MIRRORS & SNORKEL
  // =====================================================================
  const windTilt = isJ70 ? -0.2 : -0.38;
  const roofY = isJ70 || style === 'prado' ? 1.3 : 1.24;
  const roofStartZ = cabStartZ - 0.16;
  const roofEndZ = isPickup ? cabEndZ + 0.05 : rearZ + 0.18;
  const roofLen = roofStartZ - roofEndZ;
  const roofCenterZ = (roofStartZ + roofEndZ) * 0.5;
  const tumblehome = isJ70 ? 0.11 : 0.16;
  const roofWidth = bodyW - tumblehome * 1.6;

  // Tapered beveled A, B, C, D pillars (no boxy pillar slabs!)
  for (const sx of [1, -1]) {
    const midPillarX = sx * (bodyHalfW - tumblehome * 0.45);
    addMesh(heroRoot, createSculptedPillarGeometry(0.082, 0.062, 0.66, 0.068), paintMat, [midPillarX, 0.94, cabStartZ - 0.09], [windTilt, 0, sx * tumblehome]);
    addMesh(heroRoot, createSculptedPillarGeometry(0.11, 0.088, 0.62, 0.065), darkTrimMat, [midPillarX, 0.94, 0.08], [0, 0, sx * tumblehome]);
    if (isPickup) {
      addMesh(heroRoot, createSculptedPillarGeometry(0.125, 0.095, 0.62, 0.08), paintMat, [midPillarX, 0.94, cabEndZ + 0.06], [0, 0, sx * tumblehome]);
    } else {
      addMesh(heroRoot, createSculptedPillarGeometry(0.12, 0.09, 0.62, 0.068), darkTrimMat, [midPillarX, 0.94, -0.92], [0, 0, sx * tumblehome]);
      addMesh(heroRoot, createSculptedPillarGeometry(0.18, 0.13, 0.63, 0.082), paintMat, [midPillarX, 0.94, rearZ + 0.16], [0.1, 0, sx * tumblehome]);
    }
  }

  if (isPickup) {
    addMesh(heroRoot, new THREE.BoxGeometry(roofWidth - 0.08, 0.56, 0.08), paintMat, [0, 0.89, cabEndZ + 0.05]);
  } else {
    addMesh(heroRoot, new THREE.BoxGeometry(roofWidth - 0.12, 0.04, 0.05), darkTrimMat, [0, roofY - 0.05, rearZ + 0.12], [0, 0, 0], false);
    const rearGlass = addMesh(heroRoot, createCurvedGlassGeometry(roofWidth - 0.2, 0.52, -0.025), glassMat, [0, 0.94, rearZ + 0.13], [0.1, Math.PI, 0], false);
    rearGlass.renderOrder = 5;
  }

  // Windshield cowl seal, ceramic frit top trim & twin wipers
  addMesh(heroRoot, new THREE.BoxGeometry(roofWidth - 0.06, 0.048, 0.055), darkTrimMat, [0, roofY - 0.045, roofStartZ], [0, 0, 0], false);
  addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.16, 0.042, 0.055), darkTrimMat, [0, 0.655, cabStartZ - 0.02], [0, 0, 0], false);
  for (const wx of [0.32, -0.18]) {
    addMesh(heroRoot, new THREE.BoxGeometry(0.42, 0.014, 0.018), darkTrimMat, [wx, 0.68, cabStartZ - 0.015], [0, 0, 0.16], false);
  }

  // Compound-Curved Roof Cap + Drip Rails
  const sculptedRoof = createCompoundRoofGeometry(roofWidth, roofLen, 0.082, 0.045);
  addMesh(heroRoot, sculptedRoof, paintMat, [0, roofY - 0.012, roofCenterZ]);
  if (isJ70) {
    addMesh(heroRoot, new THREE.BoxGeometry(0.032, 0.024, roofLen + 0.02), darkTrimMat, [roofWidth * 0.5 + 0.02, roofY - 0.03, roofCenterZ], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(0.032, 0.024, roofLen + 0.02), darkTrimMat, [-(roofWidth * 0.5 + 0.02), roofY - 0.03, roofCenterZ], [0, 0, 0], false);
  }

  // Gently Curved Windshield + Tumblehome Side Windows
  const windshield = addMesh(
    heroRoot,
    createCurvedGlassGeometry(roofWidth - 0.08, 0.62, 0.042),
    glassMat,
    [0, 0.94, cabStartZ - 0.1],
    [windTilt, 0, 0],
    false,
  );
  windshield.renderOrder = 5;

  for (const sx of [1, -1]) {
    const winX = sx * (bodyHalfW - tumblehome * 0.45);
    const sideGlass = addMesh(
      heroRoot,
      new THREE.PlaneGeometry(cabLen * 0.84, 0.5),
      glassMat,
      [winX, 0.94, cabCenterZ - 0.06],
      [0, sx * (Math.PI / 2), -sx * tumblehome],
      false,
    );
    sideGlass.renderOrder = 5;
  }

  // Curved Tube Snorkel along A-pillar
  if (customization.snorkel) {
    const sx = -(bodyHalfW + 0.075);
    const snorkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx + 0.04, 0.44, cabStartZ + 0.34),
      new THREE.Vector3(sx, 0.46, cabStartZ + 0.08),
      new THREE.Vector3(sx, 0.72, cabStartZ + 0.02),
      new THREE.Vector3(sx + 0.05, 1.18, roofStartZ + 0.06),
    ]);
    addMesh(heroRoot, new THREE.TubeGeometry(snorkCurve, 18, 0.042, 10, false), darkTrimMat, [0, 0, 0]);
    const ramHeadGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.11, 0.11, 0.028), {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    ramHeadGeo.translate(0, 0, -0.075);
    addMesh(heroRoot, ramHeadGeo, darkTrimMat, [sx + 0.05, 1.24, roofStartZ + 0.06], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(0.085, 0.075, 0.02), grilleMeshMat, [sx + 0.05, 1.24, roofStartZ + 0.145], [0, 0, 0], false);
  }

  // Contoured Side Mirrors with aerodynamic stems
  for (const sx of [1, -1]) {
    const mirrorBaseX = sx * (bodyHalfW + 0.04);
    addMesh(heroRoot, new THREE.CylinderGeometry(0.013, 0.016, 0.13, 8), matteSteelMat, [mirrorBaseX + sx * 0.05, 0.71, cabStartZ - 0.15], [0, 0, Math.PI / 2], false);
    const mirrorShellGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.145, 0.19, 0.042), {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 4,
    });
    mirrorShellGeo.translate(0, 0, -0.0275);
    addMesh(
      heroRoot,
      mirrorShellGeo,
      style === 'j200' || style === 'j300' || style === 'prado' ? paintMat : darkTrimMat,
      [mirrorBaseX + sx * 0.12, 0.75, cabStartZ - 0.15],
    );
    addMesh(
      heroRoot,
      new THREE.PlaneGeometry(0.12, 0.16),
      mirrorGlassMat,
      [mirrorBaseX + sx * 0.12, 0.75, cabStartZ - 0.2],
      [0, Math.PI, 0],
      false,
    );
  }

  // =====================================================================
  // 7. ROOF EXPEDITION RACK + CARGO
  // =====================================================================
  if (customization.roofRack) {
    const rackLen = roofLen * 0.8;
    const rackZ = isPickup ? roofCenterZ : roofCenterZ - 0.08;
    const rackW = roofWidth - 0.14;
    addMesh(heroRoot, new THREE.BoxGeometry(rackW, 0.035, rackLen), matteSteelMat, [0, roofY + 0.07, rackZ]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.036, 0.075, rackLen), matteSteelMat, [rackW * 0.5, roofY + 0.105, rackZ]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.036, 0.075, rackLen), matteSteelMat, [-rackW * 0.5, roofY + 0.105, rackZ]);
    const canGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.28, 0.19, 0.03), {
      depth: 0.4,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    canGeo.translate(0, 0, -0.2);
    addMesh(heroRoot, canGeo, jerrycanMat, [0.38, roofY + 0.185, rackZ - rackLen * 0.24]);
    addMesh(heroRoot, canGeo.clone(), jerrycanMat, [-0.38, roofY + 0.185, rackZ - rackLen * 0.24]);
    addMesh(heroRoot, new THREE.BoxGeometry(0.82, 0.065, 0.34), recoveryRedMat, [0, roofY + 0.13, rackZ + 0.18]);
  }

  // =====================================================================
  // 8. REAR SCULPTED SPARE TIRE & CUSTOMIZABLE ACCESSORY
  // =====================================================================
  if (!isPickup) {
    const spareGroup = new THREE.Group();
    spareGroup.position.set(isJ70 ? 0.22 : 0, 0.57, rearZ - 0.13);

    if (customization.spareAccessory === 'covered') {
      addMesh(
        spareGroup,
        new THREE.CylinderGeometry(effectiveRadius * 0.9, effectiveRadius * 0.9, 0.25, 24),
        darkTrimMat,
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
      );
      addMesh(
        spareGroup,
        new THREE.CylinderGeometry(effectiveRadius * 0.7, effectiveRadius * 0.7, 0.265, 22),
        paintMat,
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
      );
    } else {
      const spareTireGeo = createSculptedTireGeometry(effectiveRadius * 0.9, effectiveRadius * 0.5, 0.24, 26);
      spareTireGeo.rotateY(Math.PI / 2);
      addMesh(spareGroup, spareTireGeo, darkTrimMat, [0, 0, 0]);
      addMesh(
        spareGroup,
        new THREE.CylinderGeometry(effectiveRadius * 0.5, effectiveRadius * 0.5, 0.24, 16),
        brushedAlloyMat,
        [0, 0, 0],
        [Math.PI / 2, 0, 0],
      );
    }

    if (customization.spareAccessory === 'jerrycan-carrier') {
      addMesh(heroRoot, new THREE.BoxGeometry(0.55, 0.08, 0.08), matteSteelMat, [-0.42, 0.26, rearZ - 0.1]);
      const rCanGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.3, 0.4, 0.03), {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      rCanGeo.translate(0, 0, -0.08);
      addMesh(heroRoot, rCanGeo, jerrycanMat, [-0.48, 0.52, rearZ - 0.12]);
      addMesh(heroRoot, new THREE.BoxGeometry(0.06, 0.76, 0.06), recoveryRedMat, [-0.18, 0.65, rearZ - 0.11]);
    }
    heroRoot.add(spareGroup);
  }

  // =====================================================================
  // 9. CONTOURED MULTI-ELEMENT HEADLIGHTS, PROJECTORS, DRLS & TAILLIGHTS
  // =====================================================================
  const headlightGlowMeshes: THREE.Mesh[] = [];
  const headlightSpots: THREE.SpotLight[] = [];

  for (const side of [1, -1]) {
    const indMat = side > 0 ? leftIndicatorMaterial : rightIndicatorMaterial;

    if (isJ70) {
      addMesh(
        heroRoot,
        new THREE.TorusGeometry(0.112, 0.018, 10, 22),
        chromeTrimMat,
        [side * (bodyHalfW - 0.21), 0.44, grilleZ + 0.02],
        [0, 0, 0],
        false,
      );
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.1, 0.075, 0.055, 18),
        brushedAlloyMat,
        [side * (bodyHalfW - 0.21), 0.44, grilleZ + 0.004],
        [Math.PI / 2, 0, 0],
        false,
      );
      const hl = addMesh(
        heroRoot,
        new THREE.SphereGeometry(0.064, 14, 10),
        headlightMaterial,
        [side * (bodyHalfW - 0.21), 0.44, grilleZ + 0.012],
        [0, 0, 0],
        false,
      );
      headlightGlowMeshes.push(hl);
      addMesh(
        heroRoot,
        new THREE.CylinderGeometry(0.1, 0.1, 0.016, 18),
        lensGlassMat,
        [side * (bodyHalfW - 0.21), 0.44, grilleZ + 0.038],
        [Math.PI / 2, 0, 0],
        false,
      );
    } else {
      const hlW = style === 'j300' ? 0.29 : 0.25;
      const hlH = style === 'j300' ? 0.095 : 0.145;
      const hlShape = createContouredLensShape(hlW, hlH, side * 0.035, 0.024);
      const hlHousingGeo = new THREE.ExtrudeGeometry(hlShape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 2,
      });
      hlHousingGeo.translate(0, 0, -0.025);
      addMesh(heroRoot, hlHousingGeo, darkTrimMat, [side * (bodyHalfW - 0.2), 0.44, grilleZ + 0.012], [0, side * 0.1, 0], false);

      // Dual inner optical projector bowls + DRL strip
      for (const px of [-0.052, 0.052]) {
        const proj = addMesh(
          heroRoot,
          new THREE.CylinderGeometry(0.034, 0.028, 0.036, 14),
          headlightMaterial,
          [side * (bodyHalfW - 0.2) + px, 0.445, grilleZ + 0.032],
          [Math.PI / 2, 0, 0],
          false,
        );
        headlightGlowMeshes.push(proj);
      }
      const drlGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(hlW * 0.88, 0.02, 0.008), { depth: 0.02, bevelEnabled: false });
      drlGeo.translate(0, 0, -0.01);
      const drl = addMesh(heroRoot, drlGeo, headlightMaterial, [side * (bodyHalfW - 0.2), 0.44 - hlH * 0.34, grilleZ + 0.036], [0, side * 0.1, 0], false);
      headlightGlowMeshes.push(drl);

      const hlClearGeo = new THREE.ExtrudeGeometry(hlShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
      hlClearGeo.translate(0, 0, -0.007);
      addMesh(heroRoot, hlClearGeo, lensGlassMat, [side * (bodyHalfW - 0.2), 0.44, grilleZ + 0.048], [0, side * 0.1, 0], false);
    }

    // Wrap-around beveled front corner turn indicators
    const fIndGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.11, 0.068, 0.022), {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    fIndGeo.translate(0, 0, -0.0225);
    addMesh(heroRoot, fIndGeo, indMat, [side * (bodyHalfW - 0.075), isJ70 ? 0.34 : 0.33, grilleZ + 0.018], [0, side * 0.22, 0], false);

    // Contoured multi-chamber wrap-around taillight cluster (no stacked cubes!)
    const tailHousingGeo = new THREE.ExtrudeGeometry(createContouredLensShape(0.15, 0.34, -side * 0.02, 0.032), {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
    });
    tailHousingGeo.translate(0, 0, -0.0225);
    addMesh(heroRoot, tailHousingGeo, darkTrimMat, [side * (bodyHalfW - 0.085), 0.41, rearZ + 0.012], [0, -side * 0.14, 0], false);

    const brakeLensGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.115, 0.155, 0.025), {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 2,
    });
    brakeLensGeo.translate(0, 0, -0.012);
    addMesh(heroRoot, brakeLensGeo, taillightMaterial, [side * (bodyHalfW - 0.085), 0.48, rearZ - 0.004], [0, -side * 0.14, 0], false);

    const indRearGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.11, 0.056, 0.016), {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    indRearGeo.translate(0, 0, -0.012);
    addMesh(heroRoot, indRearGeo, indMat, [side * (bodyHalfW - 0.085), 0.365, rearZ - 0.004], [0, -side * 0.14, 0], false);
    addMesh(heroRoot, indRearGeo.clone(), reverseLightMaterial, [side * (bodyHalfW - 0.085), 0.295, rearZ - 0.004], [0, -side * 0.14, 0], false);

    if (!isAI) {
      const spot = new THREE.SpotLight('#fff4d6', customization.auxLights ? 38 : 28, 72, Math.PI / 5.2, 0.55, 1.45);
      spot.position.set(side * (bodyHalfW - 0.18), 0.46, grilleZ + 0.08);
      spot.castShadow = enableHeadlightShadows && side === 1;
      spot.shadow.mapSize.set(512, 512);
      spot.target.position.set(side * 0.5, -1.2, grilleZ + 24);
      heroRoot.add(spot);
      heroRoot.add(spot.target);
      headlightSpots.push(spot);
    }
  }

  let auxSpot: THREE.SpotLight | null = null;
  if (customization.auxLights) {
    const barGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(1.18, 0.072, 0.024), { depth: 0.08, bevelEnabled: false });
    barGeo.translate(0, 0, -0.04);
    addMesh(heroRoot, barGeo, matteSteelMat, [0, roofY + 0.105, roofStartZ - 0.08]);
    const ledStrip = addMesh(heroRoot, new THREE.BoxGeometry(1.08, 0.042, 0.038), headlightMaterial, [0, roofY + 0.105, roofStartZ - 0.02], [0, 0, 0], false);
    headlightGlowMeshes.push(ledStrip);

    if (customization.bumperOption !== 'stock' || customization.bullBar) {
      for (const s of [1, -1]) {
        addMesh(heroRoot, new THREE.CylinderGeometry(0.09, 0.09, 0.055, 14), matteSteelMat, [s * 0.22, 0.4, bumperZ + 0.06], [Math.PI / 2, 0, 0], false);
        const pod = addMesh(heroRoot, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), headlightMaterial, [s * 0.22, 0.4, bumperZ + 0.07], [Math.PI / 2, 0, 0], false);
        headlightGlowMeshes.push(pod);
      }
    }

    if (!isAI) {
      auxSpot = new THREE.SpotLight('#ffffff', 30, 92, Math.PI / 4.2, 0.5, 1.3);
      auxSpot.position.set(0, roofY + 0.12, roofStartZ);
      auxSpot.target.position.set(0, -1.0, roofStartZ + 30);
      heroRoot.add(auxSpot);
      heroRoot.add(auxSpot.target);
    }
  }

  // =====================================================================
  // 10. UPGRADED FIRST-PERSON INTERIOR (LIVE GEAR DISPLAY + SEATBELTS + VISORS)
  // =====================================================================
  const driverX = config.cockpitCameraOffset.x;
  const steeringWheelMesh = new THREE.Group();
  const transferLeverMesh = new THREE.Group();
  const rpmNeedlePivot = new THREE.Group();
  const speedNeedlePivot = new THREE.Group();

  let updateCockpitDisplay: ((gearLabel: string, driveMode: string, diffLock: boolean) => void) | undefined;

  if (!isAI) {
    // Sculpted rounded-profile dash cowl + interior accent strip
    const dashShape = createBeveledRectShape(bodyW - 0.24, 0.24, 0.055);
    const dashGeo = new THREE.ExtrudeGeometry(dashShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    dashGeo.translate(0, 0, -0.21);
    addMesh(heroRoot, dashGeo, interiorMat, [0, 0.67, cabStartZ - 0.23], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.BoxGeometry(bodyW - 0.34, 0.026, 0.03), dashAccentMat, [0, 0.64, cabStartZ - 0.445], [0, 0, 0], false);

    // Curved driver instrument binnacle hood
    const binnacleGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.54, 0.095, 0.034), {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.02,
      bevelSegments: 3,
    });
    binnacleGeo.translate(0, 0, -0.17);
    addMesh(heroRoot, binnacleGeo, interiorMat, [driverX, 0.81, cabStartZ - 0.27], [0, 0, 0], false);

    // Illuminated 4-dial analog cluster face
    const clusterZ = cabStartZ - 0.445;
    addMesh(
      heroRoot,
      new THREE.PlaneGeometry(0.48, 0.18),
      dashMat,
      [driverX, 0.72, clusterZ],
      [0, Math.PI, 0],
      false,
    );

    // Live 3D Physical Tachometer & Speedometer Needles
    const needleMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ff6a1a',
        emissive: '#f59e0b',
        emissiveIntensity: 1.45,
        roughness: 0.2,
      }),
    );
    const needleGeo = track(new THREE.BoxGeometry(0.006, 0.044, 0.004));
    needleGeo.translate(0, 0.018, 0);

    rpmNeedlePivot.position.set(driverX + 0.129, 0.72, clusterZ - 0.005);
    rpmNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
    heroRoot.add(rpmNeedlePivot);

    speedNeedlePivot.position.set(driverX, 0.72, clusterZ - 0.005);
    speedNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
    heroRoot.add(speedNeedlePivot);

    // Live Cockpit Digital Gear / 4WD / Diff-Lock Multi-Information Screen
    const infoCanvas = document.createElement('canvas');
    infoCanvas.width = 256;
    infoCanvas.height = 128;
    const infoCtx = infoCanvas.getContext('2d')!;
    const infoTex = track(new THREE.CanvasTexture(infoCanvas));
    infoTex.colorSpace = THREE.SRGBColorSpace;
    const infoMat = track(
      new THREE.MeshStandardMaterial({
        map: infoTex,
        emissive: '#ffffff',
        emissiveMap: infoTex,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      }),
    );

    let lastBadgeKey = '';
    const redrawBadge = (gearLabel: string, driveMode: string, diffLock: boolean) => {
      const key = `${gearLabel}|${driveMode}|${diffLock}`;
      if (key === lastBadgeKey) return;
      lastBadgeKey = key;
      infoCtx.fillStyle = '#09110d';
      infoCtx.fillRect(0, 0, 256, 128);
      infoCtx.strokeStyle = '#334d3e';
      infoCtx.lineWidth = 4;
      infoCtx.strokeRect(4, 4, 248, 120);

      infoCtx.fillStyle = '#8fa397';
      infoCtx.font = 'bold 18px monospace';
      infoCtx.textAlign = 'left';
      infoCtx.fillText('GEAR', 20, 34);
      infoCtx.fillText('DRIVE', 124, 34);

      infoCtx.fillStyle = '#f8faf9';
      infoCtx.font = 'bold 48px monospace';
      infoCtx.fillText(gearLabel, 24, 86);

      infoCtx.fillStyle = driveMode === '4L' ? '#f59e0b' : '#A5C96B';
      infoCtx.font = 'bold 38px monospace';
      infoCtx.fillText(driveMode, 124, 82);

      infoCtx.fillStyle = diffLock ? '#ef4444' : '#415449';
      infoCtx.font = 'bold 18px monospace';
      infoCtx.fillText(diffLock ? 'DIFF LOCKED' : 'OPEN DIFF', 20, 114);
      infoTex.needsUpdate = true;
    };
    redrawBadge('1', '4H', false);
    updateCockpitDisplay = redrawBadge;

    addMesh(
      heroRoot,
      new THREE.PlaneGeometry(0.18, 0.095),
      infoMat,
      [0, 0.695, cabStartZ - 0.455],
      [0, Math.PI, 0],
      false,
    );

    // Curved passenger expedition grab bar + HVAC vents + center stack
    const grabBarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-driverX + 0.2, 0.71, cabStartZ - 0.43),
      new THREE.Vector3(-driverX + 0.18, 0.71, cabStartZ - 0.48),
      new THREE.Vector3(-driverX - 0.18, 0.71, cabStartZ - 0.48),
      new THREE.Vector3(-driverX - 0.2, 0.71, cabStartZ - 0.43),
    ]);
    addMesh(heroRoot, new THREE.TubeGeometry(grabBarCurve, 14, 0.014, 8, false), matteSteelMat, [0, 0, 0], [0, 0, 0], false);

    for (const vx of [driverX + 0.31, 0.08, -0.08, -driverX - 0.28]) {
      addMesh(heroRoot, new THREE.BoxGeometry(0.075, 0.055, 0.02), darkTrimMat, [vx, 0.71, cabStartZ - 0.455], [0, 0, 0], false);
    }
    addMesh(heroRoot, new THREE.BoxGeometry(0.24, 0.28, 0.05), darkTrimMat, [0, 0.54, cabStartZ - 0.44], [0.1, 0, 0], false);
    for (let k = -1; k <= 1; k++) {
      addMesh(heroRoot, new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), brushedAlloyMat, [k * 0.065, 0.54, cabStartZ - 0.465], [Math.PI / 2, 0, 0], false);
    }

    // Center console tunnel, shifter, transfer-case 2H/4H/4L lever & handbrake
    addMesh(heroRoot, new THREE.BoxGeometry(0.28, 0.26, 0.92), interiorMat, [0, 0.23, cabStartZ - 0.65], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), brushedAlloyMat, [0.05, 0.45, cabStartZ - 0.54], [0.22, 0, 0], false);
    addMesh(heroRoot, new THREE.SphereGeometry(0.028, 12, 10), darkTrimMat, [0.05, 0.56, cabStartZ - 0.51], [0, 0, 0], false);

    transferLeverMesh.position.set(-0.06, 0.36, cabStartZ - 0.62);
    addMesh(transferLeverMesh, new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8), matteSteelMat, [0, 0.09, 0], [0.15, 0, 0], false);
    addMesh(transferLeverMesh, new THREE.SphereGeometry(0.024, 10, 8), darkTrimMat, [0, 0.19, 0.015], [0, 0, 0], false);
    heroRoot.add(transferLeverMesh);

    addMesh(heroRoot, new THREE.BoxGeometry(0.035, 0.05, 0.26), darkTrimMat, [0, 0.37, cabStartZ - 0.85], [-0.28, 0, 0], false);

    // Pedals
    for (const [px, pw] of [
      [driverX + 0.14, 0.055],
      [driverX + 0.02, 0.07],
      [driverX - 0.1, 0.045],
    ] as [number, number][]) {
      addMesh(heroRoot, new THREE.BoxGeometry(pw, 0.08, 0.02), brushedAlloyMat, [px, 0.24, cabStartZ - 0.2], [-0.5, 0, 0], false);
    }

    // Door cards, speaker grilles, armrests, A-pillar grab handles, sun visors & interior mirror
    for (const sx of [1, -1]) {
      addMesh(heroRoot, new THREE.BoxGeometry(0.04, 0.52, cabLen * 0.86), interiorMat, [sx * (bodyHalfW - 0.085), 0.36, cabCenterZ], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.06, 0.05, 0.38), darkTrimMat, [sx * (bodyHalfW - 0.11), 0.45, cabStartZ - 0.52], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.CylinderGeometry(0.068, 0.068, 0.018, 14), grilleMeshMat, [sx * (bodyHalfW - 0.1), 0.23, cabStartZ - 0.34], [0, 0, Math.PI / 2], false);
      addMesh(heroRoot, new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8), matteSteelMat, [sx * (bodyHalfW - 0.11), 0.98, cabStartZ - 0.15], [windTilt, 0, sx * tumblehome], false);
      // Sun visors tucked below headliner
      addMesh(heroRoot, new THREE.BoxGeometry(0.36, 0.024, 0.14), seatFabricMat, [sx * driverX, roofY - 0.06, roofStartZ - 0.09], [0.22, 0, 0], false);
    }
    addMesh(heroRoot, new THREE.BoxGeometry(0.22, 0.065, 0.03), darkTrimMat, [0, roofY - 0.14, roofStartZ - 0.08], [0, 0, 0], false);
    addMesh(heroRoot, new THREE.PlaneGeometry(0.2, 0.05), mirrorGlassMat, [0, roofY - 0.14, roofStartZ - 0.097], [0, Math.PI, 0], false);

    // Sculpted Bolstered Bucket Seats + Headrests + 3-Point Seatbelts & Buckles
    for (const seatX of [driverX, -driverX]) {
      const baseGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.46, 0.11, 0.03), {
        depth: 0.48,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      baseGeo.translate(0, 0, -0.24);
      addMesh(heroRoot, baseGeo, seatFabricMat, [seatX, 0.24, cabStartZ - 0.98], [0, 0, 0], false);

      const backGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.44, 0.56, 0.045), {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 3,
      });
      backGeo.translate(0, 0, -0.06);
      addMesh(heroRoot, backGeo, seatFabricMat, [seatX, 0.55, cabStartZ - 1.22], [-0.15, 0, 0], false);

      for (const bx of [0.2, -0.2]) {
        addMesh(heroRoot, new THREE.BoxGeometry(0.075, 0.46, 0.16), darkTrimMat, [seatX + bx, 0.53, cabStartZ - 1.17], [-0.15, 0, 0], false);
      }
      const hrGeo = new THREE.ExtrudeGeometry(createBeveledRectShape(0.21, 0.16, 0.038), {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      hrGeo.translate(0, 0, -0.04);
      addMesh(heroRoot, hrGeo, seatFabricMat, [seatX, 0.91, cabStartZ - 1.28], [-0.08, 0, 0], false);

      // Shoulder & lap seatbelt strap + metal anchor buckle
      const sxSide = seatX >= 0 ? 1 : -1;
      const beltCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(seatX + sxSide * 0.24, 0.85, cabStartZ - 1.24),
        new THREE.Vector3(seatX + sxSide * 0.06, 0.58, cabStartZ - 1.12),
        new THREE.Vector3(seatX - sxSide * 0.19, 0.34, cabStartZ - 1.06),
      ]);
      addMesh(heroRoot, new THREE.TubeGeometry(beltCurve, 10, 0.014, 4, false), beltWebbingMat, [0, 0, 0], [0, 0, 0], false);
      addMesh(heroRoot, new THREE.BoxGeometry(0.036, 0.06, 0.025), recoveryRedMat, [seatX - sxSide * 0.22, 0.32, cabStartZ - 1.04], [0, 0, 0], false);
    }

    // Rotating 3-Spoke Steering Wheel
    addMesh(
      heroRoot,
      new THREE.CylinderGeometry(0.032, 0.038, 0.28, 12),
      matteSteelMat,
      [driverX, 0.68, cabStartZ - 0.48],
      [Math.PI / 2 - 0.32, 0, 0],
      false,
    );
    steeringWheelMesh.position.set(driverX, 0.72, cabStartZ - 0.59);
    steeringWheelMesh.rotation.x = -0.32;
    addMesh(steeringWheelMesh, new THREE.TorusGeometry(0.185, 0.023, 12, 32), darkTrimMat, [0, 0, 0], [0, 0, 0], false);
    addMesh(steeringWheelMesh, new THREE.CylinderGeometry(0.056, 0.056, 0.042, 14), matteSteelMat, [0, 0, 0], [Math.PI / 2, 0, 0], false);
    addMesh(steeringWheelMesh, new THREE.BoxGeometry(0.32, 0.03, 0.022), brushedAlloyMat, [0, -0.01, 0], [0, 0, 0], false);
    addMesh(steeringWheelMesh, new THREE.BoxGeometry(0.034, 0.165, 0.022), brushedAlloyMat, [0, -0.09, 0], [0, 0, 0], false);
    heroRoot.add(steeringWheelMesh);
  }

  // =====================================================================
  // 10B. SIMPLIFIED AI LOD1 (MID) & LOD2 (FAR) CHASSIS HULLS
  // =====================================================================
  if (isAI) {
    // Mid-distance LOD1 (58m–155m): clean beveled lower body, upper cabin, hood & bumpers
    const midLower = new THREE.ExtrudeGeometry(createBeveledRectShape(bodyW, 0.6, 0.08), {
      depth: frontZ - rearZ,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    midLower.translate(0, 0, -(frontZ - rearZ) * 0.5);
    addMesh(midRoot, midLower, paintMat, [0, 0.35, (frontZ + rearZ) * 0.5]);

    const midCab = new THREE.ExtrudeGeometry(createBeveledRectShape(roofWidth, 0.58, 0.07), {
      depth: roofLen + 0.16,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    midCab.translate(0, 0, -(roofLen + 0.16) * 0.5);
    addMesh(midRoot, midCab, paintMat, [0, 0.94, roofCenterZ]);
    addMesh(midRoot, new THREE.BoxGeometry(roofWidth + 0.03, 0.44, roofLen * 0.88), glassMat, [0, 0.94, roofCenterZ], [0, 0, 0], false);
    addMesh(midRoot, new THREE.BoxGeometry(bodyW + 0.04, 0.16, 0.16), matteSteelMat, [0, 0.16, bumperZ]);
    addMesh(midRoot, new THREE.BoxGeometry(bodyW + 0.04, 0.16, 0.16), matteSteelMat, [0, 0.13, rearZ - 0.06]);

    // Far LOD2 (>155m): minimal 2-mesh silhouette proxy
    addMesh(lowRoot, new THREE.BoxGeometry(bodyW, 0.58, frontZ - rearZ), paintMat, [0, 0.35, (frontZ + rearZ) * 0.5], [0, 0, 0], false);
    addMesh(lowRoot, new THREE.BoxGeometry(roofWidth, 0.56, roofLen + 0.1), paintMat, [0, 0.93, roofCenterZ], [0, 0, 0], false);
  }

  // Batch static vehicle meshes by material + shadow state to dramatically reduce WebGL draw calls
  const batchStaticChildren = (parent: THREE.Object3D, exclude: Set<THREE.Object3D>) => {
    const buckets = new Map<
      string,
      { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; meshes: THREE.Mesh[] }
    >();
    for (const child of parent.children) {
      if (!(child instanceof THREE.Mesh) || exclude.has(child)) continue;
      if (Array.isArray(child.material)) continue;
      const key = `${child.material.uuid}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          mat: child.material,
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
          meshes: [],
        };
        buckets.set(key, b);
      }
      b.meshes.push(child);
    }

    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const parts: THREE.BufferGeometry[] = [];
      for (const m of bucket.meshes) {
        m.updateMatrix();
        const base = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        // Normalize attributes to (position, normal, uv) so mergeGeometries always succeeds cleanly
        for (const attrName of Object.keys(base.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            base.deleteAttribute(attrName);
          }
        }
        if (!base.attributes.normal) base.computeVertexNormals();
        if (!base.attributes.uv) {
          const count = base.attributes.position.count;
          base.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        base.applyMatrix4(m.matrix);
        parts.push(base);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) continue;
      track(merged);
      for (const m of bucket.meshes) {
        parent.remove(m);
      }
      const mergedMesh = new THREE.Mesh(merged, bucket.mat);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      parent.add(mergedMesh);
    }
  };

  const dynamicExclude = new Set<THREE.Object3D>(driveshafts);
  batchStaticChildren(heroRoot, dynamicExclude);
  if (isAI) {
    batchStaticChildren(midRoot, dynamicExclude);
  }

  // =====================================================================
  // 11. SCULPTED LATHE TIRES, SLOTTED ROTORS, CONTOURED SPOKES & CALIPERS
  // =====================================================================
  const tireMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.tireTreadMap,
      bumpMap: textures.tireBumpMap,
      bumpScale: customization.tireType === 'mud-terrain' ? 0.07 : 0.038,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );

  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color:
        customization.wheelStyle === 'steel-beadlock'
          ? '#222625'
          : customization.wheelStyle === 'forged-rally'
            ? '#8c6f3e'
            : '#aeb7bb',
      roughness: customization.wheelStyle === 'steel-beadlock' ? 0.5 : 0.19,
      metalness: customization.wheelStyle === 'steel-beadlock' ? 0.68 : 0.93,
    }),
  );

  const rimRadius = effectiveRadius * 0.56;
  const sculptedTireGeo = track(createSculptedTireGeometry(effectiveRadius, rimRadius, effectiveWidth, isAI ? 22 : 34));
  const treadLugGeo = track(
    new THREE.BoxGeometry(
      effectiveWidth * 0.25,
      customization.tireType === 'mud-terrain' ? 0.028 : 0.015,
      0.068,
    ),
  );

  const isSplitSpoke = customization.wheelStyle === 'forged-rally';
  const spokeCount = customization.wheelStyle === 'steel-beadlock' ? 5 : 6;
  const spokeGeo = track(
    createSculptedSpokeGeometry(
      rimRadius * 0.84,
      customization.wheelStyle === 'steel-beadlock' ? 0.088 : 0.058,
      customization.wheelStyle === 'steel-beadlock' ? 0.072 : 0.04,
      0.024,
      isSplitSpoke,
    ),
  );

  const caliperGeo = track(
    new THREE.ExtrudeGeometry(createBeveledRectShape(0.065, 0.115, 0.022), {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  caliperGeo.translate(0, 0, -0.04);

  const wheelGroups: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Group[] = [];

  for (const w of config.wheels) {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    const tireMesh = new THREE.Mesh(sculptedTireGeo, tireMat);
    tireMesh.castShadow = !isAI;
    tireMesh.receiveShadow = true;
    spinGroup.add(tireMesh);

    // 3D Outer shoulder tread blocks on hero vehicle (instanced -> 1 draw call per wheel)
    const wheelDummy = new THREE.Object3D();
    if (!isAI) {
      const lugCount = 18;
      const lugR = effectiveRadius * 0.992;
      const lugInst = new THREE.InstancedMesh(treadLugGeo, tireMat, lugCount);
      for (let l = 0; l < lugCount; l++) {
        const a = (l / lugCount) * Math.PI * 2;
        const sideSign = l % 2 === 0 ? 1 : -1;
        wheelDummy.position.set(
          sideSign * effectiveWidth * 0.31,
          Math.cos(a) * lugR,
          Math.sin(a) * lugR,
        );
        wheelDummy.rotation.set(-a, sideSign * 0.22, 0);
        wheelDummy.scale.setScalar(1);
        wheelDummy.updateMatrix();
        lugInst.setMatrixAt(l, wheelDummy.matrix);
      }
      lugInst.instanceMatrix.needsUpdate = true;
      lugInst.computeBoundingSphere();
      spinGroup.add(lugInst);
    }

    // Stepped Lathe Rim Barrel + Outer Lip + Slotted Brake Rotor + Contoured Caliper
    const hubDir = w.isLeft ? 1 : -1;
    const barrelGeo = track(createSteppedRimBarrelGeometry(rimRadius, effectiveWidth, hubDir));
    spinGroup.add(new THREE.Mesh(barrelGeo, rimMat));

    const lipGeo = track(new THREE.TorusGeometry(rimRadius * 0.97, 0.018, 8, 24));
    lipGeo.rotateY(Math.PI / 2);
    const lipMesh = new THREE.Mesh(lipGeo, brushedAlloyMat);
    lipMesh.position.x = hubDir * (effectiveWidth * 0.43);
    spinGroup.add(lipMesh);

    if (!isAI) {
      const discGeo = track(new THREE.CylinderGeometry(rimRadius * 0.72, rimRadius * 0.72, 0.028, 20));
      discGeo.rotateZ(Math.PI / 2);
      const discMesh = new THREE.Mesh(discGeo, rotorMat);
      discMesh.position.x = hubDir * (effectiveWidth * 0.14);
      spinGroup.add(discMesh);

      const caliper = new THREE.Mesh(caliperGeo, recoveryRedMat);
      caliper.position.set(hubDir * (effectiveWidth * 0.15), rimRadius * 0.45, -rimRadius * 0.35);
      steerGroup.add(caliper);
    }

    // Sculpted Tapered Alloy / Rally / Beadlock Spokes (instanced -> 1 draw call per wheel)
    const spokeInst = new THREE.InstancedMesh(
      spokeGeo,
      customization.wheelStyle === 'steel-beadlock' ? matteSteelMat : rimMat,
      spokeCount,
    );
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      wheelDummy.position.set(hubDir * (effectiveWidth * 0.31), 0, 0);
      wheelDummy.rotation.set(-ang, 0, hubDir * 0.12);
      wheelDummy.scale.setScalar(1);
      wheelDummy.updateMatrix();
      spokeInst.setMatrixAt(s, wheelDummy.matrix);
    }
    spokeInst.instanceMatrix.needsUpdate = true;
    spokeInst.computeBoundingSphere();
    spinGroup.add(spokeInst);

    // 6-lug nuts + Beadlock ring + Locking Hub (instanced -> 1 draw call per wheel)
    if (!isAI) {
      const lugGeo = track(new THREE.CylinderGeometry(0.013, 0.013, 0.032, 6));
      lugGeo.rotateZ(Math.PI / 2);
      const nutInst = new THREE.InstancedMesh(lugGeo, chromeTrimMat, 6);
      for (let l = 0; l < 6; l++) {
        const ang = (l / 6) * Math.PI * 2;
        wheelDummy.position.set(
          hubDir * (effectiveWidth * 0.39),
          Math.cos(ang) * 0.092,
          Math.sin(ang) * 0.092,
        );
        wheelDummy.rotation.set(0, 0, 0);
        wheelDummy.scale.setScalar(1);
        wheelDummy.updateMatrix();
        nutInst.setMatrixAt(l, wheelDummy.matrix);
      }
      nutInst.instanceMatrix.needsUpdate = true;
      nutInst.computeBoundingSphere();
      spinGroup.add(nutInst);

      if (customization.wheelStyle === 'steel-beadlock') {
        const ringGeo = track(new THREE.TorusGeometry(rimRadius * 0.96, 0.02, 8, 24));
        ringGeo.rotateY(Math.PI / 2);
        const ring = new THREE.Mesh(ringGeo, brushedAlloyMat);
        ring.position.x = hubDir * (effectiveWidth * 0.44);
        spinGroup.add(ring);
      }
    }

    const hubCapGeo = track(new THREE.CylinderGeometry(0.054, 0.064, 0.068, 14));
    hubCapGeo.rotateZ(Math.PI / 2);
    const hubCap = new THREE.Mesh(hubCapGeo, w.isFront && isJ70 ? recoveryRedMat : matteSteelMat);
    hubCap.position.x = hubDir * (effectiveWidth * 0.41);
    spinGroup.add(hubCap);

    wheelGroups.push(steerGroup);
    wheelSpinMeshes.push(spinGroup);
  }

  let lastDirt = -1;
  let lastWet = -1;
  let lastMudTint = '';
  const updateSurfaceWear = (dirtLevel: number, wetness: number, mudTintHex?: string) => {
    const clampedDirt = THREE.MathUtils.clamp(dirtLevel, 0, 1);
    const clampedWet = THREE.MathUtils.clamp(wetness, 0, 1);
    if (
      Math.abs(clampedDirt - lastDirt) > 0.004 ||
      Math.abs(clampedWet - lastWet) > 0.004
    ) {
      lastDirt = clampedDirt;
      lastWet = clampedWet;
      uDirtLevel.value = clampedDirt;
      uWetness.value = clampedWet;
    }
    if (mudTintHex && mudTintHex !== lastMudTint) {
      lastMudTint = mudTintHex;
      uMudTint.value.set(mudTintHex);
    }
  };

  return {
    chassisGroup,
    wheelGroups,
    wheelSpinMeshes,
    steeringWheelMesh,
    transferLeverMesh,
    rpmNeedlePivot,
    speedNeedlePivot,
    headlightSpots,
    auxSpot,
    headlightGlowMeshes,
    taillightMaterial,
    headlightMaterial,
    reverseLightMaterial,
    leftIndicatorMaterial,
    rightIndicatorMaterial,
    tailpipeLocalPos,
    winchMountLocalPos,
    driveshafts,
    updateSurfaceWear,
    updateCockpitDisplay,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
