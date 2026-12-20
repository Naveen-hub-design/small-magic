import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';
import { InteractionRegistry } from './InteractionRegistry.js';
import { InteractionEvents } from './InteractionEvents.js';
import { buildInteractionPromptState } from './InteractionPrompt.js';

/**
 * Coordinates nearby interactable detection, range & facing alignment, Rapier raycast
 * line-of-sight wall obstruction prevention, duplicate interaction guards, locked prompts,
 * and deterministic cleanup across Gameplay and tests.
 */
export class InteractionManager {
  /**
   * @param {{
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   registry?: InteractionRegistry,
   *   events?: InteractionEvents
   * }} [options]
   */
  constructor(options = {}) {
    this.physicsWorld = options.physicsWorld ?? null;
    this.registry = options.registry ?? new InteractionRegistry();
    this.events = options.events ?? new InteractionEvents();

    this.activeCandidate = null;
    this.currentPrompt = buildInteractionPromptState(null);
    this._lastPromptSig = '';
    this._inFlight = false;

    this._playerFwdTmp = new THREE.Vector3();
    this._camFwdTmp = new THREE.Vector3();
    this._toTargetTmp = new THREE.Vector3();
    this._focusTmp = new THREE.Vector3();
  }

  register(interactable) {
    this.registry.register(interactable);
    this.events.emit('interactable_registered', {
      id: interactable.id,
      category: interactable.category
    });
    return interactable;
  }

  unregister(id, { dispose = false } = {}) {
    const obj = this.registry.get(id);
    if (!obj) return false;
    this.registry.unregister(id);
    if (dispose) obj.dispose?.();
    if (this.activeCandidate?.interactable?.id === id) {
      this.clearCandidate();
    }
    this.events.emit('interactable_unregistered', { id });
    return true;
  }

  clearCandidate() {
    this.activeCandidate = null;
    this.currentPrompt = buildInteractionPromptState(null);
    this._lastPromptSig = '';
    this.events.emit('target_changed', { targetId: null, prompt: this.currentPrompt });
  }

  /**
   * Verifies via Rapier raycast that no solid wall/stone blocks line of sight between player and target.
   */
  hasLineOfSight(playerPos, interactable, excludeCollider = null) {
    const pw = this.physicsWorld;
    if (!interactable.requiresLineOfSight || !pw?.initialized || pw.disposed) {
      return true;
    }

    const focus = interactable.getFocusPoint(this._focusTmp);
    const origin = { x: playerPos.x, y: playerPos.y + 1.05, z: playerPos.z };
    const dx = focus.x - origin.x;
    const dy = focus.y - origin.y;
    const dz = focus.z - origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.35) return true;

    const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
    const hit = pw.castRay(origin, dir, dist, {
      filterGroups: COLLISION_GROUPS.INTERACT_RAY_FILTER,
      solid: true,
      excludeCollider
    });

    if (!hit) return true;

    // Hitting the target interactable's own collider means clear line of sight
    if (interactable.collider && hit.handle === interactable.collider.handle) {
      return true;
    }
    if (hit.meta?.interactableId === interactable.id) {
      return true;
    }

