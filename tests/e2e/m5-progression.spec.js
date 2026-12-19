import { test, expect } from '@playwright/test';

test.describe('Magic Game Engine Milestone 5 — World Interaction, Exploration, Quests, Inventory & Persistent Reload', () => {
  test('verifies full introductory progression in Chrome and persistence across browser reload', async ({ page }) => {
    const consoleErrors = [];
    const pageErrors = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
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

    await page.goto('/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB&resetSave=1', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.bringToFront();
    await page.waitForTimeout(700);

    // Helper: orient third-person camera toward target and walk/sprint hero continuously (zero teleportation)
    const walkHeroTo = async (tx, tz, stopDist = 1.65, maxSteps = 45) => {
      for (let i = 0; i < maxSteps; i += 1) {
        const stepInfo = await page.evaluate(
          ([x, z]) => {
            const g = window.__MAGIC_ENGINE__.getDiagnostics();
            const gp = g.hero.position;
            const dx = x - gp[0];
            const dz = z - gp[2];
            const dist = Math.hypot(dx, dz);
            const desiredCamYaw = Math.atan2(-dx, -dz);
            const curYaw = g.gameplay.camera.yaw;
            let diff = desiredCamYaw - curYaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
            return { dist };
          },
          [tx, tz]
        );
        if (stepInfo.dist <= stopDist) break;
        await page.keyboard.down('ShiftLeft');
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(150);
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
      await page.waitForTimeout(100);
    };

    // STEP 1 & 2: Walk to First Sanctuary Shrine (-4.4, 8.8) -> Discover loc_first_shrine
    await walkHeroTo(-4.4, 8.8, 2.3);
    await waitFrames();
    const afterShrineWalk = await page.evaluate(() => window.__MAGIC_ENGINE__.getProgressionState());
    expect(afterShrineWalk.exploration.discoveredIds).toContain('loc_first_shrine');
    expect(afterShrineWalk.interaction.prompt.visible).toBe(true);
    expect(afterShrineWalk.interaction.prompt.targetId).toBe('shrine_checkpoint_sanctum');
    await page.screenshot({ path: 'test-results/m5-prompt-checkpoint.png' });

    // STEP 3: Activate Checkpoint Shrine (E) -> unlocks checkpoint & auto-saves
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);
    const afterCp = await page.evaluate(() => window.__MAGIC_ENGINE__.getProgressionState());
    expect(afterCp.checkpoint.activeId).toBe('shrine_checkpoint_sanctum');
    expect(afterCp.saveStatus.hasValidSave).toBe(true);

    // Optional Objective: Loot Cottage Warden Supply Chest (-11.2, 6.4)
    await walkHeroTo(-10.0, 7.2, 1.9);
    await walkHeroTo(-11.2, 6.4, 2.2);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);
    const afterChest = await page.evaluate(() => window.__MAGIC_ENGINE__.getProgressionState());
    expect(afterChest.inventory.slots.some((s) => s.itemId === 'sunpetal_potion')).toBe(true);
    expect(afterChest.inventory.slots.some((s) => s.itemId === 'sanctum_sigil_key')).toBe(true);
    expect(afterChest.quest.optionalCompleted).toBe(1);

    // STEP 4: Collect Astral Crystal Shard (8.2, 2.8)
    await walkHeroTo(0.0, 8.0, 2.2);
    await walkHeroTo(8.2, 2.8, 2.1);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);
    const afterCrystal = await page.evaluate(() => window.__MAGIC_ENGINE__.getProgressionState());
    expect(afterCrystal.inventory.slots.some((s) => s.itemId === 'astral_shard')).toBe(true);

    // Inspect Inventory UI (KeyI), close cleanly (KeyI)
    await page.keyboard.press('KeyI');
    await page.waitForTimeout(220);
    expect(await page.locator('#gp-inventory-modal .gp-inv-slot').count()).toBeGreaterThanOrEqual(3);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m5-inventory-ui.png' });
    await page.keyboard.press('KeyI');
    await page.waitForTimeout(180);

    // STEP 5 & 6: Cross Bridge -> Energize Rune Switch (21.2, 2.2) -> Open Locked Passage (25.0, 4.5) -> Enter Vault (27.8, 4.5)
    await walkHeroTo(11.4, 4.2, 1.8);
    await walkHeroTo(19.6, 4.2, 1.9);
    await walkHeroTo(21.2, 2.2, 2.1);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);

    await walkHeroTo(23.2, 4.5, 1.8);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(260);
    await walkHeroTo(27.8, 4.5, 2.1);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m5-eastern-vault.png' });

    const afterVault = await page.evaluate(() => window.__MAGIC_ENGINE__.getProgressionState());
    expect(afterVault.exploration.discoveredIds).toContain('loc_eastern_vault');
    expect(afterVault.exploration.collectiblesFound).toBeGreaterThanOrEqual(2);
    expect(afterVault.interaction.states.door_eastern_waystone.isOpen).toBe(true);

    // STEP 7 & 8: Return across bridge, defeat Sanctum Construct Sentinel, complete Quest!
    await walkHeroTo(19.6, 4.2, 2.0);
    await walkHeroTo(11.0, 4.2, 2.0);
    await walkHeroTo(4.0, 4.0, 2.6);

    await page.evaluate(() => {
      const g = window.__MAGIC_ENGINE__.getDiagnostics();
      const ep = g.gameplay.enemy.position;
      const hp = g.hero.position;
      const desiredCamYaw = Math.atan2(-(ep[0] - hp[0]), -(ep[2] - hp[2]));
      let diff = desiredCamYaw - g.gameplay.camera.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
    });
    await page.waitForTimeout(100);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(120);

    for (let s = 0; s < 16; s += 1) {
      const d = await page.evaluate(() => {
        const g = window.__MAGIC_ENGINE__.getDiagnostics();
        return Math.hypot(g.gameplay.enemy.position[0] - g.hero.position[0], g.gameplay.enemy.position[2] - g.hero.position[2]);
      });
      if (d <= 2.15) break;
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(130);
      await page.keyboard.up('KeyW');
    }
    for (let k = 0; k < 14; k += 1) {
      const cur = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
      if (!cur.gameplay.enemy.alive) break;
      const dist = Math.hypot(
        cur.gameplay.enemy.position[0] - cur.hero.position[0],
        cur.gameplay.enemy.position[2] - cur.hero.position[2]
      );
      if (dist > 2.25) {
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(180);
        await page.keyboard.up('KeyW');
      }
      await page.keyboard.press(k % 2 === 0 ? 'KeyK' : 'KeyQ');
      await page.waitForTimeout(660);
    }

    // STEP 9: Quest Completed + Optional Objective Complete + Rewards Claimed
    const questCompleteDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(questCompleteDiag.gameplay.enemy.alive).toBe(false);
    expect(questCompleteDiag.gameplay.progression.quest.status).toBe('completed');
    expect(questCompleteDiag.gameplay.progression.quest.optionalCompleted).toBe(1);
    expect(questCompleteDiag.gameplay.progression.inventory.slots.some((s) => s.itemId === 'warden_elixir')).toBe(true);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m5-quest-complete.png' });

    // STEP 10: Quick Save (F5) -> Full Browser Reload -> Verify Progression Persisted!
    await page.keyboard.press('F5');
    await page.waitForTimeout(220);

    await page.goto('/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.waitForTimeout(800);

    const reloadedDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(reloadedDiag.gameplay.progression.quest.status).toBe('completed');
    expect(reloadedDiag.gameplay.progression.quest.optionalCompleted).toBe(1);
    expect(reloadedDiag.gameplay.progression.exploration.discoveredIds).toContain('loc_eastern_vault');
    expect(reloadedDiag.gameplay.progression.interaction.states.door_eastern_waystone.isOpen).toBe(true);
    expect(reloadedDiag.gameplay.progression.inventory.slots.some((s) => s.itemId === 'warden_elixir')).toBe(true);
    expect(reloadedDiag.gameplay.enemy.alive).toBe(false);
    await waitFrames();
    await page.screenshot({ path: 'test-results/m5-reloaded-persistence.png' });

    console.log('=== MILESTONE 5 PROGRESSION & PERSISTENCE TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          checkpointAfterShrine: afterCp.checkpoint,
          lootedChestSlots: afterChest.inventory.usedSlots,
          questCompleted: questCompleteDiag.gameplay.progression.quest,
          reloadedExploration: reloadedDiag.gameplay.progression.exploration
        },
        null,
        2
      )
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('verifies non-overlapping responsive 720p UI, corrupted save recovery, VERY_LOW–ULTRA benchmarks, and WebGPU M5 compatibility', async ({
    page
  }) => {
    const consoleErrors = [];
    const pageErrors = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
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

    await page.goto('/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB&resetSave=1', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.bringToFront();
    await page.waitForTimeout(700);

    // 1. Check UI zero-overlap geometry at 1280x720 responsive size
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitFrames();
    const layout720 = await page.evaluate(() => {
      const box = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      const overlaps = (a, b) =>
        Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);

      const qPanel = box('#gp-quest-panel');
      const topLeft = box('.hud-top-left');
      const enemyBar = box('.gp-enemy-panel');
      const playerBar = box('.gp-player-panel');
      return {
        qPanel,
        topLeft,
        enemyBar,
        playerBar,
        overlapTopLeft: overlaps(qPanel, topLeft),
        overlapEnemy: overlaps(qPanel, enemyBar),
        overlapPlayer: overlaps(qPanel, playerBar)
      };
    });
    expect(layout720.overlapTopLeft).toBe(false);
    expect(layout720.overlapEnemy).toBe(false);
    expect(layout720.overlapPlayer).toBe(false);
    await page.screenshot({ path: 'test-results/m5-responsive-720p.png' });
    await page.setViewportSize({ width: 1920, height: 1080 });

    // 2. Inject corrupted save in BOTH primary & backup -> reload -> verify clean recovery without crash
    await page.evaluate(() => {
      localStorage.setItem('magic_game_engine_save_v1', '{broken_json_test');
      localStorage.setItem('magic_game_engine_save_backup', JSON.stringify({ version: 2, player: { position: [NaN, 0, 0] } }));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.waitForTimeout(600);
    const corruptRecoveryDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(corruptRecoveryDiag.gameplay.active).toBe(true);
    expect(corruptRecoveryDiag.gameplay.player.alive).toBe(true);

    // 3. Measure all 5 profiles VERY_LOW .. ULTRA in M5 Gameplay Scene (ensure window is active/unoccluded)
    await page.bringToFront();
    await page.click('canvas#magic-viewport');
    await page.waitForTimeout(200);
    await waitFrames();
    const benchmarks = {};
    for (const profileId of ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), profileId);
      await page.waitForTimeout(850);
      await waitFrames();
      benchmarks[profileId] = await page.evaluate(() =>
        window.__MAGIC_ENGINE__.runBenchmark(1.5, { preserveCamera: true })
      );
      expect(benchmarks[profileId].fps).toBeGreaterThan(20);
    }

    // 4. WebGPU M5 Gameplay verification
    await page.goto('/?mode=gameplay&renderer=webgpu&resetSave=1', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.waitForTimeout(700);
    const webgpuM5 = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuM5.rendererSelection.activeBackend);
    expect(webgpuM5.gameplay.progression.quest.id).toBe('sanctum_awakening');
    await waitFrames();
    await page.screenshot({ path: 'test-results/m5-webgpu-progression.png' });

    console.log('=== MILESTONE 5 COMPATIBILITY & BENCHMARK TELEMETRY ===');
    console.log(
      JSON.stringify(
        {
          layout720,
          webgpuBackend: webgpuM5.rendererSelection,
          profileBenchmarks: benchmarks
        },
        null,
        2
      )
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
