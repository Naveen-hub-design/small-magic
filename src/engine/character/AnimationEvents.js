/**
 * Normalized clip-frame event registry & deterministic runtime dispatcher.
 * Supports footsteps, melee impact windows, spell charge/release triggers,
 * dodge impulses, and landing cues across looping and one-shot clips.
 */
export const DEFAULT_HERO_ANIMATION_EVENTS = Object.freeze({
  Walk: [
    { timeNorm: 0.05, name: 'footstep_l', payload: { foot: 'L', weight: 0.65 } },
    { timeNorm: 0.55, name: 'footstep_r', payload: { foot: 'R', weight: 0.65 } }
  ],
  Run: [
    { timeNorm: 0.04, name: 'footstep_l', payload: { foot: 'L', weight: 0.9 } },
    { timeNorm: 0.54, name: 'footstep_r', payload: { foot: 'R', weight: 0.9 } }
  ],
  Sprint: [
    { timeNorm: 0.03, name: 'footstep_l', payload: { foot: 'L', weight: 1.0 } },
    { timeNorm: 0.53, name: 'footstep_r', payload: { foot: 'R', weight: 1.0 } }
  ],
  Land: [{ timeNorm: 0.08, name: 'land_impact', payload: { heavy: true } }],
  Jump_Start: [{ timeNorm: 0.48, name: 'jump_launch', payload: { impulseY: 6.2 } }],
  Dodge: [
    { timeNorm: 0.10, name: 'dodge_dash_start', payload: { speedMult: 1.9 } },
    { timeNorm: 0.72, name: 'dodge_dash_end', payload: {} }
  ],
  Attack_Staff: [
    { timeNorm: 0.30, name: 'attack_swing_start', payload: { socket: 'Socket_Staff_R' } },
    { timeNorm: 0.48, name: 'attack_hit_window', payload: { damageType: 'arcane_strike' } },
    { timeNorm: 0.72, name: 'attack_swing_end', payload: {} }
  ],
  Attack_Melee: [
    { timeNorm: 0.32, name: 'melee_strike_start', payload: { socket: 'Socket_Cast_L' } },
    { timeNorm: 0.50, name: 'melee_hit_window', payload: { damageType: 'arcane_palm' } }
  ],
  Spell_Prepare: [{ timeNorm: 0.25, name: 'spell_sigil_open', payload: { socket: 'Socket_Cast_L' } }],
  Spell_Charge: [{ timeNorm: 0.50, name: 'spell_charge_pulse', payload: { socket: 'Socket_Cast_L' } }],
  Spell_Cast: [
    { timeNorm: 0.36, name: 'spell_release', payload: { socket: 'Socket_Cast_Center' } },
    { timeNorm: 0.75, name: 'spell_followthrough', payload: {} }
  ],
  Spell_Release: [
    { timeNorm: 0.24, name: 'spell_release', payload: { socket: 'Socket_Cast_R', charged: true } }
  ],
  Cast_Fire: [
    { timeNorm: 0.34, name: 'spell_release', payload: { socket: 'Socket_Cast_R', element: 'fire' } }
  ],
  Cast_Ice: [
    { timeNorm: 0.30, name: 'spell_release', payload: { socket: 'Socket_Cast_R', element: 'ice' } }
  ],
  Cast_Lightning: [
    { timeNorm: 0.28, name: 'spell_release', payload: { socket: 'Socket_Cast_R', element: 'lightning' } }
  ],
  Cast_Arcane: [
    { timeNorm: 0.36, name: 'spell_release', payload: { socket: 'Socket_Cast_Center', element: 'arcane' } }
  ],
  Shield_Activate: [
    { timeNorm: 0.22, name: 'shield_barrier_open', payload: { socket: 'Socket_Cast_Center' } }
  ],
  Shield_React: [
    { timeNorm: 0.15, name: 'shield_deflect', payload: { socket: 'Socket_Cast_Center' } }
  ],
  Death: [{ timeNorm: 0.78, name: 'death_collapse', payload: {} }]
});

/**
 * Dispatches normalized timeline events reliably even with variable frame deltas or cyclic wrap-around.
 */
export class AnimationEvents {
  /**
   * @param {Record<string, Array<{ timeNorm: number, name: string, payload?: Record<string, any> }>>} [initialTable]
   */
  constructor(initialTable = DEFAULT_HERO_ANIMATION_EVENTS) {
    /** @type {Map<string, Array<{ timeNorm: number, name: string, payload?: Record<string, any> }>>} */
    this.eventsByClip = new Map();
    /** @type {Set<(evt: { clip: string, name: string, timeNorm: number, payload: Record<string, any> }) => void>} */
    this.listeners = new Set();
    /** @type {Map<string, number>} */
    this._lastNormalizedByClip = new Map();

    for (const [clip, list] of Object.entries(initialTable)) {
      this.registerClipEvents(clip, list);
    }
  }

  /**
   * Registers events for a clip name, sorted ascending by normalized frame position.
   *
   * @param {string} clipName
   * @param {Array<{ timeNorm: number, name: string, payload?: Record<string, any> }>} eventList
   */
  registerClipEvents(clipName, eventList) {
    const sorted = [...eventList]
      .map((e) => ({
        timeNorm: Math.max(0, Math.min(1, e.timeNorm)),
        name: e.name,
        payload: e.payload ? { ...e.payload } : {}
      }))
      .sort((a, b) => a.timeNorm - b.timeNorm);
    this.eventsByClip.set(clipName, sorted);
  }

  /**
   * Subscribes a listener callback returning an unsubscribe function.
   *
   * @param {(evt: { clip: string, name: string, timeNorm: number, payload: Record<string, any> }) => void} listener
   */
  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  resetClipCursor(clipName, startNorm = 0) {
    this._lastNormalizedByClip.set(clipName, startNorm);
  }

  /**
   * Evaluates and fires any events crossed between previous normalized time and `currNorm`.
   *
   * @param {string} clipName
   * @param {number} currNorm Normalized [0, 1] clip time
   * @param {boolean} isLooping Whether clip wraps around at 1 -> 0
   * @returns {Array<{ clip: string, name: string, timeNorm: number, payload: Record<string, any> }>}
   */
  evaluate(clipName, currNorm, isLooping = true) {
    const events = this.eventsByClip.get(clipName);
    const wrapped = Math.max(0, Math.min(1, currNorm));
    const prev = this._lastNormalizedByClip.get(clipName) ?? 0;
    this._lastNormalizedByClip.set(clipName, wrapped);

    if (!events || events.length === 0) return [];

    const fired = [];
    const didWrap = isLooping && wrapped < prev;

    for (const evt of events) {
      const crossed = didWrap
        ? evt.timeNorm > prev || evt.timeNorm <= wrapped
        : evt.timeNorm > prev && evt.timeNorm <= wrapped;

      if (crossed) {
        const record = {
          clip: clipName,
          name: evt.name,
          timeNorm: evt.timeNorm,
          payload: evt.payload
        };
        fired.push(record);
        for (const fn of this.listeners) {
          fn(record);
        }
      }
    }

    return fired;
  }

  dispose() {
    this.listeners.clear();
    this._lastNormalizedByClip.clear();
  }
}
