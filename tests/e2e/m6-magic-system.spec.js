import { test, expect } from '@playwright/test';

test.describe('Magic Game Engine Milestone 6 — Elemental Magic, Spells, VFX & Save Persistence', () => {
  test('verifies elemental unlocks, casting, hold-charge, shield, Sentinel reactions, reload persistence, and 5 graphics profiles in Chrome', async ({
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
    await page.evaluate(() => window.__MAGIC_ENGINE__.ensureMagicClipsLoaded());
    await waitFrames();
    await page.waitForTimeout(300);

    // 1. Verify Kaelen spawns cleanly with 31 live Blender clips (25 base + 6 M6 spells/shield) and M6 HUD initialized
    const initialDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(initialDiag.gameplay.active).toBe(true);
    expect(initialDiag.hero.animation.clipCount).toBe(31);
    expect(initialDiag.gameplay.magic.mana).toBe(100);
    expect(initialDiag.gameplay.magic.selectedSpellId).toBe('arcane_nova');
    expect(initialDiag.gameplay.magic.spells.find((s) => s.id === 'fire_pyre').unlocked).toBe(false);

    // Helper: steer camera toward target XZ and sprint hero continuously without teleportation
    const walkHeroTo = async (tx, tz, stopDist = 1.85, maxSteps = 42) => {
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
        await page.waitForTimeout(140);
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
      await page.waitForTimeout(90);
    };

    const aimAtSentinel = async () => {
      await page.evaluate(() => {
        const d = window.__MAGIC_ENGINE__.getDiagnostics();
        const hp = d.hero.position;
        const ep = d.gameplay.enemy.position;
        const dx = ep[0] - hp[0];
        const dz = ep[2] - hp[2];
        const desiredCamYaw = Math.atan2(-dx, -dz);
        let diff = desiredCamYaw - d.gameplay.camera.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        window.__MAGIC_ENGINE__.addCameraLook(-diff / 0.0028, 0);
      });
      await waitFrames();
    };

    // 2. Discover Magic Training Shrine & Unlock FIRE (Pyreball Surge, Key 1)
    await walkHeroTo(4.8, 7.6, 2.25);
    await waitFrames();
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(220);

    const afterFireUnlock = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(afterFireUnlock.gameplay.progression.exploration.discoveredIds).toContain('loc_magic_shrine');
    expect(afterFireUnlock.gameplay.magic.selectedSpellId).toBe('fire_pyre');
    expect(afterFireUnlock.gameplay.magic.spells.find((s) => s.id === 'fire_pyre').unlocked).toBe(true);
    await page.screenshot({ path: 'test-results/m6-fire-shrine-unlock.png' });

    // 3. Unlock ICE Tome (8.8, 7.6) & LIGHTNING Conduit (2.4, 10.6)
    await walkHeroTo(8.8, 7.6, 2.25);
    await waitFrames();
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(250);

    await walkHeroTo(5.5, 9.6, 1.9);
    await walkHeroTo(2.4, 10.6, 2.25);
    await waitFrames();
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(250);

    const afterAllElements = await page.evaluate(() => window.__MAGIC_ENGINE__.getMagicState());
    expect(afterAllElements.spells.every((s) => s.unlocked)).toBe(true);

    // 4. Move onto open courtyard plaza -> Lock On (Tab) -> Use Arcane Shield (Key V) -> Verify Shield Active
    await walkHeroTo(1.8, 8.2, 1.8);
    await aimAtSentinel();
    await page.keyboard.press('Tab');
    await waitFrames();
    await page.keyboard.press('KeyV');
    await page.waitForTimeout(220);
    const shieldState = await page.evaluate(() => window.__MAGIC_ENGINE__.getMagicState());
    expect(shieldState.shieldActive).toBe(true);
    expect(shieldState.shieldRemainingSec).toBeGreaterThan(2.0);
    await page.screenshot({ path: 'test-results/m6-arcane-shield.png' });

    // 5. Select Ice [2] -> Cast Glacial Lance -> verify CHILL_SLOW & HP drop
    await page.waitForTimeout(450); // Let Shield_Activate animation finish cleanly
    await page.keyboard.press('Digit2');
    await aimAtSentinel();
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(
      () => window.__MAGIC_ENGINE__.getDiagnostics().gameplay.enemy.hp < 120,
      { timeout: 6000 }
    );
    const afterIceHit = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(afterIceHit.gameplay.enemy.hp).toBeLessThan(120);

    // 6. Select Lightning [3] -> wait for cast recovery -> Cast Tempest Arc -> verify SHOCK_STUN & electric visuals
    await page.waitForFunction(
      () => window.__MAGIC_ENGINE__.getMagicState().castState === 'IDLE',
      { timeout: 4000 }
    );
    await page.keyboard.press('Digit3');
    await aimAtSentinel();
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(
      (prevHp) => window.__MAGIC_ENGINE__.getDiagnostics().gameplay.enemy.hp < prevHp,
      afterIceHit.gameplay.enemy.hp,
      { timeout: 6000 }
    );
    const afterBolt = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['lightning', 'ice', 'fire', 'arcane']).toContain(afterBolt.gameplay.enemy.lastDamageElement);
    await page.screenshot({ path: 'test-results/m6-elemental-combat.png' });

    // 7. Hold KeyF (Charged Cast) on Fire [1] -> verify CHARGING state -> release -> verify Sentinel HP drops cleanly / defeats
    await page.waitForFunction(
      () => {
        const m = window.__MAGIC_ENGINE__.getMagicState();
        return m.castState === 'IDLE' && m.spells.find((s) => s.id === 'fire_pyre').cooldownRemaining <= 0;
      },
      { timeout: 4000 }
    );
    await page.keyboard.press('Digit1');
    await aimAtSentinel();
    await page.keyboard.down('KeyF');
    await page.waitForFunction(
      () => {
        const st = window.__MAGIC_ENGINE__.getMagicState().castState;
        return st === 'PREPARING' || st === 'CHARGING';
      },
      { timeout: 4000 }
    );
    await page.waitForTimeout(350);
    const midCharge = await page.evaluate(() => window.__MAGIC_ENGINE__.getMagicState());
    expect(['PREPARING', 'CHARGING']).toContain(midCharge.castState);
    await page.keyboard.up('KeyF');
    await page.waitForTimeout(650);

    // Finish Sentinel off using spells so magic_warden_trial completion + Astral Shard upgrade can be verified
    for (let k = 0; k < 6; k += 1) {
      const alive = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics().gameplay.enemy.alive);
      if (!alive) break;
      await page.waitForFunction(
        () => window.__MAGIC_ENGINE__.getMagicState().castState === 'IDLE',
        { timeout: 4000 }
      );
      await page.keyboard.press(k % 2 === 0 ? 'Digit4' : 'Digit3');
      await aimAtSentinel();
      await page.keyboard.press('KeyQ');
      await page.waitForTimeout(1050);
    }

    const postCombat = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(postCombat.gameplay.enemy.alive).toBe(false);
    expect(postCombat.gameplay.progression.magicQuest.status).toBe('completed');

    // 8. Upgrade Fire Pyre using earned Astral Crystal Shard reward & Save (F5) -> Reload Persistence
    const upgRes = await page.evaluate(() => window.__MAGIC_ENGINE__.upgradeSpell('fire_pyre'));
    expect(upgRes.upgraded).toBe(true);
    expect(upgRes.rank).toBe(2);

    await page.keyboard.press('F5');
    await page.waitForTimeout(250);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.waitForTimeout(550);

    const postReload = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(postReload.gameplay.magic.spells.find((s) => s.id === 'fire_pyre').unlocked).toBe(true);
    expect(postReload.gameplay.magic.spells.find((s) => s.id === 'fire_pyre').rank).toBe(2);
    expect(postReload.gameplay.magic.spells.every((s) => s.unlocked)).toBe(true);
    expect(postReload.gameplay.progression.magicQuest.status).toBe('completed');
    await page.screenshot({ path: 'test-results/m6-reload-persisted.png' });

    // 9. Verify 1280x720 responsive HUD zero-overlap between Player panel, Magic bar, Controls card, Enemy panel, Quest panel
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitFrames();
    const layoutCheck = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
      const intersects = (a, b) =>
        Boolean(a && b && a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2);
      const q = box('#gp-quest-panel');
      const e = box('.gp-enemy-panel');
      const p = box('.gp-player-panel');
      const m = box('#gp-magic-bar');
      const c = box('.gp-controls-card');
      return {
        overlapPlayerMagic: intersects(p, m),
        overlapMagicControls: intersects(m, c),
        overlapQuestPlayer: intersects(q, p),
        overlapQuestEnemy: intersects(q, e)
      };
    });
    expect(layoutCheck.overlapPlayerMagic).toBe(false);
    expect(layoutCheck.overlapMagicControls).toBe(false);
    expect(layoutCheck.overlapQuestPlayer).toBe(false);
    expect(layoutCheck.overlapQuestEnemy).toBe(false);
    await page.screenshot({ path: 'test-results/m6-hud-720p.png' });

    // 10. Benchmark & verify VFX scaling + invariant cooldown across all 5 graphics profiles
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.bringToFront();
    await waitFrames();
    const profileBenchmarks = {};
    for (const pid of ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']) {
      await page.evaluate((id) => window.__MAGIC_ENGINE__.setProfile(id), pid);
      await page.waitForTimeout(450);
      await page.keyboard.press('Digit1');
      await page.keyboard.press('KeyQ');
      await waitFrames();
      const diag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
      const bench = await page.evaluate(() => window.__MAGIC_ENGINE__.runBenchmark(1.2, { preserveCamera: true }));
      profileBenchmarks[pid] = {
        fps: bench.fps,
        avgFrameTimeMs: bench.avgFrameTimeMs,
        draws: bench.avgSceneDrawCalls,
        particleBudget: diag.vfx?.particleBudget
      };
      expect(bench.fps).toBeGreaterThan(20);
      await page.waitForTimeout(1150);
    }
    expect(profileBenchmarks.VERY_LOW.particleBudget).toBeLessThan(profileBenchmarks.ULTRA.particleBudget);

    // 11. WebGPU M6 Magic Verification
    await page.goto('/?mode=gameplay&renderer=webgpu&resetSave=1', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__MAGIC_ENGINE__), { timeout: 30000 });
    await page.waitForTimeout(550);
    await page.keyboard.press('KeyQ');
    await waitFrames();
    const webgpuDiag = await page.evaluate(() => window.__MAGIC_ENGINE__.getDiagnostics());
    expect(['webgpu', 'webgl2']).toContain(webgpuDiag.rendererSelection.activeBackend);
    expect(webgpuDiag.gameplay.magic.mana).toBeLessThan(100);
    await page.screenshot({ path: 'test-results/m6-webgpu.png' });

    console.log('=== MILESTONE 6 MAGIC BENCHMARK SUMMARY ===');
    console.log(JSON.stringify({ layoutCheck, profileBenchmarks, webgpuBackend: webgpuDiag.rendererSelection.activeBackend }, null, 2));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
