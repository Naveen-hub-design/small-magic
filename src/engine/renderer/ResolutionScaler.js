/**
 * Adaptive internal resolution scaler targeting 60 FPS with hysteresis
 * to avoid per-frame resolution oscillation.
 */
export class ResolutionScaler {
  /**
   * @param {{
   *   targetFps?: number,
   *   minScale?: number,
   *   maxScale?: number,
   *   initialScale?: number,
   *   enabled?: boolean
   * }} [options]
   */
  constructor(options = {}) {
    this.targetFps = options.targetFps ?? 60;
    this.minScale = options.minScale ?? 0.6;
    this.maxScale = options.maxScale ?? 1.0;
    this.currentScale = this._clamp(options.initialScale ?? 1.0);
    this.enabled = options.enabled ?? true;
    this.manualOverride = null;

    this._cooldownFrames = 0;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
    this._emaFrameMs = 1000 / this.targetFps;
  }

  _clamp(value) {
    return Math.max(this.minScale, Math.min(this.maxScale, Number(value.toFixed(3))));
  }

  configureFromProfile(profile, gpuTier) {
    this.targetFps = profile.targetFps ?? 60;
    const safeTierMin = Math.min(profile.maxScale, gpuTier?.minInternalScale ?? profile.minScale);
    const safeTierMax = Math.max(profile.minScale, gpuTier?.maxInternalScale ?? profile.maxScale);
    this.minScale = Math.max(profile.minScale, safeTierMin);
    this.maxScale = Math.min(profile.maxScale, safeTierMax);
    this.enabled = profile.adaptiveResolution !== false;
    this.currentScale = this._clamp(profile.initialScale);
    this._cooldownFrames = 20;
    this._overBudgetFrames = 0;
    this._underBudgetFrames = 0;
  }

  setManualScale(scale) {
    if (scale === null || scale === undefined) {
      this.manualOverride = null;
      return;
    }
    this.manualOverride = this._clamp(scale);
    this.currentScale = this.manualOverride;
  }

  getActiveScale() {
    return this.manualOverride ?? this.currentScale;
  }

  /**
   * Updates internal resolution scale based on observed frame duration (ms).
   * Returns `{ changed: boolean, scale: number }`.
   *
   * @param {number} frameTimeMs
   */
  update(frameTimeMs) {
    if (this.manualOverride !== null || !this.enabled) {
      return { changed: false, scale: this.getActiveScale() };
    }

    const clampedMs = Math.max(1, Math.min(200, frameTimeMs));
    this._emaFrameMs = this._emaFrameMs * 0.9 + clampedMs * 0.1;

    if (this._cooldownFrames > 0) {
      this._cooldownFrames -= 1;
      return { changed: false, scale: this.currentScale };
    }

    const targetMs = 1000 / this.targetFps;
    const upperThreshold = targetMs * 1.12; // ~18.7 ms at 60 FPS
    const lowerThreshold = targetMs * 0.78; // ~13.0 ms at 60 FPS

    if (this._emaFrameMs > upperThreshold) {
      this._overBudgetFrames += 1;
      this._underBudgetFrames = 0;
      if (this._overBudgetFrames >= 24 && this.currentScale > this.minScale) {
        const next = this._clamp(this.currentScale - 0.05);
        this._overBudgetFrames = 0;
        this._cooldownFrames = 45;
        if (next !== this.currentScale) {
          this.currentScale = next;
          return { changed: true, scale: this.currentScale };
        }
      }
    } else if (this._emaFrameMs < lowerThreshold) {
      this._underBudgetFrames += 1;
      this._overBudgetFrames = 0;
      if (this._underBudgetFrames >= 75 && this.currentScale < this.maxScale) {
        const next = this._clamp(this.currentScale + 0.04);
        this._underBudgetFrames = 0;
        this._cooldownFrames = 60;
        if (next !== this.currentScale) {
          this.currentScale = next;
          return { changed: true, scale: this.currentScale };
        }
      }
    } else {
      this._overBudgetFrames = Math.max(0, this._overBudgetFrames - 1);
      this._underBudgetFrames = Math.max(0, this._underBudgetFrames - 1);
    }

    return { changed: false, scale: this.currentScale };
  }
}
