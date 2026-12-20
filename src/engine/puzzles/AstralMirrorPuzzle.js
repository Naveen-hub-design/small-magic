import * as THREE from 'three';
import { InteractableBase } from '../interaction/InteractableBase.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

const ORIENTATIONS = ['North-East', 'South-East', 'South-West', 'North-West'];

class MirrorPrismInteractable extends InteractableBase {
  constructor({ id, label, mirrorIndex, position, puzzle }) {
    super({
      id,
      label,
      actionLabel: 'Rotate Mirror Prism',
      category: 'puzzle_mirror',
      position,
      interactionRadius: 3.2,
      facingCosThreshold: -0.35,
      cooldownSec: 0.25,
      oneShot: false
    });
    this.mirrorIndex = mirrorIndex;
    this.puzzle = puzzle;
    this._rotor = new THREE.Group();
    this._mirrorMat = null;
    this._buildVisual();
  }

  _buildVisual() {
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.68, 1.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b425c, roughness: 0.78, metalness: 0.22 })
    );
    pedestal.position.y = 0.5;
    pedestal.castShadow = true;
    this.root.add(pedestal);

    this._rotor.position.y = 1.48;
    this.root.add(this._rotor);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.92, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x7688aa, roughness: 0.35, metalness: 0.68 })
    );
    this._rotor.add(frame);

    this._mirrorMat = new THREE.MeshStandardMaterial({
      color: 0x8ef2ff,
      emissive: 0x36a9ff,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.85
    });
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.78, 0.05), this._mirrorMat);
    glass.position.z = 0.06;
    this._rotor.add(glass);

    const dirMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 6),
      new THREE.MeshStandardMaterial({ color: 0xffd778, emissive: 0xffb84d, emissiveIntensity: 1.0 })
    );
    dirMarker.rotation.x = Math.PI * 0.5;
    dirMarker.position.set(0, 0.52, 0.18);
    this._rotor.add(dirMarker);
  }

  applyOrientation(stepIndex, lit = false, solved = false) {
    this._rotor.rotation.y = (stepIndex % 4) * (Math.PI * 0.5) + Math.PI * 0.25;
    if (this._mirrorMat) {
      this._mirrorMat.emissiveIntensity = solved ? 2.4 : lit ? 1.55 : 0.4;
      this._mirrorMat.emissive.setHex(solved ? 0x7effd4 : lit ? 0x56d8ff : 0x265b88);
    }
    this.actionLabel = solved
      ? 'Prism Synchronized'
      : `Rotate Mirror (${ORIENTATIONS[stepIndex % 4]})`;
  }

  onInteract() {
    if (this.puzzle.solved) {
      return { success: false, reason: 'Astral Convergence beam is already locked' };
    }
    return this.puzzle.rotateMirror(this.mirrorIndex);
  }
}

class MirrorResetInteractable extends InteractableBase {
  constructor({ id, position, puzzle }) {
    super({
      id,
      label: 'Prism Calibration Pedestal (Reset)',
      actionLabel: 'Reset Mirrors',
      category: 'puzzle_reset',
      position,
      interactionRadius: 3.1,
      facingCosThreshold: -0.35,
      cooldownSec: 0.4,
      oneShot: false
    });
    this.puzzle = puzzle;

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.52, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: 0x384164, roughness: 0.8 })
    );
    pillar.position.y = 0.425;
    this.root.add(pillar);

    this._crystalMat = new THREE.MeshStandardMaterial({
      color: 0x9cf0ff,
      emissive: 0x3ab8ff,
      emissiveIntensity: 0.95
    });
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), this._crystalMat);
    cap.position.y = 1.12;
    this.root.add(cap);
  }

  setSolvedVisual(solved) {
    if (this._crystalMat) {
      this._crystalMat.emissive.setHex(solved ? 0x6dffb8 : 0x3ab8ff);
      this._crystalMat.emissiveIntensity = solved ? 2.2 : 0.95;
    }
    this.actionLabel = solved ? 'Vault Seal Unlocked' : 'Reset Mirrors';
  }

  onInteract() {
    if (this.puzzle.solved) {
      return { success: false, reason: 'Mirrors already aligned' };
    }
    this.puzzle.reset();
    return { success: true, message: 'Astral mirrors reset to default angle.' };
  }
}

