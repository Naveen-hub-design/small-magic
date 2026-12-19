/**
 * Lightweight camera shake and FOV surge impulses driven by magic impacts and shield blocks
 * without adding extra full-screen shader passes or altering simulation rules.
 */
export class ScreenEffectManager {
  constructor(options = {}) {
    this.thirdPersonCamera = options.thirdPersonCamera ?? null;
    this.enabled = true;
    this.intensityScale = 1.0;
    this._fovImpulse = 0;
  }

  setCamera(thirdPersonCamera) {
    this.thirdPersonCamera = thirdPersonCamera;
  }

  setProfileQuality({ enabled = true, intensityScale = 1.0 } = {}) {
    this.enabled = Boolean(enabled);
    this.intensityScale = Math.max(0, Math.min(1.25, intensityScale));
  }

  triggerImpactShake(element = 'arcane', charged = false) {
    if (!this.enabled || !this.thirdPersonCamera?.addShake) return;
    const baseAmp =
      element === 'lightning'
        ? 0.24
        : element === 'fire'
        ? 0.20
        : element === 'arcane'
        ? 0.16
        : 0.12;
    const amp = baseAmp * (charged ? 1.55 : 1.0) * this.intensityScale;
    this.thirdPersonCamera.addShake(amp, charged ? 0.24 : 0.16);
  }

  triggerShieldBlockPulse(broken = false) {
    if (!this.enabled || !this.thirdPersonCamera?.addShake) return;
    this.thirdPersonCamera.addShake((broken ? 0.28 : 0.14) * this.intensityScale, 0.2);
  }

  triggerDashPulse() {
    if (!this.enabled) return;
    this._fovImpulse = 3.2 * this.intensityScale;
  }

  update(dt) {
    if (this._fovImpulse > 0.01) {
      this._fovImpulse = Math.max(0, this._fovImpulse - dt * 10.5);
    } else {
      this._fovImpulse = 0;
    }
  }

  getFovOffset() {
    return this._fovImpulse;
  }

  dispose() {
    this._fovImpulse = 0;
  }
}
