import * as THREE from 'three';
import { getTerrainHeight, getTerrainNormal } from '../terrain/TerrainSampler';
import { VehicleController } from '../vehicles/VehicleController';

const MAX_QUADS = 520;
const VERTS_PER_QUAD = 4;
const INDICES_PER_QUAD = 6;

const _wheelPos = new THREE.Vector3();
const _vehQuat = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _color = new THREE.Color();

export class TireTrackSystem {
  public readonly mesh: THREE.Mesh;

  private geometry: THREE.BufferGeometry;
  private material: THREE.MeshBasicMaterial;
  private positions: Float32Array;
  private colors: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;

  private cursor = 0;
  private lastWheelPos: THREE.Vector3[] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  private hasPrev: boolean[] = [false, false, false, false];

  constructor() {
    this.positions = new Float32Array(MAX_QUADS * VERTS_PER_QUAD * 3);
    this.colors = new Float32Array(MAX_QUADS * VERTS_PER_QUAD * 3);

    const indices = new Uint32Array(MAX_QUADS * INDICES_PER_QUAD);
    for (let i = 0; i < MAX_QUADS; i++) {
      const vBase = i * 4;
      const iBase = i * 6;
      indices[iBase] = vBase;
      indices[iBase + 1] = vBase + 1;
      indices[iBase + 2] = vBase + 2;
      indices[iBase + 3] = vBase;
      indices[iBase + 4] = vBase + 2;
      indices[iBase + 5] = vBase + 3;
      this.positions[vBase * 3 + 1] = -9999;
      this.positions[(vBase + 1) * 3 + 1] = -9999;
      this.positions[(vBase + 2) * 3 + 1] = -9999;
      this.positions[(vBase + 3) * 3 + 1] = -9999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  private writeSegment(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    halfWidth: number,
    color: THREE.Color,
  ): void {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;

    const nx = -dz / len;
    const nz = dx / len;

    const ay = getTerrainHeight(ax, az) + 0.045;
    const by = getTerrainHeight(bx, bz) + 0.045;
    getTerrainNormal(ax, az, _normal);

    const q = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_QUADS;
    const vBase = q * 4;

    const p0x = ax - nx * halfWidth;
    const p0z = az - nz * halfWidth;
    const p1x = ax + nx * halfWidth;
    const p1z = az + nz * halfWidth;
    const p2x = bx + nx * halfWidth;
    const p2z = bz + nz * halfWidth;
    const p3x = bx - nx * halfWidth;
    const p3z = bz - nz * halfWidth;

    const setV = (offset: number, x: number, y: number, z: number) => {
      const idx = (vBase + offset) * 3;
      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
      this.colors[idx] = color.r;
      this.colors[idx + 1] = color.g;
      this.colors[idx + 2] = color.b;
    };

    setV(0, p0x, ay, p0z);
    setV(1, p1x, ay, p1z);
    setV(2, p2x, by, p2z);
    setV(3, p3x, by, p3z);
  }

  public update(vehicle: VehicleController): void {
    const tel = vehicle.telemetry;
    const surface = tel.surface;
    const softGround =
      surface === 'Packed Dirt' ||
      surface === 'Deep Mud' ||
      surface === 'Canyon Sand' ||
      surface === 'Alpine Snow' ||
      surface === 'Mountain Gravel' ||
      surface === 'Alpine Grass';

    if (!softGround && tel.wheelSlip < 0.35) {
      this.hasPrev.fill(false);
      return;
    }

    vehicle.getWorldQuaternion(_vehQuat);
    _fwd.set(0, 0, 1).applyQuaternion(_vehQuat);
    _right.set(1, 0, 0).applyQuaternion(_vehQuat);

    if (surface === 'Deep Mud') _color.set('#231a12');
    else if (surface === 'Canyon Sand') _color.set('#7a6544');
    else if (surface === 'Alpine Snow') _color.set('#8fa0b0');
    else if (surface === 'Mountain Gravel') _color.set('#44403a');
    else if (surface === 'Asphalt') _color.set('#141414');
    else _color.set('#3d2f22');

    let updated = false;
    const halfWidth = 0.16;

    for (let w = 0; w < 4; w++) {
      if (!tel.wheelContacts[w]) {
        this.hasPrev[w] = false;
        continue;
      }

      const rigWheel = vehicle.visualRig.wheelGroups[w];
      _wheelPos.copy(rigWheel.position);

      if (!this.hasPrev[w]) {
        this.lastWheelPos[w].copy(_wheelPos);
        this.hasPrev[w] = true;
        continue;
      }

      const dist = this.lastWheelPos[w].distanceTo(_wheelPos);
      if (dist >= 0.48 && dist < 4.0) {
        this.writeSegment(
          this.lastWheelPos[w].x,
          this.lastWheelPos[w].z,
          _wheelPos.x,
          _wheelPos.z,
          halfWidth,
          _color,
        );
        this.lastWheelPos[w].copy(_wheelPos);
        updated = true;
      } else if (dist >= 4.0) {
        this.hasPrev[w] = false;
      }
    }

    if (updated) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_QUADS * VERTS_PER_QUAD; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
    this.hasPrev.fill(false);
    this.posAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
