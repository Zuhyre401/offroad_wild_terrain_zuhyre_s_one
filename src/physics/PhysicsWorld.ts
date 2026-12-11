import RAPIER from '@dimforge/rapier3d-compat';
import {
  TERRAIN_SEGMENTS,
  StaticBoxColliderData,
  StaticRockColliderData,
  StaticTreeColliderData,
} from '../terrain/MountainTerrain';
import { WORLD_SIZE } from '../terrain/TerrainSampler';

let rapierReadyPromise: Promise<typeof RAPIER> | null = null;

export function ensureRapierInit(): Promise<typeof RAPIER> {
  if (!rapierReadyPromise) {
    rapierReadyPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierReadyPromise;
}

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  public readonly terrainCollider: RAPIER.Collider;

  constructor(
    heightsColumnMajor: Float32Array,
    rockColliders: StaticRockColliderData[],
    boxColliders: StaticBoxColliderData[] = [],
    treeColliders: StaticTreeColliderData[] = [],
  ) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Create matching Rapier heightfield collider
    const heightfieldDesc = RAPIER.ColliderDesc.heightfield(
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS,
      heightsColumnMajor,
      { x: WORLD_SIZE, y: 1.0, z: WORLD_SIZE },
    )
      .setFriction(1.0)
      .setRestitution(0.05);
    this.terrainCollider = this.world.createCollider(heightfieldDesc);

    // Static rock colliders
    for (const rock of rockColliders) {
      const rockCol = RAPIER.ColliderDesc.ball(rock.radius)
        .setTranslation(rock.x, rock.y, rock.z)
        .setFriction(0.9)
        .setRestitution(0.1);
      this.world.createCollider(rockCol);
    }

    // Solid tree trunk cylinder colliders (trunk-only geometry, leaves excluded)
    for (const tree of treeColliders) {
      const halfH = Math.max(1.5, tree.height * 0.5);
      const treeCol = RAPIER.ColliderDesc.cylinder(halfH, tree.radius)
        .setTranslation(tree.x, tree.y + halfH, tree.z)
        .setFriction(0.82)
        .setRestitution(0.12);
      this.world.createCollider(treeCol);
    }

    // Static box colliders (river bridge decks, guardrails, rock tunnel walls, and village structures)
    for (const box of boxColliders) {
      const boxCol = RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz)
        .setTranslation(box.x, box.y, box.z)
        .setFriction(box.friction ?? 0.85)
        .setRestitution(0.05);
      if (box.rotY) {
        const halfY = box.rotY * 0.5;
        boxCol.setRotation({ x: 0, y: Math.sin(halfY), z: 0, w: Math.cos(halfY) });
      }
      this.world.createCollider(boxCol);
    }
  }

  public step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  public dispose(): void {
    this.world.free();
  }
}
