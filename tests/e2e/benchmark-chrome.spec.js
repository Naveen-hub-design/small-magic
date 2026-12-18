import { test, expect } from '@playwright/test';

test.describe('Magic Game Engine Milestone 1 — Chrome Verification', () => {
  test('renders Arcane Meadow Sanctum in Chrome at 1920x1080 and captures profile benchmarks', async ({ page }) => {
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
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 20000 });

    // Confirm full-viewport 1920x1080 canvas is present and rendering
    const canvasBox = await page.locator('#magic-viewport').boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox.width).toBe(1920);
    expect(canvasBox.height).toBe(1080);

    // Let shader warm-up & initial frames stabilize
    await page.waitForTimeout(1500);

    const diagnostics = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(diagnostics.capabilities.webgl2Supported).toBe(true);
    expect(diagnostics.rendererSelection.activeBackend).toBe('webgl2');
    expect(diagnostics.snapshot.sceneDrawCalls).toBeGreaterThan(10);
    expect(diagnostics.snapshot.sceneTriangles).toBeGreaterThan(20000);

    // Capture full visual inspection screenshots
    await page.screenshot({ path: 'test-results/sanctum-high-hud.png' });
    await page.keyboard.press('h');
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/sanctum-high-clean-1.png' });
    await page.waitForTimeout(4500);
    await page.screenshot({ path: 'test-results/sanctum-high-clean-2.png' });
    await page.waitForTimeout(4500);
    await page.screenshot({ path: 'test-results/sanctum-high-clean-3.png' });
    await page.keyboard.press('h');
    await page.waitForTimeout(150);

    const benchmarkResults = {};
    for (const profileId of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), profileId);
      await page.waitForTimeout(450);
      benchmarkResults[profileId] = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(2.0));
      expect(benchmarkResults[profileId].fps).toBeGreaterThan(0);
    }

    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('LOW'));
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/sanctum-low-hud.png' });

    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('ULTRA'));
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'test-results/sanctum-ultra-hud.png' });

    // Verify orbit camera mode toggle works without error
    await page.evaluate(() => window.__MAGIC_ENGINE__.setCameraMode('orbit'));
    await page.waitForTimeout(300);

    // Verify experimental ?renderer=webgpu entry either runs WebGPU or falls back cleanly
    await page.goto('/?renderer=webgpu', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(1200);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuDiag.rendererSelection.activeBackend);
    await page.screenshot({ path: 'test-results/sanctum-webgpu-hud.png' });

    console.log('=== CHROME VERIFICATION TELEMETRY ===');
    console.log(JSON.stringify({
      unmaskedRenderer: diagnostics.capabilities.unmaskedRenderer,
      renderer: diagnostics.capabilities.renderer,
      gpuTierDetected: diagnostics.gpuTier.id,
      bootTimings: diagnostics.bootTimings,
      webgpuProbe: diagnostics.capabilities.webgpu,
      webgpuAttemptBackend: webgpuDiag.rendererSelection,
      benchmarks: benchmarkResults
    }, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
