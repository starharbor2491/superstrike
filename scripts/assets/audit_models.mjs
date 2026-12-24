#!/usr/bin/env node
/**
 * SUPERSTRIKE — Permanent Automated 3D Model Integrity & Anti-Slop Gate
 * Decodes every production `.glb` under `public/assets/` (Meshopt + KHR_mesh_quantization)
 * and FAILS hard if ANY model has:
 *   1. Negative node scale / reflection matrix determinant (inside-out mirrored winding)
 *   2. Flipped / inside-out vertex normals contradicting triangle winding (> 2.5% of tris)
 *   3. Single-sided negative-volume closed shells (inside-out backface-culled geometry)
 *   4. Non-finite (NaN / Infinity) vertex positions or normals
 *   5. Box-kit placeholder geometry (< 50 tris on any weapon/operator/viewmodel GLB)
 *   6. Missing mandatory 8 weapon sockets on any weapon GLB
 *   7. Any banned procedural box-sculpt weapon module (`customWeaponSculpt.ts`)
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');

const MANDATORY_WEAPON_SOCKETS = [
  'bolt_carrier',
  'charging_handle',
  'magazine',
  'trigger',
  'muzzle_socket',
  'ejection_port',
  'optic_rail_socket',
  'underbarrel_socket',
];

function collectGlbs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectGlbs(full));
    } else if (entry.isFile() && entry.name.endsWith('.glb')) {
      out.push(full);
    }
  }
  return out.sort();
}

export async function runModelIntegrityAudit() {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const failures = [];
  const checked = [];

  // Guard 0: Ban procedural polygon/box weapon sculpts permanently
  const bannedSculptPath = path.join(ROOT, 'src', 'weapons', 'customWeaponSculpt.ts');
  if (fs.existsSync(bannedSculptPath)) {
    failures.push('BANNED FILE EXISTS: src/weapons/customWeaponSculpt.ts (procedural box-kit weapons are forbidden)');
  }

  const glbFiles = collectGlbs(ASSETS_DIR);
  if (glbFiles.length < 25) {
    failures.push(`Expected >= 25 production GLBs in public/assets/, found only ${glbFiles.length}`);
  }

  for (const absPath of glbFiles) {
    const rel = path.relative(ASSETS_DIR, absPath).replace(/\\/g, '/');
    const isWeapon = rel.startsWith('weapons/');
    const isAnimOnly = rel.includes('tactical_anims');

    const doc = await io.read(absPath);
    const root = doc.getRoot();
    const nodes = root.listNodes();
    const nodeNames = new Set(nodes.map((n) => n.getName()));

    // 1. Check negative scale / mirrored reflection transforms on every node
    for (const node of nodes) {
      const s = node.getScale();
      if (s && s[0] * s[1] * s[2] < -1e-6) {
        failures.push(`${rel}: node "${node.getName()}" has negative scale determinant [${s.join(', ')}]`);
      }
      const m = node.getMatrix();
      if (m && m.length === 16) {
        const det =
          m[0] * (m[5] * m[10] - m[6] * m[9]) -
          m[4] * (m[1] * m[10] - m[2] * m[9]) +
          m[8] * (m[1] * m[6] - m[2] * m[5]);
        if (det < -1e-6) {
          failures.push(`${rel}: node "${node.getName()}" has negative matrix determinant (${det.toFixed(4)})`);
        }
      }
    }

    // 2. Check mandatory weapon sockets
    if (isWeapon) {
      for (const sock of MANDATORY_WEAPON_SOCKETS) {
        if (!nodeNames.has(sock)) {
          failures.push(`${rel}: missing mandatory weapon socket "${sock}"`);
        }
      }
    }

    // 3. Inspect every decoded primitive's positions, normals, winding, and volume
    let totalTris = 0;
    let totalFlippedNormals = 0;
    let nonFiniteCount = 0;
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    const c = [0, 0, 0];
    const na = [0, 0, 0];
    const nb = [0, 0, 0];
    const nc = [0, 0, 0];

    for (const mesh of root.listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue; // TRIANGLES
        const pos = prim.getAttribute('POSITION');
        const nrm = prim.getAttribute('NORMAL');
        const idx = prim.getIndices();
        if (!pos) continue;

        const vCount = pos.getCount();
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < vCount; i++) {
          pos.getElement(i, a);
          if (!Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(a[2])) {
            nonFiniteCount++;
            continue;
          }
          if (a[0] < minX) minX = a[0];
          if (a[1] < minY) minY = a[1];
          if (a[2] < minZ) minZ = a[2];
          if (a[0] > maxX) maxX = a[0];
          if (a[1] > maxY) maxY = a[1];
          if (a[2] > maxZ) maxZ = a[2];
          if (nrm) {
            nrm.getElement(i, na);
            if (!Number.isFinite(na[0]) || !Number.isFinite(na[1]) || !Number.isFinite(na[2])) {
              nonFiniteCount++;
            }
          }
        }

        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const triCount = idx ? Math.floor(idx.getCount() / 3) : Math.floor(vCount / 3);
        totalTris += triCount;

        let signedVol = 0;
        let flipped = 0;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getScalar(t * 3) : t * 3;
          const i1 = idx ? idx.getScalar(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getScalar(t * 3 + 2) : t * 3 + 2;
          pos.getElement(i0, a);
          pos.getElement(i1, b);
          pos.getElement(i2, c);
          const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
          const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
          const gx = aby * acz - abz * acy;
          const gy = abz * acx - abx * acz;
          const gz = abx * acy - aby * acx;
          if (gx * gx + gy * gy + gz * gz < 1e-18) continue;

          const ax = a[0] - cx, ay = a[1] - cy, az = a[2] - cz;
          const bx = b[0] - cx, by = b[1] - cy, bz = b[2] - cz;
          const cx2 = c[0] - cx, cy2 = c[1] - cy, cz2 = c[2] - cz;
          signedVol += (ax * (by * cz2 - bz * cy2) + ay * (bz * cx2 - bx * cz2) + az * (bx * cy2 - by * cx2)) / 6;

          if (nrm) {
            nrm.getElement(i0, na);
            nrm.getElement(i1, nb);
            nrm.getElement(i2, nc);
            const dot = gx * (na[0] + nb[0] + nc[0]) + gy * (na[1] + nb[1] + nc[1]) + gz * (na[2] + nb[2] + nc[2]);
            if (dot < -1e-9) flipped++;
          }
        }
        totalFlippedNormals += flipped;

        const mat = prim.getMaterial();
        const doubleSided = mat ? mat.getDoubleSided() : false;
        if (!doubleSided && signedVol < -1e-6 && triCount >= 20) {
          failures.push(
            `${rel} mesh "${mesh.getName()}": single-sided primitive has negative signed volume (${(signedVol * 1e6).toFixed(1)} cm3 -> inside-out!)`,
          );
        }
      }
    }

    if (nonFiniteCount > 0) {
      failures.push(`${rel}: contains ${nonFiniteCount} non-finite (NaN/Inf) vertex or normal values`);
    }
    if (!isAnimOnly && isWeapon && totalTris < 250) {
      failures.push(`${rel}: weapon has only ${totalTris} tris (< 250 min -> placeholder box-kit rejected!)`);
    }
    const flipRatio = totalTris > 0 ? totalFlippedNormals / totalTris : 0;
    if (flipRatio > 0.025) {
      failures.push(
        `${rel}: ${(flipRatio * 100).toFixed(1)}% of triangles (${totalFlippedNormals}/${totalTris}) have inverted normals opposing face winding!`,
      );
    }

    checked.push({ rel, totalTris, totalFlippedNormals, flipPct: Number((flipRatio * 100).toFixed(2)) });
  }

  return { checked, failures };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { checked, failures } = await runModelIntegrityAudit();
  for (const c of checked) {
    console.log(`[MODEL AUDIT OK] ${c.rel.padEnd(36)} tris=${String(c.totalTris).padStart(6)} flippedNrm=${c.flipPct.toFixed(2)}%`);
  }
  if (failures.length > 0) {
    console.error(`\n[MODEL INTEGRITY GATE FAILED] ${failures.length} violation(s):`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`\n[MODEL INTEGRITY GATE PASSED] All ${checked.length} GLBs verified (0 inside-out, 0 negative scale, 0 box-kit weapons).`);
}
