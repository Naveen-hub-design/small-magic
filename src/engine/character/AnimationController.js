import * as THREE from 'three';
import { AnimationEvents, DEFAULT_HERO_ANIMATION_EVENTS } from './AnimationEvents.js';
import {
  AnimationStateMachine,
  HERO_ANIMATION_STATES,
  HERO_MAGIC_ANIMATION_STATES
} from './AnimationStateMachine.js';

/**
 * Orchestrates smooth glTF clip playback, state-machine transitions, crossfading,
 * root-motion delta extraction, automated blinking, facial expression morph weights,
 * and normalized timeline events via Three.js `AnimationMixer`.
 */
export class AnimationController {
  /**
   * @param {{
   *   root: THREE.Object3D,
   *   clips: THREE.AnimationClip[],
   *   states?: Record<string, any>,
   *   eventsTable?: Record<string, any>,
   *   initialState?: string,
   *   rootMotionMode?: 'apply' | 'inPlace' | 'extractDelta',
   *   morphMeshes?: THREE.Mesh[]
   * }} options
   */
  constructor(options) {
    this.root = options.root;
    this.mixer = new THREE.AnimationMixer(this.root);
    this.rootMotionMode = options.rootMotionMode ?? 'extractDelta';

    /** @type {Map<string, THREE.AnimationClip>} */
    this.clips = new Map();
    /** @type {Map<string, THREE.AnimationAction>} */
    this.actions = new Map();

    for (const clip of options.clips || []) {
      this.clips.set(clip.name, clip);
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }

    this.events = new AnimationEvents(options.eventsTable ?? DEFAULT_HERO_ANIMATION_EVENTS);
    this.stateMachine = new AnimationStateMachine({
      states: options.states ?? HERO_ANIMATION_STATES,
      initialState: options.initialState ?? 'Idle_Breathing',
      onTransition: (from, to, fadeSec, def) => this._handleTransition(from, to, fadeSec, def)
    });

    this.currentAction = null;
    this.currentClipName = null;
    this._timeScale = 1.0;

    // Locate Root bone for clean root-motion extraction / in-place clamping
    this.rootBone = null;
    this.root?.traverse((obj) => {
      if (!this.rootBone && obj.isBone && obj.name === 'Root') {
        this.rootBone = obj;
      }
    });
    this._prevRootBonePos = new THREE.Vector3();
    this._rootDeltaLocal = new THREE.Vector3();
    this._hadPrevRoot = false;

    // Index all meshes bearing morph targets for facial expressions & natural eye blink
    this.morphMeshes = options.morphMeshes ? [...options.morphMeshes] : [];
    if (this.morphMeshes.length === 0 && this.root) {
      this.root.traverse((obj) => {
        if (obj.isMesh && obj.morphTargetDictionary && Object.keys(obj.morphTargetDictionary).length > 0) {
          this.morphMeshes.push(obj);
        }
      });
    }
    this._expressionWeights = {
      Blink: 0,
      Smile: 0,
      CastFocus: 0,
      Effort: 0,
      HitWince: 0
    };
    this._manualExpressionOverride = null;
    this._blinkTimer = 2.4;
    this._blinkDuration = 0.16;
    this._blinkProgress = -1;

    // Start initial clip seamlessly at weight 1.0
    const startState = this.stateMachine.currentState;
    const startAction = this.actions.get(startState) || this.actions.values().next().value || null;
    if (startAction) {
      const def = this.stateMachine.getStateDef(startState);
      startAction.reset();
      startAction.setLoop(def?.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      startAction.clampWhenFinished = def?.loop === false;
      startAction.setEffectiveWeight(1);
      startAction.play();
      this.currentAction = startAction;
      this.currentClipName = startAction.getClip().name;
    }
  }

  getAvailableClips() {
    return Array.from(this.clips.keys());
  }

  /**
   * Registers supplemental state definitions cleanly onto the state machine.
   */
  registerStates(stateDefs = HERO_MAGIC_ANIMATION_STATES) {
    this.stateMachine.registerStates(stateDefs);
  }

  /**
   * Registers supplemental animation clips (e.g. M6 elemental spell/shield actions) cleanly onto the mixer.
   *
   * @param {THREE.AnimationClip[]} extraClips
   * @param {Record<string, any>} [extraStates]
   */
  registerClips(extraClips = [], extraStates = HERO_MAGIC_ANIMATION_STATES) {
    if (extraStates) {
      this.registerStates(extraStates);
    }
    let added = 0;
    for (const clip of extraClips) {
      if (!clip?.name || this.clips.has(clip.name)) continue;
      this.clips.set(clip.name, clip);
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
      added += 1;
    }
    return added;
  }

  getCurrentState() {
    return this.stateMachine.currentState;
  }

  getCurrentClipDuration() {
    return this.currentAction?.getClip().duration ?? 0;
  }

  getCurrentNormalizedTime() {
    const clip = this.currentAction?.getClip();
    if (!clip || clip.duration <= 0) return 0;
    return (this.currentAction.time % clip.duration) / clip.duration;
  }

  setRootMotionMode(mode) {
    this.rootMotionMode = mode;
    this._hadPrevRoot = false;
  }

  setTimeScale(scale) {
    this._timeScale = Math.max(0.1, Math.min(3.0, scale));
    if (this.currentAction) {
      this.currentAction.setEffectiveTimeScale(this._timeScale);
    }
  }

  /**
   * Forces or requests an animation state transition with smooth crossfade blending.
   */
  playState(stateName, opts = {}) {
    if (this.stateMachine.currentState === stateName && !opts.force) {
      return false;
    }
    return this.stateMachine.requestTransition(stateName, opts);
  }

  /**
   * Sets an explicit manual expression target or clears override (`null`) for auto expression driving.
   *
   * @param {string | null} expressionName
   * @param {number} [weight]
   */
  setExpressionOverride(expressionName, weight = 0.85) {
    if (!expressionName) {
      this._manualExpressionOverride = null;
      return;
    }
    this._manualExpressionOverride = { name: expressionName, weight };
  }

  _handleTransition(fromState, toState, fadeSec, def) {
    const nextAction =
      this.actions.get(toState) ||
      (def?.fallbackClip ? this.actions.get(def.fallbackClip) : null) ||
      this.actions.get('Spell_Cast') ||
      null;
    if (!nextAction) return;

    nextAction.enabled = true;
    nextAction.reset();
    const isLoop = Boolean(def?.loop);
    nextAction.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    nextAction.clampWhenFinished = !isLoop;
    nextAction.setEffectiveTimeScale(this._timeScale);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (this.currentAction && this.currentAction !== nextAction) {
      this.currentAction.crossFadeTo(nextAction, Math.max(0.04, fadeSec), false);
    }

    this.events.resetClipCursor(toState, 0);
    this.currentAction = nextAction;
    this.currentClipName = toState;
    if (this.rootBone) {
      this._prevRootBonePos.set(this.rootBone.position.x, 0, this.rootBone.position.z);
      this._hadPrevRoot = true;
    } else {
      this._hadPrevRoot = false;
    }
  }

  /**
   * Advances animation playback, fires frame events, applies facial expressions/blink,
   * and returns extracted horizontal root-motion delta for the frame.
   *
   * @param {number} dtSeconds
   * @returns {{ rootDeltaLocal: THREE.Vector3, state: string, normalizedTime: number }}
   */
  update(dtSeconds) {
    const dt = Math.min(0.1, Math.max(0, dtSeconds));
    this._rootDeltaLocal.set(0, 0, 0);

    const prevNorm = this.getCurrentNormalizedTime();
    this.mixer.update(dt);

    // Handle root motion mode cleanly without popping or drifting
    if (this.rootBone) {
      if (this.rootMotionMode === 'inPlace') {
        this.rootBone.position.x = 0;
        this.rootBone.position.z = 0;
      } else if (this.rootMotionMode === 'extractDelta') {
        const currX = this.rootBone.position.x;
        const currZ = this.rootBone.position.z;
        if (this._hadPrevRoot) {
          this._rootDeltaLocal.set(currX - this._prevRootBonePos.x, 0, currZ - this._prevRootBonePos.z);
        }
        this._prevRootBonePos.set(currX, 0, currZ);
        this._hadPrevRoot = true;
        // Consume XZ displacement from Root bone so mesh stays aligned to controller capsule
        this.rootBone.position.x = 0;
        this.rootBone.position.z = 0;
      }
    }

    const currNorm = this.getCurrentNormalizedTime();
    const def = this.stateMachine.getStateDef();

    // Evaluate clip frame events reliably
    if (this.currentClipName) {
      this.events.evaluate(this.currentClipName, currNorm, Boolean(def?.loop));
      // Prevent false backward cursor on non-loop completion
      if (def?.loop && currNorm < prevNorm) {
        this._hadPrevRoot = false;
      }
    }

    // Advance state machine clock for automatic one-shot chaining
    const clipDur = (this.getCurrentClipDuration() || 0) / Math.max(0.1, this._timeScale);
    this.stateMachine.step(dt, clipDur);

    this._updateExpressionsAndBlink(dt);

    return {
      rootDeltaLocal: this._rootDeltaLocal,
      state: this.stateMachine.currentState,
      normalizedTime: currNorm
    };
  }

  _updateExpressionsAndBlink(dt) {
    const stateDef = this.stateMachine.getStateDef();
    const isAlive = this.stateMachine.currentState !== 'Death';

    // Natural eye blink timer while alive (suppressed during HitWince)
    if (isAlive && stateDef?.expression !== 'HitWince') {
      if (this._blinkProgress >= 0) {
        this._blinkProgress += dt / this._blinkDuration;
        if (this._blinkProgress >= 1) {
          this._blinkProgress = -1;
          this._blinkTimer = 3.2 + Math.random() * 2.4;
          this._expressionWeights.Blink = 0;
        } else {
          this._expressionWeights.Blink = Math.sin(this._blinkProgress * Math.PI);
        }
      } else {
        this._blinkTimer -= dt;
        if (this._blinkTimer <= 0) {
          this._blinkProgress = 0;
        }
        this._expressionWeights.Blink = 0;
      }
    } else {
      this._expressionWeights.Blink = THREE.MathUtils.lerp(this._expressionWeights.Blink, 0, Math.min(1, dt * 12));
    }

    const targets = { Smile: 0, CastFocus: 0, Effort: 0, HitWince: 0 };
    if (this._manualExpressionOverride && this._manualExpressionOverride.name !== 'Blink') {
      if (this._manualExpressionOverride.name in targets) {
        targets[this._manualExpressionOverride.name] = this._manualExpressionOverride.weight;
      }
    } else if (stateDef?.expression && stateDef.expression in targets) {
      targets[stateDef.expression] = stateDef.expWeight ?? 0.5;
    }

    if (this._manualExpressionOverride?.name === 'Blink') {
      this._expressionWeights.Blink = this._manualExpressionOverride.weight;
    }

    const smooth = Math.min(1, dt * 9.0);
    for (const key of Object.keys(targets)) {
      this._expressionWeights[key] = THREE.MathUtils.lerp(this._expressionWeights[key], targets[key], smooth);
    }

    for (const mesh of this.morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) continue;
      for (const [key, val] of Object.entries(this._expressionWeights)) {
        const idx = dict[key];
        if (idx !== undefined) {
          infl[idx] = val;
        }
      }
    }
  }

  getDiagnostics() {
    return {
      state: this.stateMachine.currentState,
      previousState: this.stateMachine.previousState,
      clipCount: this.clips.size,
      normalizedTime: Number(this.getCurrentNormalizedTime().toFixed(3)),
      transitionCount: this.stateMachine.transitionCount,
      rootMotionMode: this.rootMotionMode,
      expressions: { ...this._expressionWeights }
    };
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.events.dispose();
    this.actions.clear();
    this.clips.clear();
    this.morphMeshes.length = 0;
  }
}
