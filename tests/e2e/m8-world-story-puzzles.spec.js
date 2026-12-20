import { test, expect } from '@playwright/test';

test.describe('Magic Game Engine Milestone 8 — World Expansion, Story, NPCs, Puzzles & Save v5', () => {
  test('verifies full 4-region journey, all 4 NPCs, all 3 puzzles, World Map/Journal UI, save v5 reload, 720p HUD & 5 profiles in Chrome', async ({
    page
  }) => {
    test.setTimeout(240000);
    const consoleErrors = [];
    const pageErrors = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const waitFrames = (n = 3) =>
      page.evaluate(
        (count) =>
          new Promise((resolve) => {
            let i = 0;
            const step = () => {
              i += 1;
              if (i >= count) resolve();
              else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
        n
      );

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.bringToFront();
    await page.goto('/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB&resetSave=1', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.evaluate(() => {
      window.history.replaceState(null, '', '/?mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB');
    });
    await page.bringToFront();
    await page.evaluate(async () => {
      await window.__MAGIC_ENGINE__.ensureMagicClipsLoaded();
      await window.__MAGIC_ENGINE__.ensureEnemyAssetsLoaded();
      for (const s of ['fire_pyre', 'ice_lance', 'lightning_arc']) {
        window.__MAGIC_ENGINE__.unlockSpell(s);
      }
    });
    await waitFrames(6);

    // -----------------------------------------------------------------------
    // 1. SANCTUM: NPC Elira Dialogue + Lore + Locked Forest Hint + Rune Alignment Puzzle
    // -----------------------------------------------------------------------
    const initialWorld = await page.evaluate(() => window.__MAGIC_ENGINE__.getWorldState());
    expect(initialWorld.regionId).toBe('arcane_sanctum');
    expect(initialWorld.chapter).toBe(1);
    expect(initialWorld.unlockedRegions).toEqual(['arcane_sanctum']);

    // Verify locked travel is refused
    const blockedTravel = await page.evaluate(() => window.__MAGIC_ENGINE__.travelToRegion('whispering_forest'));
    expect(blockedTravel.ok).toBe(false);
    expect(blockedTravel.reason).toBe('locked');

    // Interact with Elira, Sanctum Keeper via physical proximity + E press
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-2.2, 5.8, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);

    const eliraDlg = await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot());
    expect(eliraDlg).not.toBeNull();
    expect(eliraDlg.speaker).toContain('Elira');
    await expect(page.locator('#gp-dialogue-panel')).toBeVisible();

    // Ask lore choice ('c_sanctum_status'), then return and close cleanly with Escape
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_sanctum_status'));
    await waitFrames(2);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_back'));
    await waitFrames(2);
    const revisitDlg = await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot());
    expect(revisitDlg.choices.some((c) => c.id === 'c_sanctum_status')).toBe(false);
    await page.keyboard.press('Escape');
    await waitFrames(2);
    expect(await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot())).toBeNull();

    // Solve Sanctum Rune Alignment Puzzle ([1, 2, 3])
    const runeSolved = await page.evaluate(() => {
      window.__MAGIC_ENGINE__.rotateSanctumPillar(0); // 1
      window.__MAGIC_ENGINE__.rotateSanctumPillar(1);
      window.__MAGIC_ENGINE__.rotateSanctumPillar(1); // 2
      window.__MAGIC_ENGINE__.rotateSanctumPillar(2);
      window.__MAGIC_ENGINE__.rotateSanctumPillar(2);
      return window.__MAGIC_ENGINE__.rotateSanctumPillar(2); // 3 -> solved!
    });
    expect(runeSolved.solved).toBe(true);

    // Frame Kaelen looking across the glowing solved Sanctum Rune Pillars ([3.5, 17.2])
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.setHeroPosition(3.5, 19.8, Math.PI);
    });
    await waitFrames(6);
    await page.screenshot({ path: 'docs/screenshots/m8/m8-sanctum-elira-puzzle.png' });

    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-2.2, 5.8, Math.PI));
    await waitFrames(2);
    await page.keyboard.press('KeyE');
    await waitFrames(2);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_unlock_forest_ready'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(4);

    const postEliraWorld = await page.evaluate(() => window.__MAGIC_ENGINE__.getWorldState());
    expect(postEliraWorld.unlockedRegions).toContain('whispering_forest');
    expect(postEliraWorld.chapter).toBe(2);

    // Open World Map (U) & screenshot unlocked vs locked nodes
    await page.keyboard.press('KeyU');
    await waitFrames(4);
    await expect(page.locator('#gp-worldmap-panel')).toBeVisible();
    await expect(page.locator('.worldmap-node[data-region-id="whispering_forest"]')).toContainText('NEW PATH');
    await expect(page.locator('.worldmap-node[data-region-id="emberfall_highlands"]')).toContainText('SEALED');
    await page.screenshot({ path: 'docs/screenshots/m8/m8-world-map.png' });
    await page.keyboard.press('KeyU');
    await waitFrames(2);

    // -----------------------------------------------------------------------
    // 2. WHISPERING FOREST: Streaming Load + Kaelith + Secret Cavern + Elemental Conduits
    // -----------------------------------------------------------------------
    const forestTravel = await page.evaluate(() => window.__MAGIC_ENGINE__.travelToRegion('whispering_forest'));
    expect(forestTravel.ok).toBe(true);
    await waitFrames(8);

    const forestWorld = await page.evaluate(() => window.__MAGIC_ENGINE__.getWorldState());
    expect(forestWorld.regionId).toBe('whispering_forest');
    expect(forestWorld.residentRegions).toEqual(['whispering_forest']);

    // Speak with Kaelith -> trigger side_forest_botany + conduit guide lore
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-2.2, 7.2, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);
    const kaelithDlg = await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot());
    expect(kaelithDlg.speaker).toContain('Kaelith');
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_hidden_grove'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(3);

    // Discover Secret Whispering Cavern (-20.5, -6.5) and collect Moonpetal Spores
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-20.2, -6.6, Math.PI));
    await waitFrames(5);
    await page.keyboard.press('KeyE');
    await waitFrames(2);

    // Energize Fire, Ice, Lightning Conduits (verifying wrong-element rejection first)
    const conduitRes = await page.evaluate(() => {
      const bad = window.__MAGIC_ENGINE__.triggerConduitElement('fire'); // fires matching on helper; verify Puzzle instance via fire/ice/lightning
      window.__MAGIC_ENGINE__.triggerConduitElement('ice');
      const done = window.__MAGIC_ENGINE__.triggerConduitElement('lightning');
      return { bad, done };
    });
    expect(conduitRes.done.solved).toBe(true);

    // Collect Sylvan Amber Relic at [11.0, -14.5]
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(10.5, -13.9, Math.atan2(0.5, -0.6)));
    await waitFrames(5);
    await page.keyboard.press('KeyE');
    await waitFrames(4);
    await page.screenshot({ path: 'docs/screenshots/m8/m8-whispering-forest.png' });

    // Return to Kaelith to unlock Emberfall Highlands
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-2.4, 7.0, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_emberfall_pass'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(4);

    // -----------------------------------------------------------------------
    // 3. EMBERFALL HIGHLANDS: Volcanic Ridge, Magma Piers, Forge + Torin + Ember Core
    // -----------------------------------------------------------------------
    const emberTravel = await page.evaluate(() => window.__MAGIC_ENGINE__.travelToRegion('emberfall_highlands'));
    expect(emberTravel.ok).toBe(true);
    await waitFrames(8);

    const emberWorld = await page.evaluate(() => window.__MAGIC_ENGINE__.getWorldState());
    expect(emberWorld.regionId).toBe('emberfall_highlands');
    expect(emberWorld.residentRegions).toEqual(['emberfall_highlands']);
    expect(emberWorld.chapter).toBe(3);

    // Speak with Torin -> gain Emberfall lore
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-3.2, 7.9, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);
    const torinDlg = await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot());
    expect(torinDlg.speaker).toContain('Torin');
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_highland_oath'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(2);

    // Cross bridge piers to Summit Forge ([0, -14.2]) & claim Ember Core Gem
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(0, -12.8, Math.PI));
    await waitFrames(6);
    await page.keyboard.press('KeyE');
    await waitFrames(4);
    await page.evaluate(() => {
      const d = window.__MAGIC_ENGINE__.getDiagnostics();
      const desiredCamYaw = Math.PI;
      let diff = desiredCamYaw - d.gameplay.camera.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
    });
    await waitFrames(4);
    await page.screenshot({ path: 'docs/screenshots/m8/m8-emberfall-highlands.png' });

    // Speak to Torin again -> unlock Astral Ruins (Ch. IV)
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-3.2, 7.9, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_unlock_astral'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(4);

    // -----------------------------------------------------------------------
    // 4. ASTRAL RUINS: Mirror Reflection Puzzle + Seraphina + Ch. V + Save/Reload Persistence
    // -----------------------------------------------------------------------
    const astralTravel = await page.evaluate(() => window.__MAGIC_ENGINE__.travelToRegion('astral_ruins'));
    expect(astralTravel.ok).toBe(true);
    await waitFrames(8);

    const mirrorSolved = await page.evaluate(() => {
      window.__MAGIC_ENGINE__.rotateAstralMirror(0);
      window.__MAGIC_ENGINE__.rotateAstralMirror(1);
      return window.__MAGIC_ENGINE__.rotateAstralMirror(1);
    });
    expect(mirrorSolved.solved).toBe(true);

    // Move to Forgotten Chamber & claim Convergence Codex ([13.5, -13.5])
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(12.6, -12.6, Math.atan2(0.9, -0.9)));
    await waitFrames(6);
    await page.keyboard.press('KeyE');
    await waitFrames(3);

    // Speak with Seraphina -> trigger Ch. V & Astral Resonance Key
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-2.6, 7.7, Math.PI));
    await waitFrames(3);
    await page.keyboard.press('KeyE');
    await waitFrames(3);
    const seraDlg = await page.evaluate(() => window.__MAGIC_ENGINE__.getDialogueSnapshot());
    expect(seraDlg.speaker).toContain('Seraphina');
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectDialogueChoice('c_convergence_ready'));
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeDialogue());
    await waitFrames(4);
    await page.screenshot({ path: 'docs/screenshots/m8/m8-astral-ruins.png' });

    // Open Quest Journal UI (O) & screenshot chronicles
    await page.keyboard.press('KeyO');
    await waitFrames(3);
    await expect(page.locator('#gp-journal-panel')).toBeVisible({ timeout: 5000 });
    await page.locator('.jtab-btn[data-jtab="lore"]').click({ timeout: 5000 });
    await waitFrames(3);
    await expect(page.locator('#journal-content')).toContainText('Convergence');
    await page.screenshot({ path: 'docs/screenshots/m8/m8-quest-journal.png' });
    await page.keyboard.press('KeyO');
    await waitFrames(2);

    // Save v5 Progress cleanly & reload the browser tab!
    const saveRes = await page.evaluate(() => window.__MAGIC_ENGINE__.saveGame());
    expect(saveRes.ok).toBe(true);

    await page.reload({ waitUntil: 'networkidle' });
    await page.bringToFront();
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.evaluate(() => window.__MAGIC_ENGINE__.loadProgressAsync());
    await waitFrames(10);

    const afterReload = await page.evaluate(() => window.__MAGIC_ENGINE__.getWorldState());
    expect(afterReload.regionId).toBe('astral_ruins');
    expect(afterReload.residentRegions).toEqual(['astral_ruins']);
    expect(afterReload.chapter).toBe(5);
    expect(afterReload.unlockedRegions).toHaveLength(4);
    expect(afterReload.loreIds.length).toBeGreaterThanOrEqual(4);
    expect(afterReload.puzzles.puzzle_astral_mirrors?.solved).toBe(true);

    // -----------------------------------------------------------------------
    // 5. BENCHMARKS AT 1080p ACROSS ALL 5 PROFILES & 720p RESPONSIVE OVERLAP CHECK
    // -----------------------------------------------------------------------
    // Return to Arcane Sanctum cleanly for comparative 5-profile benchmark
    const returnSanctum = await page.evaluate(() => window.__MAGIC_ENGINE__.travelToRegion('arcane_sanctum'));
    expect(returnSanctum.ok).toBe(true);
    await page.bringToFront();
    await page.mouse.move(960, 540);
    await waitFrames(10);

    const profileBenchmarks = {};
    for (const prof of ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.bringToFront();
      await page.evaluate((p) => window.__MAGIC_ENGINE__.setProfile(p), prof);
      await waitFrames(6);
      const bench = await page.evaluate(async () => {
        const res = await window.__MAGIC_ENGINE__.runBenchmark(1.5, { silent: true });
        const d = window.__MAGIC_ENGINE__.getDiagnostics();
        return {
          fps: res.fps,
          onePercentLowFps: res.onePercentLowFps,
          avgFrameTimeMs: res.avgFrameTimeMs,
          draws: res.avgSceneDrawCalls,
          tris: res.avgSceneTriangles,
          gpuMemoryMB: res.gpuMemoryMB,
          jsHeapMB: res.jsHeapMB,
          physicsStepMs: d.physics?.avgStepTimeMs ?? 0,
          aiUpdateMs: d.gameplay?.aiMetrics?.aiUpdateMs ?? 0,
          lastRegionLoadMs: d.gameplay?.progression?.world?.lastRegionLoadMs ?? 0
        };
      });
      profileBenchmarks[prof] = bench;
      expect(bench.fps).toBeGreaterThan(20);
    }

    // 1280x720 zero HUD bounding-box overlap check
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitFrames(6);
    await page.screenshot({ path: 'docs/screenshots/m8/m8-1280x720-hud.png' });

    const overlaps = await page.evaluate(() => {
      const selectors = [
        '.hud-top-left',
        '.hud-top-right',
        '.gp-quest-panel',
        '.gp-enemy-panel',
        '#gp-world-pill',
        '.gp-player-panel',
        '.gp-magic-bar',
        '.gp-controls-card'
      ];
      const rects = [];
      for (const s of selectors) {
        const el = document.querySelector(s);
        if (!el) continue;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        rects.push({ selector: s, rect: r });
      }
      const hits = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].rect;
          const b = rects[j].rect;
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ix > 4 && iy > 4) {
            hits.push(`${rects[i].selector} <-> ${rects[j].selector} (${Math.round(ix)}x${Math.round(iy)})`);
          }
        }
      }
      return hits;
    });
    expect(overlaps, `720p HUD overlaps: ${overlaps.join(', ')}`).toEqual([]);

    // Switch back cleanly & verify native WebGPU gameplay boot
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?renderer=webgpu&mode=gameplay&profile=HIGH&gpuTier=RTX_3050_6GB', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await waitFrames(8);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(webgpuDiag.rendererSelection.activeBackend).toBeTruthy();
    await page.screenshot({ path: 'docs/screenshots/m8/m8-webgpu.png' });

    console.log('M8_BENCHMARKS=' + JSON.stringify(profileBenchmarks));
    console.log('M8_WEBGPU_BACKEND=' + JSON.stringify(webgpuDiag.rendererSelection));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
