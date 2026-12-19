import * as THREE from 'three';

/**
 * Reusable base class for all interactive world objects (shrines, chests, switches,
 * locked doors, collectibles, and checkpoints). Supports range, facing dot checks,
 * Rapier raycast obstruction rejection, locking, cooldowns, state persistence, and disposal.
 */
export class InteractableBase {
  /**
   * @param {{
   *   id: string,
   *   label: string,
   *   actionLabel?: string,
   *   category?: string,
   *   position?: [number, number, number] | THREE.Vector3,
   *   focusOffsetY?: number,
   *   interactionRadius?: number,
   *   facingCosThreshold?: number,
   *   enabled?: boolean,
   *   locked?: boolean,
   *   lockReason?: string,
   *   cooldownSec?: number,
   *   oneShot?: boolean,
   *   requiresLineOfSight?: boolean,
   *   root?: THREE.Object3D | null
   * }} options
   */
  constructor(options) {
    this.id = options.id;
    this.label = options.label ?? options.id;
    this.actionLabel = options.actionLabel ?? 'Interact';
    this.category = options.category ?? 'generic';

    const p = options.position ?? [0, 0, 0];
    this.position = Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p.clone();
    this.focusOffsetY = options.focusOffsetY ?? 0.9;
    this.interactionRadius = options.interactionRadius ?? 3.1;
    this.facingCosThreshold = options.facingCosThreshold ?? -0.15;

    this.enabled = options.enabled !== false;
    this.locked = Boolean(options.locked);
    this.lockReason = options.lockReason ?? '';
    this.cooldownSec = options.cooldownSec ?? 0.45;
    this.oneShot = Boolean(options.oneShot);
    this.requiresLineOfSight = options.requiresLineOfSight !== false;

    this.interactedCount = 0;
    this.activated = false;
    this._cooldownRemaining = 0;

    this.root = options.root ?? new THREE.Group();
    this.root.name = `Interactable_${this.id}`;
    this.root.position.copy(this.position);

    this.collider = null;
    this.rigidBody = null;
    this.physicsWorld = null;
    this._isDisposed = false;
  }

  getFocusPoint(out = new THREE.Vector3()) {
    return out.set(this.position.x, this.position.y + this.focusOffsetY, this.position.z);
  }

  getActionText(_context) {
    return this.actionLabel;
  }

  /**
   * Evaluates whether interaction is permitted right now (state, cooldown, oneShot, lock).
   */
  canInteract(_context = {}) {
    if (!this.enabled || this._isDisposed) {
      return { allowed: false, locked: false, reason: 'Unavailable' };
    }
    if (this.oneShot && this.interactedCount > 0) {
      return { allowed: false, locked: false, reason: 'Already completed' };
    }
    if (this._cooldownRemaining > 0) {
      return { allowed: false, locked: false, blockedByCooldown: true, reason: 'Cooldown active' };
    }
    if (this.locked) {
      return {
        allowed: false,
        locked: true,
        reason: this.lockReason || 'Locked'
      };
    }
    return { allowed: true, locked: false, reason: '' };
  }

  /**
   * Executes interaction after validating rules and updating anti-duplicate cooldowns.
   */
  interact(context = {}) {
    const check = this.canInteract(context);
    if (!check.allowed) {
      return {
        success: false,
        interactableId: this.id,
        category: this.category,
        locked: Boolean(check.locked),
        reason: check.reason
      };
    }

    const result = this.onInteract(context) || {};
    if (result.success !== false) {
      this.interactedCount += 1;
      this.activated = result.activated !== undefined ? Boolean(result.activated) : true;
      this._cooldownRemaining = this.cooldownSec;
      if (this.oneShot) {
        this.enabled = false;
      }
    }

    return {
      success: result.success !== false,
      interactableId: this.id,
      category: this.category,
      label: this.label,
      interactedCount: this.interactedCount,
      ...result
    };
  }

  /**
   * Override in subclasses to perform domain behavior (open chest, toggle switch, heal, etc.).
   */
  onInteract(_context) {
    return { success: true };
  }

  update(dtSeconds) {
    if (this._cooldownRemaining > 0) {
      this._cooldownRemaining = Math.max(0, this._cooldownRemaining - dtSeconds);
    }
  }

  exportState() {
    return {
      id: this.id,
      enabled: this.enabled,
      locked: this.locked,
      activated: this.activated,
      interactedCount: this.interactedCount
    };
  }

  importState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.enabled === 'boolean') this.enabled = saved.enabled;
    if (typeof saved.locked === 'boolean') this.locked = saved.locked;
    if (typeof saved.activated === 'boolean') this.activated = saved.activated;
    if (Number.isFinite(saved.interactedCount)) this.interactedCount = Math.max(0, saved.interactedCount);
    this._cooldownRemaining = 0;
  }

  dispose() {
    if (this._isDisposed) return;
    this._isDisposed = true;
    this.enabled = false;
    if (this.physicsWorld && !this.physicsWorld.disposed) {
      if (this.collider) {
        this.physicsWorld.removeCollider(this.collider);
        this.collider = null;
      }
      if (this.rigidBody) {
        this.physicsWorld.removeRigidBody(this.rigidBody);
        this.rigidBody = null;
      }
    }
    this.root.parent?.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m?.dispose?.());
        } else {
          obj.material?.dispose?.();
        }
      }
    });
  }
}
