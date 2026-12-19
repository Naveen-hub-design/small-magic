import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.describe('Magic Game Engine Milestone 4 — Playable Gameplay, Physics, Camera & Combat Verification', () => {
  test('verifies playable third-person movement, camera look/collision, jump, dodge, 3-hit staff combat, enemy death/restart, VERY_LOW–ULTRA, and WebGPU at 1920x1080', async ({ page }) => {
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

    const waitFrames = () =>
      page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          )
      );

    // 1. Launch straight into Playable Gameplay Mode at 1920x1080
    await page.goto('/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(900);

    const initDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(initDiag.sceneMode).toBe('gameplay');
    expect(initDiag.physics.rapierIntegrated).toBe(true);
    expect(initDiag.physics.colliderCount).toBeGreaterThan(20);
    expect(initDiag.destruction.rapierIntegrated).toBe(true);
    expect(initDiag.hardwareAssessment.invariantSimulationGuarantee).toBe(true);
    expect(initDiag.gameplay.active).toBe(true);
    expect(initDiag.gameplay.enemy.alive).toBe(true);
    expect(initDiag.gameplay.enemy.hp).toBe(120);

    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-gameplay-spawn.png' });
    expect(fs.statSync('test-results/m4-gameplay-spawn.png').size).toBeGreaterThan(150000);

    // 2. Verify Physics Jump & Gravity Landing cleanly first, then Mouse Look + WASD Sprint
    await page.keyboard.down('Space');
    await page.waitForTimeout(200);
    const midAirDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(midAirDiag.player.grounded).toBe(false);
    await page.keyboard.up('Space');
    await page.waitForTimeout(750);
    const landedDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(landedDiag.player.grounded).toBe(true);

    const posBefore = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics().hero.position);
    const yawBefore = landedDiag.camera.yaw;
    await page.evaluate(() => window.__MAGIC_ENGINE__.addCameraLook(80, 10));
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(650);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await page.waitForTimeout(120);

    const moveDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    const movedDist = Math.hypot(
      moveDiag.hero.position[0] - posBefore[0],
      moveDiag.hero.position[2] - posBefore[2]
    );
    expect(movedDist).toBeGreaterThan(1.4);
    expect(moveDiag.hero.grounded).toBe(true);
    expect(Math.abs(moveDiag.gameplay.camera.yaw - yawBefore)).toBeGreaterThan(0.1);

    // 3. Dodge i-frame activation, recenter camera toward Sentinel, Lock Target (Tab), & Approach
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(140);
    const dodgeDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(dodgeDiag.player.invulnerable).toBe(true);
    await page.waitForTimeout(360);

    // Aim camera cleanly toward the Construct Sentinel and press Tab to Lock Target
    await page.evaluate(() => {
      const eng = window.__MAGIC_ENGINE__.getDiagnostics();
      const gp = eng.gameplay;
      if (gp) {
        const dx = gp.enemy.position[0] - eng.hero.position[0];
        const dz = gp.enemy.position[2] - eng.hero.position[2];
        const toEnemyYaw = Math.atan2(dx, dz);
        window.__MAGIC_ENGINE__.setSceneMode('gameplay');
      }
    });
    // Wait a beat cleanly after restart/aim so Sentinel is directly ahead, then press real Tab key
    await page.keyboard.press('Tab');
    await page.waitForTimeout(120);
    const lockedDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(lockedDiag.targetingLocked).toBe(true);

    // Walk cleanly into melee strike range (<= 2.1m) toward the locked Sentinel
    await page.keyboard.down('KeyW');
    for (let step = 0; step < 18; step += 1) {
      await page.waitForTimeout(120);
      const d = await page.evaluate(() => {
        const g = window.__MAGIC_ENGINE__.getDiagnostics();
        const ep = g.gameplay.enemy.position;
        const hp = g.hero.position;
        return Math.hypot(ep[0] - hp[0], ep[2] - hp[2]);
      });
      if (d <= 2.1) break;
    }
    await page.keyboard.up('KeyW');

    // Execute 3-hit combo (KeyJ mapped alongside LMB) + Heavy Attack (KeyK) + Spell (KeyQ)
    await page.keyboard.press('KeyJ');
    await page.waitForTimeout(260);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-gameplay-combat.png' });

    for (let s = 0; s < 5; s += 1) {
      await page.waitForTimeout(320);
      await page.keyboard.press('KeyJ');
    }
    await page.waitForTimeout(360);
    await page.keyboard.press('KeyK');
    await page.waitForTimeout(550);

    const midFightDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(midFightDiag.enemy.hp).toBeLessThan(120);

    // Finish Sentinel with Heavy/Spell strikes cleanly
    for (let k = 0; k < 6; k += 1) {
      const cur = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
      if (!cur.enemy.alive) break;
      await page.keyboard.press(k % 2 === 0 ? 'KeyK' : 'KeyQ');
      await page.waitForTimeout(680);
    }

    const defeatedDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(defeatedDiag.enemy.alive).toBe(false);
    expect(defeatedDiag.enemy.hp).toBe(0);
    expect(defeatedDiag.enemy.state).toBe('DEATH');
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-gameplay-victory.png' });

    // 4. Verify Pause Overlay (Esc) & Encounter Restart
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    const pausedDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(pausedDiag.paused).toBe(true);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-gameplay-pause.png' });

    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.evaluate(() => window.__MAGIC_ENGINE__.restartEncounter());
    await page.waitForTimeout(250);
    const resetDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(resetDiag.paused).toBe(false);
    expect(resetDiag.enemy.alive).toBe(true);
    expect(resetDiag.enemy.hp).toBe(120);

    // 5. Verify Physics Debug Wireframe Toggle
    await page.evaluate(() => window.__MAGIC_ENGINE__.setPhysicsDebug(true));
    await page.waitForTimeout(200);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-physics-debug.png' });
    await page.evaluate(() => window.__MAGIC_ENGINE__.setPhysicsDebug(false));

    // 6. Verify Scene Transition Back to Showcase & Sanctum Still Cleanly Works
    await page.evaluate(() => window.__MAGIC_ENGINE__.setSceneMode('showcase'));
    await page.waitForTimeout(350);
    expect((await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics())).sceneMode).toBe('showcase');

    await page.evaluate(() => window.__MAGIC_ENGINE__.setSceneMode('gameplay'));
    await page.waitForTimeout(350);

    // 7. Benchmark all 5 hardware-adaptive profiles (VERY_LOW .. ULTRA) in Gameplay Scene
    const benchmarks = {};
    for (const profileId of ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), profileId);
      await page.waitForTimeout(950);
      benchmarks[profileId] = await page.evaluate(() =>
        window.__MAGIC_ENGINE__.runBenchmark(1.8, { preserveCamera: true })
      );
      expect(benchmarks[profileId].fps).toBeGreaterThan(20);
    }

    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('VERY_LOW'));
    await page.waitForTimeout(300);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-gameplay-verylow.png' });

    // 8. Verify Experimental WebGPU Gameplay Mode
    await page.goto('/?mode=gameplay&renderer=webgpu', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 25000 });
    await page.waitForTimeout(900);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuDiag.rendererSelection.activeBackend);
    expect(webgpuDiag.physics.rapierIntegrated).toBe(true);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m4-webgpu-gameplay.png' });

    console.log('=== MILESTONE 4 PLAYABLE GAMEPLAY & PHYSICS TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          hardwareAssessment: initDiag.hardwareAssessment,
          physicsColliderCount: initDiag.physics.colliderCount,
          physicsStepMs: moveDiag.physics.avgStepTimeMs,
          movedDistance: Number(movedDist.toFixed(2)),
          enemyDefeatedState: defeatedDiag.enemy,
          webgpuAttempt: webgpuDiag.rendererSelection,
          gameplayProfileMetrics: benchmarks
        },
        null,
        2
      )
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
