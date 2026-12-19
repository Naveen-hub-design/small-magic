/**
 * Reusable data-driven character animation state machine.
 * Decoupled from Three.js scene objects so it can drive Hero, Enemies, and Bosses.
 */

export const HERO_ANIMATION_STATES = Object.freeze({
  Idle_Breathing: { loop: true, fade: 0.28, priority: 0, expression: 'Smile', expWeight: 0.14 },
  Idle_Alert: { loop: true, fade: 0.24, priority: 1, expression: 'CastFocus', expWeight: 0.22 },
  Walk: { loop: true, fade: 0.22, priority: 2, locomotion: true, baseSpeed: 1.70 },
  Run: { loop: true, fade: 0.18, priority: 2, locomotion: true, baseSpeed: 4.40 },
  Sprint: { loop: true, fade: 0.16, priority: 2, locomotion: true, baseSpeed: 6.80, expression: 'Effort', expWeight: 0.35 },
  Move_Start: { loop: false, fade: 0.12, priority: 3, next: 'Walk' },
  Move_Stop: { loop: false, fade: 0.16, priority: 3, next: 'Idle_Breathing' },
  Jump_Start: { loop: false, fade: 0.08, priority: 5, next: 'Jump_Loop', expression: 'Effort', expWeight: 0.55 },
  Jump_Loop: { loop: true, fade: 0.14, priority: 5, expression: 'Effort', expWeight: 0.30 },
  Land: { loop: false, fade: 0.10, priority: 5, next: 'Idle_Alert', expression: 'Effort', expWeight: 0.35 },
  Fall: { loop: true, fade: 0.16, priority: 5, expression: 'CastFocus', expWeight: 0.45 },
  Turn_Left: { loop: false, fade: 0.14, priority: 3, next: 'Idle_Alert' },
  Turn_Right: { loop: false, fade: 0.14, priority: 3, next: 'Idle_Alert' },
  Dodge: { loop: false, fade: 0.09, priority: 7, next: 'Idle_Alert', expression: 'Effort', expWeight: 0.70 },
  Attack_Staff: { loop: false, fade: 0.10, priority: 6, next: 'Idle_Alert', expression: 'Effort', expWeight: 0.65 },
  Attack_Melee: { loop: false, fade: 0.10, priority: 6, next: 'Idle_Alert', expression: 'Effort', expWeight: 0.65 },
  Spell_Prepare: { loop: false, fade: 0.14, priority: 6, next: 'Spell_Charge', expression: 'CastFocus', expWeight: 0.75 },
  Spell_Charge: { loop: true, fade: 0.18, priority: 6, expression: 'CastFocus', expWeight: 0.85 },
  Spell_Cast: { loop: false, fade: 0.08, priority: 7, next: 'Spell_Release', expression: 'Effort', expWeight: 0.80 },
  Spell_Release: { loop: false, fade: 0.16, priority: 6, next: 'Idle_Alert', expression: 'CastFocus', expWeight: 0.40 },
  Hit_React: { loop: false, fade: 0.07, priority: 8, next: 'Idle_Alert', expression: 'HitWince', expWeight: 0.90 },
  Stagger: { loop: false, fade: 0.10, priority: 8, next: 'Idle_Alert', expression: 'HitWince', expWeight: 0.95 },
  Knockdown: { loop: false, fade: 0.12, priority: 9, next: 'Idle_Alert', expression: 'HitWince', expWeight: 1.0 },
  Death: { loop: false, fade: 0.18, priority: 10, terminal: true, expression: 'HitWince', expWeight: 0.85 },
  Victory: { loop: false, fade: 0.22, priority: 7, next: 'Idle_Breathing', expression: 'Smile', expWeight: 0.85 }
});

export const HERO_MAGIC_ANIMATION_STATES = Object.freeze({
  Cast_Fire: { loop: false, fade: 0.08, priority: 7, next: 'Idle_Alert', fallbackClip: 'Spell_Cast', expression: 'Effort', expWeight: 0.86 },
  Cast_Ice: { loop: false, fade: 0.08, priority: 7, next: 'Idle_Alert', fallbackClip: 'Spell_Cast', expression: 'CastFocus', expWeight: 0.86 },
  Cast_Lightning: { loop: false, fade: 0.08, priority: 7, next: 'Idle_Alert', fallbackClip: 'Spell_Cast', expression: 'Effort', expWeight: 0.92 },
  Cast_Arcane: { loop: false, fade: 0.09, priority: 7, next: 'Idle_Alert', fallbackClip: 'Spell_Cast', expression: 'CastFocus', expWeight: 0.84 },
  Shield_Activate: { loop: false, fade: 0.08, priority: 8, next: 'Idle_Alert', fallbackClip: 'Spell_Prepare', expression: 'CastFocus', expWeight: 0.88 },
  Shield_React: { loop: false, fade: 0.06, priority: 8, next: 'Idle_Alert', fallbackClip: 'Spell_Prepare', expression: 'Effort', expWeight: 0.72 }
});

