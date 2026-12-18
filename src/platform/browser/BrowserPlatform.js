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
    return { renderer, profile, gpuTier };
  }

  async start() {
    const query = BrowserPlatform.parseQueryOptions();

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'magic-viewport';
    this.mountElement.appendChild(this.canvas);

    this.hud = new BenchmarkHUD(this.mountElement, {
      onProfileChange: (profileId) => {
        this.engine?.applyGraphicsProfile(profileId);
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
      onTelemetry: (snapshot) => {
        this.hud.updateTelemetry(snapshot, this.engine.capabilities);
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

    this._resizeHandler = () => {
      this.engine.resize(
        this.mountElement.clientWidth || window.innerWidth,
        this.mountElement.clientHeight || window.innerHeight,
        window.devicePixelRatio || 1
      );
    };
    window.addEventListener('resize', this._resizeHandler);

    this._keyHandler = (e) => {
      if (e.key === 'h' || e.key === 'H') {
        this.hud.setVisible(!this.hud.visible);
      } else if (e.key === 'f' || e.key === 'F') {
        this.toggleFullscreen();
      } else if (e.key === 'c' || e.key === 'C') {
        const nextMode = this.engine.cameraMode === 'cinematic' ? 'orbit' : 'cinematic';
        this.engine.setCameraMode(nextMode);
        this.hud.setCameraModeActive(nextMode);
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    this.canvas.addEventListener('click', (e) => {
      this.engine?.handlePointerClick(e.clientX, e.clientY);
    });

    // Expose deterministic QA bridge for Playwright & developer telemetry
    window.__MAGIC_ENGINE__ = {
      getDiagnostics: () => this.engine.getEngineDiagnostics(),
      runBenchmark: (sec = 3) => this.engine.runBenchmark(sec),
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
      triggerWaterRipple: (x, z, strength) => this.engine.triggerWaterRipple(x, z, strength)
    };

    this.engine.start();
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
    if (this._keyHandler) window.removeEventListener('keydown', this._keyHandler);
    this.engine?.dispose();
  }
}
