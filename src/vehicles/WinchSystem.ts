import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { WinchAnchorData } from '../terrain/MountainTerrain';
import { getTerrainHeight } from '../terrain/TerrainSampler';
import { VehicleController, WinchTelemetry } from './VehicleController';

export type WinchAction = 'hold' | 'reel' | 'payout';

export interface WinchCandidate {
  anchor: WinchAnchorData;
  distM: number;
  blocked: boolean;
  blockReason?: string;
}

export const WINCH_MAX_RANGE_M = 34;
export const WINCH_DETACH_LIMIT_M = 36.5;
export const WINCH_MIN_RANGE_M = 2.2;
const SPATIAL_CELL_M = 40;
const MAX_VISIBLE_MARKERS = 10;

const _fairlead = new THREE.Vector3();
const _anchorVec = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _vehFwd = new THREE.Vector3();
const _vehUp = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _cableQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _proj = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _rightAxis = new THREE.Vector3();

export class WinchSystem {
  private readonly anchors: WinchAnchorData[];
  private readonly world: RAPIER.World;
  private readonly grid = new Map<string, WinchAnchorData[]>();

  private modeActive = false;
  private attachedAnchor: WinchAnchorData | null = null;
  private action: WinchAction = 'hold';
  private cableTargetLen = 0;
  private tensionPct = 0;
  private statusText = 'Winch standby';

  private candidates: WinchCandidate[] = [];
  private selectedIndex = 0;
  private scanTimer = 0;

  // 3D Cable & Anchor Beacon Visuals
  public readonly group = new THREE.Group();
  private readonly cableMesh: THREE.Mesh;
  private readonly cableMat: THREE.MeshStandardMaterial;
  private readonly hookMesh: THREE.Mesh;
  private readonly hookMat: THREE.MeshStandardMaterial;
  private readonly markerPool: {
    group: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
    beamMat: THREE.MeshBasicMaterial;
    anchor: WinchAnchorData | null;
  }[] = [];

  private readonly disposables: { dispose: () => void }[] = [];

