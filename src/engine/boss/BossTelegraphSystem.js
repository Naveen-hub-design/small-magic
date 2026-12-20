import * as THREE from 'three';

/**
 * Pooled ground telegraph indicator system for Boss attacks and Astral hazard zones.
 * Uses pure MeshBasicMaterial rings & disks (zero ShaderMaterial) for identical visuals
 * across WebGL 2 and experimental WebGPU backends.
 */
export class BossTelegraphSystem {
  /**
   * @param {{ scene?: THREE.Scene | null, maxSlots?: number }} [options]
   */
  constructor(options = {}) {
    this.scene = options.scene ?? null;
    this.maxSlots = options.maxSlots ?? 8;
    this._pool = [];
    this._active = new Map();

    this._ringGeom = new THREE.RingGeometry(0.84, 1.0, 36);
    this._ringGeom.rotateX(-Math.PI / 2);
    this._diskGeom = new THREE.CircleGeometry(1.0, 32);
    this._diskGeom.rotateX(-Math.PI / 2);
    this._nextId = 1;
  }

  attachScene(scene) {
    this.scene = scene;
  }

  _acquireSlot() {
    const existing = this._pool.pop();
    if (existing) return existing;

    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: '#66e2ff',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: '#66e2ff',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const outerRing = new THREE.Mesh(this._ringGeom, outerMat);
    const fillDisk = new THREE.Mesh(this._diskGeom, innerMat);
    fillDisk.position.y = 0.005;
    group.add(outerRing);
    group.add(fillDisk);

    return { group, outerRing, fillDisk, outerMat, innerMat };
  }

  _releaseSlot(slot) {
    slot.group.visible = false;
    slot.group.parent?.remove(slot.group);
    if (this._pool.length < this.maxSlots) {
      this._pool.push(slot);
    } else {
      slot.outerMat.dispose();
      slot.innerMat.dispose();
    }
  }

  /**
   * Spawns or updates a ground warning zone indicator returning its handle ID.
   */
  showTelegraph({ id = null, position, radius = 3.2, color = '#66e2ff', progress = 0 } = {}) {
    const key = id || `tele_${this._nextId++}`;
    let entry = this._active.get(key);
    if (!entry) {
      const slot = this._acquireSlot();
      entry = { id: key, slot, radius, color };
      this._active.set(key, entry);
      if (this.scene && slot.group.parent !== this.scene) {
        this.scene.add(slot.group);
      }
    }

    const { slot } = entry;
    entry.radius = radius;
    const p = Math.max(0.05, Math.min(1, progress));
    slot.outerMat.color.set(color);
    slot.innerMat.color.set(color);
    slot.group.position.set(position.x, position.y + 0.07, position.z);
    slot.outerRing.scale.setScalar(radius);
    slot.fillDisk.scale.setScalar(radius * p);
    slot.outerMat.opacity = 0.62 + 0.32 * p;
    slot.innerMat.opacity = 0.14 + 0.24 * p;
    slot.group.visible = true;
    return key;
  }

  hideTelegraph(id) {
    const entry = this._active.get(id);
    if (!entry) return;
    this._releaseSlot(entry.slot);
    this._active.delete(id);
  }

  clearAll() {
    for (const entry of this._active.values()) {
      this._releaseSlot(entry.slot);
    }
    this._active.clear();
  }

  getActiveCount() {
    return this._active.size;
  }

  dispose() {
    this.clearAll();
    for (const slot of this._pool) {
      slot.outerMat.dispose();
      slot.innerMat.dispose();
    }
    this._pool.length = 0;
    this._ringGeom.dispose();
    this._diskGeom.dispose();
  }
}
