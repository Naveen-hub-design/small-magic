import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.describe('Magic Game Engine Milestone 2 — Chrome Verification', () => {
  test('renders upgraded Arcane Meadow Sanctum at 1920x1080 with assets, weather, lighting, destruction, and benchmarks', async ({ page }) => {
    const consoleErrors = [];
    const pageErrors = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/?profile=HIGH&gpuTier=RTX_3050_6GB', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });

    const canvasBox = await page.locator('#magic-viewport').boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox.width).toBe(1920);
    expect(canvasBox.height).toBe(1080);

    await page.waitForTimeout(1400);

    const diagnostics = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(diagnostics.capabilities.webgl2Supported).toBe(true);
    expect(diagnostics.rendererSelection.activeBackend).toBe('webgl2');
    expect(diagnostics.streaming.loadedTemplates).toBeGreaterThanOrEqual(9);
    expect(diagnostics.streaming.activeInstances).toBeGreaterThanOrEqual(17);
    expect(diagnostics.hero).not.toBeNull();
    expect(diagnostics.hero.animation.clipCount).toBe(25);
    expect(diagnostics.destruction.totalDestructibles).toBe(6);
    expect(diagnostics.culling.lodCount).toBeGreaterThanOrEqual(20);
    expect(diagnostics.vegetation.grassTufts).toBeGreaterThan(4000);
    expect(diagnostics.vegetation.ferns).toBeGreaterThan(100);
    expect(diagnostics.vegetation.bushes).toBeGreaterThan(50);

    const waitFrames = () =>
      page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          )
      );

    // 1. Capture Golden Afternoon High HUD + Clean Views across Bridge, Cottage, and Sanctum
    await waitFrames();
    await page.screenshot({ path: 'test-results/m2-high-hud.png' });
    await page.keyboard.press('h');
    await page.waitForTimeout(850);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m2-high-clean-sanctum.png' });
    expect(fs.statSync('test-results/m2-high-clean-sanctum.png').size).toBeGreaterThan(200000);
    await page.waitForTimeout(3500);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m2-high-clean-bridge.png' });
    await page.waitForTimeout(5000);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m2-high-clean-cottage.png' });

    // 2. Test Rain & Dense Fog + Water Ripples + Destruction
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setWeather('ARCANE_STORM', true);
      window.__MAGIC_ENGINE__.triggerWaterRipple(15.8, -13.2, 1.2);
      window.__MAGIC_ENGINE__.triggerDestruction();
      window.__MAGIC_ENGINE__.triggerDestruction();
    });
    await page.waitForTimeout(600);
    const stormDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(stormDiag.weather).toBe('ARCANE_STORM');
    expect(stormDiag.destruction.fracturedCount).toBe(2);
    await page.screenshot({ path: 'test-results/m2-storm-rain-clean.png' });

    // 3. Test Arcane Twilight lighting preset
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setWeather('CLEAR_MEADOW', true);
      window.__MAGIC_ENGINE__.setTimeOfDay('TWILIGHT_ARCANE', true);
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/m2-twilight-clean.png' });

    // Restore Golden Hour & intact props before running profile benchmarks
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setTimeOfDay('GOLDEN_HOUR', true);
      window.__MAGIC_ENGINE__.resetDestructibles();
    });
    await page.keyboard.press('h');
    await page.waitForTimeout(200);

    const benchmarkResults = {};
    for (const profileId of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), profileId);
      await page.waitForTimeout(450);
      benchmarkResults[profileId] = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(2.0));
      expect(benchmarkResults[profileId].fps).toBeGreaterThan(0);
    }

    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('LOW'));
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m2-low-hud.png' });

    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('ULTRA'));
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/m2-ultra-hud.png' });

    // Verify experimental WebGPU mode still boots with 0 errors
    await page.goto('/?renderer=webgpu', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(1000);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuDiag.rendererSelection.activeBackend);

    console.log('=== MILESTONE 2 CHROME TELEMETRY ===');
    console.log(JSON.stringify({
      unmaskedRenderer: diagnostics.capabilities.unmaskedRenderer,
      gpuTierDetected: diagnostics.gpuTier.id,
      bootTimings: diagnostics.bootTimings,
      streaming: diagnostics.streaming,
      vegetation: diagnostics.vegetation,
      culling: diagnostics.culling,
      destructionTested: stormDiag.destruction,
      webgpuAttempt: webgpuDiag.rendererSelection,
      benchmarks: benchmarkResults
    }, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