  constructor(anchors: WinchAnchorData[], world: RAPIER.World) {
    this.anchors = anchors;
    this.world = world;

    for (const a of anchors) {
      const k = this.cellKey(Math.floor(a.x / SPATIAL_CELL_M), Math.floor(a.z / SPATIAL_CELL_M));
      let bucket = this.grid.get(k);
      if (!bucket) {
        bucket = [];
        this.grid.set(k, bucket);
      }
      bucket.push(a);
    }

    const cableGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
    this.disposables.push(cableGeo);
    this.cableMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.85,
      roughness: 0.25,
      emissive: '#000000',
      emissiveIntensity: 0,
    });
    this.disposables.push(this.cableMat);
    this.cableMesh = new THREE.Mesh(cableGeo, this.cableMat);
    this.cableMesh.visible = false;
    this.cableMesh.frustumCulled = false;
    this.group.add(this.cableMesh);

    const hookGeo = new THREE.TorusGeometry(0.11, 0.032, 8, 14);
    this.disposables.push(hookGeo);
    this.hookMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      roughness: 0.35,
      metalness: 0.65,
      emissive: '#7f1d1d',
      emissiveIntensity: 0.4,
    });
    this.disposables.push(this.hookMat);
    this.hookMesh = new THREE.Mesh(hookGeo, this.hookMat);
    this.hookMesh.visible = false;
    this.group.add(this.hookMesh);

    const ringGeo = new THREE.RingGeometry(0.45, 0.68, 22);
    ringGeo.rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.35, 8);
    beamGeo.translate(0, 0.68, 0);
    this.disposables.push(ringGeo, beamGeo);

    for (let i = 0; i < MAX_VISIBLE_MARKERS; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beamMat = new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      this.disposables.push(ringMat, beamMat);

      const mGroup = new THREE.Group();
      mGroup.visible = false;
      mGroup.add(new THREE.Mesh(ringGeo, ringMat), new THREE.Mesh(beamGeo, beamMat));
      this.group.add(mGroup);
      this.markerPool.push({ group: mGroup, ringMat, beamMat, anchor: null });
    }
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  private checkPathBlocked(
    vehicle: VehicleController,
    start: THREE.Vector3,
    anchor: WinchAnchorData,
  ): { blocked: boolean; reason?: string } {
    const dx = anchor.x - start.x;
    const dy = anchor.y - start.y;
    const dz = anchor.z - start.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < WINCH_MIN_RANGE_M) {
      return { blocked: true, reason: 'Too close (<2.2m)' };
    }
    if (dist > WINCH_MAX_RANGE_M) {
      return { blocked: true, reason: 'Out of 34m range' };
    }

    // 1. Check intermediate terrain elevation ridge intersection
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = start.x + dx * t;
      const sy = start.y + dy * t;
      const sz = start.z + dz * t;
      const groundH = getTerrainHeight(sx, sz);
      if (groundH > sy + 0.42) {
        return { blocked: true, reason: 'Terrain ridge obstruction' };
      }
    }

    // 2. Rapier physics obstacle raycast (ignore vehicle's own rigidBody and anchor's own last 1.25m)
    const invD = 1 / dist;
    const ray = new RAPIER.Ray(
      { x: start.x + dx * invD * 0.45, y: start.y + dy * invD * 0.45, z: start.z + dz * invD * 0.45 },
      { x: dx * invD, y: dy * invD, z: dz * invD },
    );
    const maxToi = Math.max(0.2, dist - 1.55);
    const hit = this.world.castRay(ray, maxToi, true, undefined, undefined, undefined, vehicle.rigidBody);
    if (hit && hit.timeOfImpact < maxToi - 0.15) {
      return { blocked: true, reason: 'Obstacle blocks cable line' };
    }

    return { blocked: false };
  }

  public refreshCandidates(vehicle: VehicleController): void {
    vehicle.getWinchMountWorld(_fairlead);
    const r = vehicle.rigidBody.rotation();
    _quat.set(r.x, r.y, r.z, r.w);
    _vehFwd.set(0, 0, 1).applyQuaternion(_quat).normalize();

    const cx = Math.floor(_fairlead.x / SPATIAL_CELL_M);
    const cz = Math.floor(_fairlead.z / SPATIAL_CELL_M);
    const found: { candidate: WinchCandidate; score: number }[] = [];

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.grid.get(this.cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          const d = Math.hypot(a.x - _fairlead.x, a.y - _fairlead.y, a.z - _fairlead.z);
          if (d > WINCH_MAX_RANGE_M || d < 1.2) continue;

          const block = this.checkPathBlocked(vehicle, _fairlead, a);
          const toAnchorX = (a.x - _fairlead.x) / d;
          const toAnchorZ = (a.z - _fairlead.z) / d;
          const fwdDot = toAnchorX * _vehFwd.x + toAnchorZ * _vehFwd.z; // +1 dead ahead

          // Prefer clear anchors in front, especially dedicated posts & bridge portals
          const kindBonus = a.kind === 'post' ? -8 : a.kind === 'bridge' ? -6 : a.kind === 'boulder' ? -2 : 0;
          const score =
            (block.blocked ? 1000 : 0) +
            d +
            kindBonus -
            fwdDot * 6.5;

          found.push({
            candidate: {
              anchor: a,
              distM: d,
              blocked: block.blocked,
              blockReason: block.reason,
            },
            score,
          });
        }
      }
    }

    found.sort((a, b) => a.score - b.score);
    const prevSelectedId = this.candidates[this.selectedIndex]?.anchor.id;
    this.candidates = found.slice(0, MAX_VISIBLE_MARKERS).map((f) => f.candidate);

    if (prevSelectedId && !this.attachedAnchor) {
      const idx = this.candidates.findIndex((c) => c.anchor.id === prevSelectedId);
      this.selectedIndex = idx >= 0 ? idx : 0;
    } else if (this.attachedAnchor) {
      const idx = this.candidates.findIndex((c) => c.anchor.id === this.attachedAnchor?.id);
      if (idx >= 0) this.selectedIndex = idx;
    } else {
      this.selectedIndex = 0;
    }
  }

  public isModeActive(): boolean {
    return this.modeActive;
  }

  public isAttached(): boolean {
    return this.attachedAnchor !== null;
  }

  public toggleWinchMode(vehicle: VehicleController): boolean {
    if (this.attachedAnchor) {
      this.detach();
      this.modeActive = false;
      this.syncTelemetry(vehicle);
      return false;
    }
    this.modeActive = !this.modeActive;
    if (this.modeActive) {
      this.refreshCandidates(vehicle);
      this.selectedIndex = 0;
      this.statusText =
        this.candidates.length > 0
          ? `Select anchor (${this.candidates.length} in range)`
          : 'No winch anchors within 34m';
    } else {
      this.statusText = 'Winch standby';
    }
    this.syncTelemetry(vehicle);
    return this.modeActive;
  }

  public cycleAnchor(dir: 1 | -1, vehicle: VehicleController): void {
    if (this.attachedAnchor) return;
    if (!this.modeActive) this.modeActive = true;
    if (this.candidates.length === 0) {
      this.refreshCandidates(vehicle);
    }
    if (this.candidates.length === 0) return;
    this.selectedIndex = (this.selectedIndex + dir + this.candidates.length) % this.candidates.length;
    const sel = this.candidates[this.selectedIndex];
    this.statusText = sel.blocked
      ? `${sel.anchor.label} (${sel.blockReason})`
      : `Targeted: ${sel.anchor.label} (${sel.distM.toFixed(1)}m)`;
    this.syncTelemetry(vehicle);
  }

  public tryPickAnchorAtNdc(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    vehicle: VehicleController,
  ): boolean {
    if (!this.modeActive || this.attachedAnchor || this.candidates.length === 0) return false;
    let bestIdx = -1;
    let bestDist = 0.11; // Normalized screen radius threshold

    for (let i = 0; i < this.candidates.length; i++) {
      const a = this.candidates[i].anchor;
      _proj.set(a.x, a.y + 0.4, a.z).project(camera);
      if (_proj.z > 1) continue;
      const d = Math.hypot(_proj.x - ndcX, _proj.y - ndcY);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      this.selectedIndex = bestIdx;
      const sel = this.candidates[bestIdx];
      if (!sel.blocked) {
        return this.attachSelected(vehicle);
      }
      this.statusText = `${sel.anchor.label} blocked`;
      this.syncTelemetry(vehicle);
      return true;
    }
    return false;
  }

  public attachOrDetach(vehicle: VehicleController): boolean {
    if (this.attachedAnchor) {
      this.detach();
      this.syncTelemetry(vehicle);
      return false;
    }
    if (!this.modeActive) {
      this.modeActive = true;
    }
    this.refreshCandidates(vehicle);
    return this.attachSelected(vehicle);
  }

  public attachSelected(vehicle: VehicleController): boolean {
    if (this.candidates.length === 0) {
      this.statusText = 'No anchor within 34m';
      this.syncTelemetry(vehicle);
      return false;
    }
    const chosen = this.candidates[this.selectedIndex] ?? this.candidates[0];
    if (chosen.blocked) {
      this.statusText = chosen.blockReason ?? 'Path blocked';
      this.syncTelemetry(vehicle);
      return false;
    }
    this.attachedAnchor = chosen.anchor;
    this.cableTargetLen = Math.max(2.0, chosen.distM);
    this.action = 'hold';
    this.tensionPct = 10;
    this.statusText = `Hooked to ${chosen.anchor.label}`;
    this.syncTelemetry(vehicle);
    return true;
  }

  public detach(reason = 'Winch detached'): void {
    this.attachedAnchor = null;
    this.action = 'hold';
    this.cableTargetLen = 0;
    this.tensionPct = 0;
    this.cableMesh.visible = false;
    this.hookMesh.visible = false;
    this.statusText = reason;
  }

  public setAction(action: WinchAction, vehicle?: VehicleController): void {
    if (!this.attachedAnchor && action !== 'hold') {
      return;
    }
    this.action = action;
    if (this.attachedAnchor) {
      this.statusText =
        action === 'reel'
          ? `Reeling in -> ${this.attachedAnchor.label}`
          : action === 'payout'
            ? `Paying out cable (${this.cableTargetLen.toFixed(1)}m)`
            : `Anchored: ${this.attachedAnchor.label}`;
    }
    if (vehicle) this.syncTelemetry(vehicle);
  }

  public fixedUpdate(dt: number, vehicle: VehicleController): void {
    this.scanTimer += dt;
    if (this.scanTimer >= 0.25 && (this.modeActive || this.attachedAnchor)) {
      this.scanTimer = 0;
      this.refreshCandidates(vehicle);
    }

    if (!this.attachedAnchor) {
      this.tensionPct = 0;
      this.syncTelemetry(vehicle);
      return;
    }

    vehicle.getWinchMountWorld(_fairlead);
    _anchorVec.set(this.attachedAnchor.x, this.attachedAnchor.y, this.attachedAnchor.z);
    _dir.subVectors(_anchorVec, _fairlead);
    const dist = _dir.length();

    if (dist > WINCH_DETACH_LIMIT_M) {
      this.detach('Safety auto-release (>36.5m limit)');
      this.syncTelemetry(vehicle);
      return;
    }
    if (dist < 0.05) {
      this.syncTelemetry(vehicle);
      return;
    }

    _dir.multiplyScalar(1 / dist);
    const lv = vehicle.rigidBody.linvel();
    const vAlong = lv.x * _dir.x + lv.y * _dir.y + lv.z * _dir.z;
    const mass = vehicle.config.massKg;

    if (this.action === 'reel') {
      this.cableTargetLen = Math.max(2.0, Math.min(this.cableTargetLen, dist) - 3.6 * dt);
      if (dist <= 2.25) {
        this.tensionPct = 22;
        this.statusText = 'Reached anchor (<2.2m)';
      } else {
        // Bounded realistic electric winch pull (max speed ~3.9 m/s, max force ~1.58g / 12k lb winch, zero slingshotting)
        const targetVel = 3.9;
        const speedDeficit = Math.max(0, targetVel - vAlong);
        const maxAccel = 15.5;
        const forceMag = Math.min(mass * maxAccel, mass * speedDeficit * 7.2);
        const imp = forceMag * dt;
        vehicle.rigidBody.applyImpulseAtPoint(
          { x: _dir.x * imp, y: _dir.y * imp, z: _dir.z * imp },
          { x: _fairlead.x, y: _fairlead.y, z: _fairlead.z },
          true,
        );

        // Gentle self-righting torque assist if vehicle is severely tilted (>45 deg roll) while winching
        const rq = vehicle.rigidBody.rotation();
        _quat.set(rq.x, rq.y, rq.z, rq.w);
        _vehUp.set(0, 1, 0).applyQuaternion(_quat);
        if (_vehUp.y < 0.72) {
          _rightAxis.crossVectors(_vehUp, _worldUp);
          const rightLen = _rightAxis.length();
          if (rightLen > 0.01) {
            _rightAxis.multiplyScalar(1 / rightLen);
            const rightTorque = mass * 3.8 * dt;
            vehicle.rigidBody.applyTorqueImpulse(
              {
                x: _rightAxis.x * rightTorque,
                y: _rightAxis.y * rightTorque,
                z: _rightAxis.z * rightTorque,
              },
              true,
            );
          }
        }

        this.tensionPct = Math.round(THREE.MathUtils.clamp((forceMag / (mass * maxAccel)) * 95 + 12, 18, 100));
      }
    } else if (this.action === 'payout') {
      this.cableTargetLen = Math.min(WINCH_MAX_RANGE_M, Math.max(this.cableTargetLen, dist) + 5.2 * dt);
      this.tensionPct = 0;
    } else {
      // Hold mode: passive tension tether prevents vehicle from sliding further than cableTargetLen
      if (dist > this.cableTargetLen + 0.08) {
        const stretch = Math.min(2.5, dist - this.cableTargetLen);
        const holdForce = Math.min(mass * 10.5, mass * (stretch * 9.0 + Math.max(0, -vAlong) * 5.0));
        const imp = holdForce * dt;
        vehicle.rigidBody.applyImpulseAtPoint(
          { x: _dir.x * imp, y: _dir.y * imp, z: _dir.z * imp },
          { x: _fairlead.x, y: _fairlead.y, z: _fairlead.z },
          true,
        );
        this.tensionPct = Math.round(THREE.MathUtils.clamp((holdForce / (mass * 10.5)) * 90, 8, 98));
      } else {
        this.tensionPct = 8;
      }
    }

    this.syncTelemetry(vehicle);
  }

  public updateVisuals(vehicle: VehicleController, elapsedSec: number): void {
    // 1. Dynamic 3D Winch Cable + Anchor Hook
    if (this.attachedAnchor) {
      vehicle.getWinchMountWorld(_fairlead);
      _anchorVec.set(this.attachedAnchor.x, this.attachedAnchor.y, this.attachedAnchor.z);
      _dir.subVectors(_anchorVec, _fairlead);
      const len = _dir.length();
      if (len > 0.1) {
        _dir.multiplyScalar(1 / len);
        _mid.addVectors(_fairlead, _anchorVec).multiplyScalar(0.5);
        // Subtle slack sag when paying out or under low tension
        const slackSag = this.action === 'payout' || this.tensionPct < 15 ? Math.min(0.45, len * 0.025) : 0;
        _mid.y -= slackSag * 0.5;

        this.cableMesh.visible = true;
        this.cableMesh.position.copy(_mid);
        this.cableMesh.scale.set(1, len, 1);
        _cableQuat.setFromUnitVectors(_yAxis, _dir);
        this.cableMesh.quaternion.copy(_cableQuat);

        // Shift cable emissive glow smoothly from cold steel to amber/orange under high load
        const tNorm = this.tensionPct / 100;
        this.cableMat.emissive.setRGB(tNorm * 0.85, tNorm * 0.3, 0.02);
        this.cableMat.emissiveIntensity = tNorm * 0.7;

        this.hookMesh.visible = true;
        this.hookMesh.position.copy(_anchorVec);
        this.hookMesh.lookAt(_fairlead);
      }
    } else {
      this.cableMesh.visible = false;
      this.hookMesh.visible = false;
    }

    // 2. Nearby Anchor Ring Beacons when winch mode is active
    const showMarkers = this.modeActive || this.attachedAnchor !== null;
    for (let i = 0; i < MAX_VISIBLE_MARKERS; i++) {
      const m = this.markerPool[i];
      const cand = showMarkers ? this.candidates[i] : undefined;
      if (!cand) {
        m.group.visible = false;
        m.anchor = null;
        continue;
      }

      m.group.visible = true;
      m.anchor = cand.anchor;
      const groundH = getTerrainHeight(cand.anchor.x, cand.anchor.z);
      m.group.position.set(cand.anchor.x, Math.max(groundH + 0.08, cand.anchor.y - 0.85), cand.anchor.z);

      const isAttachedHere = this.attachedAnchor?.id === cand.anchor.id;
      const isSelected = i === this.selectedIndex;
      const pulse = 1 + Math.sin(elapsedSec * 5.2 + i) * 0.1;
      m.group.scale.setScalar(isAttachedHere || isSelected ? pulse * 1.22 : 0.92);

      if (isAttachedHere) {
        m.ringMat.color.set('#f97316');
        m.beamMat.color.set('#f97316');
        m.ringMat.opacity = 0.95;
      } else if (cand.blocked) {
        m.ringMat.color.set('#ef4444');
        m.beamMat.color.set('#ef4444');
        m.ringMat.opacity = isSelected ? 0.85 : 0.4;
      } else if (isSelected) {
        m.ringMat.color.set('#38bdf8');
        m.beamMat.color.set('#38bdf8');
        m.ringMat.opacity = 0.95;
      } else {
        m.ringMat.color.set('#22c55e');
        m.beamMat.color.set('#22c55e');
        m.ringMat.opacity = 0.65;
      }
    }
  }

  public getTelemetry(): WinchTelemetry {
    const sel = this.candidates[this.selectedIndex] ?? null;
    const dist = this.attachedAnchor
      ? Math.round(Math.hypot(this.attachedAnchor.x - _fairlead.x, this.attachedAnchor.y - _fairlead.y, this.attachedAnchor.z - _fairlead.z) * 10) / 10
      : sel
        ? Math.round(sel.distM * 10) / 10
        : 0;

    return {
      modeActive: this.modeActive || this.attachedAnchor !== null,
      attached: this.attachedAnchor !== null,
      action: this.action,
      inRangeCount: this.candidates.length,
      selectedAnchorLabel: this.attachedAnchor?.label ?? sel?.anchor.label ?? null,
      selectedAnchorKind: this.attachedAnchor?.kind ?? sel?.anchor.kind ?? null,
      selectedAnchorDistM: dist,
      selectedAnchorBlocked: this.attachedAnchor ? false : Boolean(sel?.blocked),
      cableLengthM: this.attachedAnchor ? dist : 0,
      maxRangeM: WINCH_MAX_RANGE_M,
      tensionPct: this.tensionPct,
      statusText: this.statusText,
    };
  }

  private syncTelemetry(vehicle: VehicleController): void {
    vehicle.setWinchTelemetry(this.getTelemetry());
  }

  public dispose(): void {
    this.detach();
    this.disposables.forEach((d) => d.dispose());
  }
}
