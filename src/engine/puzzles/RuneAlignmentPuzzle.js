import * as THREE from 'three';
import { InteractableBase } from '../interaction/InteractableBase.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

export const RUNE_GLYPH_META = Object.freeze([
  Object.freeze({ index: 0, name: 'Dawn', color: 0xffc65c, hex: '#ffc65c' }),
  Object.freeze({ index: 1, name: 'Tide', color: 0x4ae3ff, hex: '#4ae3ff' }),
  Object.freeze({ index: 2, name: 'Ember', color: 0xff6b45, hex: '#ff6b45' }),
  Object.freeze({ index: 3, name: 'Astral', color: 0xc28cff, hex: '#c28cff' })
]);

class RunePillarInteractable extends InteractableBase {
  constructor({ id, label, pillarIndex, position, puzzle }) {
    super({
      id,
      label,
      actionLabel: 'Rotate Rune',
      category: 'puzzle_rune',
      position,
      interactionRadius: 3.1,
      facingCosThreshold: -0.35,
      cooldownSec: 0.28,
      oneShot: false
    });
    this.pillarIndex = pillarIndex;
    this.puzzle = puzzle;
    this._stoneMesh = null;
    this._runeBandMat = null;
    this._crownMesh = null;
    this._buildVisual();
  }

  _buildVisual() {
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.74, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b4456, roughness: 0.85, metalness: 0.12 })
    );
    plinth.position.y = 0.21;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.root.add(plinth);

    this._stoneMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 1.55, 0.66),
      new THREE.MeshStandardMaterial({ color: 0x495468, roughness: 0.78, metalness: 0.18 })
    );
    this._stoneMesh.position.y = 1.18;
    this._stoneMesh.castShadow = true;
    this._stoneMesh.receiveShadow = true;
    this.root.add(this._stoneMesh);

    this._runeBandMat = new THREE.MeshStandardMaterial({
      color: RUNE_GLYPH_META[0].color,
      emissive: RUNE_GLYPH_META[0].color,
      emissiveIntensity: 1.0,
      roughness: 0.25,
      metalness: 0.25
    });
    const frontGlyph = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.08), this._runeBandMat);
    frontGlyph.position.set(0, 0.15, 0.34);
    this._stoneMesh.add(frontGlyph);

    this._crownMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), this._runeBandMat);
    this._crownMesh.position.y = 2.18;
    this.root.add(this._crownMesh);
  }

  applyGlyphState(stateIndex, solved = false) {
    const meta = RUNE_GLYPH_META[stateIndex % RUNE_GLYPH_META.length];
    if (this._stoneMesh) {
      this._stoneMesh.rotation.y = (stateIndex % 4) * (Math.PI * 0.5);
    }
    if (this._runeBandMat) {
      this._runeBandMat.color.setHex(meta.color);
      this._runeBandMat.emissive.setHex(meta.color);
      this._runeBandMat.emissiveIntensity = solved ? 2.2 : 1.15;
    }
    this.actionLabel = solved ? `${meta.name} (Aligned)` : `Rotate (${meta.name})`;
  }

  onInteract() {
    if (this.puzzle.solved) {
      return { success: false, reason: 'Rune seal already aligned' };
    }
    return this.puzzle.rotatePillar(this.pillarIndex);
  }
}

