import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { WEAPONS } from '../src/weapons/weaponData';

const ROOT = resolve(process.cwd());

describe('Permanent 3D Model Integrity & Anti-Slop Gate', () => {
  it('ensures every weapon in WEAPONS ships as a real Blender-edited GLB and passes binary glTF integrity checks', async () => {
    for (const weaponId of Object.keys(WEAPONS)) {
      const glbPath = resolve(ROOT, 'public/assets/weapons', `${weaponId}.glb`);
      expect(existsSync(glbPath), `Missing real GLB for weapon '${weaponId}' at ${glbPath}`).toBe(true);
    }

    // @ts-expect-error untyped Node ESM audit script
    const { runModelIntegrityAudit } = await import('../scripts/assets/audit_models.mjs');
    const result = (await runModelIntegrityAudit()) as { checked: unknown[]; failures: string[] };
    expect(result.checked.length).toBeGreaterThanOrEqual(43);
    expect(result.failures, `Model Integrity Gate violations:\n${result.failures.join('\n')}`).toEqual([]);
  }, 30_000);
});
