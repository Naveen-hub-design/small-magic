import * as THREE from 'three';

/**
 * Reusable skeleton clip & crossfade animator for standard enemies and bosses.
 * Supports smooth blending, time-scale modulation (CHILL_SLOW), clip alias resolution,
 * normalized timeline events, and deterministic cleanup.
 */
export class EnemyAnimationController {
  /**
   * @param {{
   *   root: THREE.Object3D,
   *   clips: THREE.AnimationClip[],
   *   initialClip?: string
   * }} options
   */
  constructor(options) {
    this.root = options.root;
    this.mixer = new THREE.AnimationMixer(this.root);
    /** @type {Map<string, THREE.AnimationClip>} */
    this.clips = new Map();
    /** @type {Map<string, THREE.AnimationAction>} */
    this.actions = new Map();

    const oneShotRegex = /^(Attack|Telegraph|PrepareAttack|Cast|PhaseShift|HitReact|Stagger|Death|Dodge|Defend|ApplyStatus)/i;
    for (const clip of options.clips || []) {
      if (!clip?.name) continue;
      this.clips.set(clip.name, clip);
      const action = this.mixer.clipAction(clip);
      if (oneShotRegex.test(clip.name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions.set(clip.name, action);
    }

    this.currentAction = null;
    this.currentClipName = null;
    this.timeScale = 1.0;

    const first = options.initialClip || 'Idle';
    this.play(first, 0.08, { force: true });
  }

  _resolveClipName(requested) {
    if (!requested) return null;
    if (this.actions.has(requested)) return requested;

    const fallbacks = {
      Patrol: ['Patrol', 'Walk', 'Move', 'Idle'],
      Approach: ['Run', 'Walk', 'Move', 'Idle'],
      Move: ['Move', 'Run', 'Walk', 'Idle'],
      Run: ['Run', 'Walk', 'Move', 'Idle'],
      Walk: ['Walk', 'Move', 'Run', 'Idle'],
      DetectPlayer: ['Detect', 'Alert', 'Idle'],
      MaintainDistance: ['Walk', 'Move', 'Idle'],
      Retreat: ['Retreat', 'Run', 'Walk', 'Move', 'Idle'],
      Telegraph: ['Telegraph', 'Telegraph_Sweep', 'PrepareAttack', 'Idle'],
      TelegraphAttack: ['Telegraph', 'Telegraph_Sweep', 'PrepareAttack', 'Idle'],
      PrepareAttack: ['PrepareAttack', 'Telegraph', 'Telegraph_Sweep', 'Idle'],
      Attack: ['Attack', 'Attack_Heavy', 'Attack_Combo', 'Cast', 'Cast_Astral'],
      Cast: ['Cast', 'Cast_Astral', 'Attack'],
      Recover: ['Recover', 'Idle'],
      Dodge: ['Dodge', 'Run', 'Idle'],
      Defend: ['Defend', 'Idle'],
      ApplyStatus: ['ApplyStatus', 'Cast', 'Idle'],
      Stagger: ['Stagger', 'HitReact', 'Idle'],
      HitReact: ['HitReact', 'Stagger', 'Idle'],
      Death: ['Death'],
      Dead: ['Death']
    }[requested] || [requested, 'Idle'];

    for (const candidate of fallbacks) {
      if (this.actions.has(candidate)) return candidate;
    }
    return this.actions.keys().next().value ?? null;
  }

  play(clipName, fadeSec = 0.14, { force = false } = {}) {
    const resolved = this._resolveClipName(clipName);
    if (!resolved) return false;
    const next = this.actions.get(resolved);
    if (!next) return false;
    if (this.currentClipName === resolved && !force) return true;

    next.enabled = true;
    next.reset();
    next.setEffectiveTimeScale(this.timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentAction && this.currentAction !== next) {
      next.crossFadeFrom(this.currentAction, Math.max(0.04, fadeSec), true);
    }
    this.currentAction = next;
    this.currentClipName = resolved;
    return true;
  }

  setTimeScale(scale) {
    this.timeScale = Math.max(0.1, Math.min(2.5, scale));
    if (this.currentAction) {
      this.currentAction.setEffectiveTimeScale(this.timeScale);
    }
  }

  update(dtSeconds) {
    this.mixer.update(Math.max(0, dtSeconds) * this.timeScale);
  }

  getClipNames() {
    return Array.from(this.clips.keys());
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.actions.clear();
    this.clips.clear();
    this.currentAction = null;
    this.currentClipName = null;
  }
}
