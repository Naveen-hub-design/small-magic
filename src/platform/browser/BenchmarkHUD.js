import { PROFILE_ORDER } from '../../engine/config/GraphicsProfiles.js';
import { GPU_BUDGET_TIERS } from '../../engine/config/GPUBudgets.js';
import { TIME_OF_DAY_PRESETS } from '../../engine/renderer/LightingManager.js';
import { WEATHER_PRESETS } from '../../engine/world/WeatherSystem.js';
import { HERO_ANIMATION_STATES } from '../../engine/character/AnimationStateMachine.js';
import { SHOWCASE_CAMERA_PRESETS } from '../../world/CharacterShowcaseScene.js';

/**
 * Glassmorphic telemetry, controls, and Action RPG gameplay overlay HUD for Milestone 4.
 */
export class BenchmarkHUD {
  /**
   * @param {HTMLElement} mountNode
   * @param {{
   *   onProfileChange: (profileId: string) => void,
   *   onTierChange: (tierId: string) => void,
   *   onCameraModeChange: (mode: 'cinematic' | 'orbit') => void,
   *   onSceneModeChange?: (mode: 'sanctum' | 'showcase' | 'gameplay') => void,
   *   onShowcasePresetChange?: (presetId: string) => void,
   *   onPlayHeroAnim?: (clipName: string) => void,
   *   onHeroExpressionChange?: (exp: string) => void,
   *   onHeroAction?: (action: string) => void,
   *   onAdaptiveToggle: (enabled: boolean) => void,
   *   onAutoQualityToggle?: (enabled: boolean) => void,
   *   onPhysicsDebugToggle?: (enabled: boolean) => void,
   *   onResumeGame?: () => void,
   *   onRestartEncounter?: () => void,
   *   onTimeOfDayChange: (presetId: string) => void,
   *   onWeatherChange: (presetId: string) => void,
   *   onBreakProp: () => void,
   *   onResetProps: () => void,
   *   onRunBenchmark: () => void,
   *   onFullscreenToggle: () => void,
   *   onRendererSwitch: (backend: 'webgl2' | 'webgpu') => void
   * }} callbacks
   */
  constructor(mountNode, callbacks) {
    this.mountNode = mountNode;
    this.callbacks = callbacks;
    this.visible = true;
    this.root = null;
    this.fields = {};
    this._build();
  }