export class AnimationStateMachine {
  /**
   * @param {{
   *   states?: Record<string, any>,
   *   initialState?: string,
   *   onTransition?: (from: string, to: string, fadeSec: number, def: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.states = { ...(options.states ?? HERO_ANIMATION_STATES) };
    this.currentState = options.initialState ?? 'Idle_Breathing';
    this.previousState = null;
    this.stateElapsed = 0;
    this.locked = false;
    this.combatStance = false;
    this.onTransition = options.onTransition ?? null;
    this.transitionCount = 0;
  }

  getStateDef(stateName = this.currentState) {
    return this.states[stateName] || null;
  }

  getAvailableStates() {
    return Object.keys(this.states);
  }

  registerStates(extraStates = {}) {
    for (const [k, v] of Object.entries(extraStates)) {
      if (k && v) this.states[k] = v;
    }
  }

  /**
   * Requests a smooth transition to `targetState`.
   *
   * @param {string} targetState
   * @param {{ force?: boolean, fadeOverride?: number }} [opts]
   */
  requestTransition(targetState, opts = {}) {
    const def = this.states[targetState];
    if (!def) return false;
    if (this.currentState === targetState && !opts.force) return false;

    const currDef = this.states[this.currentState];
    if (currDef?.terminal && !opts.force) {
      return false;
    }

    if (this.locked && !opts.force) {
      // Higher priority interrupts (Hit/Stagger/Death) can preempt active action states
      if ((def.priority ?? 0) <= (currDef?.priority ?? 0)) {
        return false;
      }
    }

    const prev = this.currentState;
    const fadeSec = opts.fadeOverride ?? def.fade ?? 0.20;
    this.previousState = prev;
    this.currentState = targetState;
    this.stateElapsed = 0;
    this.locked = Boolean(def.terminal);
    this.transitionCount += 1;

    this.onTransition?.(prev, targetState, fadeSec, def);
    return true;
  }

  /**
   * Resolves locomotion state cleanly from movement speed, sprinting flag, and grounded status.
   *
   * @param {{ speed: number, sprint?: boolean, grounded?: boolean, verticalVel?: number, combat?: boolean }} params
   */
  updateLocomotion(params) {
    const speed = params.speed ?? 0;
    const grounded = params.grounded !== false;
    const vY = params.verticalVel ?? 0;
    this.combatStance = Boolean(params.combat);

    const currDef = this.states[this.currentState];
    if (currDef?.terminal) return this.currentState;

    // Preserve active non-looping action clips until they finish
    if (!currDef?.loop && !currDef?.locomotion && this.currentState !== 'Land') {
      return this.currentState;
    }

    if (!grounded) {
      if (vY > 0.35 && this.currentState !== 'Jump_Start') {
        this.requestTransition('Jump_Loop');
      } else if (vY <= -1.2) {
        this.requestTransition('Fall');
      }
      return this.currentState;
    }

    if (this.currentState === 'Jump_Loop' || this.currentState === 'Fall') {
      this.requestTransition('Land');
      return this.currentState;
    }

    if (speed > 5.4) {
      this.requestTransition('Sprint');
    } else if (speed > 2.8) {
      this.requestTransition('Run');
    } else if (speed > 0.25) {
      this.requestTransition('Walk');
    } else {
      const targetIdle = this.combatStance ? 'Idle_Alert' : 'Idle_Breathing';
      if (this.currentState !== targetIdle && currDef?.loop) {
        this.requestTransition(targetIdle);
      }
    }

    return this.currentState;
  }

  /**
   * Advances state clock and fires automatic follow-up transitions when one-shot clips complete.
   *
   * @param {number} dtSeconds
   * @param {number} [activeClipDuration]
   */
  step(dtSeconds, activeClipDuration = 0) {
    this.stateElapsed += dtSeconds;
    const def = this.states[this.currentState];
    if (!def || def.loop || def.terminal) return this.currentState;

    if (activeClipDuration > 0 && this.stateElapsed >= Math.max(0.05, activeClipDuration - (def.fade ?? 0.14) * 0.45)) {
      const fallback = def.next || (this.combatStance ? 'Idle_Alert' : 'Idle_Breathing');
      if (fallback === 'Idle_Alert' && !this.combatStance && def.next === 'Idle_Alert') {
        this.requestTransition('Idle_Breathing', { force: true });
      } else {
        this.requestTransition(fallback, { force: true });
      }
    }

    return this.currentState;
  }

  reset(initialState = 'Idle_Breathing') {
    this.locked = false;
    this.requestTransition(initialState, { force: true, fadeOverride: 0.15 });
  }
}