class RuneResetInteractable extends InteractableBase {
  constructor({ id, position, puzzle }) {
    super({
      id,
      label: 'Rune Alignment Pedestal (Reset)',
      actionLabel: 'Reset Runes',
      category: 'puzzle_reset',
      position,
      interactionRadius: 3.1,
      facingCosThreshold: -0.35,
      cooldownSec: 0.4,
      oneShot: false
    });
    this.puzzle = puzzle;

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.44, 0.54, 0.86, 8),
      new THREE.MeshStandardMaterial({ color: 0x363e4f, roughness: 0.82 })
    );
    base.position.y = 0.43;
    this.root.add(base);

    this._sealMat = new THREE.MeshStandardMaterial({
      color: 0x62d9ff,
      emissive: 0x2ea0ff,
      emissiveIntensity: 0.9,
      roughness: 0.3
    });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 12), this._sealMat);
    plate.position.y = 0.89;
    this.root.add(plate);
  }

  setSolvedVisual(solved) {
    if (this._sealMat) {
      this._sealMat.color.setHex(solved ? 0x5effa8 : 0x62d9ff);
      this._sealMat.emissive.setHex(solved ? 0x36e68a : 0x2ea0ff);
      this._sealMat.emissiveIntensity = solved ? 2.1 : 0.9;
    }
    this.actionLabel = solved ? 'Seal Harmonized' : 'Reset Runes';
  }

  onInteract() {
    if (this.puzzle.solved) {
      return { success: false, reason: 'Alignment already sealed' };
    }
    this.puzzle.reset();
    return { success: true, message: 'Rune pillars returned to Dawn alignment.' };
  }
}

/**
 * Three-pillar rotatable Rune Alignment Puzzle.
 * Supports smooth visual feedback, reset pedestal, quest callbacks, and persistence.
 */
