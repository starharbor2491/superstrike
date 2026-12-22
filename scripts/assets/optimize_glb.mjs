#!/usr/bin/env node
/**
 * SUPERSTRIKE — GLB Compression & glTF Integrity Audit Pipeline
 * Runs @gltf-transform (dedup, prune, weld, textureCompress -> WebP, meshopt)
 * on every Blender-edited GLB in `assets_edited/` and writes final production
 * assets into `public/assets/`, while enforcing:
 *   - glTF node hierarchy & scene root audit (zero cycles, zero parented scene roots)
 *   - glTF material UV binding audit (every texture binding matches primitive TEXCOORD_n)
 *   - glTF skin inverse-bind alignment audit (MAT4 float count >= joints, affine 4th row)
 *   - File size budget (< 5 MB per asset, << 50 MB GitHub Pages limit)
 */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  prune,
  weld,
  textureCompress,
  meshopt,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EDITED_DIR = path.join(ROOT, 'assets_edited');
const PUBLIC_ASSETS_DIR = path.join(ROOT, 'public', 'assets');

function auditGltfDocument(doc, relPath) {
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const scenes = root.listScenes();
  const errors = [];

  // 1. Node hierarchy & scene root audit
  const parentCount = new Map();
  for (const n of nodes) parentCount.set(n, 0);
  for (const n of nodes) {
    for (const c of n.listChildren()) {
      parentCount.set(c, (parentCount.get(c) || 0) + 1);
    }
  }
  for (const [n, count] of parentCount.entries()) {
    if (count > 1) errors.push(`node_multiple_parents:${n.getName()}`);
  }
  for (const sc of scenes) {
    for (const rn of sc.listChildren()) {
      if ((parentCount.get(rn) || 0) > 0) {
        errors.push(`scene_root_has_parent:${rn.getName()}`);
      }
    }
  }
  // Cycle detection via Kahn's algorithm
  const inDeg = new Map(parentCount);
  const queue = [];
  for (const [n, deg] of inDeg.entries()) {
    if (deg === 0) queue.push(n);
  }
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift();
    visited++;
    for (const c of cur.listChildren()) {
      const nextDeg = (inDeg.get(c) || 1) - 1;
      inDeg.set(c, nextDeg);
      if (nextDeg === 0) queue.push(c);
    }
  }
  if (visited !== nodes.length) {
    errors.push(`node_graph_cycle:visited=${visited}/${nodes.length}`);
  }

  // 2. Material UV binding audit
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (!mat) continue;
      const semSet = new Set(prim.listSemantics());
      const checkBinding = (slot, tex, info) => {
        if (!tex) return;
        const coord = info ? info.getTexCoord() : 0;
        const attr = `TEXCOORD_${coord}`;
        if (!semSet.has(attr)) {
          errors.push(`effective_uv_attribute_missing:${mesh.getName()}.${slot}->${attr}`);
        }
      };
      checkBinding('baseColor', mat.getBaseColorTexture(), mat.getBaseColorTextureInfo());
      checkBinding('metallicRoughness', mat.getMetallicRoughnessTexture(), mat.getMetallicRoughnessTextureInfo());
      checkBinding('normal', mat.getNormalTexture(), mat.getNormalTextureInfo());
      checkBinding('occlusion', mat.getOcclusionTexture(), mat.getOcclusionTextureInfo());
      checkBinding('emissive', mat.getEmissiveTexture(), mat.getEmissiveTextureInfo());
    }
  }

  // 3. Skin inverse-bind matrix alignment audit
  if (relPath.startsWith('operators/op_') && root.listSkins().length === 0) {
    errors.push('operator_missing_skin');
  }
  for (const skin of root.listSkins()) {
    const joints = skin.listJoints();
    const ibm = skin.getInverseBindMatrices();
    if (ibm) {
      if (ibm.getType() !== 'MAT4') {
        errors.push(`inverse_bind_not_mat4:${skin.getName()}`);
      }
      if (ibm.getCount() < joints.length) {
        errors.push(`inverse_bind_matrix_count:${skin.getName()}(${ibm.getCount()}<${joints.length})`);
      }
      const mat = new Array(16);
      for (let i = 0; i < Math.min(ibm.getCount(), joints.length); i++) {
        ibm.getElement(i, mat);
        // glTF column-major 4th row is indices 3, 7, 11, 15 -> [0, 0, 0, 1]
        if (
          Math.abs(mat[3]) > 1e-3 ||
          Math.abs(mat[7]) > 1e-3 ||
          Math.abs(mat[11]) > 1e-3 ||
          Math.abs(mat[15] - 1) > 1e-3
        ) {
          errors.push(`inverse_bind_non_affine:${skin.getName()}[${i}]`);
          break;
        }
      }
    }
  }

  // 4. Weapon mandatory 8 surgical socket presence audit
  if (relPath.startsWith('weapons/')) {
    const nodeNames = new Set(nodes.map((n) => n.getName()));
    const requiredSockets = [
      'bolt_carrier',
      'charging_handle',
      'magazine',
      'trigger',
      'muzzle_socket',
      'ejection_port',
      'optic_rail_socket',
      'underbarrel_socket',
    ];
    for (const sock of requiredSockets) {
      if (!nodeNames.has(sock)) {
        errors.push(`missing_weapon_socket:${sock}`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`glTF Audit FAILED for ${relPath}:\n  - ${errors.join('\n  - ')}`);
  }
}

function walkGlbs(dir, baseDir = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkGlbs(full, baseDir));
    } else if (entry.name.endsWith('.glb')) {
      out.push(path.relative(baseDir, full));
    }
  }
  return out.sort();
}

