import { ASTRAL_WARDEN_PHASES } from './BossDefinition.js';

/**
 * Evaluates gameplay-state HP thresholds cleanly (never animation frame timing) to drive
 * Boss phases:
 *   Phase 1 — Awakening (> 65% HP)
 *   Phase 2 — Astral Power (30%..65% HP)
 *   Phase 3 — Final Convergence (<= 30% HP)
 */
export class BossPhaseManager {
  /**
   * @param {{
   *   phases?: readonly any[],
   *   transitionDurationSec?: number,
   *   onPhaseChanged?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.phases = options.phases ?? ASTRAL_WARDEN_PHASES;
    this.transitionDurationSec = options.transitionDurationSec ?? 1.25;
    this.onPhaseChanged = options.onPhaseChanged ?? null;

    this.currentPhaseIndex = 0;
    this.transitionRemaining = 0;
    this.highestReachedPhase = 1;
  }

  get currentPhase() {
    return this.phases[this.currentPhaseIndex] || this.phases[0];
  }

  get phaseNumber() {
    return this.currentPhase.phase;
  }

  get isTransitioning() {
    return this.transitionRemaining > 0;
  }

  /**
   * Evaluates current HP ratio (`currentHp / maxHp`) and advances phase monotonically if threshold crossed.
   */
  evaluateHealthRatio(hpRatio) {
    const cleanRatio = Number.isFinite(hpRatio) ? Math.max(0, Math.min(1, hpRatio)) : 1;
    let targetIdx = 0;
    for (let i = 0; i < this.phases.length; i++) {
      if (cleanRatio > this.phases[i].minHpRatioExclusive) {
        targetIdx = i;
        break;
      }
      targetIdx = i;
    }

    // Phases advance forward cleanly during combat
    if (targetIdx > this.currentPhaseIndex) {
      const prev = this.currentPhase;
      this.currentPhaseIndex = targetIdx;
      const next = this.currentPhase;
      this.highestReachedPhase = Math.max(this.highestReachedPhase, next.phase);
      this.transitionRemaining = this.transitionDurationSec;
      const info = {
        fromPhase: prev.phase,
        toPhase: next.phase,
        phaseId: next.id,
        phaseName: next.name,
        hpRatio: Number(cleanRatio.toFixed(3))
      };
      this.onPhaseChanged?.(info);
      return info;
    }

    return null;
  }

  update(dt) {
    if (this.transitionRemaining > 0) {
      this.transitionRemaining = Math.max(0, this.transitionRemaining - dt);
    }
  }

  reset() {
    this.currentPhaseIndex = 0;
    this.transitionRemaining = 0;
    this.highestReachedPhase = 1;
  }
}
