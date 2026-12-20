import { EngineCore } from '../../engine/EngineCore.js';
import { BenchmarkHUD } from './BenchmarkHUD.js';

/**
 * Browser platform entry wrapper.
 * Handles WebGL 2 capability validation, responsive 1080p scaling,
 * fullscreen toggles, URL query flags, and HUD integration while keeping
 * EngineCore completely independent of browser DOM details.
 */
export class BrowserPlatform {
  constructor(mountElement) {
    this.mountElement = mountElement;
    this.canvas = null;
    this.engine = null;
    this.hud = null;
    this._resizeHandler = null;
    this._keyHandler = null;
  }

  static parseQueryOptions() {
    const params = new URLSearchParams(window.location.search);
    const renderer = params.get('renderer') === 'webgpu' ? 'webgpu' : 'webgl2';
    const profile = params.get('profile') || null;
    const gpuTier = params.get('gpuTier') || null;
    const rawMode = params.get('mode');
    const mode = rawMode === 'showcase' ? 'showcase' : rawMode === 'gameplay' ? 'gameplay' : 'sanctum';
    const preset = params.get('preset') || null;
    const skipPerfProbe = params.get('skipPerfProbe') === '1';
    const skipAutoLoad = params.get('skipAutoLoad') === '1';
    const resetSave = params.get('resetSave') === '1';
    return { renderer, profile, gpuTier, mode, preset, skipPerfProbe, skipAutoLoad, resetSave };
  }

