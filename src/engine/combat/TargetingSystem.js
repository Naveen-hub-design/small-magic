import * as THREE from 'three';

/**
 * Target-locking and soft-aim helper for third-person staff combat.
 * Scores alive enemies within lock radius & camera alignment and cleans up cleanly on defeat.
 */
export class TargetingSystem {
  /**
   * @param {{ maxLockDistance?: number, maxBreakDistance?: number }} [options]
   */
  constructor(options = {}) {
    this.maxLockDistance = options.maxLockDistance ?? 16.0;
    this.maxBreakDistance = options.maxBreakDistance ?? 22.0;
    /** @type {Set<any>} */
    this.candidates = new Set();
    this.lockedTarget = null;
    this._toTarget = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
  }

  registerTarget(target) {
    if (target) this.candidates.add(target);
  }

  unregisterTarget(target) {
    if (this.lockedTarget === target) {
      this.lockedTarget = null;
    }
    this.candidates.delete(target);
  }

  clearLock() {
    this.lockedTarget = null;
  }

  /**
   * Selects closest well-aligned alive target in range, or untoggles lock if already active.
   */
  toggleLock(playerPos, camera) {
    if (this.lockedTarget) {
      this.lockedTarget = null;
      return null;
    }
    const best = this.findBestTarget(playerPos, camera);
    this.lockedTarget = best;
    return best;
  }

  findBestTarget(playerPos, camera = null, maxDist = this.maxLockDistance) {
    let best = null;
    let bestScore = -Infinity;

    if (camera) {
      camera.getWorldDirection(this._camFwd);
      this._camFwd.y = 0;
      this._camFwd.normalize();
    }

    for (const t of this.candidates) {
      if (!t || (typeof t.isAlive === 'function' && !t.isAlive())) continue;
      const tPos = t.getWorldPosition ? t.getWorldPosition() : t.position;
      if (!tPos) continue;

      const dx = tPos.x - playerPos.x;
      const dz = tPos.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist || dist < 0.1) continue;

      let score = 1.0 - dist / maxDist;
      if (camera) {
        this._toTarget.set(dx / dist, 0, dz / dist);
        const align = this._camFwd.dot(this._toTarget);
        if (align < -0.35) continue;
        score += align * 1.4;
      }

      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  update(playerPos) {
    if (!this.lockedTarget) return null;
    if (typeof this.lockedTarget.isAlive === 'function' && !this.lockedTarget.isAlive()) {
      this.lockedTarget = null;
      return null;
    }
    const tPos = this.lockedTarget.getWorldPosition
      ? this.lockedTarget.getWorldPosition()
      : this.lockedTarget.position;
    if (!tPos || playerPos.distanceTo(tPos) > this.maxBreakDistance) {
      this.lockedTarget = null;
      return null;
    }
    return tPos;
  }
}
