import type { Scene } from '@babylonjs/core/scene';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { SphericalPolynomial } from '@babylonjs/core/Maths/sphericalPolynomial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';

/**
 * Generates a high-contrast studio tactical CQB HDR-calibrated environment cubemap
 * (`RawCubeTexture` 128x128x6 RGBA8 with mipmaps + directional spherical polynomial
 * irradiance) featuring crisp overhead industrial fluorescent strip highlights, warm
 * foundry amber side bounce, cool cryogenic skylight bounce, and deep floor shadow contrast.
 */
export function createProceduralTacticalIbl(scene: Scene, intensity = 0.68): RawCubeTexture {
  const size = 128;
  const faces: Uint8Array[] = [];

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

  const sampleEnv = (dx: number, dy: number, dz: number): [number, number, number] => {
    const len = Math.hypot(dx, dy, dz) || 1;
    const x = dx / len;
    const y = dy / len;
    const z = dz / len;

    // Deep atmospheric charcoal-to-steel-twilight skybox gradient
    let r: number;
    let g: number;
    let b: number;
    if (y >= 0) {
      const t = Math.pow(y, 0.52);
      r = 0.18 + t * 0.28;
      g = 0.22 + t * 0.34;
      b = 0.28 + t * 0.44;
    } else {
      const t = Math.min(1, -y * 1.4);
      r = 0.14 - t * 0.05;
      g = 0.16 - t * 0.06;
      b = 0.20 - t * 0.07;
    }

    // Twin sharp overhead industrial fluorescent bank strips (creates razor gunmetal reflections!)
    if (y > 0.62) {
      const stripA = Math.exp(-Math.pow((x - 0.28) * 6.5, 2)) * Math.exp(-Math.pow((y - 0.88) * 5.0, 2));
      const stripB = Math.exp(-Math.pow((x + 0.28) * 6.5, 2)) * Math.exp(-Math.pow((y - 0.88) * 5.0, 2));
      const bank = stripA + stripB;
      r += bank * 0.92;
      g += bank * 0.96;
      b += bank * 1.05;
    }

    // Dramatic warm skylight sun highlight lobe
    const sunDot = Math.max(0, x * 0.46 + y * 0.78 + z * 0.42);
    const sunSpec = Math.pow(sunDot, 16) * 1.15;
    r += sunSpec * 1.0;
    g += sunSpec * 0.90;
    b += sunSpec * 0.74;

    // Cool cyan bounce from Cryo/Alpha sector (+X/-Z)
    const cyanDot = Math.max(0, -x * 0.85 + y * 0.18 - z * 0.48);
    const cyanRim = Math.pow(cyanDot, 3.5) * 0.42;
    r += cyanRim * 0.26;
    g += cyanRim * 0.82;
    b += cyanRim * 1.0;

    // Warm sodium amber bounce from Foundry/Bravo sector (+X/+Z)
    const amberDot = Math.max(0, x * 0.85 + y * 0.15 + z * 0.48);
    const amberRim = Math.pow(amberDot, 3.5) * 0.40;
    r += amberRim * 1.0;
    g += amberRim * 0.62;
    b += amberRim * 0.24;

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
  cubeTex.name = 'procedural_tactical_cqb_ibl_v2';
  cubeTex.gammaSpace = true;
  cubeTex.coordinatesMode = Texture.CUBIC_MODE;

  // High-contrast directional spherical polynomial irradiance (readable indoor shadows + crisp cool/warm rim!)
  const sp = new SphericalPolynomial();
  sp.x = new Vector3(0.11, 0.06, -0.02);
  sp.y = new Vector3(0.22, 0.26, 0.34);
  sp.z = new Vector3(0.06, 0.05, 0.04);
  sp.xx = new Vector3(0.28, 0.30, 0.34);
  sp.yy = new Vector3(0.38, 0.43, 0.52);
  sp.zz = new Vector3(0.26, 0.29, 0.34);
  sp.xy = new Vector3(0.03, 0.03, 0.03);
  sp.yz = new Vector3(0.025, 0.025, 0.03);
  sp.zx = new Vector3(0.02, 0.02, 0.02);
  cubeTex.sphericalPolynomial = sp;

  scene.environmentTexture = cubeTex;
  scene.environmentIntensity = intensity;
  return cubeTex;
}

export function makeDarkroomAmbientTint(base: Color3): Color3 {
  return base.scale(0.95);
}
