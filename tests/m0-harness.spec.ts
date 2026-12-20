import { test, expect } from '@playwright/test';

test('M0 Harness boots Babylon.js 9 + Havok WASM with zero errors and right-handed physics', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  await page.waitForFunction(() => window.__SUPERSTRIKE__?.ready === true, null, {
    timeout: 30_000,
  });

  // Wait for at least 12 rendered frames and Havok crate settling on floor (y ≈ 0.5)
  await page.waitForFunction(
    () => {
      const h = window.__SUPERSTRIKE__;
      if (!h) return false;
      const t = h.getTelemetry();
      const y = h.getTestCubeY();
      return t.frameCount >= 12 && y < 0.65 && y > 0.35;
    },
    null,
    { timeout: 25_000 },
  );

  const state = await page.evaluate(() => {
    const handle = window.__SUPERSTRIKE__;
    if (!handle) return null;
    return {
      milestone: handle.milestone,
      havokActive: handle.havokActive,
      crateY: handle.getTestCubeY(),
      telemetry: handle.getTelemetry(),
    };
  });

  expect(state).not.toBeNull();
  expect(state!.havokActive).toBe(true);
  expect(state!.telemetry.rightHanded).toBe(true);
  expect(state!.telemetry.frameGraphActive).toBe(true);
  expect(state!.telemetry.nanTransformCount).toBe(0);
  expect(state!.telemetry.frameCount).toBeGreaterThanOrEqual(12);
  expect(state!.telemetry.effectiveDpr).toBeLessThanOrEqual(1.25);
  expect(state!.crateY).toBeGreaterThan(0.35);
  expect(state!.crateY).toBeLessThan(0.65);

  await page.screenshot({ path: 'test-results/m0-harness.png' });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
