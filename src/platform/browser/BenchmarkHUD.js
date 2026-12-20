import { PROFILE_ORDER } from '../../engine/config/GraphicsProfiles.js';
import { GPU_BUDGET_TIERS } from '../../engine/config/GPUBudgets.js';
import { TIME_OF_DAY_PRESETS } from '../../engine/renderer/LightingManager.js';
import { WEATHER_PRESETS } from '../../engine/world/WeatherSystem.js';
import { HERO_ANIMATION_STATES } from '../../engine/character/AnimationStateMachine.js';
import { SHOWCASE_CAMERA_PRESETS } from '../../world/CharacterShowcaseScene.js';
import { InventoryUI } from '../../engine/inventory/InventoryUI.js';
import { DialogueUI } from '../../engine/npc/DialogueUI.js';
import { WorldMapUI } from '../../engine/world/WorldMapUI.js';
import { QuestJournalUI } from '../../engine/quests/QuestJournalUI.js';

/**
 * Glassmorphic telemetry, controls, and Action RPG gameplay + progression overlay HUD for Milestone 5.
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
    this.inventoryUI = null;
    this.dialogueUI = null;
    this.worldMapUI = null;
    this.questJournalUI = null;
    this._lastQuestSig = '';
    this._lastPromptSig = '';
    this._lastToastSig = '';
    this._lastInvSig = '';
    this._lastMagicSig = '';
    this._lastBossSig = '';
    this._lastWorldSig = '';
    this._activeQuestTab = 'sanctum';
    this._latestProgSnap = null;
    this._build();
  }

  _build() {
    const root = document.createElement('div');
    root.id = 'magic-engine-hud';
    root.innerHTML = `
      <div class="hud-panel hud-top-left">
        <div class="hud-header">
          <div>
            <div class="hud-badge">MILESTONE 8 · WORLD EXPANSION &amp; STORY</div>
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
        <div id="gp-world-pill" class="gp-world-pill">
          <span class="gp-world-region" data-gp="world-region">Arcane Sanctum</span>
          <span class="gp-world-chapter" data-gp="world-chapter">Ch. I — The Awakening</span>
          <button id="btn-hud-map" class="hud-btn" style="padding:2px 8px;font-size:10px">Map (U)</button>
          <button id="btn-hud-journal" class="hud-btn" style="padding:2px 8px;font-size:10px">Journal (O)</button>
        </div>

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

        <div id="gp-boss-panel" class="gp-boss-panel" style="display:none">
          <div class="gp-bar-header">
            <span data-gp="boss-name" style="color:#8ff3ff">The Ancient Astral Warden</span>
            <span data-gp="boss-phase" style="color:#ffd166;font-size:10px">Phase I — Awakening</span>
          </div>
          <div class="gp-boss-track">
            <div class="gp-boss-fill" data-gp="boss-hp-bar" data-phase="1"></div>
            <div class="gp-boss-notch" style="left:30%"></div>
            <div class="gp-boss-notch" style="left:65%"></div>
          </div>
          <div class="gp-bar-header" style="margin-bottom:0;font-size:10px;color:var(--hud-muted)">
            <span data-gp="boss-hp-text">380 / 380 HP</span>
            <span>Weak: Fire +30% · Resist: Arcane -30%</span>
          </div>
        </div>

        <div id="gp-resist-pill" class="gp-resist-pill" style="display:none"></div>

        <div id="gp-notice" class="gp-notice-pill" style="display:none"></div>

        <div id="gp-toast-banner" class="gp-toast-banner" style="display:none">
          <div class="gp-toast-title" data-gp="toast-title"></div>
          <div class="gp-toast-sub" data-gp="toast-sub"></div>
        </div>

        <div id="gp-quest-panel" class="gp-quest-panel">
          <div class="gp-quest-tabs">
            <button id="btn-quest-tab-sanctum" class="hud-btn active" style="flex:1;padding:3px 4px;font-size:10px">Sanctum</button>
            <button id="btn-quest-tab-magic" class="hud-btn" style="flex:1;padding:3px 4px;font-size:10px">Magic</button>
            <button id="btn-quest-tab-gauntlet" class="hud-btn" style="flex:1;padding:3px 4px;font-size:10px">Gauntlet</button>
            <button id="btn-quest-tab-story" class="hud-btn" style="flex:1;padding:3px 4px;font-size:10px">Story</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div class="hud-badge">ACTIVE QUEST</div>
            <span data-gp="quest-progress" style="font-size:10px;color:var(--hud-muted)">0 / 6</span>
          </div>
          <div class="gp-quest-title" data-gp="quest-title">Awakening the Sealed Waystone</div>
          <div class="gp-quest-list" data-gp="quest-objectives"></div>
          <div class="gp-explore-bar">
            <span data-gp="explore-summary">Discovered: 0/5</span>
            <span data-gp="checkpoint-summary">Checkpoint: Spawn</span>
          </div>
        </div>

        <div id="gp-interact-prompt" class="gp-interact-prompt" style="display:none">
          <span class="gp-key-badge" data-gp="prompt-key">E</span>
          <span data-gp="prompt-text">Interact</span>
        </div>

        <div class="gp-player-panel">
          <div class="gp-bar-header">
            <span>KAELEN · ASTRAL WARDEN</span>
            <span data-gp="player-hp-text" style="color:#5ef5b8">100 / 100 HP</span>
          </div>
          <div class="gp-bar-track" style="margin-bottom:5px">
            <div class="gp-bar-fill-hp" data-gp="player-hp-bar"></div>
          </div>
          <div class="gp-bar-header" style="margin-bottom:3px;font-size:10px">
            <span style="color:#7ae8ff">ASTRAL MANA</span>
            <span data-gp="player-mana-text" style="color:#7ae8ff">100 / 100 MP</span>
          </div>
          <div class="gp-bar-track" style="height:7px;margin-bottom:5px">
            <div class="gp-bar-fill-mana" data-gp="player-mana-bar"></div>
          </div>
          <div class="gp-bar-header" style="margin-bottom:0;font-size:10px;color:var(--hud-muted)">
            <span data-gp="player-state">Grounded · Idle</span>
            <span data-gp="player-combat">Ready</span>
          </div>
        </div>

        <div id="gp-magic-bar" class="gp-magic-bar">
          <div class="gp-magic-meta-row">
            <span id="gp-shield-pill" class="gp-shield-pill" data-gp="shield-pill">RMB / V · AEGIS READY</span>
            <div id="gp-charge-wrap" class="gp-charge-wrap">
              <div id="gp-charge-fill" class="gp-charge-fill"></div>
              <span id="gp-charge-label" class="gp-charge-label">CHARGING</span>
            </div>
            <button id="btn-audio-mute" class="hud-btn" style="padding:2px 8px;font-size:10px" title="Toggle Audio (M)">Audio: ON</button>
          </div>
          <div id="gp-spell-slots" class="gp-spell-slots"></div>
        </div>

        <div class="gp-controls-card">
          <div style="font-weight:700;color:var(--hud-accent);margin-bottom:2px">WARDEN CONTROLS (M8)</div>
          <div><b>WASD</b> Move · <b>Shift</b> Sprint · <b>Space</b> Jump · <b>Ctrl/R</b> Step</div>
          <div><b>1-4</b> Element / Choice · <b>LMB/F</b> Cast · <b>RMB/V</b> Shield · <b>Q</b> Quick</div>
          <div><b>J/K</b> Melee · <b>E</b> Interact · <b>U</b> Map · <b>O</b> Journal · <b>I</b> Inv · <b>F5/F9</b> Save</div>
        </div>

        <div id="gp-dialogue-panel" class="gp-dialogue-panel" aria-hidden="true"></div>
        <div id="gp-worldmap-panel" class="m8-modal-overlay" aria-hidden="true"><div class="m8-modal-card" id="gp-worldmap-card"></div></div>
        <div id="gp-journal-panel" class="m8-modal-overlay" aria-hidden="true"><div class="m8-modal-card" id="gp-journal-card"></div></div>

        <div id="gp-pause-modal" class="gp-pause-modal" style="display:none">
          <div class="gp-pause-card" style="width:420px;max-height:86vh;overflow-y:auto">
            <div class="hud-badge">GAME PAUSED</div>
            <h2 style="margin:6px 0 8px;font-size:18px" data-gp="pause-region-title">Arcane Meadow Sanctum</h2>
            <div id="gp-pause-status" style="font-size:11px;color:var(--hud-accent);margin-bottom:8px;min-height:16px"></div>
            <div id="gp-pause-spellbook" style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;text-align:left"></div>
            <div style="display:flex;flex-direction:column;gap:6px">
              <button id="btn-gp-resume" class="hud-btn hud-btn-accent" style="padding:8px">Resume Game (Esc)</button>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px">
                <button id="btn-gp-inventory" class="hud-btn" style="padding:7px">Inventory (I)</button>
                <button id="btn-gp-map" class="hud-btn" style="padding:7px">World Map (U)</button>
                <button id="btn-gp-journal" class="hud-btn" style="padding:7px">Journal (O)</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
                <button id="btn-gp-save" class="hud-btn" style="padding:7px">Save (F5)</button>
                <button id="btn-gp-load" class="hud-btn" style="padding:7px">Load (F9)</button>
              </div>
              <button id="btn-gp-respawn" class="hud-btn" style="padding:7px">Respawn at Checkpoint</button>
              <button id="btn-gp-restart" class="hud-btn" style="padding:7px">Restart Training Encounter</button>
              <button id="btn-gp-newquest" class="hud-btn" style="padding:7px">Reset All Progression</button>
              <button id="btn-gp-exit" class="hud-btn" style="padding:7px">Return to Benchmark View</button>
            </div>
          </div>
        </div>
      </div>

      <button id="btn-hud-restore" class="hud-btn hud-restore-pill" style="display:none">Show HUD (H)</button>
    `;

    this.mountNode.appendChild(root);
    this.root = root;

    const gpMount = root.querySelector('#gameplay-hud');
    if (gpMount) {
      this.inventoryUI = new InventoryUI(gpMount, {
        onUseItem: (itemId) => this.callbacks.onUseInventoryItem?.(itemId),
        onClose: () => this.callbacks.onCloseInventory?.()
      });

      this.dialogueUI = new DialogueUI({
        onSelectChoice: (choiceId) => this.callbacks.onSelectDialogueChoice?.(choiceId),
        onClose: () => this.callbacks.onCloseDialogue?.()
      });
      this.dialogueUI.attach(gpMount.querySelector('#gp-dialogue-panel'));

      this.worldMapUI = new WorldMapUI({
        onTravelTo: (regionId) => this.callbacks.onMapTravelTo?.(regionId),
        onClose: () => this.callbacks.onCloseMap?.()
      });
      const wmWrap = gpMount.querySelector('#gp-worldmap-panel');
      const wmCard = gpMount.querySelector('#gp-worldmap-card');
      this.worldMapUI.attach(wmCard);
      if (wmCard) wmCard.style.display = 'flex';
      if (wmWrap) {
        this.worldMapUI.setVisible = (vis) => {
          this.worldMapUI.isOpen = Boolean(vis);
          wmWrap.style.display = vis ? 'flex' : 'none';
          wmWrap.setAttribute('aria-hidden', vis ? 'false' : 'true');
        };
        this.worldMapUI.setVisible(false);
      }

      this.questJournalUI = new QuestJournalUI({
        onSelectQuest: (questId) => this.callbacks.onTrackQuest?.(questId),
        onClose: () => this.callbacks.onCloseJournal?.()
      });
      const jWrap = gpMount.querySelector('#gp-journal-panel');
      const jCard = gpMount.querySelector('#gp-journal-card');
      this.questJournalUI.attach(jCard);
      if (jCard) jCard.style.display = 'flex';
      if (jWrap) {
        this.questJournalUI.setVisible = (vis) => {
          this.questJournalUI.isOpen = Boolean(vis);
          jWrap.style.display = vis ? 'flex' : 'none';
          jWrap.setAttribute('aria-hidden', vis ? 'false' : 'true');
        };
        this.questJournalUI.setVisible(false);
      }
    }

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

    root.querySelector('#btn-gp-inventory')?.addEventListener('click', () => {
      this.callbacks.onOpenInventory?.();
    });

    root.querySelector('#btn-gp-map')?.addEventListener('click', () => {
      this.callbacks.onOpenMap?.();
    });

    root.querySelector('#btn-gp-journal')?.addEventListener('click', () => {
      this.callbacks.onOpenJournal?.();
    });

    root.querySelector('#btn-hud-map')?.addEventListener('click', () => {
      this.callbacks.onToggleMap?.();
    });

    root.querySelector('#btn-hud-journal')?.addEventListener('click', () => {
      this.callbacks.onToggleJournal?.();
    });

    root.querySelector('#btn-gp-save')?.addEventListener('click', () => {
      this.callbacks.onSaveGame?.();
    });

    root.querySelector('#btn-gp-load')?.addEventListener('click', () => {
      this.callbacks.onLoadGame?.();
    });

    root.querySelector('#btn-gp-respawn')?.addEventListener('click', () => {
      this.callbacks.onRespawnCheckpoint?.();
    });

    root.querySelector('#btn-gp-restart').addEventListener('click', () => {
      this.callbacks.onRestartEncounter?.();
    });

    root.querySelector('#btn-gp-newquest')?.addEventListener('click', () => {
      this.callbacks.onResetProgression?.();
    });

    root.querySelector('#btn-gp-exit').addEventListener('click', () => {
      this.setSceneModeActive('sanctum');
      this.callbacks.onSceneModeChange?.('sanctum');
    });

    root.querySelector('#btn-quest-tab-sanctum')?.addEventListener('click', () => {
      this._activeQuestTab = 'sanctum';
      this._lastQuestSig = '';
      root.querySelector('#btn-quest-tab-sanctum')?.classList.add('active');
      root.querySelector('#btn-quest-tab-magic')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-gauntlet')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-story')?.classList.remove('active');
      if (this._latestProgSnap) this._updateProgressionHUD(this._latestProgSnap);
    });

    root.querySelector('#btn-quest-tab-magic')?.addEventListener('click', () => {
      this._activeQuestTab = 'magic';
      this._lastQuestSig = '';
      root.querySelector('#btn-quest-tab-magic')?.classList.add('active');
      root.querySelector('#btn-quest-tab-sanctum')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-gauntlet')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-story')?.classList.remove('active');
      if (this._latestProgSnap) this._updateProgressionHUD(this._latestProgSnap);
    });

    root.querySelector('#btn-quest-tab-gauntlet')?.addEventListener('click', () => {
      this._activeQuestTab = 'gauntlet';
      this._lastQuestSig = '';
      root.querySelector('#btn-quest-tab-gauntlet')?.classList.add('active');
      root.querySelector('#btn-quest-tab-sanctum')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-magic')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-story')?.classList.remove('active');
      if (this._latestProgSnap) this._updateProgressionHUD(this._latestProgSnap);
    });

    root.querySelector('#btn-quest-tab-story')?.addEventListener('click', () => {
      this._activeQuestTab = 'story';
      this._lastQuestSig = '';
      root.querySelector('#btn-quest-tab-story')?.classList.add('active');
      root.querySelector('#btn-quest-tab-sanctum')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-magic')?.classList.remove('active');
      root.querySelector('#btn-quest-tab-gauntlet')?.classList.remove('active');
      if (this._latestProgSnap) this._updateProgressionHUD(this._latestProgSnap);
    });

    root.querySelector('#btn-audio-mute')?.addEventListener('click', () => {
      const muted = this.callbacks.onToggleAudio?.();
      const btn = root.querySelector('#btn-audio-mute');
      if (btn) btn.textContent = muted ? 'Audio: MUTED' : 'Audio: ON';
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
    const anyModal = this.inventoryUI?.open || this.worldMapUI?.isOpen || this.questJournalUI?.isOpen || this.dialogueUI?._snapshot;
    const modal = this.root.querySelector('#gp-pause-modal');
    if (modal) modal.style.display = paused && !anyModal ? 'flex' : 'none';
  }

  setPauseStatus(text = '') {
    const el = this.root.querySelector('#gp-pause-status');
    if (el) el.textContent = text;
  }

  setInventoryOpen(open, snapshot = null) {
    this.inventoryUI?.setOpen(open);
    if (open) {
      this.worldMapUI?.setVisible(false);
      this.questJournalUI?.setVisible(false);
    }
    if (open && snapshot) {
      this._lastInvSig = '';
      this.inventoryUI?.render(snapshot);
    }
    if (open) {
      const modal = this.root.querySelector('#gp-pause-modal');
      if (modal) modal.style.display = 'none';
    }
  }

  setWorldMapOpen(open, snapshot = null) {
    if (open) {
      this.inventoryUI?.setOpen(false);
      this.questJournalUI?.setVisible(false);
      this.worldMapUI?.open(snapshot);
      const modal = this.root.querySelector('#gp-pause-modal');
      if (modal) modal.style.display = 'none';
    } else {
      this.worldMapUI?.setVisible(false);
    }
  }

  setJournalOpen(open, state = null) {
    if (open) {
      this.inventoryUI?.setOpen(false);
      this.worldMapUI?.setVisible(false);
      this.questJournalUI?.open(state);
      const modal = this.root.querySelector('#gp-pause-modal');
      if (modal) modal.style.display = 'none';
    } else {
      this.questJournalUI?.setVisible(false);
    }
  }

  setDialogueSnapshot(snapshot) {
    this.dialogueUI?.render(snapshot);
  }

  setVisible(visible) {
    this.visible = visible;
    this.root.querySelectorAll('.hud-panel').forEach((p) => {
      p.style.display = visible ? '' : 'none';
    });
    this.root.querySelector('#gp-quest-panel')?.classList.toggle('compact-top', !visible);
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

      const boss = gp.boss;
      const showBoss = Boolean(boss && (boss.active || boss.bannerText));
      const enemyPanelEl = this.root.querySelector('.gp-enemy-panel');
      const bossPanelEl = this.root.querySelector('#gp-boss-panel');
      if (enemyPanelEl) {
        enemyPanelEl.style.display = showBoss ? 'none' : 'block';
      }
      if (bossPanelEl) {
        bossPanelEl.style.display = showBoss ? 'block' : 'none';
        if (showBoss) {
          const bSig = `${boss.hp}|${boss.maxHp}|${boss.phase}|${boss.defeated}|${boss.state}`;
          if (bSig !== this._lastBossSig) {
            this._lastBossSig = bSig;
            const bName = bossPanelEl.querySelector('[data-gp="boss-name"]');
            const bPhase = bossPanelEl.querySelector('[data-gp="boss-phase"]');
            const bTxt = bossPanelEl.querySelector('[data-gp="boss-hp-text"]');
            const bBar = bossPanelEl.querySelector('[data-gp="boss-hp-bar"]');
            if (bName) bName.textContent = boss.name;
            if (bPhase) bPhase.textContent = boss.defeated ? 'VANQUISHED' : boss.phaseName;
            if (bTxt) bTxt.textContent = `${Math.round(boss.hp)} / ${boss.maxHp} HP`;
            if (bBar) {
              bBar.style.width = `${Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100)).toFixed(1)}%`;
              bBar.dataset.phase = String(boss.phase || 1);
            }
          }
        }
      }

      // Show nearest active spawned enemy in standard target bar (or Sanctum Sentinel inside Sanctum)
      const activeSpawned = (gp.enemies || []).find((se) => se.alive);
      const inSanctum = !gp.progression?.world || gp.progression.world.regionId === 'arcane_sanctum';
      const focusedEnemy = activeSpawned || (inSanctum ? e : null);
      const enemyPanel = this.root.querySelector('.gp-enemy-panel');
      if (enemyPanel) enemyPanel.style.display = focusedEnemy ? 'block' : 'none';
      if (focusedEnemy) {
        const eNameEl = this.root.querySelector('[data-gp="enemy-name"]');
        if (eNameEl && focusedEnemy?.name) eNameEl.textContent = focusedEnemy.name;
        const ePct = Math.round((focusedEnemy.hp / Math.max(1, focusedEnemy.maxHp)) * 100);
        const sPct = Math.round((focusedEnemy.stagger / Math.max(1, focusedEnemy.staggerThreshold)) * 100);
        const eBar = this.root.querySelector('[data-gp="enemy-hp-bar"]');
        const sBar = this.root.querySelector('[data-gp="enemy-stagger-bar"]');
        const eTxt = this.root.querySelector('[data-gp="enemy-hp-text"]');
        const eSt = this.root.querySelector('[data-gp="enemy-state"]');
        const eLock = this.root.querySelector('[data-gp="enemy-lock"]');
        if (eBar) eBar.style.width = `${ePct}%`;
        if (sBar) sBar.style.width = `${sPct}%`;
        if (eTxt) eTxt.textContent = `${focusedEnemy.hp} / ${focusedEnemy.maxHp} HP`;
        if (eSt) eSt.textContent = focusedEnemy.alive ? focusedEnemy.state : 'DEFEATED';
        if (eLock) eLock.textContent = gp.targetingLocked ? 'LOCKED ON' : focusedEnemy.alive ? 'Tab: Lock Target' : 'Press E: Respawn';
      }

      const resistEl = this.root.querySelector('#gp-resist-pill');
      if (resistEl) {
        const rf = gp.resistanceFeedback;
        if (rf?.text) {
          resistEl.style.display = 'block';
          resistEl.textContent = rf.text;
          resistEl.style.color = rf.color || '#ffd166';
          resistEl.style.borderColor = rf.color || 'rgba(255, 209, 102, 0.55)';
        } else {
          resistEl.style.display = 'none';
        }
      }

      const noticeEl = this.root.querySelector('#gp-notice');
      if (noticeEl) {
        if (gp.notice) {
          noticeEl.textContent = gp.notice;
          noticeEl.style.display = 'block';
        } else {
          noticeEl.style.display = 'none';
        }
      }

      if (gp.progression) {
        this._latestProgSnap = gp.progression;
        this._updateProgressionHUD(gp.progression);
      }
      if (gp.magic) {
        this._updateMagicHUD(gp.magic, snapshot.audio);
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

  _updateProgressionHUD(prog) {
    // 1. Interaction Prompt Pill (memoized)
    const pr = prog.interaction?.prompt;
    const promptSig = pr ? `${pr.visible}|${pr.targetId}|${pr.locked}|${pr.actionText}` : 'none';
    if (promptSig !== this._lastPromptSig) {
      this._lastPromptSig = promptSig;
      const promptEl = this.root.querySelector('#gp-interact-prompt');
      if (promptEl) {
        if (pr?.visible) {
          promptEl.style.display = 'flex';
          promptEl.classList.toggle('locked', Boolean(pr.locked));
          const keyEl = promptEl.querySelector('[data-gp="prompt-key"]');
          const txtEl = promptEl.querySelector('[data-gp="prompt-text"]');
          if (keyEl) keyEl.textContent = pr.locked ? 'LOCKED' : pr.keyHint || 'E';
          if (txtEl) txtEl.textContent = pr.locked ? pr.actionText : `${pr.actionText} — ${pr.label}`;
        } else {
          promptEl.style.display = 'none';
        }
      }
    }

    // 2. Quest & Exploration Card + World Pill (memoized)
    if (prog.world) {
      const wSig = `${prog.world.regionId}|${prog.world.chapter}`;
      if (wSig !== this._lastWorldSig) {
        this._lastWorldSig = wSig;
        const regEl = this.root.querySelector('[data-gp="world-region"]');
        const chEl = this.root.querySelector('[data-gp="world-chapter"]');
        const pTitle = this.root.querySelector('[data-gp="pause-region-title"]');
        if (regEl) regEl.textContent = prog.world.regionName;
        if (chEl) chEl.textContent = prog.world.chapterTitle;
        if (pTitle) pTitle.textContent = prog.world.regionName;
      }
      if (this.worldMapUI?.isOpen && prog.world.map) {
        this.worldMapUI.render(prog.world.map);
      }
      if (this.questJournalUI?.isOpen) {
        this.questJournalUI.render({
          storyChapter: prog.world.chapter,
          quests: prog.world.allQuests || [],
          activeQuestId: prog.world.activeQuestId,
          loreIds: prog.world.loreIds || [],
          dialogueHistory: prog.world.dialogueHistory || []
        });
      }
    }

    const storyQuest =
      (prog.world?.allQuests || []).find((sq) => sq.id.startsWith('story_') && sq.status === 'active') ||
      (prog.world?.allQuests || []).find((sq) => sq.id.startsWith('story_')) ||
      prog.quest;

    const q =
      this._activeQuestTab === 'magic' && prog.magicQuest
        ? prog.magicQuest
        : this._activeQuestTab === 'gauntlet' && prog.gauntletQuest
          ? prog.gauntletQuest
          : this._activeQuestTab === 'story'
            ? storyQuest
            : prog.quest;
    const ex = prog.exploration;
    const cp = prog.checkpoint;
    const qSig = `${this._activeQuestTab}|${q?.status}|${q?.requiredCompleted}/${q?.requiredTotal}|${q?.optionalCompleted}|${q?.objectives?.map((o) => `${o.id}:${o.completed}:${o.currentCount}`).join(',')}|${ex?.discoveredCount}/${ex?.collectiblesFound}|${cp?.activeId}`;
    if (qSig !== this._lastQuestSig) {
      this._lastQuestSig = qSig;
      const qTitle = this.root.querySelector('[data-gp="quest-title"]');
      const qProg = this.root.querySelector('[data-gp="quest-progress"]');
      const qList = this.root.querySelector('[data-gp="quest-objectives"]');
      const exSum = this.root.querySelector('[data-gp="explore-summary"]');
      const cpSum = this.root.querySelector('[data-gp="checkpoint-summary"]');

      if (qTitle && q) {
        qTitle.textContent = q.status === 'completed' ? `${q.title} ✓` : q.title;
      }
      if (qProg && q) {
        qProg.textContent = q.status === 'completed' ? 'COMPLETE' : `${q.requiredCompleted} / ${q.requiredTotal}`;
      }
      if (qList && q) {
        qList.innerHTML = q.objectives
          .map(
            (o) =>
              `<div class="gp-quest-item ${o.completed ? 'done' : ''} ${o.optional ? 'optional' : ''}">` +
              `<span>${o.completed ? '✔' : o.optional ? '◇' : '○'}</span>` +
              `<span>${o.title}</span></div>`
          )
          .join('');
      }
      if (exSum && ex) {
        exSum.textContent = `Explored: ${ex.discoveredCount}/${ex.totalLocations} · Shards: ${ex.collectiblesFound}/${ex.totalCollectibles}`;
      }
      if (cpSum && cp) {
        cpSum.textContent = `Checkpoint: ${cp.activeId ? 'Attuned' : 'Spawn'}`;
      }
    }

    // 3. Toast Notification Banner (memoized)
    const toast = prog.toast;
    const toastSig = toast ? `${toast.title}|${toast.subtitle}` : '';
    if (toastSig !== this._lastToastSig) {
      this._lastToastSig = toastSig;
      const toastEl = this.root.querySelector('#gp-toast-banner');
      if (toastEl) {
        if (toast) {
          toastEl.style.display = 'block';
          const tTitle = toastEl.querySelector('[data-gp="toast-title"]');
          const tSub = toastEl.querySelector('[data-gp="toast-sub"]');
          if (tTitle) tTitle.textContent = toast.title;
          if (tSub) tSub.textContent = toast.subtitle || '';
        } else {
          toastEl.style.display = 'none';
        }
      }
    }

    // 4. Inventory UI sync while open
    if (this.inventoryUI?.open && prog.inventory) {
      const invSig = JSON.stringify(prog.inventory.slots);
      if (invSig !== this._lastInvSig) {
        this._lastInvSig = invSig;
        this.inventoryUI.render(prog.inventory);
      }
    }
  }

  _updateMagicHUD(magic, audioStats = null) {
    const mBar = this.root.querySelector('[data-gp="player-mana-bar"]');
    const mTxt = this.root.querySelector('[data-gp="player-mana-text"]');
    if (mBar) mBar.style.width = `${Math.round(magic.manaRatio * 100)}%`;
    if (mTxt) mTxt.textContent = `${magic.mana} / ${magic.maxMana} MP`;

    const chargeWrap = this.root.querySelector('#gp-charge-wrap');
    const chargeFill = this.root.querySelector('#gp-charge-fill');
    const chargeLabel = this.root.querySelector('#gp-charge-label');
    if (chargeWrap && chargeFill && chargeLabel) {
      if (magic.castState === 'CHARGING' || (magic.castState === 'PREPARING' && magic.chargeRatio > 0)) {
        chargeWrap.style.display = 'block';
        const pct = Math.round(magic.chargeRatio * 100);
        chargeFill.style.width = `${Math.max(12, pct)}%`;
        chargeLabel.textContent = `CHARGING ${pct}%`;
      } else {
        chargeWrap.style.display = 'none';
      }
    }

    const shieldPill = this.root.querySelector('#gp-shield-pill');
    if (shieldPill) {
      shieldPill.classList.toggle('active', Boolean(magic.shieldActive));
      shieldPill.classList.toggle('cooldown', !magic.shieldActive && magic.shieldCooldownRemaining > 0);
      shieldPill.textContent = magic.shieldActive
        ? `AEGIS ACTIVE · ${magic.shieldRemainingSec.toFixed(1)}s (${magic.shieldAbsorbRemaining})`
        : magic.shieldCooldownRemaining > 0
          ? `AEGIS · ${magic.shieldCooldownRemaining.toFixed(1)}s`
          : 'RMB / V · AEGIS READY';
    }

    if (audioStats) {
      const muteBtn = this.root.querySelector('#btn-audio-mute');
      if (muteBtn) muteBtn.textContent = audioStats.muted ? 'Audio: MUTED' : 'Audio: ON';
    }

    const sig = JSON.stringify(
      magic.spells.map((s) => `${s.id}:${s.unlocked}:${s.selected}:${s.cooldownRemaining}:${s.rank}:${s.affordable}`)
    );
    if (sig === this._lastMagicSig) return;
    this._lastMagicSig = sig;

    const slotsEl = this.root.querySelector('#gp-spell-slots');
    if (slotsEl) {
      slotsEl.innerHTML = magic.spells
        .map((s) => {
          const cdPct = Math.round((s.cooldownRatio || 0) * 100);
          return (
            `<button class="gp-spell-slot ${s.selected ? 'selected' : ''} ${s.unlocked ? '' : 'locked'}" ` +
            `data-spell-id="${s.id}" style="--slot-color:${s.colorPrimary}" title="${s.name}: ${s.description}">` +
            `<div class="gp-spell-cd" style="height:${cdPct}%"></div>` +
            `<div class="gp-spell-top"><span>[${s.slotIndex}] ${s.shortName.toUpperCase()}</span><span>R${s.rank}</span></div>` +
            `<div class="gp-spell-name">${s.name}</div>` +
            `<div class="gp-spell-sub"><span>${s.unlocked ? `${s.manaCost} MP` : 'LOCKED'}</span>` +
            `<span>${s.cooldownRemaining > 0 ? `${s.cooldownRemaining.toFixed(1)}s` : s.selected ? 'ACTIVE' : ''}</span></div>` +
            `</button>`
          );
        })
        .join('');

      slotsEl.querySelectorAll('[data-spell-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onSelectSpell?.(btn.getAttribute('data-spell-id'));
        });
      });
    }

    const spellbookEl = this.root.querySelector('#gp-pause-spellbook');
    if (spellbookEl) {
      spellbookEl.innerHTML = magic.spells
        .filter((s) => s.unlocked)
        .map(
          (s) =>
            `<div class="gp-spellbook-row">` +
            `<div><b style="color:${s.colorPrimary}">${s.name}</b> (Rank ${s.rank}/${s.maxRank})</div>` +
            `<button class="hud-btn" data-upgrade-spell="${s.id}" ${s.rank >= s.maxRank ? 'disabled' : ''}>` +
            `${s.rank >= s.maxRank ? 'MAXED' : 'Upgrade (1 Shard)'}</button></div>`
        )
        .join('');

      spellbookEl.querySelectorAll('[data-upgrade-spell]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onUpgradeSpell?.(btn.getAttribute('data-upgrade-spell'));
        });
      });
    }
  }

  dispose() {
    this.inventoryUI?.dispose();
    this.root?.remove();
    this.root = null;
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