  async start() {
    const query = BrowserPlatform.parseQueryOptions();

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'magic-viewport';
    this.mountElement.appendChild(this.canvas);

    this.hud = new BenchmarkHUD(this.mountElement, {
      onProfileChange: (profileId) => {
        this.engine?.applyGraphicsProfile(profileId, true);
        this.hud.syncState({
          profileId,
          tierId: this.engine?.gpuTier?.id,
          backend: this.engine?.rendererAdapter?.backend
        });
      },
      onTierChange: (tierId) => {
        this.engine?.setGPUTierOverride(tierId);
        this.hud.syncState({
          profileId: this.engine?.profile?.id,
          tierId,
          backend: this.engine?.rendererAdapter?.backend
        });
      },
      onCameraModeChange: (mode) => {
        this.engine?.setCameraMode(mode);
      },
      onSceneModeChange: (mode) => {
        this.engine?.setSceneMode(mode);
        this.hud.setSceneModeActive(mode);
      },
      onAutoQualityToggle: (enabled) => {
        this.engine?.setAutoQualityEnabled(enabled);
      },
      onPhysicsDebugToggle: (enabled) => {
        this.engine?.setPhysicsDebugEnabled(enabled);
      },
      onResumeGame: () => {
        this.hud.setInventoryOpen(false);
        this.hud.setPauseStatus('');
        this.engine?.gameplay?.setPaused(false);
        this.hud.setPaused(false);
      },
      onOpenInventory: () => this.toggleInventory(true),
      onCloseInventory: () => this.toggleInventory(false),
      onOpenMap: () => this.toggleWorldMap(true),
      onToggleMap: () => this.toggleWorldMap(null),
      onCloseMap: () => this.toggleWorldMap(false),
      onMapTravelTo: async (regionId) => {
        this.toggleWorldMap(false);
        await this.engine?.gameplay?.travelToRegion(regionId);
      },
      onOpenJournal: () => this.toggleJournal(true),
      onToggleJournal: () => this.toggleJournal(null),
      onCloseJournal: () => this.toggleJournal(false),
      onTrackQuest: (questId) => {
        if (this.engine?.gameplay?.questManager) {
          this.engine.gameplay.questManager.activeQuestId = questId;
          this.engine.gameplay.onProgressionChange?.();
        }
      },
      onSelectDialogueChoice: (choiceId) => {
        this.engine?.gameplay?.selectDialogueChoice(choiceId);
      },
      onCloseDialogue: () => {
        this.engine?.gameplay?.closeDialogue();
      },
      onUseInventoryItem: (itemId) => {
        const res = this.engine?.gameplay?.useInventoryItem(itemId);
        const snap = this.engine?.gameplay?.inventory.getSnapshot();
        if (snap) this.hud.inventoryUI?.render(snap);
        return res;
      },
      onSaveGame: () => {
        const res = this.engine?.gameplay?.saveProgress('manual');
        this.hud.setPauseStatus(res?.ok ? 'Saved progress cleanly' : `Save failed: ${res?.reason || 'error'}`);
      },
      onLoadGame: () => {
        const res = this.engine?.gameplay?.loadProgress();
        if (res?.ok) {
          this.hud.setInventoryOpen(false);
          this.hud.setPauseStatus('');
          this.engine?.gameplay?.setPaused(false);
          this.hud.setPaused(false);
        } else {
          this.hud.setPauseStatus(res?.corrupted ? 'Corrupt save ignored' : 'No saved progress found');
        }
      },
      onRespawnCheckpoint: () => {
        this.engine?.gameplay?.respawnAtCheckpoint();
        this.hud.setInventoryOpen(false);
        this.hud.setPaused(false);
      },
      onRestartEncounter: () => {
        this.engine?.gameplay?.restartEncounter();
        this.hud.setInventoryOpen(false);
        this.hud.setPaused(false);
      },
      onResetProgression: () => {
        this.engine?.gameplay?.resetAllProgression();
        this.hud.setInventoryOpen(false);
        this.hud.setPauseStatus('');
        this.hud.setPaused(false);
      },
      onShowcasePresetChange: (presetId) => {
        this.engine?.setShowcasePreset(presetId);
      },
      onPlayHeroAnim: (clipName) => {
        this.engine?.playHeroAnimation(clipName);
      },
      onHeroExpressionChange: (exp) => {
        this.engine?.setHeroExpression(exp);
      },
      onHeroAction: (action) => {
        this.engine?.triggerHeroAction(action);
      },
      onAdaptiveToggle: (enabled) => {
        this.engine?.setAdaptiveResolutionEnabled(enabled);
      },
      onTimeOfDayChange: (presetId) => {
        this.engine?.setTimeOfDay(presetId);
      },
      onWeatherChange: (presetId) => {
        this.engine?.setWeather(presetId);
      },
      onBreakProp: () => {
        this.engine?.triggerDestruction();
      },
      onResetProps: () => {
        this.engine?.resetDestructibles();
      },
      onRunBenchmark: async () => {
        if (!this.engine) return;
        const result = await this.engine.runBenchmark(5);
        this.hud.showBenchmarkResult(result);
      },
      onFullscreenToggle: () => this.toggleFullscreen(),
      onSelectSpell: (spellId) => this.engine?.gameplay?.magic?.selectSpell(spellId),
      onUpgradeSpell: (spellId) => {
        const res = this.engine?.gameplay?.upgradeSpell(spellId);
        this.hud.setPauseStatus(res?.upgraded ? `Upgraded to Rank ${res.rank}` : res?.reason || 'Cannot upgrade');
      },
      onToggleAudio: () => {
        this.engine?.audioManager?.unlockFromUserGesture();
        return this.engine?.audioManager?.toggleMuted() ?? false;
      },
      onRendererSwitch: (backend) => {
        const url = new URL(window.location.href);
        url.searchParams.set('renderer', backend);
        window.location.href = url.toString();
      }
    });

    this.engine = new EngineCore({
      canvas: this.canvas,
      rendererPreference: query.renderer,
      initialProfile: query.profile,
      gpuTierOverride: query.gpuTier,
      initialMode: query.mode,
      skipPerfProbe: query.skipPerfProbe,
      skipAutoLoad: query.skipAutoLoad || query.resetSave,
      onTelemetry: (snapshot) => {
        this.hud.updateTelemetry(snapshot, this.engine.capabilities);
      },
      onPauseStateChange: (paused) => {
        if (!paused) {
          if (this.hud.inventoryUI?.open) this.hud.setInventoryOpen(false);
          if (this.hud.worldMapUI?.isOpen) this.hud.setWorldMapOpen(false);
          if (this.hud.questJournalUI?.isOpen) this.hud.setJournalOpen(false);
        }
        this.hud.setPauseStatus('');
        this.hud.setPaused(paused);
      },
      onInventoryToggleRequest: () => {
        this.toggleInventory();
      },
      onMapToggleRequest: () => {
        this.toggleWorldMap();
      },
      onJournalToggleRequest: () => {
        this.toggleJournal();
      },
      onDialogueChange: (snap) => {
        this.hud.setDialogueSnapshot(snap);
      },
      onWorldChange: () => {
        const snap = this.engine?.gameplay?.getProgressionDiagnostics();
        if (snap) this.hud._updateProgressionHUD(snap);
      },
      onProgressionChange: () => {
        const snap = this.engine?.gameplay?.getProgressionDiagnostics();
        if (snap) this.hud._updateProgressionHUD(snap);
      },
      onContextEvent: (type) => {
        if (type === 'lost') {
          this.showBanner('WebGL 2 context lost — waiting for GPU recovery...');
        } else {
          this.hideBanner();
        }
      }
    });

    try {
      await this.engine.initialize(
        this.mountElement.clientWidth || window.innerWidth,
        this.mountElement.clientHeight || window.innerHeight,
        window.devicePixelRatio || 1
      );
    } catch (error) {
      this.showFatalError(error);
      throw error;
    }

    this.hud.syncState({
      profileId: this.engine.profile.id,
      tierId: this.engine.gpuTier.id,
      backend: this.engine.rendererAdapter.backend
    });
    this.hud.setSceneModeActive(this.engine.sceneMode);
    if (query.preset) {
      this.engine.setShowcasePreset(query.preset);
      const sel = this.hud.root.querySelector('#select-showcase-preset');
      if (sel) sel.value = query.preset;
    }

    this._resizeHandler = () => {
      this.engine.resize(
        this.mountElement.clientWidth || window.innerWidth,
        this.mountElement.clientHeight || window.innerHeight,
        window.devicePixelRatio || 1
      );
    };
    window.addEventListener('resize', this._resizeHandler);

    const pressedKeys = new Set();
    const syncMoveKeys = () => {
      const fwd = (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') ? 1 : 0) -
        (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') ? 1 : 0);
      const right = (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') ? 1 : 0) -
        (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') ? 1 : 0);
      const sprint = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
      this.engine?.setHeroInput({ forward: fwd, right, sprint });
    };

    this._keyDownHandler = (e) => {
      if (e.key === 'h' || e.key === 'H') {
        this.hud.setVisible(!this.hud.visible);
        return;
      }
      if (e.key === 'p' || e.key === 'P') {
        const nextDbg = !this.engine?.physicsDebugRenderer?.enabled;
        this.engine?.setPhysicsDebugEnabled(nextDbg);
        this.hud.root.querySelector('#btn-physics-debug')?.classList.toggle('active', nextDbg);
        return;
      }
      if (this.engine?.sceneMode === 'gameplay') {
        // Playable movement, combat, dodge, target lock, and Esc pause are owned cleanly by InputManager
        return;
      }

      pressedKeys.add(e.code);
      syncMoveKeys();
      if (e.key === 'f' || e.key === 'F') {
        this.toggleFullscreen();
      } else if (e.key === 'c' || e.key === 'C') {
        const nextMode = this.engine.cameraMode === 'cinematic' ? 'orbit' : 'cinematic';
        this.engine.setCameraMode(nextMode);
        this.hud.setCameraModeActive(nextMode);
      } else if (e.key === 't' || e.key === 'T') {
        const nextScene = this.engine.sceneMode === 'showcase' ? 'sanctum' : 'showcase';
        this.engine.setSceneMode(nextScene);
        this.hud.setSceneModeActive(nextScene);
      } else if (e.code === 'Space') {
        this.engine?.triggerHeroAction('jump');
      } else if (e.key === 'e' || e.key === 'E') {
        this.engine?.triggerHeroAction('attack');
      } else if (e.key === 'q' || e.key === 'Q') {
        this.engine?.triggerHeroAction('spell');
      } else if (e.key === 'r' || e.key === 'R') {
        this.engine?.triggerHeroAction('dodge');
      } else if (e.key === 'v' || e.key === 'V') {
        this.engine?.triggerHeroAction('victory');
      }
    };
    this._keyUpHandler = (e) => {
      if (this.engine?.sceneMode === 'gameplay') return;
      pressedKeys.delete(e.code);
      syncMoveKeys();
    };
    window.addEventListener('keydown', this._keyDownHandler);
    window.addEventListener('keyup', this._keyUpHandler);

    this.canvas.addEventListener('click', (e) => {
      if (this.engine?.sceneMode === 'gameplay') {
        if (!this.engine.gameplay?.paused) {
          this.engine.gameplay?.input?.requestPointerLock();
        }
        return;
      }
      this.engine?.handlePointerClick(e.clientX, e.clientY);
    });

    // Expose deterministic QA bridge for Playwright & developer telemetry
    window.__MAGIC_ENGINE__ = {
      getDiagnostics: () => this.engine.getEngineDiagnostics(),
      runBenchmark: (sec = 3, opts = {}) => this.engine.runBenchmark(sec, opts),
      setProfile: (id) => {
        this.engine.applyGraphicsProfile(id);
        this.hud.syncState({
          profileId: this.engine.profile.id,
          tierId: this.engine.gpuTier.id,
          backend: this.engine.rendererAdapter.backend
        });
      },
      setCameraMode: (mode) => {
        this.engine.setCameraMode(mode);
        this.hud.setCameraModeActive(mode);
      },
      setTimeOfDay: (presetId, immediate = true) => {
        this.engine.setTimeOfDay(presetId, immediate);
        this.hud.syncState({
          profileId: this.engine.profile.id,
          tierId: this.engine.gpuTier.id,
          backend: this.engine.rendererAdapter.backend,
          timeOfDay: presetId
        });
      },
      setWeather: (presetId, immediate = true) => {
        this.engine.setWeather(presetId, immediate);
        this.hud.syncState({
          profileId: this.engine.profile.id,
          tierId: this.engine.gpuTier.id,
          backend: this.engine.rendererAdapter.backend,
          weather: presetId
        });
      },
      triggerDestruction: () => this.engine.triggerDestruction(),
      resetDestructibles: () => this.engine.resetDestructibles(),
      triggerWaterRipple: (x, z, strength) => this.engine.triggerWaterRipple(x, z, strength),
      setSceneMode: (mode) => {
        this.engine.setSceneMode(mode);
        this.hud.setSceneModeActive(mode);
      },
      setShowcasePreset: (presetId) => {
        this.engine.setShowcasePreset(presetId);
        this.hud.setSceneModeActive('showcase');
        const sel = this.hud.root.querySelector('#select-showcase-preset');
        if (sel) sel.value = presetId;
      },
      playHeroAnimation: (clip) => {
        const sel = this.hud.root.querySelector('#select-hero-anim');
        if (sel) sel.value = clip;
        return this.engine.playHeroAnimation(clip);
      },
      setHeroExpression: (exp) => {
        const sel = this.hud.root.querySelector('#select-hero-exp');
        if (sel) sel.value = exp;
        this.engine.setHeroExpression(exp);
      },
      triggerHeroAction: (action) => this.engine.triggerHeroAction(action),
      getHeroDiagnostics: () => this.engine.heroController?.getDiagnostics(this.engine.camera) ?? null,
      focusHeroCamera: (dist = 3.6, height = 1.6) => {
        if (!this.engine?.heroController || !this.engine?.camera) return;
        const p = this.engine.heroController.position;
        this.engine.setCameraMode('orbit');
        this.hud.setCameraModeActive('orbit');
        this.engine.controls.target.set(p.x, p.y + 0.95, p.z);
        this.engine.camera.position.set(p.x + dist * 0.55, p.y + height, p.z + dist * 0.85);
        this.engine.controls.update();
      },
      setPaused: (paused) => {
        this.engine.gameplay?.setPaused(paused);
        this.hud.setPaused(paused);
      },
      restartEncounter: () => {
        this.engine.gameplay?.restartEncounter();
        this.hud.setPaused(false);
      },
      setPhysicsDebug: (enabled) => {
        this.engine.setPhysicsDebugEnabled(enabled);
        this.hud.root.querySelector('#btn-physics-debug')?.classList.toggle('active', Boolean(enabled));
      },
      setAutoQuality: (enabled) => {
        this.engine.setAutoQualityEnabled(enabled);
        const b = this.hud.root.querySelector('#btn-auto-quality');
        if (b) {
          b.classList.toggle('active', Boolean(enabled));
          b.textContent = `Auto Quality: ${enabled ? 'ON' : 'OFF'}`;
        }
      },
      getGameplayDiagnostics: () => this.engine.gameplay?.getDiagnostics() ?? null,
      getProgressionState: () => this.engine.gameplay?.getProgressionDiagnostics() ?? null,
      triggerGameplayAction: (action) => this.engine.gameplay?._handleActionPressed(action),
      interact: () => this.engine.gameplay?._triggerWorldInteraction() ?? null,
      openInventory: () => this.toggleInventory(true),
      closeInventory: () => this.toggleInventory(false),
      useInventoryItem: (itemId) => this.engine.gameplay?.useInventoryItem(itemId) ?? null,
      saveGame: () => this.engine.gameplay?.saveProgress('manual') ?? null,
      loadGame: () => this.engine.gameplay?.loadProgress() ?? null,
      clearSave: () => this.engine.gameplay?.resetAllProgression() ?? null,
      respawnAtCheckpoint: () => this.engine.gameplay?.respawnAtCheckpoint() ?? null,
      addCameraLook: (dx, dy) => this.engine.gameplay?.input?.addLookDelta(dx, dy),
      selectSpell: (id) => this.engine.gameplay?.magic?.selectSpell(id) ?? null,
      selectSpellSlot: (slot) => this.engine.gameplay?.magic?.selectSlot(slot) ?? null,
      upgradeSpell: (id) => this.engine.gameplay?.upgradeSpell(id) ?? null,
      getMagicState: () => this.engine.gameplay?.magic?.getHUDState() ?? null,
      toggleAudio: () => this.engine.audioManager?.toggleMuted() ?? null,
      ensureMagicClipsLoaded: () => this.engine.gameplay?.ensureMagicClipsLoaded(),
      unlockSpell: (id) => this.engine.gameplay?.magic?.unlockSpell(id, { silent: true }) ?? null,
      restoreMana: (amt = 50) => this.engine.gameplay?.magic?.mana?.restore(amt),
      restoreHeroFull: () => {
        const gp = this.engine.gameplay;
        if (!gp) return;
        gp.hero?.resetHealth(1.0);
        gp.magic?.mana?.restore(100);
      },
      grantBossVictoryAttempt: (bossId) =>
        this.engine.gameplay?.bossRewardHandler?.grantBossVictoryRewards(bossId) ?? null,
      activateEncounter: (id) => this.engine.gameplay?.encounterManager?.activateEncounter(id) ?? null,
      lockTargetById: (id) => {
        const gp = this.engine.gameplay;
        if (!gp) return false;
        const tgt = gp._findEnemyById?.(id) ?? null;
        if (!tgt) return false;
        gp.targeting.lockedTarget = tgt;
        tgt.setTargetLocked?.(true);
        return true;
      },
      resetEncounterById: (id) => this.engine.gameplay?.encounterManager?.resetEncounter(id) ?? null,
      getBossDiagnostics: () => this.engine.gameplay?.bossController?.getDiagnostics() ?? null,
      getEncountersDiagnostics: () => this.engine.gameplay?.encounterManager?.getDiagnostics() ?? null,
      ensureEnemyAssetsLoaded: () => this.engine.gameplay?.ensureEnemyAssetsLoaded?.(),
      setHeroPosition: (x, z, yaw = 0) => {
        const gp = this.engine.gameplay;
        if (!gp?.hero) return null;
        const y = gp.hero.sampleGroundY ? gp.hero.sampleGroundY(x, z) : 0.35;
        gp.hero.setPosition(x, y, z, yaw);
        return gp.hero.position.toArray();
      },
      getWorldState: () => this.engine.gameplay?.getProgressionDiagnostics()?.world ?? null,
      getMapSnapshot: () => this.engine.gameplay?.worldManager?.getMapSnapshot() ?? null,
      travelToRegion: (regionId, opts = {}) => this.engine.gameplay?.travelToRegion(regionId, opts),
      getDialogueSnapshot: () => this.engine.gameplay?.dialogueManager?.getSnapshot() ?? null,
      selectDialogueChoice: (choiceIdOrIdx) => this.engine.gameplay?.selectDialogueChoice(choiceIdOrIdx),
      closeDialogue: () => this.engine.gameplay?.closeDialogue() ?? false,
      toggleWorldMap: (force = null) => this.toggleWorldMap(force),
      toggleJournal: (force = null) => this.toggleJournal(force),
      getPuzzleDiagnostics: () => this.engine.gameplay?.getProgressionDiagnostics()?.world?.puzzles ?? {},
      rotateSanctumPillar: (idx) => this.engine.gameplay?._sanctumPuzzle?.rotatePillar(idx) ?? null,
      triggerConduitElement: (el) =>
        this.engine.gameplay?.puzzleManager?.getPuzzle('puzzle_forest_conduits')?.applyElementalHit(el, el) ?? null,
      rotateAstralMirror: (idx) =>
        this.engine.gameplay?.puzzleManager?.getPuzzle('puzzle_astral_mirrors')?.rotateMirror(idx) ?? null,
      loadProgressAsync: () => this.engine.gameplay?.loadProgressAsync() ?? null
    };

    if (query.resetSave) {
      this.engine.gameplay?.resetAllProgression();
    }

    this.engine.start();
  }

  toggleInventory(forceOpen = null) {
    if (!this.engine?.gameplay?.active) return false;
    const next = forceOpen === null ? !this.hud.inventoryUI?.open : Boolean(forceOpen);
    const invSnap = this.engine.gameplay.inventory.getSnapshot();
    this.hud.setInventoryOpen(next, invSnap);
    this.engine.gameplay.setPaused(next);
    if (!next) {
      this.hud.setPaused(false);
    }
    return next;
  }

  toggleWorldMap(forceOpen = null) {
    if (!this.engine?.gameplay?.active) return false;
    const next = forceOpen === null ? !this.hud.worldMapUI?.isOpen : Boolean(forceOpen);
    const mapSnap = this.engine.gameplay.worldManager?.getMapSnapshot();
    this.hud.setWorldMapOpen(next, mapSnap);
    this.engine.gameplay.setPaused(next);
    if (!next) {
      this.hud.setPaused(false);
    }
    return next;
  }

  toggleJournal(forceOpen = null) {
    if (!this.engine?.gameplay?.active) return false;
    const next = forceOpen === null ? !this.hud.questJournalUI?.isOpen : Boolean(forceOpen);
    const worldSnap = this.engine.gameplay.getProgressionDiagnostics()?.world;
    this.hud.setJournalOpen(next, {
      storyChapter: worldSnap?.chapter ?? 1,
      quests: worldSnap?.allQuests ?? [],
      activeQuestId: worldSnap?.activeQuestId ?? null,
      loreIds: worldSnap?.loreIds ?? [],
      dialogueHistory: worldSnap?.dialogueHistory ?? []
    });
    this.engine.gameplay.setPaused(next);
    if (!next) {
      this.hud.setPaused(false);
    }
    return next;
  }

  async toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await this.mountElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen without direct user gesture
    }
  }

  showBanner(text) {
    let banner = document.getElementById('magic-status-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'magic-status-banner';
      banner.className = 'status-banner';
      this.mountElement.appendChild(banner);
    }
    banner.textContent = text;
    banner.style.display = 'block';
  }

  hideBanner() {
    const banner = document.getElementById('magic-status-banner');
    if (banner) banner.style.display = 'none';
  }

  showFatalError(error) {
    const overlay = document.createElement('div');
    overlay.className = 'fatal-overlay';
    overlay.innerHTML = `
      <div class="fatal-card">
        <h2>Graphics Initialization Failed</h2>
        <p>${error instanceof Error ? error.message : String(error)}</p>
        <p>Ensure hardware acceleration and WebGL 2 are enabled in Chrome or Edge.</p>
      </div>
    `;
    this.mountElement.appendChild(overlay);
  }

  dispose() {
    if (this._resizeHandler) window.removeEventListener('resize', this._resizeHandler);
    if (this._keyDownHandler) window.removeEventListener('keydown', this._keyDownHandler);
    if (this._keyUpHandler) window.removeEventListener('keyup', this._keyUpHandler);
    this.hud?.dispose?.();
    this.engine?.dispose();
  }
}
