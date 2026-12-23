import HavokPhysics from '@babylonjs/havok';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { RegisterJoinedPhysicsEngineComponent } from '@babylonjs/core/Physics/joinedPhysicsEngineComponent.pure';
import { RegisterPhysicsV2PhysicsEngineComponent } from '@babylonjs/core/Physics/v2/physicsEngineComponent.pure';

RegisterJoinedPhysicsEngineComponent();
RegisterPhysicsV2PhysicsEngineComponent();

/**
 * Bitmask collision layers used across Havok rigid bodies, character sweeps,
 * debris, hitboxes, and trigger volumes so projectiles and players never self-collide.
 */
export const CollisionLayer = {
  WORLD_STATIC: 1 << 0,
  SOFT_WALL: 1 << 1,
  BARRICADE: 1 << 2,
  PLAYER_BODY: 1 << 3,
  HITBOX: 1 << 4,
  DEBRIS: 1 << 5,
  GADGET: 1 << 6,
  DRONE: 1 << 7,
  GLASS: 1 << 8,
  TRIGGER: 1 << 9,
} as const;

export const GRAVITY = new Vector3(0, -9.81, 0);

let cachedHavokInstance: unknown | null = null;
let havokLoadPromise: Promise<unknown> | null = null;

export function preloadHavokWasm(): Promise<unknown> {
  if (cachedHavokInstance) {
    return Promise.resolve(cachedHavokInstance);
  }
  if (!havokLoadPromise) {
    const wasmUrl = new URL('./wasm/HavokPhysics.wasm', window.location.href).href;
    havokLoadPromise = HavokPhysics({
      locateFile: () => wasmUrl,
    }).then((inst) => {
      cachedHavokInstance = inst;
      return inst;
    });
  }
  return havokLoadPromise;
}

export async function initHavokPhysics(scene: Scene): Promise<HavokPlugin> {
  const instance = await preloadHavokWasm();
  const plugin = new HavokPlugin(true, instance);
  scene.enablePhysics(GRAVITY, plugin);
  return plugin;
}
