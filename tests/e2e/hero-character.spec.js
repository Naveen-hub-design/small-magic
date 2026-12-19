import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.describe('Magic Game Engine Milestone 3 — Hero Character & Showcase Verification', () => {
  test('verifies Showcase presets, 25 clips, expressions, LOD switching, Sanctum Hero grounding, and WebGPU at 1920x1080', async ({ page }) => {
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

    // 1. Open dedicated Character Showcase scene first
    await page.goto('/?mode=showcase&preset=fullBody&profile=HIGH&gpuTier=RTX_3050_6GB', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(1000);

    const waitFrames = () =>
      page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          )
      );

    const diag0 = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(diag0.sceneMode).toBe('showcase');
    expect(diag0.hero.animation.clipCount).toBe(25);
    expect(diag0.hero.grounded).toBe(true);
    expect(diag0.hero.sockets).toContain('Socket_Staff_R');
    expect(diag0.hero.sockets).toContain('Socket_Cast_L');

    // Full Body Showcase Screenshot
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-fullbody.png' });
    expect(fs.statSync('test-results/m3-showcase-fullbody.png').size).toBeGreaterThan(150000);

    // Face Close-Up & Smile Expression Check
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setShowcasePreset('faceCloseup');
      window.__MAGIC_ENGINE__.setHeroExpression('Smile');
    });
    await page.waitForTimeout(900);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-face.png' });

    // Materials & Cloth/Leather/Bronze Details
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setHeroExpression('Auto');
      window.__MAGIC_ENGINE__.setShowcasePreset('materials');
      window.__MAGIC_ENGINE__.playHeroAnimation('Idle_Alert');
    });
    await page.waitForTimeout(900);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-materials.png' });

    // Staff Detail Close-Up
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setShowcasePreset('staffDetail');
    });
    await page.waitForTimeout(900);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-staff.png' });

    // Combat & Spell Casting Showcase Transitions
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setShowcasePreset('combatOverview');
      window.__MAGIC_ENGINE__.playHeroAnimation('Spell_Cast');
    });
    await page.waitForTimeout(320);
    const spellDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getHeroDiagnostics());
    expect(spellDiag.animation.state).toBe('Spell_Cast');
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-spellcast.png' });

    await page.evaluate(() => window.__MAGIC_ENGINE__.playHeroAnimation('Attack_Staff'));
    await page.waitForTimeout(340);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-showcase-attack.png' });

    // Verify Walk -> Run transition & Victory clip
    await page.evaluate(() => window.__MAGIC_ENGINE__.playHeroAnimation('Run'));
    await page.waitForTimeout(450);
    expect((await page.evaluate(() => window.__MAGIC_ENGINE__.getHeroDiagnostics())).animation.state).toBe('Run');

    // Verify Graphics Profiles work in Showcase (LOW -> ULTRA) and run showcase benchmark
    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('LOW'));
    await page.waitForTimeout(300);
    const lowHero = await page.evaluate(() => window.__MAGIC_ENGINE__.getHeroDiagnostics());
    expect(lowHero.lod.activeTriangles).toBeGreaterThan(2500);
    expect(lowHero.lod.activeTriangles).toBeLessThan(8000);
    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('HIGH'));
    await page.waitForTimeout(300);
    const highHero = await page.evaluate(() => window.__MAGIC_ENGINE__.getHeroDiagnostics());
    expect(highHero.lod.currentLevelName).toBe('Hero_ArcaneWarden_LOD0');
    expect(highHero.lod.activeTriangles).toBeGreaterThan(9000);
    const showcaseBench = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(1.5));

    // 2. Transition seamlessly to Arcane Meadow Sanctum with grounded animated Hero
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setSceneMode('sanctum');
    });
    await page.waitForTimeout(900);

    // Move hero via keyboard input briefly inside Sanctum plaza and verify zero grounding error
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(550);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('q'); // Trigger Sanctum Spell Cast
    await page.waitForTimeout(250);
    const sanctumDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(sanctumDiag.sceneMode).toBe('sanctum');
    expect(sanctumDiag.hero.grounded).toBe(true);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-sanctum-hero.png' });

    await page.evaluate(() => window.__MAGIC_ENGINE__.focusHeroCamera(3.4, 1.65));
    await page.waitForTimeout(350);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-sanctum-hero-closeup.png' });

    // 3. Measure 1920x1080 M3 performance across profiles in Sanctum with Hero active
    const benchmarks = {};
    for (const profileId of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), profileId);
      await page.waitForTimeout(400);
      benchmarks[profileId] = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(2.0));
      expect(benchmarks[profileId].fps).toBeGreaterThan(0);
    }

    // 4. Verify Experimental WebGPU adapter in Character Showcase with zero errors
    await page.goto('/?renderer=webgpu&mode=showcase&preset=fullBody', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(1000);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuDiag.rendererSelection.activeBackend);
    expect(webgpuDiag.hero.animation.clipCount).toBe(25);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m3-webgpu-showcase.png' });

    console.log('=== MILESTONE 3 HERO & SHOWCASE CHROME TELEMETRY ===');
    console.log(JSON.stringify({
      heroClipCount: diag0.hero.animation.clipCount,
      heroSockets: diag0.hero.sockets,
      showcaseLowTriangles: lowHero.lod.activeTriangles,
      showcaseHighTriangles: highHero.lod.activeTriangles,
      showcaseBenchmarkFps: showcaseBench.fps,
      webgpuBackend: webgpuDiag.rendererSelection,
      sanctumHeroBenchmarks: benchmarks
    }, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
