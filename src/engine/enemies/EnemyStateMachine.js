/**
 * Modular finite state machine governing Enemy AI lifecycle and interrupt priorities.
 */
export const ENEMY_STATES = Object.freeze({
  IDLE: Object.freeze({ id: 'IDLE', priority: 0, clip: 'Idle' }),
  ALERT: Object.freeze({ id: 'ALERT', priority: 1, clip: 'Idle' }),
  APPROACH: Object.freeze({ id: 'APPROACH', priority: 2, clip: 'Walk' }),
  ATTACK_PREP: Object.freeze({ id: 'ATTACK_PREP', priority: 4, clip: 'PrepareAttack' }),
  ATTACK_ACTIVE: Object.freeze({ id: 'ATTACK_ACTIVE', priority: 5, clip: 'Attack' }),
  ATTACK_RECOVERY: Object.freeze({ id: 'ATTACK_RECOVERY', priority: 4, clip: 'Idle' }),
  HIT_REACT: Object.freeze({ id: 'HIT_REACT', priority: 7, clip: 'HitReact' }),
  STAGGER: Object.freeze({ id: 'STAGGER', priority: 8, clip: 'Stagger' }),
  DEATH: Object.freeze({ id: 'DEATH', priority: 10, clip: 'Death', terminal: true })
});

export class EnemyStateMachine {
  /**
   * @param {{
   *   initialState?: string,
   *   onTransition?: (from: string, to: string, def: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.states = ENEMY_STATES;
    this.currentState = options.initialState ?? 'IDLE';
    this.previousState = null;
    this.stateElapsed = 0;
    this.locked = false;
    this.onTransition = options.onTransition ?? null;
  }

  getStateDef(stateId = this.currentState) {
    return this.states[stateId] || null;
  }

  transition(targetId, opts = {}) {
    const def = this.states[targetId];
    if (!def) return false;
    if (this.currentState === targetId && !opts.force) return false;

    const curr = this.states[this.currentState];
    if (curr?.terminal && !opts.force) return false;

    if (!opts.force && curr && (def.priority ?? 0) < (curr.priority ?? 0)) {
      if (
        this.currentState === 'ATTACK_PREP' ||
        this.currentState === 'ATTACK_ACTIVE' ||
        this.currentState === 'HIT_REACT' ||
        this.currentState === 'STAGGER'
      ) {
        return false;
      }
    }

    const prev = this.currentState;
    this.previousState = prev;
    this.currentState = targetId;
    this.stateElapsed = 0;
    this.locked = Boolean(def.terminal);
    this.onTransition?.(prev, targetId, def);
    return true;
  }

  stepTime(dt) {
    this.stateElapsed += dt;
  }

  reset(stateId = 'IDLE') {
    this.locked = false;
    this.transition(stateId, { force: true });
  }
}
