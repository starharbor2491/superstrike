/**
 * Ballistic surface material attenuation & greedy cellular rectangle merging
 * for SUPERSTRIKE's multi-layer Siege destruction & wallbang engine.
 */

export type SurfaceMaterialId =
  | 'glass'
  | 'drywall_sheet'
  | 'wood_barricade'
  | 'wood_stud'
  | 'thin_metal'
  | 'furniture'
  | 'concrete'
  | 'brick'
  | 'reinforced_steel'
  | 'ballistic_shield';

export interface BallisticMaterialSpec {
  id: SurfaceMaterialId;
  /** Fraction of remaining damage retained after piercing this surface (0 = hard stop). */
  damageRetention: number;
  /** Penetration budget subtracted per surface pierced. */
  penetrationCost: number;
  /** Whether a bullet can pierce through when sufficient penPower remains. */
  penetrable: boolean;
  /** Debris visual type spawned on hit. */
  debrisKind: 'drywall' | 'wood' | 'glass' | 'spark';
}

export const SURFACE_MATERIALS: Record<SurfaceMaterialId, BallisticMaterialSpec> = {
  glass: {
    id: 'glass',
    damageRetention: 0.95,
    penetrationCost: 0.05,
    penetrable: true,
    debrisKind: 'glass',
  },
  drywall_sheet: {
    id: 'drywall_sheet',
    damageRetention: 0.85,
    penetrationCost: 0.18,
    penetrable: true,
    debrisKind: 'drywall',
  },
  wood_barricade: {
    id: 'wood_barricade',
    damageRetention: 0.78,
    penetrationCost: 0.25,
    penetrable: true,
    debrisKind: 'wood',
  },
  wood_stud: {
    id: 'wood_stud',
    damageRetention: 0.55,
    penetrationCost: 0.55,
    penetrable: true,
    debrisKind: 'wood',
  },
  thin_metal: {
    id: 'thin_metal',
    damageRetention: 0.65,
    penetrationCost: 0.45,
    penetrable: true,
    debrisKind: 'spark',
  },
  furniture: {
    id: 'furniture',
    damageRetention: 0.65,
    penetrationCost: 0.45,
    penetrable: true,
    debrisKind: 'wood',
  },
  concrete: {
    id: 'concrete',
    damageRetention: 0,
    penetrationCost: 99,
    penetrable: false,
    debrisKind: 'drywall',
  },
  brick: {
    id: 'brick',
    damageRetention: 0,
    penetrationCost: 99,
    penetrable: false,
    debrisKind: 'drywall',
  },
  reinforced_steel: {
    id: 'reinforced_steel',
    damageRetention: 0,
    penetrationCost: 99,
    penetrable: false,
    debrisKind: 'spark',
  },
  ballistic_shield: {
    id: 'ballistic_shield',
    damageRetention: 0,
    penetrationCost: 99,
    penetrable: false,
    debrisKind: 'spark',
  },
};

export interface PenetrationStepResult {
  continues: boolean;
  nextPenPower: number;
  nextDamageMult: number;
}

/**
 * Resolves ballistic material attenuation for one pierced surface.
 * Matches STUDIO_BIBLE.md §3.2 exact damage retention & penetration costs.
 */
export function resolvePenetrationStep(
  currentPenPower: number,
  currentDamageMult: number,
  materialId: SurfaceMaterialId,
): PenetrationStepResult {
  const spec = SURFACE_MATERIALS[materialId] ?? SURFACE_MATERIALS.concrete;
  if (!spec.penetrable || spec.damageRetention <= 0) {
    return { continues: false, nextPenPower: 0, nextDamageMult: 0 };
  }
  const nextPenPower = currentPenPower - spec.penetrationCost;
  if (nextPenPower <= 0.001) {
    return { continues: false, nextPenPower: 0, nextDamageMult: 0 };
  }
  const nextDamageMult = currentDamageMult * spec.damageRetention;
  return {
    continues: nextDamageMult > 0.05,
    nextPenPower,
    nextDamageMult,
  };
}

export interface GridRect {
  c0: number;
  r0: number;
  w: number;
  h: number;
}

/**
 * Fast zero-allocation-friendly greedy 2D rectangle merger over a boolean occupancy grid
 * (`grid[r * cols + c] === 1` means solid). Used to produce minimal 3D extruded drywall/floor
 * geometry and minimal Havok PhysicsShapeContainer box colliders on every breach (< 0.25ms).
 */
export function greedyMergeGrid(
  grid: Uint8Array,
  cols: number,
  rows: number,
  visitedScratch?: Uint8Array,
): GridRect[] {
  const visited =
    visitedScratch && visitedScratch.length >= cols * rows
      ? visitedScratch
      : new Uint8Array(cols * rows);
  visited.fill(0, 0, cols * rows);

  const rects: GridRect[] = [];

  for (let r = 0; r < rows; r++) {
    const rowBase = r * cols;
    for (let c = 0; c < cols; c++) {
      const idx = rowBase + c;
      if (grid[idx] === 0 || visited[idx] === 1) continue;

      // Expand width along row r
      let w = 1;
      while (c + w < cols && grid[rowBase + c + w] === 1 && visited[rowBase + c + w] === 0) {
        w += 1;
      }

      // Expand height downward while entire span [c .. c+w-1] is solid and unvisited
      let h = 1;
      outer: while (r + h < rows) {
        const nextRowBase = (r + h) * cols;
        for (let cc = c; cc < c + w; cc++) {
          const nIdx = nextRowBase + cc;
          if (grid[nIdx] === 0 || visited[nIdx] === 1) {
            break outer;
          }
        }
        h += 1;
      }

      // Mark rectangle visited
      for (let rr = r; rr < r + h; rr++) {
        const b = rr * cols;
        for (let cc = c; cc < c + w; cc++) {
          visited[b + cc] = 1;
        }
      }

      rects.push({ c0: c, r0: r, w, h });
    }
  }

  return rects;
}