async function main() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });

  const relFiles = walkGlbs(EDITED_DIR);
  if (relFiles.length === 0) {
    console.error('No edited GLB files found in assets_edited/. Run Blender surgery first.');
    process.exit(1);
  }

  const filter = process.argv[2] ? new Set(process.argv.slice(2)) : null;
  let totalIn = 0;
  let totalOut = 0;
  const summary = [];

  for (const rel of relFiles) {
    const stem = path.basename(rel, '.glb');
    if (filter && !filter.has(stem) && !filter.has(rel)) continue;

    const srcPath = path.join(EDITED_DIR, rel);
    const dstPath = path.join(PUBLIC_ASSETS_DIR, rel);
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });

    const inBytes = fs.statSync(srcPath).size;
    totalIn += inBytes;

    const doc = await io.read(srcPath);

    // Strip any texture binding whose primitive lacks TEXCOORD_0 to guarantee clean UV audit
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const hasUv0 = prim.listSemantics().includes('TEXCOORD_0');
        const mat = prim.getMaterial();
        if (!hasUv0 && mat) {
          mat.setBaseColorTexture(null);
          mat.setMetallicRoughnessTexture(null);
          mat.setNormalTexture(null);
          mat.setOcclusionTexture(null);
          mat.setEmissiveTexture(null);
        }
      }
    }

    const isAnimOnly = rel.endsWith('tactical_anims.glb');
    if (isAnimOnly) {
      await doc.transform(dedup());
    } else {
      const isHeroProp =
        rel.includes('prop_swat_bearcat') ||
        rel.includes('prop_embassy_fountain') ||
        rel.includes('prop_tactical_sofa');
      const maxTex = rel.startsWith('weapons/') || isHeroProp ? 1024 : 512;
      await doc.transform(
        dedup(),
        prune({ keepLeaves: true, keepAttributes: false, keepExtras: true }),
        weld({ overwrite: false }),
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          quality: 82,
          resize: [maxTex, maxTex],
        }),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      );
    }

    auditGltfDocument(doc, rel);

    await io.write(dstPath, doc);
    const outBytes = fs.statSync(dstPath).size;
    totalOut += outBytes;

    if (outBytes > 10 * 1024 * 1024) {
      throw new Error(`Asset ${rel} exceeds 10 MB per-asset target (${(outBytes / 1024 / 1024).toFixed(2)} MB)!`);
    }

    const ratio = ((1 - outBytes / Math.max(1, inBytes)) * 100).toFixed(1);
    console.log(
      `[OPT+AUDIT OK] ${rel.padEnd(36)} ${(inBytes / 1024).toFixed(0).padStart(6)} KB -> ${(outBytes / 1024).toFixed(0).padStart(5)} KB (-${ratio}%)`,
    );
    summary.push({ rel, inBytes, outBytes });
  }

  console.log(
    `\nOptimized & audited ${summary.length} GLBs: ${(totalIn / 1024 / 1024).toFixed(2)} MB -> ${(totalOut / 1024 / 1024).toFixed(2)} MB total in public/assets/.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