/**
 * Three-mirror Astral Light Reflection puzzle projecting real-time traced beam segments
 * sequentially from Starlight Emitter -> Mirror 1 -> Mirror 2 -> Mirror 3 -> Astral Lens Receptor.
 */
export class AstralMirrorPuzzle {
  constructor(options = {}) {
    this.id = options.id ?? 'puzzle_astral_mirrors';
    this.regionId = options.regionId ?? 'astral_ruins';
    this.origin = options.origin ?? [0, 0, -14.5];
    this.targetStates = [...(options.targetStates ?? [1, 2, 0])];
    this.states = [...(options.initialStates ?? [0, 0, 0])];
    this.sampleHeight = options.sampleHeight ?? (() => this.origin[1] ?? 0);
    this.onSolved = options.onSolved ?? null;
    this.onRotate = options.onRotate ?? null;

    this.solved = this._isSolved();
    this.root = new THREE.Group();
    this.root.name = `Puzzle_${this.id}`;
    this.interactables = [];
    this._colliders = [];
    this._beamSegments = [];
    this._nodePoints = [];
    this._receptorMat = null;
    this._elapsed = 0;

    if (options.buildVisuals !== false) {
      this._buildScene();
    }
  }

  _buildScene() {
    const [ox, , oz] = this.origin;
    const emitterPos = new THREE.Vector3(ox - 5.5, this.sampleHeight(ox - 5.5, oz + 4.5) + 1.5, oz + 4.5);
    const m1Pos = new THREE.Vector3(ox - 5.5, this.sampleHeight(ox - 5.5, oz - 2.5), oz - 2.5);
    const m2Pos = new THREE.Vector3(ox + 0.0, this.sampleHeight(ox, oz - 2.5), oz - 2.5);
    const m3Pos = new THREE.Vector3(ox + 5.5, this.sampleHeight(ox + 5.5, oz + 2.5), oz + 2.5);
    const receptorPos = new THREE.Vector3(ox + 0.0, this.sampleHeight(ox, oz + 5.8) + 1.6, oz + 5.8);

    // Emitter pillar
    const emitterBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 1.35, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b4464, roughness: 0.72 })
    );
    emitterBase.position.set(emitterPos.x, emitterPos.y - 0.85, emitterPos.z);
    this.root.add(emitterBase);
    const emitterOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xaaf7ff, emissive: 0x52dcff, emissiveIntensity: 2.0 })
    );
    emitterOrb.position.copy(emitterPos);
    this.root.add(emitterOrb);

    // Receptor Vault Lens
    const recBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.72, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x41486b, roughness: 0.7 })
    );
    recBase.position.set(receptorPos.x, receptorPos.y - 0.9, receptorPos.z);
    this.root.add(recBase);
    this._receptorMat = new THREE.MeshStandardMaterial({
      color: 0xffd782,
      emissive: 0xffb347,
      emissiveIntensity: 0.5,
      roughness: 0.2
    });
    const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), this._receptorMat);
    lens.position.copy(receptorPos);
    this.root.add(lens);

    const mirrorPositions = [m1Pos, m2Pos, m3Pos];
    mirrorPositions.forEach((mp, idx) => {
      const mirror = new MirrorPrismInteractable({
        id: `${this.id}_mirror_${idx}`,
        label: `Astral Mirror Prism ${idx + 1}`,
        mirrorIndex: idx,
        position: [mp.x, mp.y, mp.z],
        puzzle: this
      });
      this.root.add(mirror.root);
      this.interactables.push(mirror);
    });

    const resetNode = new MirrorResetInteractable({
      id: `${this.id}_reset`,
      position: [ox, this.sampleHeight(ox, oz + 0.8), oz + 0.8],
      puzzle: this
    });
    this.root.add(resetNode.root);
    this.interactables.push(resetNode);

    this._nodePoints = [
      emitterPos,
      new THREE.Vector3(m1Pos.x, m1Pos.y + 1.48, m1Pos.z),
      new THREE.Vector3(m2Pos.x, m2Pos.y + 1.48, m2Pos.z),
      new THREE.Vector3(m3Pos.x, m3Pos.y + 1.48, m3Pos.z),
      receptorPos
    ];

    // Prebuild 4 light-beam meshes between consecutive path nodes
    for (let i = 0; i < this._nodePoints.length - 1; i++) {
      const a = this._nodePoints[i];
      const b = this._nodePoints[i + 1];
      const dir = b.clone().sub(a);
      const len = Math.max(0.1, dir.length());
      const mat = new THREE.MeshBasicMaterial({
        color: 0x72f5ff,
        transparent: true,
        opacity: 0.82
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 6), mat);
      beam.position.copy(a).addScaledVector(dir, 0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      this.root.add(beam);
      this._beamSegments.push(beam);
    }

    this._refreshBeamsAndVisuals();
  }

  _isSolved() {
    return this.states.every((v, idx) => (v % 4) === (this.targetStates[idx] % 4));
  }

  /**
   * Traces consecutive aligned mirror links so partial solutions reflect light proportionally.
   */
  getLitStageCount() {
    let stage = 1; // Segment 0 (emitter -> mirror 1) is always active
    for (let i = 0; i < this.targetStates.length; i++) {
      if ((this.states[i] % 4) === (this.targetStates[i] % 4)) {
        stage += 1;
      } else {
        break;
      }
    }
    return stage;
  }

  _refreshBeamsAndVisuals() {
    this.solved = this._isSolved();
    const litSegments = this.getLitStageCount();
    this._beamSegments.forEach((seg, idx) => {
      seg.visible = idx < litSegments;
      seg.material.color.setHex(this.solved ? 0x7effd4 : 0x72f5ff);
    });
    if (this._receptorMat) {
      this._receptorMat.emissive.setHex(this.solved ? 0x7effd4 : 0xffb347);
      this._receptorMat.emissiveIntensity = this.solved ? 2.6 : 0.45;
    }
    this.interactables.forEach((it) => {
      if (it.mirrorIndex !== undefined) {
        it.applyOrientation(this.states[it.mirrorIndex], it.mirrorIndex < litSegments, this.solved);
      } else if (it.setSolvedVisual) {
        it.setSolvedVisual(this.solved);
      }
    });
  }

  attachSystems({ scene, physicsWorld, physicsFactory, interactionManager }) {
    if (scene && !this.root.parent) {
      scene.add(this.root);
    }
    const factory = physicsFactory ?? physicsWorld?.factory;
    for (const item of this.interactables) {
      interactionManager?.register(item);
      if (physicsWorld && factory && !item.collider) {
        const halfY = item.mirrorIndex !== undefined ? 0.95 : 0.55;
        const col = factory.createStaticCylinder({
          center: [item.position.x, item.position.y + halfY, item.position.z],
          halfHeight: halfY,
          radius: 0.52,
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

  rotateMirror(index) {
    if (index < 0 || index >= this.states.length || this.solved) {
      return { success: false, reason: 'Invalid or sealed mirror' };
    }
    this.states[index] = (this.states[index] + 1) % 4;
    this._refreshBeamsAndVisuals();
    this.onRotate?.(index, this.states[index], this.solved);

    if (this.solved) {
      this.onSolved?.(this);
      return {
        success: true,
        solved: true,
        message: 'Astral Starlight Convergence complete! Vault Lens awakened.'
      };
    }
    return {
      success: true,
      solved: false,
      litSegments: this.getLitStageCount(),
      message: `Mirror ${index + 1} turned to ${ORIENTATIONS[this.states[index]]} (${this.getLitStageCount() - 1}/3 prisms aligned).`
    };
  }

  reset() {
    if (this.solved) return false;
    this.states = this.states.map(() => 0);
    this._refreshBeamsAndVisuals();
    return true;
  }

  update(dtSeconds) {
    this._elapsed += dtSeconds;
    this._beamSegments.forEach((seg, idx) => {
      if (seg.visible) {
        seg.material.opacity = 0.68 + Math.sin(this._elapsed * 4.5 + idx) * 0.16;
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
    this.solved = Boolean(saved.solved) || this._isSolved();
    this._refreshBeamsAndVisuals();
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
    this._beamSegments = [];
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