export class RuneAlignmentPuzzle {
  /**
   * @param {{
   *   id?: string,
   *   regionId?: string,
   *   origin?: [number, number, number],
   *   targetStates?: number[],
   *   initialStates?: number[],
   *   sampleHeight?: (x: number, z: number) => number,
   *   onSolved?: (puzzle: RuneAlignmentPuzzle) => void,
   *   onRotate?: (pillarIndex: number, glyphMeta: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.id = options.id ?? 'puzzle_sanctum_alignment';
    this.regionId = options.regionId ?? 'arcane_sanctum';
    this.origin = options.origin ?? [-12.5, 0, -2.5];
    this.targetStates = [...(options.targetStates ?? [1, 2, 3])];
    this.states = [...(options.initialStates ?? [0, 0, 0])];
    this.sampleHeight = options.sampleHeight ?? (() => this.origin[1] ?? 0);
    this.onSolved = options.onSolved ?? null;
    this.onRotate = options.onRotate ?? null;

    this.solved = this._isMatch();
    this.root = new THREE.Group();
    this.root.name = `Puzzle_${this.id}`;
    this.interactables = [];
    this._colliders = [];
    this._clueMats = [];
    this._elapsed = 0;

    if (options.buildVisuals !== false) {
      this._buildScene();
    }
  }

  _buildScene() {
    const [ox, , oz] = this.origin;
    const offsets = [
      [-2.7, -1.8],
      [0.0, -3.2],
      [2.7, -1.8]
    ];

    offsets.forEach(([dx, dz], idx) => {
      const px = ox + dx;
      const pz = oz + dz;
      const py = this.sampleHeight(px, pz);
      const pillar = new RunePillarInteractable({
        id: `${this.id}_pillar_${idx}`,
        label: `Sanctum Rune Pillar ${idx + 1}`,
        pillarIndex: idx,
        position: [px, py, pz],
        puzzle: this
      });
      pillar.applyGlyphState(this.states[idx], this.solved);
      this.root.add(pillar.root);
      this.interactables.push(pillar);
    });

    // Central altar displaying subtle visual clue crystals matching target sequence left-to-right
    const rx = ox;
    const rz = oz + 1.25;
    const ry = this.sampleHeight(rx, rz);
    const resetPedestal = new RuneResetInteractable({
      id: `${this.id}_reset`,
      position: [rx, ry, rz],
      puzzle: this
    });
    resetPedestal.setSolvedVisual(this.solved);
    this.targetStates.forEach((targetIdx, idx) => {
      const meta = RUNE_GLYPH_META[targetIdx % 4];
      const mat = new THREE.MeshStandardMaterial({
        color: meta.color,
        emissive: meta.color,
        emissiveIntensity: 1.35,
        roughness: 0.25
      });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
      gem.position.set((idx - 1) * 0.24, 1.05, 0);
      resetPedestal.root.add(gem);
      this._clueMats.push(mat);
    });
    this.root.add(resetPedestal.root);
    this.interactables.push(resetPedestal);
  }

  attachSystems({ scene, physicsWorld, physicsFactory, interactionManager }) {
    if (scene && !this.root.parent) {
      scene.add(this.root);
    }
    const factory = physicsFactory ?? physicsWorld?.factory;
    for (const item of this.interactables) {
      interactionManager?.register(item);
      if (physicsWorld && factory && !item.collider) {
        const halfY = item.category === 'puzzle_rune' ? 1.05 : 0.48;
        const radius = item.category === 'puzzle_rune' ? 0.52 : 0.46;
        const col = factory.createStaticCylinder({
          center: [item.position.x, item.position.y + halfY, item.position.z],
          halfHeight: halfY,
          radius,
          collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
          meta: { tag: 'interactable', interactableId: item.id }
        });
        if (col) {
          item.collider = col.collider;
          item.rigidBody = col.body;
          item.physicsWorld = physicsWorld;
          this._colliders.push(col);
        }
      }
    }
  }

  _isMatch() {
    return this.states.every((v, idx) => (v % 4) === (this.targetStates[idx] % 4));
  }

  rotatePillar(index) {
    if (index < 0 || index >= this.states.length || this.solved) {
      return { success: false, reason: 'Invalid or locked pillar' };
    }
    this.states[index] = (this.states[index] + 1) % 4;
    const meta = RUNE_GLYPH_META[this.states[index]];
    this.solved = this._isMatch();

    this.interactables.forEach((item) => {
      if (item.pillarIndex === index) {
        item.applyGlyphState(this.states[index], this.solved);
      } else if (item.pillarIndex !== undefined) {
        item.applyGlyphState(this.states[item.pillarIndex], this.solved);
      } else if (item.setSolvedVisual) {
        item.setSolvedVisual(this.solved);
      }
    });

    this.onRotate?.(index, meta, this.solved);
    if (this.solved) {
      this.onSolved?.(this);
      return {
        success: true,
        solved: true,
        message: 'Sanctum Rune Seal Harmonized! Ancient resonance unlocked.'
      };
    }
    return {
      success: true,
      solved: false,
      message: `Pillar ${index + 1} aligned to ${meta.name} (${this.states.map((s) => RUNE_GLYPH_META[s].name).join(' · ')})`
    };
  }

  reset() {
    if (this.solved) return false;
    this.states = this.states.map(() => 0);
    this.interactables.forEach((item) => {
      if (item.pillarIndex !== undefined) {
        item.applyGlyphState(0, false);
      } else if (item.setSolvedVisual) {
        item.setSolvedVisual(false);
      }
    });
    return true;
  }

  update(dtSeconds) {
    this._elapsed += dtSeconds;
    this.interactables.forEach((item, idx) => {
      if (item._crownMesh) {
        item._crownMesh.position.y = 2.18 + Math.sin(this._elapsed * 2.2 + idx) * 0.08;
        item._crownMesh.rotation.y += dtSeconds * (this.solved ? 2.4 : 0.9);
      }
    });
  }

  exportState() {
    return {
      id: this.id,
      states: [...this.states],
      solved: this.solved
    };
  }

  importState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (Array.isArray(saved.states) && saved.states.length === this.states.length) {
      this.states = saved.states.map((n) => Math.abs(Math.trunc(Number(n) || 0)) % 4);
    }
    this.solved = Boolean(saved.solved) || this._isMatch();
    this.interactables.forEach((item) => {
      if (item.pillarIndex !== undefined) {
        item.applyGlyphState(this.states[item.pillarIndex], this.solved);
      } else if (item.setSolvedVisual) {
        item.setSolvedVisual(this.solved);
      }
    });
  }

  dispose({ interactionManager, physicsWorld } = {}) {
    for (const item of this.interactables) {
      interactionManager?.unregister(item.id, { dispose: true });
    }
    if (physicsWorld && !physicsWorld.disposed) {
      for (const col of this._colliders) {
        if (col?.collider) physicsWorld.removeCollider(col.collider);
        if (col?.body) physicsWorld.removeRigidBody(col.body);
      }
    }
    this._colliders = [];
    this.interactables = [];
    this.root.parent?.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
        else obj.material?.dispose?.();
      }
    });
  }
}
