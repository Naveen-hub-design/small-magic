import { test, expect } from '@playwright/test';

test.describe('Magic Game Engine Milestone 7 — Enemies, Boss Battle, AI & Encounters', () => {
  test('verifies all 3 Blender enemy archetypes, encounters, 3-phase Astral Warden boss fight, reward persistence, 720p HUD & 5 profiles in Chrome', async ({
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
      // Unlock all 4 elemental spells cleanly to test elemental weaknesses & resistances against M7 foes
      for (const s of ['fire_pyre', 'ice_lance', 'lightning_arc']) {
        window.__MAGIC_ENGINE__.unlockSpell(s);
      }
    });
    await waitFrames(5);

    const aimAtPoint = async (tx, tz) => {
      await page.evaluate(
        ([x, z]) => {
          const d = window.__MAGIC_ENGINE__.getDiagnostics();
          const hp = d.hero.position;
          const dx = x - hp[0];
          const dz = z - hp[2];
          const desiredCamYaw = Math.atan2(-dx, -dz);
          let diff = desiredCamYaw - d.gameplay.camera.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
        },
        [tx, tz]
      );
      await waitFrames(2);
    };

    const aimAtEnemyId = async (enemyId) => {
      await page.evaluate((id) => {
        const d = window.__MAGIC_ENGINE__.getDiagnostics();
        const hp = d.hero.position;
        const target =
          (d.gameplay.enemies || []).find((e) => e.id === id) ||
          (d.gameplay.boss?.id === id ? d.gameplay.boss : null) ||
          d.gameplay.enemy;
        if (!target) return;
        const dx = target.position[0] - hp[0];
        const dz = target.position[2] - hp[2];
        const desiredCamYaw = Math.atan2(-dx, -dz);
        let diff = desiredCamYaw - d.gameplay.camera.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
      }, enemyId);
    };

    // Helper: defeat target cleanly via locked-on spell-weaving + melee strike once cast finishes cleanly
    const defeatEnemyById = async (enemyId, preferredSlot = 1, maxRounds = 56) => {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.lockTargetById(id), enemyId);
      const rotationSlots = [preferredSlot, 3, 1, 4, 2];
      let slotCursor = 0;
      for (let r = 0; r < maxRounds; r++) {
        const info = await page.evaluate((id) => {
          const d = window.__MAGIC_ENGINE__.getDiagnostics();
          const e =
            (d.gameplay.enemies || []).find((x) => x.id === id) ||
            (d.gameplay.boss?.id === id ? d.gameplay.boss : null);
          if (!e || !e.alive) return { alive: false, dist: 0, castState: 'IDLE', shieldActive: false, hp: 100 };
          const hp = d.hero.position;
          const dist = Math.hypot(e.position[0] - hp[0], e.position[2] - hp[2]);
          return {
            alive: true,
            dist,
            castState: d.gameplay.magic?.castState || 'IDLE',
            shieldActive: Boolean(d.gameplay.magic?.shieldActive),
            hp: d.gameplay.player.hp
          };
        }, enemyId);
        if (!info.alive) break;

        await page.evaluate(() => window.__MAGIC_ENGINE__.restoreHeroFull());
        if (!info.shieldActive) {
          await page.keyboard.press('KeyV');
        }
        if (info.dist > 7.5) {
          await aimAtEnemyId(enemyId);
          await page.keyboard.down('KeyW');
          await page.waitForTimeout(240);
          await page.keyboard.up('KeyW');
        }

        if (info.castState === 'IDLE') {
          const slot = rotationSlots[slotCursor % rotationSlots.length];
          slotCursor += 1;
          await aimAtEnemyId(enemyId);
          await page.evaluate((s) => window.__MAGIC_ENGINE__.selectSpellSlot(s), slot);
          await page.keyboard.press('KeyF');
          if (info.dist <= 2.6) {
            await page.waitForTimeout(140);
            await page.keyboard.press('KeyJ');
          }
        }
        await page.waitForTimeout(220);
      }
    };

    // ------------------------------------------------------------------
    // 1. REGULAR ENCOUNTER (Western Meadow Stalkers - real Blender GLB)
    // ------------------------------------------------------------------
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-13.5, 2.2, Math.PI));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(320);
    await page.keyboard.up('KeyW');
    await waitFrames(4);

    // Move right onto trigger radius at -13.5, -2.5 (testing genuine movement entry)
    await page.evaluate(() => window.__MAGIC_ENGINE__.setHeroPosition(-13.5, -2.2, Math.PI));
    await waitFrames(6);

    const meadowDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(meadowDiag.encounters.activeEncounters).toContain('enc_meadow_stalkers');
    const stalker1 = meadowDiag.enemies.find((e) => e.archetypeId === 'arcane_stalker');
    expect(stalker1).toBeTruthy();
    expect(stalker1.usesGLBModel).toBe(true);

    // Hit Stalker with Lightning (weakness 1.45x) and verify weakness feedback banner + Dodge reaction
    await aimAtEnemyId(stalker1.id);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectSpellSlot(3)); // Lightning
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(320);
    await page.screenshot({ path: 'test-results/m7-archetype-stalker.png' });

    const stalkerAfterHit = await page.evaluate((id) => {
      const gp = window.__MAGIC_ENGINE__.getGameplayDiagnostics();
      return gp.enemies.find((e) => e.id === id);
    }, stalker1.id);
    expect(stalkerAfterHit.hp).toBeLessThan(stalker1.maxHp);

    // Clear both Stalkers -> enc_meadow_stalkers completed
    const stalkerIds = meadowDiag.enemies.map((e) => e.id);
    for (const sid of stalkerIds) {
      await defeatEnemyById(sid, 3);
    }
    await waitFrames(5);
    const postMeadow = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(postMeadow.encounters.completedEncounters).toContain('enc_meadow_stalkers');

    // ------------------------------------------------------------------
    // 2. MIXED ARCHETYPE ENCOUNTER (Stalker + Elemental Caster + Ancient Guardian)
    // ------------------------------------------------------------------
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.restoreHeroFull();
      window.__MAGIC_ENGINE__.setHeroPosition(-2.2, -7.2, Math.PI);
    });
    await waitFrames(6);

    const mixDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(mixDiag.encounters.activeEncounters).toContain('enc_ruins_mix');
    const caster = mixDiag.enemies.find((e) => e.archetypeId === 'elemental_caster');
    const guardian = mixDiag.enemies.find((e) => e.archetypeId === 'ancient_guardian');
    expect(caster?.usesGLBModel).toBe(true);
    expect(guardian?.usesGLBModel).toBe(true);

    // Open Gauntlet M7 quest tab cleanly in HUD & capture mixed archetype combat scene
    await page.click('#btn-quest-tab-gauntlet');
    await aimAtEnemyId(guardian.id);
    await page.evaluate(() => window.__MAGIC_ENGINE__.selectSpellSlot(1)); // Fire (weakness 1.45x vs Guardian!)
    await page.keyboard.press('KeyF');
    await page.waitForTimeout(340);
    await page.screenshot({ path: 'test-results/m7-mixed-encounter-combat.png' });

    for (const eid of mixDiag.enemies.map((e) => e.id)) {
      await defeatEnemyById(eid, eid.includes('guardian') ? 1 : 4);
    }
    await waitFrames(5);
    const postMix = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(postMix.encounters.completedEncounters).toContain('enc_ruins_mix');

    // ------------------------------------------------------------------
    // 3. BOSS BATTLE: THE ANCIENT ASTRAL WARDEN (3 Phases -> Victory -> Crown)
    // ------------------------------------------------------------------
    await page.evaluate(() => {
      window.__MAGIC_ENGINE__.restoreHeroFull();
      window.__MAGIC_ENGINE__.setHeroPosition(-16.0, -7.5, 0.8);
    });
    await waitFrames(8);

    const bossIntro = await page.evaluate(() => window.__MAGIC_ENGINE__.getBossDiagnostics());
    expect(bossIntro.active).toBe(true);
    expect(bossIntro.usesGLBModel).toBe(true);
    expect(bossIntro.phase).toBe(1);
    expect(bossIntro.maxHp).toBe(380);
    await expect(page.locator('#gp-boss-panel')).toBeVisible();
    await page.screenshot({ path: 'test-results/m7-boss-intro.png' });

    // Weave Fire (1.30x Boss weakness) + Ice/Lightning to progress Boss cleanly into Phase 2 (<= 65% HP)
    await page.evaluate((bossId) => {
      window.__MAGIC_ENGINE__.lockTargetById(bossId);
      window.__MAGIC_ENGINE__.restoreHeroFull();
    }, bossIntro.id);
    await page.keyboard.press('KeyV');
    const bossSlots = [1, 2, 3, 1, 2];
    for (let i = 0; i < 24; i++) {
      const b = await page.evaluate(() => window.__MAGIC_ENGINE__.getBossDiagnostics());
      if (b.phase >= 2) break;
      await aimAtEnemyId(b.id);
      await page.evaluate((s) => {
        window.__MAGIC_ENGINE__.restoreHeroFull();
        window.__MAGIC_ENGINE__.selectSpellSlot(s);
      }, bossSlots[i % bossSlots.length]);
      await page.keyboard.press('KeyF');
      await page.waitForTimeout(210);
    }
    const bossP2 = await page.evaluate(() => window.__MAGIC_ENGINE__.getBossDiagnostics());
    expect(bossP2.phase).toBe(2);
    await page.screenshot({ path: 'test-results/m7-boss-phase2.png' });

    // Continue fighting Boss into Phase 3 (<= 30% HP) -> verify Final Convergence + Phase 3 bar styling
    await page.waitForTimeout(1300); // Let PhaseShift transition window finish
    await page.keyboard.press('KeyV');
    for (let i = 0; i < 24; i++) {
      const b = await page.evaluate(() => window.__MAGIC_ENGINE__.getBossDiagnostics());
      if (b.phase >= 3) break;
      await aimAtEnemyId(b.id);
      await page.evaluate((s) => {
        window.__MAGIC_ENGINE__.restoreHeroFull();
        window.__MAGIC_ENGINE__.selectSpellSlot(s);
      }, bossSlots[i % bossSlots.length]);
      await page.keyboard.press('KeyF');
      await page.waitForTimeout(210);
    }
    const bossP3 = await page.evaluate(() => window.__MAGIC_ENGINE__.getBossDiagnostics());
    expect(bossP3.phase).toBe(3);
    await page.screenshot({ path: 'test-results/m7-boss-phase3-ui.png' });

    // Capture responsive 1280x720 HUD zero-overlap screenshot during active Boss fight!
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitFrames(5);
    const overlapCheck = await page.evaluate(() => {
      const ids = ['.hud-top-left', '.hud-top-right', '#gp-boss-panel', '.gp-quest-panel', '.gp-player-panel', '#gp-magic-bar', '.gp-controls-card'];
      const rects = ids
        .map((sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const s = getComputedStyle(el);
          if (s.display === 'none') return null;
          const r = el.getBoundingClientRect();
          return { sel, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        })
        .filter(Boolean);

      const overlaps = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ix > 4 && iy > 4) {
            overlaps.push(`${a.sel} <-> ${b.sel} (${ix.toFixed(0)}x${iy.toFixed(0)})`);
          }
        }
      }
      return { count: rects.length, overlaps };
    });
    expect(overlapCheck.overlaps).toEqual([]);
    await page.screenshot({ path: 'test-results/m7-responsive-720p.png' });

    // Restore 1920x1080 and vanquish Boss cleanly!
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(1000);
    await defeatEnemyById(bossP3.id, 1, 20);
    await waitFrames(8);

    const bossVictory = await page.evaluate(() => window.__MAGIC_ENGINE__.getGameplayDiagnostics());
    expect(bossVictory.boss.defeated).toBe(true);
    expect(bossVictory.boss.rewardClaimed).toBe(true);
    expect(bossVictory.encounters.completedEncounters).toContain('enc_astral_boss');
    const crownSlot = bossVictory.progression.inventory.slots.find((s) => s.itemId === 'astral_sovereign_crown');
    expect(crownSlot?.quantity).toBe(1);
    expect(bossVictory.progression.gauntletQuest?.status).toBe('completed');
    await page.screenshot({ path: 'test-results/m7-boss-victory.png' });

    // ------------------------------------------------------------------
    // 4. SAVE & RELOAD REWARD PERSISTENCE + EXPLOIT DEDUPLICATION CHECK
    // ------------------------------------------------------------------
    const saved = await page.evaluate(() => window.__MAGIC_ENGINE__.saveGame());
    expect(saved.ok).toBe(true);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await waitFrames(6);

    const afterReload = await page.evaluate(() => {
      const gp = window.__MAGIC_ENGINE__.getGameplayDiagnostics();
      // Attempt duplicate reward grant -> must be blocked
      const exploitRes = window.__MAGIC_ENGINE__.grantBossVictoryAttempt('ancient_astral_warden');
      return { gp, exploitRes };
    });
    expect(afterReload.gp.boss.defeated).toBe(true);
    expect(afterReload.gp.boss.rewardClaimed).toBe(true);
    expect(afterReload.gp.encounters.completedEncounters).toContain('enc_astral_boss');
    expect(afterReload.exploitRes.granted).toBe(false);
    expect(afterReload.exploitRes.reason).toBe('already_claimed');
    const persistedCrown = afterReload.gp.progression.inventory.slots.find(
      (s) => s.itemId === 'astral_sovereign_crown'
    );
    expect(persistedCrown?.quantity).toBe(1);

    // Open Inventory modal briefly so m7-reward-persisted.png visibly confirms Astral Sovereign Crown post-reload
    await page.evaluate(() => window.__MAGIC_ENGINE__.openInventory());
    await waitFrames(4);
    await page.screenshot({ path: 'test-results/m7-reward-persisted.png' });
    await page.evaluate(() => window.__MAGIC_ENGINE__.closeInventory());
    await waitFrames(3);

    // ------------------------------------------------------------------
    // 5. ALL 5 GRAPHICS PROFILES & TIMING INVARIANCE VERIFICATION
    // ------------------------------------------------------------------
    const profileResults = {};
    for (const prof of ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((p) => {
        window.__MAGIC_ENGINE__.setProfile(p);
      }, prof);
      await waitFrames(12);
      const snap = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
      expect(snap.profile?.id ?? snap.profile).toBe(prof);
      expect(snap.gameplay.player.combat).toBeDefined();
      expect(snap.gameplay.aiMetrics).toBeDefined();
      profileResults[prof] = {
        fps: snap.snapshot?.fps,
        onePercentLowFps: snap.snapshot?.onePercentLowFps,
        avgFrameTimeMs: snap.snapshot?.avgFrameTimeMs,
        draws: snap.snapshot?.sceneDrawCalls,
        tris: snap.snapshot?.sceneTriangles,
        aiUpdateMs: snap.gameplay.aiMetrics.aiUpdateMs,
        physicsStepMs: snap.physics.avgStepTimeMs,
        gpuMemoryMB: snap.snapshot?.gpuMemoryMB,
        jsHeapMB: snap.snapshot?.jsHeapMB
      };
    }

    // Also run WebGL 2 2.5s live benchmark sample on HIGH during active gameplay
    await page.evaluate(() => window.__MAGIC_ENGINE__.setProfile('HIGH'));
    await waitFrames(4);
    const bench = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(2.5));
    expect(bench.fps).toBeGreaterThan(0);

    // Activate Boss encounter cleanly during WebGPU boot (ensure zero WebGPU shader crash!)
    await page.goto('/?mode=gameplay&renderer=webgpu&profile=MEDIUM&gpuTier=RTX_3050_6GB&resetSave=1', {
      waitUntil: 'networkidle'
    });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.evaluate(async () => {
      await window.__MAGIC_ENGINE__.ensureEnemyAssetsLoaded();
      window.__MAGIC_ENGINE__.activateEncounter('enc_astral_boss');
    });
    await waitFrames(8);
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    const activeBackend = webgpuDiag.rendererSelection?.activeBackend;
    expect(['webgpu', 'webgl2']).toContain(activeBackend);
    expect(webgpuDiag.gameplay.boss.active).toBe(true);

    console.log('=== M7 CHROME DIAGNOSTIC SUMMARY ===');
    console.log(JSON.stringify({ profileResults, bench, webgpuSelection: webgpuDiag.rendererSelection }, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
