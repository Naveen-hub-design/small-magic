/**
 * Generic deterministic object pool for zero-churn VFX meshes, lights, shockwaves, and decals.
 */
export class VFXPool {
  /**
   * @param {{
   *   factory: () => any,
   *   onAcquire?: (item: any) => void,
   *   onRelease?: (item: any) => void,
   *   onDispose?: (item: any) => void,
   *   initialSize?: number,
   *   maxSize?: number
   * }} options
   */
  constructor(options) {
    this.factory = options.factory;
    this.onAcquire = options.onAcquire ?? null;
    this.onRelease = options.onRelease ?? null;
    this.onDispose = options.onDispose ?? null;
    this.maxSize = options.maxSize ?? 64;

    /** @type {Array<any>} */
    this.freeList = [];
    /** @type {Set<any>} */
    this.activeSet = new Set();
    this.createdCount = 0;
    this.reuseCount = 0;

    const initialSize = Math.min(this.maxSize, Math.max(0, options.initialSize ?? 0));
    for (let i = 0; i < initialSize; i++) {
      const obj = this.factory();
      this.createdCount += 1;
      this.onRelease?.(obj);
      this.freeList.push(obj);
    }
  }

  acquire() {
    let item = null;
    if (this.freeList.length > 0) {
      item = this.freeList.pop();
      this.reuseCount += 1;
    } else if (this.activeSet.size < this.maxSize) {
      item = this.factory();
      this.createdCount += 1;
    } else {
      // Evict oldest active entry cleanly to enforce hard memory cap
      const oldest = this.activeSet.values().next().value;
      if (oldest) {
        this.release(oldest);
        item = this.freeList.pop() ?? this.factory();
        this.reuseCount += 1;
      }
    }
    if (!item) return null;
    this.activeSet.add(item);
    this.onAcquire?.(item);
    return item;
  }

  release(item) {
    if (!item || !this.activeSet.has(item)) return false;
    this.activeSet.delete(item);
    this.onRelease?.(item);
    this.freeList.push(item);
    return true;
  }

  releaseAll() {
    for (const item of Array.from(this.activeSet)) {
      this.activeSet.delete(item);
      this.onRelease?.(item);
      this.freeList.push(item);
    }
  }

  getActiveCount() {
    return this.activeSet.size;
  }

  getStats() {
    return {
      active: this.activeSet.size,
      free: this.freeList.length,
      created: this.createdCount,
      reused: this.reuseCount,
      maxSize: this.maxSize
    };
  }

  dispose() {
    for (const item of this.activeSet) {
      this.onDispose?.(item);
    }
    for (const item of this.freeList) {
      this.onDispose?.(item);
    }
    this.activeSet.clear();
    this.freeList.length = 0;
  }
}
