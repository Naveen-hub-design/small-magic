import { PROFILE_ORDER, getGraphicsProfile } from '../config/GraphicsProfiles.js';

/**
 * Monitors sustained rendering frame times and performs gradual visual-only
 * quality step-downs/recoveries without ever altering physics, gameplay speed,
 * combat timings, or simulation behavior. Respects manual user overrides.
 */
export class AdaptiveQualityController {
  /**
   * @param {{
   *   initialProfileId?: string,
   *   manualOverride?: boolean,
   *   targetFps?: number,
   *   onProfileStep?: (nextProfileId: string, reason: string) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.activeProfileId = getGraphicsProfile(options.initialProfileId || 'HIGH').id;
    this.manualOverride = Boolean(options.manualOverride);
    this.autoEnabled = !this.manualOverride;
    this.targetFps = options.targetFps ?? 60;
    this.onProfileStep = options.onProfileStep ?? null;

    this._emaFrameMs = 1000 / this.targetFps;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
    this._cooldownFrames = 120;
    this.stepHistory = [];
  }

  setManualProfile(profileId) {
    this.activeProfileId = getGraphicsProfile(profileId).id;
    this.manualOverride = true;
    this.autoEnabled = false;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
  }

  setAutoEnabled(enabled) {
    this.autoEnabled = Boolean(enabled);
    this.manualOverride = !this.autoEnabled;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
    this._cooldownFrames = 60;
  }

  syncProfile(profileId) {
    this.activeProfileId = getGraphicsProfile(profileId).id;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
    this._cooldownFrames = 90;
  }

  /**
   * Evaluates latest frame duration & active internal scale, adjusting visual profile
   * only when sustained frame time exceeds budget even after resolution scaler attenuation.
   *
   * @param {number} frameTimeMs
   * @param {number} activeResolutionScale
   * @param {number} minResolutionScale
   */
  update(frameTimeMs, activeResolutionScale = 1, minResolutionScale = 0.6) {
    if (!this.autoEnabled || this.manualOverride) {
      return { changed: false, profileId: this.activeProfileId };
    }

    const safeMs = Math.max(1, Math.min(200, frameTimeMs));
    this._emaFrameMs = this._emaFrameMs * 0.92 + safeMs * 0.08;

    if (this._cooldownFrames > 0) {
      this._cooldownFrames -= 1;
      return { changed: false, profileId: this.activeProfileId };
    }

    const targetMs = 1000 / this.targetFps;
    const idx = PROFILE_ORDER.indexOf(this.activeProfileId);

    // Step down if consistently over ~21ms AND resolution scaler has already scaled near its floor
    const resNearFloor = activeResolutionScale <= minResolutionScale + 0.08;
    if (this._emaFrameMs > targetMs * 1.28 && resNearFloor && idx > 0) {
      this._overBudgetFrames += 1;
      this._underBudgetFrames = 0;
      if (this._overBudgetFrames >= 90) {
        const nextId = PROFILE_ORDER[idx - 1];
        this.activeProfileId = nextId;
        this._overBudgetFrames = 0;
        this._cooldownFrames = 240;
        this.stepHistory.push({ from: PROFILE_ORDER[idx], to: nextId, emaMs: Number(this._emaFrameMs.toFixed(2)) });
        this.onProfileStep?.(nextId, 'sustained_frame_time_over_budget');
        return { changed: true, profileId: nextId, direction: 'down' };
      }
    } else if (this._emaFrameMs < targetMs * 0.72 && idx < PROFILE_ORDER.length - 1) {
      // Only step up conservatively when plenty of thermal/frame headroom remains
      this._underBudgetFrames += 1;
      this._overBudgetFrames = 0;
      if (this._underBudgetFrames >= 300) {
        const nextId = PROFILE_ORDER[idx + 1];
        this.activeProfileId = nextId;
        this._underBudgetFrames = 0;
        this._cooldownFrames = 300;
        this.stepHistory.push({ from: PROFILE_ORDER[idx], to: nextId, emaMs: Number(this._emaFrameMs.toFixed(2)) });
        this.onProfileStep?.(nextId, 'headroom_recovery');
        return { changed: true, profileId: nextId, direction: 'up' };
      }
    } else {
      this._overBudgetFrames = Math.max(0, this._overBudgetFrames - 1);
      this._underBudgetFrames = Math.max(0, this._underBudgetFrames - 1);
    }

    return { changed: false, profileId: this.activeProfileId };
  }

  getState() {
    return {
      activeProfileId: this.activeProfileId,
      autoEnabled: this.autoEnabled,
      manualOverride: this.manualOverride,
      emaFrameMs: Number(this._emaFrameMs.toFixed(2)),
      stepsTaken: this.stepHistory.length
    };
  }
}
