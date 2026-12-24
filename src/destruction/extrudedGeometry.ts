import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

export interface BoxMeshBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

const SHARED_SCRATCH_BUFFERS: BoxMeshBuffers = {
  positions: [],
  normals: [],
  uvs: [],
  indices: [],
};

export function createBoxMeshBuffers(): BoxMeshBuffers {
  SHARED_SCRATCH_BUFFERS.positions.length = 0;
  SHARED_SCRATCH_BUFFERS.normals.length = 0;
  SHARED_SCRATCH_BUFFERS.uvs.length = 0;
  SHARED_SCRATCH_BUFFERS.indices.length = 0;
  return SHARED_SCRATCH_BUFFERS;
}

/**
 * Appends a watertight 6-face axis-aligned 3D box `[x0..x1, y0..y1, z0..z1]`
 * with Babylon.js right-handed outward winding (`scene.useRightHandedSystem = true`)
 * and world-space planar UVs mapped into `[u0..u1, v0..v1]` with zero temporary allocations.
 */
export function appendExtrudedBox(
  buf: BoxMeshBuffers,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 1,
  w0 = 0,
  w1 = 0.08,
): void {
  const pos = buf.positions;
  const nrm = buf.normals;
  const uvs = buf.uvs;
  const idx = buf.indices;

  let base = pos.length / 3;

  // +Z face (front, outward normal +Z)
  pos.push(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  nrm.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
  uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  base += 4;

  // -Z face (back, outward normal -Z)
  pos.push(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
  nrm.push(0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
  uvs.push(u1, v0, u0, v0, u0, v1, u1, v1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  base += 4;

  // +X face (right, outward normal +X)
  pos.push(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
  nrm.push(1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0);
  uvs.push(w1, v0, w0, v0, w0, v1, w1, v1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  base += 4;

  // -X face (left, outward normal -X)
  pos.push(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
  nrm.push(-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0);
  uvs.push(w0, v0, w1, v0, w1, v1, w0, v1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  base += 4;

  // +Y face (top, outward normal +Y)
  pos.push(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
  nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  uvs.push(u0, w1, u1, w1, u1, w0, u0, w0);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  base += 4;

  // -Y face (bottom, outward normal -Y)
  pos.push(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  nrm.push(0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0);
  uvs.push(u0, w0, u1, w0, u1, w1, u0, w1);
  idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

const SCRATCH_VD = new VertexData();

/** Applies accumulated box geometry buffers to an updatable Babylon Mesh and refreshes bounds. */
export function applyBoxBuffersToMesh(buf: BoxMeshBuffers, mesh: Mesh): void {
  if (buf.positions.length === 0) {
    // Keep mesh non-degenerate & hidden cleanly when 100% destroyed
    mesh.setEnabled(false);
    return;
  }
  mesh.setEnabled(true);
  // Copy into compact TypedArrays so Babylon Geometry owns independent buffers (zero aliasing with scratch arrays)
  SCRATCH_VD.positions = new Float32Array(buf.positions);
  SCRATCH_VD.normals = new Float32Array(buf.normals);
  SCRATCH_VD.uvs = new Float32Array(buf.uvs);
  SCRATCH_VD.indices = new Uint32Array(buf.indices);
  SCRATCH_VD.applyToMesh(mesh, true);
  mesh.refreshBoundingInfo();
}
