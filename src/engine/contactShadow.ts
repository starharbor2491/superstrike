import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

const sharedMaterialByScene = new WeakMap<Scene, StandardMaterial>();

function getSharedContactShadowMaterial(scene: Scene): StandardMaterial {
  const existing = sharedMaterialByScene.get(scene);
  if (existing) {
    return existing;
  }

  const tex = new DynamicTexture('contact_ao_disc_tex', { width: 128, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(6, 9, 14, 0.78)');
  grad.addColorStop(0.45, 'rgba(8, 12, 18, 0.46)');
  grad.addColorStop(0.80, 'rgba(10, 14, 20, 0.14)');
  grad.addColorStop(1.0, 'rgba(10, 14, 20, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  tex.update(true);

  const mat = new StandardMaterial('contact_ao_disc_mat', scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.useAlphaFromDiffuseTexture = true;
  mat.diffuseColor = Color3.Black();
  mat.emissiveColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.disableLighting = true;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;

  scene.onDisposeObservable.addOnce(() => {
    sharedMaterialByScene.delete(scene);
    tex.dispose();
    mat.dispose();
  });

  sharedMaterialByScene.set(scene, mat);
  return mat;
}

/**
 * Creates a soft grounded radial contact-occlusion shadow decal sitting cleanly
 * just above a floor/desk plane so operators, barricades, barriers, and interior props
 * feel physically anchored even under indirect indoor CQB lighting.
 */
export function createContactAoQuad(
  scene: Scene,
  name: string,
  opts: {
    width: number;
    depth: number;
    x?: number;
    y?: number;
    z?: number;
    parent?: TransformNode;
  },
): Mesh {
  const quad = MeshBuilder.CreateGround(
    name,
    { width: opts.width, height: opts.depth, subdivisions: 1 },
    scene,
  );
  if (opts.parent) {
    quad.parent = opts.parent;
  }
  quad.position.set(opts.x ?? 0, opts.y ?? 0.008, opts.z ?? 0);
  quad.material = getSharedContactShadowMaterial(scene);
  quad.isPickable = false;
  quad.checkCollisions = false;
  quad.receiveShadows = false;
  quad.metadata = { isWorldCollider: false, isContactAo: true };
  return quad;
}