    // Any other collider strictly closer than the target blocks interaction through walls
    if (hit.distance < Math.max(0.1, dist - 0.32)) {
      return false;
    }
    return true;
  }

  /**
   * Evaluates all registered interactables against distance, facing dot threshold,
   * Rapier line-of-sight obstruction, and lock state to pick the highest-priority target.
   */
  update(dtSeconds, context = {}) {
    const all = this.registry.getAll();
    for (const item of all) {
      item.update?.(dtSeconds);
    }

    const playerPos = context.playerPos;
    if (!playerPos) {
      this._setCandidate(null, context);
      return this.currentPrompt;
    }

    const yaw = context.playerYaw ?? 0;
    this._playerFwdTmp.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    if (context.cameraForward) {
      this._camFwdTmp.set(context.cameraForward.x, 0, context.cameraForward.z);
      if (this._camFwdTmp.lengthSq() > 1e-4) this._camFwdTmp.normalize();
      else this._camFwdTmp.copy(this._playerFwdTmp);
    } else {
      this._camFwdTmp.copy(this._playerFwdTmp);
    }

    let bestCandidate = null;
    let bestScore = -Infinity;

    for (const item of all) {
      if (!item.enabled || (item.oneShot && item.interactedCount > 0)) continue;

      const dx = item.position.x - playerPos.x;
      const dz = item.position.z - playerPos.z;
      const dy = Math.abs(item.position.y - playerPos.y);
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > item.interactionRadius || dy > 2.8) continue;

      let facingDot = 1.0;
      if (horizDist > 0.25) {
        this._toTargetTmp.set(dx / horizDist, 0, dz / horizDist);
        const dotP = this._playerFwdTmp.dot(this._toTargetTmp);
        const dotC = this._camFwdTmp.dot(this._toTargetTmp);
        facingDot = Math.max(dotP, dotC);
        if (facingDot < item.facingCosThreshold) continue;
      }

      if (!this.hasLineOfSight(playerPos, item, context.excludeCollider ?? null)) {
        continue;
      }

      const check = item.canInteract(context);
      // Score prefers closer targets & targets aimed cleanly in front; non-locked targets slightly prioritized
      const proximityNorm = 1.0 - horizDist / Math.max(0.5, item.interactionRadius);
      const score = proximityNorm * 2.2 + Math.max(0, facingDot) * 1.4 + (check.allowed ? 0.5 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestCandidate = {
          interactable: item,
          distance: horizDist,
          facingDot,
          check,
          context
        };
      }
    }

    this._setCandidate(bestCandidate, context);
    return this.currentPrompt;
  }

  _setCandidate(candidate, context) {
    this.activeCandidate = candidate;
    const prompt = buildInteractionPromptState(candidate, {
      keyHint: context.keyHint,
      gamepadHint: context.gamepadHint
    });
    this.currentPrompt = prompt;

    const sig = `${prompt.visible}|${prompt.targetId}|${prompt.locked}|${prompt.actionText}`;
    if (sig !== this._lastPromptSig) {
      this._lastPromptSig = sig;
      this.events.emit('target_changed', {
        targetId: prompt.targetId,
        prompt: { ...prompt }
      });
    }
  }

  /**
   * Attempts interaction with the active evaluated target using atomic re-entrancy guards.
   */
  triggerInteract(context = {}) {
    if (this._inFlight) {
      return { success: false, reason: 'interaction_in_progress' };
    }

    // Re-evaluate immediately if caller supplied fresh playerPos
    if (context.playerPos) {
      this.update(0, context);
    }

    if (!this.activeCandidate) {
      return { success: false, reason: 'no_target' };
    }

    this._inFlight = true;
    try {
      const target = this.activeCandidate.interactable;
      const result = target.interact(context);
      if (result.success) {
        this.events.emit('interacted', {
          ...result,
          category: target.category
        });
      } else {
        this.events.emit('interaction_blocked', {
          ...result,
          category: target.category
        });
      }

      // Immediately refresh prompt after state mutation
      if (context.playerPos) {
        this.update(0, context);
      }
      return result;
    } finally {
      this._inFlight = false;
    }
  }

  exportStates() {
    return this.registry.exportStates();
  }

  importStates(stateMap) {
    this.registry.importStates(stateMap);
  }

  getDiagnostics() {
    return {
      registeredCount: this.registry.getAll().length,
      prompt: { ...this.currentPrompt },
      states: this.exportStates()
    };
  }

  dispose() {
    this.registry.clear({ dispose: true });
    this.events.clear();
    this.activeCandidate = null;
    this.currentPrompt = buildInteractionPromptState(null);
    this._lastPromptSig = '';
  }
}
