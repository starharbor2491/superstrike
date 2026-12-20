import type { Scene } from '@babylonjs/core/scene';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { SphericalPolynomial } from '@babylonjs/core/Maths/sphericalPolynomial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';

/**
 * Generates a self-hosted, zero-CDN procedural tactical CQB PBR environment cubemap
 * (`RawCubeTexture` 64x64x6 RGBA8 with hardware mipmaps + calibrated spherical polynomial
 * irradiance) so metallic weapons, optics, reinforced steel, and architectural glass catch
 * crisp physical specular reflections on both WebGPU (Metal) and WebGL2 without fetching
 * external `.env` assets.
 */
export function createProceduralTacticalIbl(scene: Scene, intensity = 0.52): RawCubeTexture {
  const size = 64;
  const faces: Uint8Array[] = [];

  // Cube face basis vectors matching OpenGL/WebGPU cubemap ordering:
  // 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
  const faceBasis = (faceIdx: number, u: number, v: number): [number, number, number] => {
    switch (faceIdx) {
      case 0: return [1, -v, -u];
      case 1: return [-1, -v, u];
      case 2: return [u, 1, v];
      case 3: return [u, -1, -v];
      case 4: return [u, -v, 1];
      default: return [-u, -v, -1];
    }
  };

  // Sample realistic indoor-to-courtyard tactical lighting environment
  const sampleEnv = (dx: number, dy: number, dz: number): [number, number, number] => {
    const len = Math.hypot(dx, dy, dz) || 1;
    const x = dx / len;
    const y = dy / len;
    const z = dz / len;

    // Base sky-to-floor vertical gradient
    let r: number;
    let g: number;
    let b: number;
    if (y >= 0) {
      const t = Math.pow(y, 0.65);
      r = 0.24 + t * 0.34;
      g = 0.27 + t * 0.40;
      b = 0.32 + t * 0.50;
    } else {
      const t = Math.min(1, -y * 1.4);
      r = 0.22 - t * 0.11;
      g = 0.23 - t * 0.11;
      b = 0.25 - t * 0.11;
    }

    // Soft warm overhead LED strip panels (gives firearms crisp longitudinal metal specular!)
    if (y > 0.68 && Math.abs(x) < 0.42) {
      const panel = Math.max(0, (y - 0.68) / 0.32) * (1 - Math.abs(x) / 0.42);
      r += panel * 0.62;
      g += panel * 0.59;
      b += panel * 0.52;
    }

    // Warm sun directional highlight lobe aligned with main tactical sun direction
    const sunDot = Math.max(0, x * 0.45 + y * 0.82 + z * 0.35);
    const sunSpec = Math.pow(sunDot, 14) * 0.85;
    r += sunSpec * 1.0;
    g += sunSpec * 0.94;
    b += sunSpec * 0.82;

    // Cool tactical rim bounce along west/north interior wall directions
    const rimDot = Math.max(0, -x * 0.72 + y * 0.30 - z * 0.62);
    const rim = Math.pow(rimDot, 5) * 0.28;
    r += rim * 0.58;
    g += rim * 0.76;
    b += rim * 1.0;

    return [
      Math.max(0, Math.min(255, Math.round(r * 255))),
      Math.max(0, Math.min(255, Math.round(g * 255))),
      Math.max(0, Math.min(255, Math.round(b * 255))),
    ];
  };

  for (let f = 0; f < 6; f++) {
    const buf = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
      const v = ((py + 0.5) / size) * 2 - 1;
      for (let px = 0; px < size; px++) {
        const u = ((px + 0.5) / size) * 2 - 1;
        const [dx, dy, dz] = faceBasis(f, u, v);
        const [r, g, b] = sampleEnv(dx, dy, dz);
        const idx = (py * size + px) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }
    faces.push(buf);
  }

  const cubeTex = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
    null,
  );
  cubeTex.name = 'procedural_tactical_cqb_ibl';
  cubeTex.gammaSpace = true;
  cubeTex.coordinatesMode = Texture.CUBIC_MODE;

  // Populate smooth ambient spherical polynomial irradiance so diffuse PBR bounce has zero banding
  const sp = new SphericalPolynomial();
  sp.x = new Vector3(0.06, 0.06, 0.07);
  sp.y = new Vector3(0.14, 0.16, 0.19);
  sp.z = new Vector3(0.04, 0.05, 0.06);
  sp.xx = new Vector3(0.24, 0.25, 0.27);
  sp.yy = new Vector3(0.32, 0.35, 0.40);
  sp.zz = new Vector3(0.24, 0.26, 0.28);
  sp.xy = new Vector3(0.02, 0.02, 0.02);
  sp.yz = new Vector3(0.02, 0.02, 0.02);
  sp.zx = new Vector3(0.01, 0.01, 0.01);
  cubeTex.sphericalPolynomial = sp;

  scene.environmentTexture = cubeTex;
  scene.environmentIntensity = intensity;
  return cubeTex;
}

/**
 * Helper to apply subtle PBR environment intensity damping on enclosed darkroom
 * materials so shooting out a room's local clustered light plunges it into high-contrast shadow.
 */
export function makeDarkroomAmbientTint(base: Color3): Color3 {
  return base.scale(0.95);
}