  _build() {
    const root = document.createElement('div');
    root.id = 'magic-engine-hud';
    root.innerHTML = `
      <div class="hud-panel hud-top-left">
        <div class="hud-header">
          <div>
            <div class="hud-badge">MILESTONE 4 · PLAYABLE PHYSICS &amp; COMBAT</div>
            <h1 class="hud-title">MAGIC GAME ENGINE</h1>
          </div>
          <button id="btn-hud-hide" class="hud-btn hud-btn-ghost" title="Toggle HUD (H)">Hide</button>
        </div>

        <div class="hud-metrics-grid">
          <div class="metric-card">
            <span class="metric-label">FPS / 1% LOW</span>
            <span class="metric-value" data-field="fps">--</span>
          </div>
          <div class="metric-card">
            <span class="metric-label">FRAME TIME</span>
            <span class="metric-value" data-field="frametime">--</span>
          </div>
          <div class="metric-card">
            <span class="metric-label">SCENE DRAWS</span>
            <span class="metric-value" data-field="draws">--</span>
          </div>
          <div class="metric-card">
            <span class="metric-label">TRIANGLES</span>
            <span class="metric-value" data-field="tris">--</span>
          </div>
          <div class="metric-card">
            <span class="metric-label">INTERNAL RES</span>
            <span class="metric-value" data-field="res">--</span>
          </div>
          <div class="metric-card">
            <span class="metric-label">GPU EST / JS HEAP</span>
            <span class="metric-value" data-field="mem">--</span>
          </div>
        </div>

        <div class="hud-status-row">
          <span data-field="backend">Backend: --</span>
          <span data-field="gpu">GPU: --</span>
        </div>
        <div class="hud-status-row">
          <span data-field="budget">Budget: --</span>
          <span data-field="loadtime">Boot: --</span>
        </div>
        <div class="hud-status-row">
          <span data-field="culling">Cull/LOD: --</span>
          <span data-field="destruct">Props: --</span>
        </div>
        <div class="hud-status-row">
          <span data-field="hero">Hero: --</span>
          <span data-field="herolod">Hero LOD: --</span>
        </div>
        <div class="hud-status-row">
          <span data-field="physics">Physics: --</span>
          <span data-field="qualitymode">Quality: --</span>
        </div>
      </div>

      <div class="hud-panel hud-top-right">
        <div class="control-group">
          <label class="control-label">Scene Mode & Showcase Camera</label>
          <div class="btn-row" style="margin-bottom:5px">
            <button id="btn-scene-gameplay" class="hud-btn hud-btn-accent">Play Game</button>
            <button id="btn-scene-sanctum" class="hud-btn active">Sanctum World</button>
            <button id="btn-scene-showcase" class="hud-btn">Showcase</button>
            <select id="select-showcase-preset" class="hud-select" style="flex:1;min-width:105px">
              ${Object.entries(SHOWCASE_CAMERA_PRESETS)
                .map(([id, cfg]) => `<option value="${id}">${cfg.label}</option>`)
                .join('')}
            </select>
          </div>
          <div class="select-grid" style="margin-bottom:5px">
            <select id="select-hero-anim" class="hud-select">
              ${Object.keys(HERO_ANIMATION_STATES)
                .map((clip) => `<option value="${clip}">${clip}</option>`)
                .join('')}
            </select>
            <select id="select-hero-exp" class="hud-select">
              <option value="Auto">Expr: Auto</option>
              <option value="Smile">Expr: Smile</option>
              <option value="CastFocus">Expr: CastFocus</option>
              <option value="Effort">Expr: Effort</option>
              <option value="HitWince">Expr: HitWince</option>
              <option value="Blink">Expr: Blink</option>
            </select>
          </div>
          <div class="btn-row">
            <button id="btn-hero-play" class="hud-btn hud-btn-accent">Play Clip</button>
            <button class="hud-btn" data-hero-action="attack">Attack</button>
            <button class="hud-btn" data-hero-action="spell">Cast</button>
            <button class="hud-btn" data-hero-action="jump">Jump</button>
            <button class="hud-btn" data-hero-action="dodge">Dodge</button>
          </div>
        </div>
        <div class="control-group">
          <label class="control-label">Graphics Profile</label>
          <div class="btn-row" id="profile-buttons">
            ${PROFILE_ORDER.map((id) => `<button class="hud-btn" data-profile="${id}">${id}</button>`).join('')}
          </div>
        </div>

        <div class="control-group">
          <label class="control-label" for="select-gpu-tier">GPU Budget Profile</label>
          <select id="select-gpu-tier" class="hud-select">
            ${Object.values(GPU_BUDGET_TIERS)
              .map((tier) => `<option value="${tier.id}">${tier.label}</option>`)
              .join('')}
          </select>
        </div>

        <div class="control-group">
          <label class="control-label">Time of Day & Weather</label>
          <div class="select-grid">
            <select id="select-tod" class="hud-select">
              ${Object.values(TIME_OF_DAY_PRESETS)
                .map((t) => `<option value="${t.id}" ${t.id === 'GOLDEN_HOUR' ? 'selected' : ''}>${t.label}</option>`)
                .join('')}
            </select>
            <select id="select-weather" class="hud-select">
              ${Object.values(WEATHER_PRESETS)
                .map((w) => `<option value="${w.id}" ${w.id === 'CLEAR_MEADOW' ? 'selected' : ''}>${w.label}</option>`)
                .join('')}
            </select>
          </div>
        </div>

        <div class="control-group">
          <label class="control-label">Camera, Resolution & Destruction</label>
          <div class="btn-row">
            <button id="btn-cam-cinematic" class="hud-btn active">Cinematic</button>
            <button id="btn-cam-orbit" class="hud-btn">Free Orbit</button>
            <button id="btn-adaptive-res" class="hud-btn active">Adaptive Res: ON</button>
            <button id="btn-auto-quality" class="hud-btn active">Auto Quality: ON</button>
            <button id="btn-physics-debug" class="hud-btn">Physics Debug</button>
            <button id="btn-break-prop" class="hud-btn">Break Prop</button>
            <button id="btn-reset-props" class="hud-btn">Reset Props</button>
          </div>
        </div>

        <div class="control-group">
          <label class="control-label">Renderer & Actions</label>
          <div class="btn-row">
            <button id="btn-backend-webgl2" class="hud-btn">WebGL 2</button>
            <button id="btn-backend-webgpu" class="hud-btn">WebGPU (Exp)</button>
            <button id="btn-run-bench" class="hud-btn hud-btn-accent">Run 5s Benchmark</button>
            <button id="btn-fullscreen" class="hud-btn">Fullscreen</button>
          </div>
        </div>

        <div id="benchmark-result-box" class="bench-box" style="display:none"></div>
      </div>

      <div id="gameplay-hud" style="display:none">
        <div class="gp-enemy-panel">
          <div class="gp-bar-header">
            <span data-gp="enemy-name">Sanctum Construct Sentinel</span>
            <span data-gp="enemy-state" style="color:#ffd166">IDLE</span>
          </div>
          <div class="gp-bar-track" style="margin-bottom:4px">
            <div class="gp-bar-fill-enemy" data-gp="enemy-hp-bar"></div>
          </div>
          <div class="gp-bar-track" style="height:5px;margin-bottom:3px">
            <div class="gp-bar-fill-stagger" data-gp="enemy-stagger-bar"></div>
          </div>
          <div class="gp-bar-header" style="margin-bottom:0;font-size:10px;color:var(--hud-muted)">
            <span data-gp="enemy-hp-text">120 / 120 HP</span>
            <span data-gp="enemy-lock">Tab to Lock Target</span>
          </div>
        </div>

        <div id="gp-notice" class="gp-notice-pill" style="display:none"></div>

        <div class="gp-player-panel">
          <div class="gp-bar-header">
            <span>KAELEN · ASTRAL WARDEN</span>
            <span data-gp="player-hp-text" style="color:#5ef5b8">100 / 100 HP</span>
          </div>
          <div class="gp-bar-track" style="margin-bottom:6px">
            <div class="gp-bar-fill-hp" data-gp="player-hp-bar"></div>
          </div>
          <div class="gp-bar-header" style="margin-bottom:0;font-size:10px;color:var(--hud-muted)">
            <span data-gp="player-state">Grounded · Idle</span>
            <span data-gp="player-combat">Ready</span>
          </div>
        </div>

        <div class="gp-controls-card">
          <div style="font-weight:700;color:var(--hud-accent);margin-bottom:3px">GAMEPLAY CONTROLS</div>
          <div><b>WASD</b> Move · <b>Shift</b> Sprint · <b>Space</b> Jump (tap/hold) · <b>Ctrl / R</b> Dodge</div>
          <div><b>LMB / J</b> 3-Hit Light Combo · <b>RMB / K</b> Heavy Strike · <b>Q</b> Arcane Spell</div>
          <div><b>Tab</b> Target Lock · <b>E</b> Heal / Reset Shrine · <b>Mouse / Drag</b> Camera · <b>Esc</b> Pause</div>
        </div>

        <div id="gp-pause-modal" class="gp-pause-modal" style="display:none">
          <div class="gp-pause-card">
            <div class="hud-badge">GAME PAUSED</div>
            <h2 style="margin:6px 0 14px;font-size:18px">Arcane Meadow Sanctum</h2>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button id="btn-gp-resume" class="hud-btn hud-btn-accent" style="padding:8px">Resume Game (Esc)</button>
              <button id="btn-gp-restart" class="hud-btn" style="padding:8px">Restart Training Encounter</button>
              <button id="btn-gp-exit" class="hud-btn" style="padding:8px">Return to Benchmark View</button>
            </div>
          </div>
        </div>
      </div>

      <button id="btn-hud-restore" class="hud-btn hud-restore-pill" style="display:none">Show HUD (H)</button>
    `;

    this.mountNode.appendChild(root);
    this.root = root;

    root.querySelectorAll('[data-field]').forEach((el) => {
      this.fields[el.getAttribute('data-field')] = el;
    });

    root.querySelectorAll('[data-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onProfileChange(btn.getAttribute('data-profile'));
      });
    });

    root.querySelector('#select-gpu-tier').addEventListener('change', (e) => {
      this.callbacks.onTierChange(e.target.value);
    });

    root.querySelector('#select-tod').addEventListener('change', (e) => {
      this.callbacks.onTimeOfDayChange?.(e.target.value);
    });

    root.querySelector('#select-weather').addEventListener('change', (e) => {
      this.callbacks.onWeatherChange?.(e.target.value);
    });

    root.querySelector('#btn-break-prop').addEventListener('click', () => {
      this.callbacks.onBreakProp?.();
    });

    root.querySelector('#btn-reset-props').addEventListener('click', () => {
      this.callbacks.onResetProps?.();
    });

    root.querySelector('#btn-cam-cinematic').addEventListener('click', () => {
      this.setCameraModeActive('cinematic');
      this.callbacks.onCameraModeChange('cinematic');
    });

    root.querySelector('#btn-cam-orbit').addEventListener('click', () => {
      this.setCameraModeActive('orbit');
      this.callbacks.onCameraModeChange('orbit');
    });

    const adaptiveBtn = root.querySelector('#btn-adaptive-res');
    let adaptiveOn = true;
    adaptiveBtn.addEventListener('click', () => {
      adaptiveOn = !adaptiveOn;
      adaptiveBtn.classList.toggle('active', adaptiveOn);
      adaptiveBtn.textContent = `Adaptive Res: ${adaptiveOn ? 'ON' : 'OFF'}`;
      this.callbacks.onAdaptiveToggle(adaptiveOn);
    });

    const autoQualBtn = root.querySelector('#btn-auto-quality');
    autoQualBtn.addEventListener('click', () => {
      const next = !autoQualBtn.classList.contains('active');
      autoQualBtn.classList.toggle('active', next);
      autoQualBtn.textContent = `Auto Quality: ${next ? 'ON' : 'OFF'}`;
      this.callbacks.onAutoQualityToggle?.(next);
    });

    const physDbgBtn = root.querySelector('#btn-physics-debug');
    physDbgBtn.addEventListener('click', () => {
      const next = !physDbgBtn.classList.contains('active');
      physDbgBtn.classList.toggle('active', next);
      this.callbacks.onPhysicsDebugToggle?.(next);
    });

    root.querySelector('#btn-gp-resume').addEventListener('click', () => {
      this.callbacks.onResumeGame?.();
    });

    root.querySelector('#btn-gp-restart').addEventListener('click', () => {
      this.callbacks.onRestartEncounter?.();
    });

    root.querySelector('#btn-gp-exit').addEventListener('click', () => {
      this.setSceneModeActive('sanctum');
      this.callbacks.onSceneModeChange?.('sanctum');
    });

    root.querySelector('#btn-backend-webgl2').addEventListener('click', () => {
      this.callbacks.onRendererSwitch('webgl2');
    });

    root.querySelector('#btn-backend-webgpu').addEventListener('click', () => {
      this.callbacks.onRendererSwitch('webgpu');
    });

    root.querySelector('#btn-run-bench').addEventListener('click', () => {
      this.callbacks.onRunBenchmark();
    });

    root.querySelector('#btn-fullscreen').addEventListener('click', () => {
      this.callbacks.onFullscreenToggle();
    });

    root.querySelector('#btn-hud-hide').addEventListener('click', () => this.setVisible(false));
    root.querySelector('#btn-hud-restore').addEventListener('click', () => this.setVisible(true));

    root.querySelector('#btn-scene-gameplay').addEventListener('click', () => {
      this.setSceneModeActive('gameplay');
      this.callbacks.onSceneModeChange?.('gameplay');
    });

    root.querySelector('#btn-scene-sanctum').addEventListener('click', () => {
      this.setSceneModeActive('sanctum');
      this.callbacks.onSceneModeChange?.('sanctum');
    });

    root.querySelector('#btn-scene-showcase').addEventListener('click', () => {
      this.setSceneModeActive('showcase');
      this.callbacks.onSceneModeChange?.('showcase');
    });

    root.querySelector('#select-showcase-preset').addEventListener('change', (e) => {
      this.setSceneModeActive('showcase');
      this.callbacks.onShowcasePresetChange?.(e.target.value);
    });

    root.querySelector('#btn-hero-play').addEventListener('click', () => {
      const clip = root.querySelector('#select-hero-anim').value;
      this.callbacks.onPlayHeroAnim?.(clip);
    });

    root.querySelector('#select-hero-anim').addEventListener('change', (e) => {
      this.callbacks.onPlayHeroAnim?.(e.target.value);
    });

    root.querySelector('#select-hero-exp').addEventListener('change', (e) => {
      this.callbacks.onHeroExpressionChange?.(e.target.value);
    });

    root.querySelectorAll('[data-hero-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onHeroAction?.(btn.getAttribute('data-hero-action'));
      });
    });
  }

  setSceneModeActive(mode) {
    this.root.querySelector('#btn-scene-gameplay')?.classList.toggle('active', mode === 'gameplay');
    this.root.querySelector('#btn-scene-sanctum')?.classList.toggle('active', mode === 'sanctum');
    this.root.querySelector('#btn-scene-showcase')?.classList.toggle('active', mode === 'showcase');
    const gpHud = this.root.querySelector('#gameplay-hud');
    if (gpHud) gpHud.style.display = mode === 'gameplay' ? 'block' : 'none';
  }

  setPaused(paused) {
    const modal = this.root.querySelector('#gp-pause-modal');
    if (modal) modal.style.display = paused ? 'flex' : 'none';
  }

  setVisible(visible) {
    this.visible = visible;
    this.root.querySelectorAll('.hud-panel').forEach((p) => {
      p.style.display = visible ? '' : 'none';
    });
    this.root.querySelector('#btn-hud-restore').style.display = visible ? 'none' : 'block';
  }

  setCameraModeActive(mode) {
    this.root.querySelector('#btn-cam-cinematic').classList.toggle('active', mode === 'cinematic');
    this.root.querySelector('#btn-cam-orbit').classList.toggle('active', mode === 'orbit');
  }

  syncState({ profileId, tierId, backend, timeOfDay, weather }) {
    this.root.querySelectorAll('[data-profile]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-profile') === profileId);
    });
    const tierSelect = this.root.querySelector('#select-gpu-tier');
    if (tierSelect && tierId) tierSelect.value = tierId;

    const todSelect = this.root.querySelector('#select-tod');
    if (todSelect && timeOfDay) todSelect.value = timeOfDay;

    const weatherSelect = this.root.querySelector('#select-weather');
    if (weatherSelect && weather) weatherSelect.value = weather;

    this.root.querySelector('#btn-backend-webgl2').classList.toggle('active', backend === 'webgl2');
    this.root.querySelector('#btn-backend-webgpu').classList.toggle('active', backend === 'webgpu');
  }

  updateTelemetry(snapshot, capabilities) {
    if (!this.visible) return;
    this.fields.fps.textContent = `${snapshot.fps} / ${snapshot.onePercentLowFps}`;
    this.fields.frametime.textContent = `${snapshot.avgFrameTimeMs} ms`;
    this.fields.draws.textContent = `${snapshot.sceneDrawCalls} (${snapshot.totalDrawCalls} tot)`;
    this.fields.tris.textContent = `${(snapshot.sceneTriangles / 1000).toFixed(1)}k`;
    this.fields.res.textContent = `${snapshot.renderWidth}x${snapshot.renderHeight} (${Math.round(snapshot.internalScale * 100)}%)`;

    const heapStr = snapshot.jsHeapMB !== null ? `${snapshot.jsHeapMB} MB` : 'n/a';
    this.fields.mem.textContent = `${snapshot.gpuMemoryMB} MB / ${heapStr}`;

    const backendTag = snapshot.fallbackUsed
      ? `${snapshot.backend.toUpperCase()} (WebGPU fallback)`
      : snapshot.backend.toUpperCase();
    this.fields.backend.textContent = `Backend: ${backendTag}`;

    const rawGpu = capabilities?.unmaskedRenderer || capabilities?.renderer || 'Unknown GPU';
    const shortGpu = rawGpu
      .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
      .replace(/\s*\(0x[0-9a-f]+\).*/i, '')
      .replace(/\)\s*$/, '')
      .slice(0, 42);
    this.fields.gpu.textContent = `GPU: ${shortGpu}`;

    const budgetOk = snapshot.budgetCompliance?.withinAppBudget ? 'OK' : 'OVER';
    this.fields.budget.textContent = `Tier: ${snapshot.gpuTier} [${budgetOk}]`;
    this.fields.loadtime.textContent = `Boot: ${snapshot.loadingTimeMs} ms`;

    if (snapshot.culling && this.fields.culling) {
      const c = snapshot.culling;
      this.fields.culling.textContent = `Vis: ${c.visibleNodes}/${c.trackedNodes} · LODs: ${c.lodCount}`;
    }
    if (snapshot.destruction && this.fields.destruct) {
      const d = snapshot.destruction;
      this.fields.destruct.textContent = `Props: ${d.intactCount}/${d.totalDestructibles} · Debris: ${d.activeDebris}`;
    }

    if (snapshot.hero && this.fields.hero) {
      const h = snapshot.hero;
      this.fields.hero.textContent = `Hero: ${h.animation?.state || '--'} (${h.animation?.clipCount || 0} clips)`;
      if (this.fields.herolod) {
        this.fields.herolod.textContent = `${h.lod?.currentLevelName?.replace('Hero_ArcaneWarden_', '') || 'LOD0'} (${h.lod?.activeTriangles || 0} tris)`;
      }
    }

    if (snapshot.physics && this.fields.physics) {
      const p = snapshot.physics;
      this.fields.physics.textContent = `Physics: ${p.avgStepTimeMs} ms (${p.colliderCount} col)`;
    }
    if (snapshot.adaptiveQuality && this.fields.qualitymode) {
      const aq = snapshot.adaptiveQuality;
      this.fields.qualitymode.textContent = `Quality: ${snapshot.profile} (${aq.autoEnabled ? 'Auto' : 'Manual'})`;
    }

    if (snapshot.gameplay) {
      const gp = snapshot.gameplay;
      const p = gp.player;
      const e = gp.enemy;
      const pPct = Math.round((p.hp / Math.max(1, p.maxHp)) * 100);
      const pBar = this.root.querySelector('[data-gp="player-hp-bar"]');
      const pTxt = this.root.querySelector('[data-gp="player-hp-text"]');
      const pState = this.root.querySelector('[data-gp="player-state"]');
      const pCombat = this.root.querySelector('[data-gp="player-combat"]');
      if (pBar) pBar.style.width = `${pPct}%`;
      if (pTxt) pTxt.textContent = `${p.hp} / ${p.maxHp} HP`;
      if (pState) {
        pState.textContent = `${p.grounded ? 'Grounded' : 'Airborne'} (${p.slopeDeg}°) · ${snapshot.hero?.animation?.state || 'Idle'}`;
      }
      if (pCombat) {
        pCombat.textContent = p.combat.isAttacking
          ? `${p.combat.activeAttackId}${p.combat.hitWindowActive ? ' [HIT]' : ''}`
          : p.invulnerable
            ? 'Invulnerable'
            : 'Ready';
      }

      const ePct = Math.round((e.hp / Math.max(1, e.maxHp)) * 100);
      const sPct = Math.round((e.stagger / Math.max(1, e.staggerThreshold)) * 100);
      const eBar = this.root.querySelector('[data-gp="enemy-hp-bar"]');
      const sBar = this.root.querySelector('[data-gp="enemy-stagger-bar"]');
      const eTxt = this.root.querySelector('[data-gp="enemy-hp-text"]');
      const eSt = this.root.querySelector('[data-gp="enemy-state"]');
      const eLock = this.root.querySelector('[data-gp="enemy-lock"]');
      if (eBar) eBar.style.width = `${ePct}%`;
      if (sBar) sBar.style.width = `${sPct}%`;
      if (eTxt) eTxt.textContent = `${e.hp} / ${e.maxHp} HP`;
      if (eSt) eSt.textContent = e.alive ? e.state : 'DEFEATED';
      if (eLock) eLock.textContent = gp.targetingLocked ? 'LOCKED ON' : e.alive ? 'Tab: Lock Target' : 'Press E: Respawn';

      const noticeEl = this.root.querySelector('#gp-notice');
      if (noticeEl) {
        if (gp.notice) {
          noticeEl.textContent = gp.notice;
          noticeEl.style.display = 'block';
        } else {
          noticeEl.style.display = 'none';
        }
      }
      this.setPaused(gp.paused);
    }

    const benchBtn = this.root.querySelector('#btn-run-bench');
    if (snapshot.benchmarkRunning) {
      benchBtn.textContent = `Running ${Math.round(snapshot.benchmarkProgress * 100)}%`;
      benchBtn.disabled = true;
    } else {
      benchBtn.textContent = 'Run 5s Benchmark';
      benchBtn.disabled = false;
    }
  }

  showBenchmarkResult(result) {
    const box = this.root.querySelector('#benchmark-result-box');
    box.style.display = 'block';
    box.innerHTML = `
      <div class="bench-title">BENCHMARK SUMMARY (${result.profile} · ${result.backend.toUpperCase()})</div>
      <div>Avg FPS: <b>${result.fps}</b> · 1% Low: <b>${result.onePercentLowFps}</b> · Avg Frame: <b>${result.avgFrameTimeMs} ms</b></div>
      <div>Draws: <b>${result.avgSceneDrawCalls}</b> · Tris: <b>${result.avgSceneTriangles.toLocaleString()}</b> · Res: <b>${result.renderWidth}x${result.renderHeight}</b></div>
      <div>Est. GPU Res: <b>${result.gpuMemoryMB} MB</b> · JS Heap: <b>${result.jsHeapMB ?? 'n/a'} MB</b> · Boot: <b>${result.loadingTimeMs} ms</b></div>
    `;
  }
}
