import { describe, it, expect } from 'vitest';
import {
  SURFACE_MATERIALS,
  greedyMergeGrid,
  resolvePenetrationStep,
} from '../src/destruction/materials';

describe('M2 Ballistic Material Penetration & Greedy Cellular Merger', () => {
  it('attenuates damage accurately through double drywall sheets (0.85 * 0.85 = 0.7225x)', () => {
    const s1 = resolvePenetrationStep(1.0, 1.0, 'drywall_sheet');
    expect(s1.continues).toBe(true);
    expect(s1.nextDamageMult).toBeCloseTo(0.85, 5);
    expect(s1.nextPenPower).toBeCloseTo(0.82, 5);

    const s2 = resolvePenetrationStep(s1.nextPenPower, s1.nextDamageMult, 'drywall_sheet');
    expect(s2.continues).toBe(true);
    expect(s2.nextDamageMult).toBeCloseTo(0.7225, 5);
    expect(s2.nextPenPower).toBeCloseTo(0.64, 5);
  });

  it('attenuates glass minimally (0.95x), barricades (0.78x), and wood studs heavily (0.55x)', () => {
    const glass = resolvePenetrationStep(1.0, 1.0, 'glass');
    expect(glass.continues).toBe(true);
    expect(glass.nextDamageMult).toBeCloseTo(0.95, 5);

    const bar = resolvePenetrationStep(1.0, 1.0, 'wood_barricade');
    expect(bar.continues).toBe(true);
    expect(bar.nextDamageMult).toBeCloseTo(0.78, 5);

    const stud = resolvePenetrationStep(1.0, 1.0, 'wood_stud');
    expect(stud.continues).toBe(true);
    expect(stud.nextDamageMult).toBeCloseTo(0.55, 5);
    expect(stud.nextPenPower).toBeCloseTo(0.45, 5);
  });

  it('hard-stops bullets on reinforced steel, concrete, brick, and ballistic shields', () => {
    for (const hardMat of ['reinforced_steel', 'concrete', 'brick', 'ballistic_shield'] as const) {
      expect(SURFACE_MATERIALS[hardMat].penetrable).toBe(false);
      const res = resolvePenetrationStep(2.0, 1.0, hardMat);
      expect(res.continues).toBe(false);
      expect(res.nextDamageMult).toBe(0);
      expect(res.nextPenPower).toBe(0);
    }
  });

  it('stops low-caliber rounds when penetration budget exhausts across stacked studs', () => {
    // SMG penetrationPower ~0.72 piercing drywall (0.18) + wood_stud (0.55) -> exhausted!
    const s1 = resolvePenetrationStep(0.72, 1.0, 'drywall_sheet');
    expect(s1.continues).toBe(true);
    const s2 = resolvePenetrationStep(s1.nextPenPower, s1.nextDamageMult, 'wood_stud');
    expect(s2.continues).toBe(false);
  });

  it('greedyMergeGrid merges an intact grid into exactly 1 rectangle', () => {
    const grid = new Uint8Array(24 * 30).fill(1);
    const rects = greedyMergeGrid(grid, 24, 30);
    expect(rects.length).toBe(1);
    expect(rects[0]).toEqual({ c0: 0, r0: 0, w: 24, h: 30 });
  });

  it('greedyMergeGrid covers 100% of remaining solid cells with zero overlap around a center breach hole', () => {
    const cols = 12;
    const rows = 15;
    const grid = new Uint8Array(cols * rows).fill(1);
    // Carve a 4x6 walkable breach in the lower-middle
    for (let r = 1; r <= 6; r++) {
      for (let c = 4; c <= 7; c++) {
        grid[r * cols + c] = 0;
      }
    }

    const rects = greedyMergeGrid(grid, cols, rows);
    expect(rects.length).toBeLessThanOrEqual(5);

    const recon = new Uint8Array(cols * rows);
    for (const rc of rects) {
      for (let r = rc.r0; r < rc.r0 + rc.h; r++) {
        for (let c = rc.c0; c < rc.c0 + rc.w; c++) {
          const idx = r * cols + c;
          // Zero overlap check
          expect(recon[idx]).toBe(0);
          recon[idx] = 1;
        }
      }
    }
    expect(Array.from(recon)).toEqual(Array.from(grid));
  });

  it('3D greedy vertical slice merging preserves intact corners while isolating sheared voxel cutouts', () => {
    // Simulate a 4x6x4 concrete pillar with a 2x2x2 corner cutout sheared off on rows y=1..2
    const nx = 4;
    const ny = 6;
    const nz = 4;
    const hp = new Uint8Array(nx * ny * nz).fill(95);
    // Shear off one corner (ix=0..1, iy=1..2, iz=0..1) while leaving top/bottom/opposite corners untouched
    let broken = 0;
    for (let iy = 1; iy <= 2; iy++) {
      for (let iz = 0; iz <= 1; iz++) {
        for (let ix = 0; ix <= 1; ix++) {
          hp[(iy * nz + iz) * nx + ix] = 0;
          broken++;
        }
      }
    }
    expect(broken).toBe(8);
    // Verify slice y=0 merges to 1 full rectangle, while slice y=1 merges into 2 exact L-shaped non-overlapping rects
    const slice0 = hp.slice(0, nx * nz).map((v) => (v > 0 ? 1 : 0));
    const slice1 = hp.slice(nx * nz, 2 * nx * nz).map((v) => (v > 0 ? 1 : 0));
    expect(greedyMergeGrid(slice0, nx, nz).length).toBe(1);
    const rects1 = greedyMergeGrid(slice1, nx, nz);
    expect(rects1.length).toBe(2);
    const coveredCells = rects1.reduce((acc, r) => acc + r.w * r.h, 0);
    expect(coveredCells).toBe(nx * nz - 4);
  });
});

