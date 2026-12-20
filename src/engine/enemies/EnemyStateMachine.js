/**
 * Reusable 14-state Enemy AI Finite State Machine supporting M4–M6 Sentinel legacy IDs
 * seamlessly alongside all M7 archetype & Boss states cleanly.
 *
 * Canonical M7 States (14):
 *  Idle, Patrol, DetectPlayer, Approach, MaintainDistance, TelegraphAttack,
 *  Attack, Recover, Dodge, Defend, Stagger, ApplyStatusEffect, Retreat, Dead
 */

export const AI_STATE_ALIASES = Object.freeze({
  IDLE: 'Idle',
  PATROL: 'Patrol',
  ALERT: 'DetectPlayer',
  DETECT_PLAYER: 'DetectPlayer',
  APPROACH: 'Approach',
  MAINTAIN_DISTANCE: 'MaintainDistance',
  ATTACK_PREP: 'TelegraphAttack',
  TELEGRAPH_ATTACK: 'TelegraphAttack',
  ATTACK_ACTIVE: 'Attack',
  ATTACK: 'Attack',
  ATTACK_RECOVERY: 'Recover',
  RECOVER: 'Recover',
  DODGE: 'Dodge',
  DEFEND: 'Defend',
  HIT_REACT: 'Stagger',
  STAGGER: 'Stagger',
  APPLY_STATUS_EFFECT: 'ApplyStatusEffect',
  RETREAT: 'Retreat',
  DEATH: 'Dead',
  DEAD: 'Dead'
});

export const ENEMY_STATES = Object.freeze({
  // M7 Canonical 14 States
  Idle: Object.freeze({ id: 'Idle', canonical: 'Idle', priority: 0, clip: 'Idle' }),
  Patrol: Object.freeze({ id: 'Patrol', canonical: 'Patrol', priority: 1, clip: 'Patrol' }),
  DetectPlayer: Object.freeze({ id: 'DetectPlayer', canonical: 'DetectPlayer', priority: 2, clip: 'Idle' }),
  Approach: Object.freeze({ id: 'Approach', canonical: 'Approach', priority: 2, clip: 'Walk' }),
  MaintainDistance: Object.freeze({ id: 'MaintainDistance', canonical: 'MaintainDistance', priority: 2, clip: 'Move' }),
  TelegraphAttack: Object.freeze({ id: 'TelegraphAttack', canonical: 'TelegraphAttack', priority: 4, clip: 'Telegraph' }),
  Attack: Object.freeze({ id: 'Attack', canonical: 'Attack', priority: 5, clip: 'Attack' }),
  Recover: Object.freeze({ id: 'Recover', canonical: 'Recover', priority: 4, clip: 'Recover' }),
  Dodge: Object.freeze({ id: 'Dodge', canonical: 'Dodge', priority: 6, clip: 'Dodge' }),
  Defend: Object.freeze({ id: 'Defend', canonical: 'Defend', priority: 5, clip: 'Defend' }),
  Stagger: Object.freeze({ id: 'Stagger', canonical: 'Stagger', priority: 8, clip: 'Stagger' }),
  ApplyStatusEffect: Object.freeze({ id: 'ApplyStatusEffect', canonical: 'ApplyStatusEffect', priority: 5, clip: 'Cast' }),
  Retreat: Object.freeze({ id: 'Retreat', canonical: 'Retreat', priority: 5, clip: 'Retreat' }),
  Dead: Object.freeze({ id: 'Dead', canonical: 'Dead', priority: 10, clip: 'Death', terminal: true }),

  // M4–M6 Legacy Keys preserved seamlessly
  IDLE: Object.freeze({ id: 'IDLE', canonical: 'Idle', priority: 0, clip: 'Idle' }),
  ALERT: Object.freeze({ id: 'ALERT', canonical: 'DetectPlayer', priority: 1, clip: 'Idle' }),
  APPROACH: Object.freeze({ id: 'APPROACH', canonical: 'Approach', priority: 2, clip: 'Walk' }),
  ATTACK_PREP: Object.freeze({ id: 'ATTACK_PREP', canonical: 'TelegraphAttack', priority: 4, clip: 'PrepareAttack' }),
  ATTACK_ACTIVE: Object.freeze({ id: 'ATTACK_ACTIVE', canonical: 'Attack', priority: 5, clip: 'Attack' }),
  ATTACK_RECOVERY: Object.freeze({ id: 'ATTACK_RECOVERY', canonical: 'Recover', priority: 4, clip: 'Idle' }),
  HIT_REACT: Object.freeze({ id: 'HIT_REACT', canonical: 'Stagger', priority: 7, clip: 'HitReact' }),
  STAGGER: Object.freeze({ id: 'STAGGER', canonical: 'Stagger', priority: 8, clip: 'Stagger' }),
  DEATH: Object.freeze({ id: 'DEATH', canonical: 'Dead', priority: 10, clip: 'Death', terminal: true })
});

export const CANONICAL_AI_STATES = Object.freeze([
  'Idle',
  'Patrol',
  'DetectPlayer',
  'Approach',
  'MaintainDistance',
  'TelegraphAttack',
  'Attack',
  'Recover',
  'Dodge',
  'Defend',
  'Stagger',
  'ApplyStatusEffect',
  'Retreat',
  'Dead'
]);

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

  getCanonicalState(stateId = this.currentState) {
    return this.states[stateId]?.canonical ?? AI_STATE_ALIASES[stateId] ?? stateId;
  }

  getStateDef(stateId = this.currentState) {
    return this.states[stateId] || null;
  }

  transition(targetId, opts = {}) {
    if (this.locked) return false;
    const def = this.states[targetId];
    if (!def) return false;
    if (this.currentState === targetId && !opts.force) return false;

    const curr = this.states[this.currentState];
    if (curr?.terminal) return false;

    const activeCanon = curr?.canonical;
    if (!opts.force && curr && (def.priority ?? 0) < (curr.priority ?? 0)) {
      if (
        activeCanon === 'TelegraphAttack' ||
        activeCanon === 'Attack' ||
        activeCanon === 'Dodge' ||
        activeCanon === 'Defend' ||
        activeCanon === 'Stagger'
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
    const def = this.states[stateId] || this.states.IDLE;
    this.previousState = this.currentState;
    this.currentState = def.id;
    this.stateElapsed = 0;
    this.onTransition?.(this.previousState, this.currentState, def);
  }
}
