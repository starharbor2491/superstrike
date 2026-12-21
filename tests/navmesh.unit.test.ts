import { describe, it, expect } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

import { TacticalNavMeshManager } from '../src/ai/navMeshManager';

describe('Babylon.js 9 Recast NavMesh V2 + Dynamic TileCache Obstacles (Right-Handed)', () => {
  it('bakes multi-room right-handed geometry, blocks sealed breach wall via TileCache obstacle, and shortens path immediately on breach', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;

    const meshes: Mesh[] = [];
    const addBox = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const m = MeshBuilder.CreateBox(
        name,
        { width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), depth: Math.abs(z1 - z0) },
        scene,
      );
      m.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      meshes.push(m);
      return m;
    };

    // 1F Floor spanning West Room (X: -8..0) and East Room (X: 0..8), Z: -8..8
    addBox('floor_1f', -8, -0.2, -8, 8, 0.0, 8);

    // Solid concrete divider wall along X = 0 with TWO openings:
    //  1) South Breach Gap at Z = [-1.2..1.2] (blocked initially by dynamic soft-wall TileCache obstacle!)
    //  2) North Open Doorway at Z = [5.2..7.2] (long detour route when breach wall is intact)
    addBox('wall_div_south', -0.15, 0, -8, 0.15, 3.0, -1.2);
    addBox('wall_div_mid', -0.15, 0, 1.2, 0.15, 3.0, 5.2);
    addBox('wall_div_north', -0.15, 0, 7.2, 0.15, 3.0, 8.0);

    // Perimeter containment walls
    addBox('wall_west', -8.2, 0, -8, -8.0, 3.0, 8);
    addBox('wall_east', 8.0, 0, -8, 8.2, 3.0, 8);
    addBox('wall_south', -8, 0, -8.2, 8, 3.0, -8.0);
    addBox('wall_north', -8, 0, 8.0, 8, 3.0, 8.2);

    const nav = new TacticalNavMeshManager();
    const ok = await nav.buildFromMeshes(meshes, { cs: 0.24, ch: 0.16, tileSize: 32, maxObstacles: 32 });
    expect(ok).toBe(true);
    expect(nav.isReady()).toBe(true);

    const start = new Vector3(-4.0, 0.1, 0.0);
    const goal = new Vector3(4.0, 0.1, 0.0);

    // 1. Add dynamic TileCache obstacle sealing the South Breach Wall at (0, 1.5, 0)
    // Wall spans Z = [-1.2..1.2] (width 2.4m along Z, rotated PI/2 around Y) -> halfExtents (1.35, 1.5, 0.35) with yaw=PI/2
    const added = nav.addDynamicBoxObstacle(
      'soft_wall_test',
      new Vector3(0, 1.5, 0),
      new Vector3(1.35, 1.5, 0.35),
      Math.PI * 0.5,
    );
    expect(added).toBe(true);

    const detourPath = nav.computePath(start, goal);
    const detourLen = nav.computePathLength(detourPath);
    expect(detourPath.length).toBeGreaterThanOrEqual(2);
    // Detour through North Doorway (Z ~ 6.2) must be significantly longer than 8m straight line (> 13m)!
    expect(detourLen).toBeGreaterThan(13.0);

    // 2. Remove the TileCache obstacle (simulating Soft Wall breach!) -> path MUST immediately route straight through X=0 (~8m)!
    const removed = nav.removeDynamicObstacle('soft_wall_test');
    expect(removed).toBe(true);

    const breachPath = nav.computePath(start, goal);
    const breachLen = nav.computePathLength(breachPath);
    expect(breachPath.length).toBeGreaterThanOrEqual(2);
    expect(breachLen).toBeLessThan(9.5);
    expect(breachLen).toBeLessThan(detourLen - 4.0);

    nav.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('computes continuous multi-story paths from B1 (-3.2m) to 1F (0m) to 2F (+3.2m) across inclined staircase ramps', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;

    const meshes: Mesh[] = [];
    const addBox = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const m = MeshBuilder.CreateBox(
        name,
        { width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), depth: Math.abs(z1 - z0) },
        scene,
      );
      m.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      meshes.push(m);
      return m;
    };
    const addRamp = (name: string, x0: number, z0: number, x1: number, z1: number, yLow: number, yHigh: number) => {
      const rise = yHigh - yLow;
      const run = Math.abs(z1 - z0);
      const width = Math.abs(x1 - x0);
      const slopeLen = Math.hypot(run, rise);
      const angle = Math.atan2(rise, run);
      const ramp = MeshBuilder.CreateBox(name, { width, height: 0.24, depth: slopeLen + 0.15 }, scene);
      ramp.position.set((x0 + x1) * 0.5, (yLow + yHigh) * 0.5 - 0.12 / Math.cos(angle), (z0 + z1) * 0.5);
      ramp.rotation.x = -angle; // +Z rise in right-handed coordinates
      meshes.push(ramp);
      return ramp;
    };

    // B1 Floor (Y = -3.20)
    addBox('b1_floor', -10, -3.5, -10, 10, -3.2, 10);
    // 1F Floor (Y = 0.00) with stairwell cutout at X[-9..-6.6], Z[1.4..8.2]
    addBox('f1_west_n', -10, -0.24, -10, -6.6, 0.0, 1.4);
    addBox('f1_west_s', -10, -0.24, 8.2, -6.6, 0.0, 10.0);
    addBox('f1_east', -6.6, -0.24, -10, 10, 0.0, 10.0);
    // 2F Floor (Y = +3.20) with stairwell cutout at X[-3.2..-1.0], Z[1.4..8.2]
    addBox('f2_n', -10, 2.96, -10, 10, 3.2, 1.4);
    addBox('f2_sw', -10, 2.96, 1.4, -3.2, 3.2, 8.2);
    addBox('f2_se', -1.0, 2.96, 1.4, 10, 3.2, 8.2);
    addBox('f2_s', -10, 2.96, 8.2, 10, 3.2, 10.0);

    // Staircase B1 -> 1F (X[-9..-6.6], Z[1.4..8.2], rise +Z)
    addRamp('stairs_b1_1f', -9.0, 1.4, -6.6, 8.2, -3.2, 0.0);
    // Staircase 1F -> 2F (X[-3.2..-1.0], Z[1.4..8.2], rise +Z)
    addRamp('stairs_1f_2f', -3.2, 1.4, -1.0, 8.2, 0.0, 3.2);

    const nav = new TacticalNavMeshManager();
    const ok = await nav.buildFromMeshes(meshes, { cs: 0.24, ch: 0.16, tileSize: 32, maxObstacles: 32 });
    expect(ok).toBe(true);

    const path = nav.computePath(new Vector3(-7.8, -3.1, -6.0), new Vector3(4.0, 3.3, -6.0));
    expect(path.length).toBeGreaterThanOrEqual(4);
    const startY = path[0].y;
    const endY = path[path.length - 1].y;
    expect(startY).toBeLessThan(-2.5);
    expect(endY).toBeGreaterThan(2.5);

    nav.dispose();
    scene.dispose();
    engine.dispose();
  });
});
