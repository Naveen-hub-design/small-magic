import * as THREE from 'three';
import { InteractableBase } from '../interaction/InteractableBase.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

const ELEMENT_THEME = Object.freeze({
  fire: Object.freeze({ label: 'Pyre Conduit', color: 0xff6536, spellHint: 'Ember Orb (1)' }),
  ice: Object.freeze({ label: 'Rime Conduit', color: 0x5be3ff, spellHint: 'Frost Lance (2)' }),
  lightning: Object.freeze({ label: 'Tempest Conduit', color: 0xc292ff, spellHint: 'Storm Bolt (3)' }),
  arcane: Object.freeze({ label: 'Astral Conduit', color: 0x72ffcf, spellHint: 'Arcane Nova (4)' })
});

class ConduitNodeInteractable extends InteractableBase {
  constructor({ id, element, position, puzzle }) {
    const theme = ELEMENT_THEME[element] ?? ELEMENT_THEME.arcane;
    super({
      id,
      label: theme.label,
      actionLabel: `Inspect (${theme.spellHint})`,
      category: 'puzzle_conduit',
      position,
      interactionRadius: 3.3,
      facingCosThreshold: -0.35,
      cooldownSec: 0.35,
      oneShot: false
    });
    this.element = element;
    this.theme = theme;
    this.puzzle = puzzle;
    this.energized = false;
    this._orbMat = null;
    this._orbMesh = null;
    this._buildVisual();
  }

  _buildVisual() {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.72, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: 0x2f3b44, roughness: 0.85, metalness: 0.14 })
    );
    base.position.y = 0.45;
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.07, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x76859b, roughness: 0.42, metalness: 0.55 })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.05;
    this.root.add(ring);

    this._orbMat = new THREE.MeshStandardMaterial({
      color: this.theme.color,
      emissive: this.theme.color,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.2
    });
    this._orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), this._orbMat);
    this._orbMesh.position.y = 1.52;
    this.root.add(this._orbMesh);
  }

  setEnergized(active) {
    this.energized = Boolean(active);
    if (this._orbMat) {
      this._orbMat.emissiveIntensity = this.energized ? 2.6 : 0.45;
    }
    this.actionLabel = this.energized
      ? `${this.theme.label} (Energized)`
      : `Strike with ${this.theme.spellHint}`;
  }

  onInteract() {
    if (this.energized) {
      return { success: true, message: `${this.theme.label} hums with stable elemental mana.` };
    }
    return {
      success: true,
      message: `${this.theme.label} awaits ${this.theme.spellHint} — cast matching magic onto the crystal.`
    };
  }
}

class ConduitResetInteractable extends InteractableBase {
  constructor({ id, position, puzzle }) {
    super({
      id,
      label: 'Conduit Balance Stone (Reset)',
      actionLabel: 'Reset Conduits',
      category: 'puzzle_reset',
      position,
      interactionRadius: 3.1,
      facingCosThreshold: -0.35,
      cooldownSec: 0.4,
      oneShot: false
    });
    this.puzzle = puzzle;

    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.52, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x314039, roughness: 0.85 })
    );
    stone.position.y = 0.39;
    this.root.add(stone);

    this._coreMat = new THREE.MeshStandardMaterial({
      color: 0x6ef7b2,
      emissive: 0x36d98a,
      emissiveIntensity: 0.9,
      roughness: 0.25
    });
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), this._coreMat);
    cap.position.y = 1.05;
    this.root.add(cap);
  }

  setSolvedVisual(solved) {
    if (this._coreMat) {
      this._coreMat.emissiveIntensity = solved ? 2.2 : 0.9;
    }
    this.actionLabel = solved ? 'Harmonic Link Complete' : 'Reset Conduits';
  }

  onInteract() {
    if (this.puzzle.solved) {
      return { success: false, reason: 'Conduit network already stabilized' };
    }
    this.puzzle.reset();
    return { success: true, message: 'Sylvan conduits discharged and reset.' };
  }
}

/**
 * Elemental Conduit Puzzle driven by Kaelen's M6 Fire/Ice/Lightning spell system via DamageSystem.
 * Wrong elemental hits are harmlessly rejected with explanatory feedback; matching hits illuminate beams.
 */
export class ElementalConduitPuzzle {
  constructor(options = {}) {
    this.id = options.id ?? 'puzzle_forest_conduits';
    this.regionId = options.regionId ?? 'whispering_forest';
    this.origin = options.origin ?? [8.0, 0, -14.0];
    this.elements = [...(options.elements ?? ['fire', 'ice', 'lightning'])];
    this.sampleHeight = options.sampleHeight ?? (() => this.origin[1] ?? 0);
    this.onSolved = options.onSolved ?? null;
    this.onElementHit = options.onElementHit ?? null;

    /** @type {Record<string, boolean>} */
    this.energizedMap = {};
    for (const el of this.elements) {
      this.energizedMap[el] = Boolean(options.initialEnergized?.[el]);
    }
    this.solved = this._checkSolved();

    this.root = new THREE.Group();
    this.root.name = `Puzzle_${this.id}`;
    this.interactables = [];
    this.conduits = new Map();
    this._colliders = [];
    this._receiverIds = [];
    this._beams = new Map();
    this._elapsed = 0;

    if (options.buildVisuals !== false) {
      this._buildScene();
    }
  }

  _buildScene() {
    const [ox, , oz] = this.origin;
    const offsets = [
      [-4.2, -1.6],
      [0.0, -4.4],
      [4.2, -1.6]
    ];

    const hubY = this.sampleHeight(ox, oz) + 1.1;

    this.elements.forEach((element, idx) => {
      const [dx, dz] = offsets[idx] ?? [idx * 3.0, -2.5];
      const cx = ox + dx;
      const cz = oz + dz;
      const cy = this.sampleHeight(cx, cz);

      const node = new ConduitNodeInteractable({
        id: `${this.id}_${element}`,
        element,
        position: [cx, cy, cz],
        puzzle: this
      });
      node.setEnergized(this.energizedMap[element]);
      this.root.add(node.root);
      this.interactables.push(node);
      this.conduits.set(element, node);

      // Visual energy link beam from conduit crystal toward central Balance Stone
      const start = new THREE.Vector3(cx, cy + 1.52, cz);
      const end = new THREE.Vector3(ox, hubY, oz);
      const dir = end.clone().sub(start);
      const len = Math.max(0.1, dir.length());
      const beamMat = new THREE.MeshBasicMaterial({
        color: ELEMENT_THEME[element]?.color ?? 0x72ffcf,
        transparent: true,
        opacity: this.energizedMap[element] ? 0.78 : 0.08
      });
      const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 6), beamMat);
      beamMesh.position.copy(start).addScaledVector(dir, 0.5);
      beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      beamMesh.visible = this.energizedMap[element];
      this.root.add(beamMesh);
      this._beams.set(element, beamMesh);
    });

    const resetNode = new ConduitResetInteractable({
      id: `${this.id}_reset`,
      position: [ox, this.sampleHeight(ox, oz), oz],
      puzzle: this
    });
    resetNode.setSolvedVisual(this.solved);
    this.root.add(resetNode.root);
    this.interactables.push(resetNode);
  }

  attachSystems({ scene, physicsWorld, physicsFactory, interactionManager, damageSystem }) {
    if (scene && !this.root.parent) {
      scene.add(this.root);
    }
    const factory = physicsFactory ?? physicsWorld?.factory;
    for (const item of this.interactables) {
      interactionManager?.register(item);
      if (item instanceof ConduitNodeInteractable) {
        const receiverId = `conduit_${item.id}`;
        const receiver = {
          receiveDamage: ({ element, attackerId }) => {
            const out = this.applyElementalHit(item.element, element, { attackerId });
            return {
              applied: out.matched,
              damage: 0,
              remainingHp: 1,
              maxHp: 1,
              died: false,
              triggeredStagger: false,
              message: out.message
            };
          }
        };
        damageSystem?.registerReceiver(receiverId, receiver);
        this._receiverIds.push({ id: receiverId, damageSystem });

        if (physicsWorld && factory && !item.collider) {
          const col = factory.createStaticCylinder({
            center: [item.position.x, item.position.y + 1.0, item.position.z],
            halfHeight: 1.0,
            radius: 0.72,
            collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
            meta: {
              tag: 'puzzle_conduit',
              entityId: receiverId,
              interactableId: item.id,
              conduitElement: item.element,
              receiver
            }
          });
          if (col) {
            item.collider = col.collider;
            item.rigidBody = col.body;
            item.physicsWorld = physicsWorld;
            this._colliders.push(col);
          }
        }
      } else if (physicsWorld && factory && !item.collider) {
        const col = factory.createStaticCylinder({
          center: [item.position.x, item.position.y + 0.55, item.position.z],
          halfHeight: 0.55,
          radius: 0.46,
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

  _checkSolved() {
    return this.elements.every((el) => Boolean(this.energizedMap[el]));
  }

  applyElementalHit(targetElement, incomingElement, _meta = {}) {
    if (!this.elements.includes(targetElement)) {
      return { matched: false, solved: this.solved, message: 'Unknown conduit.' };
    }
    if (this.solved) {
      return { matched: false, solved: true, message: 'Sylvan conduits are already harmonized.' };
    }
    const normalized = String(incomingElement || '').toLowerCase();
    if (normalized !== targetElement) {
      const msg = `${ELEMENT_THEME[targetElement]?.label ?? targetElement} rejected ${normalized || 'physical'} strike — cast ${targetElement.toUpperCase()} magic!`;
      this.onElementHit?.({
        targetElement,
        incomingElement: normalized,
        matched: false,
        solved: false,
        message: msg
      });
      return {
        matched: false,
        solved: false,
        message: msg
      };
    }

    const already = this.energizedMap[targetElement];
    this.energizedMap[targetElement] = true;
    const node = this.conduits.get(targetElement);
    node?.setEnergized(true);
    const beam = this._beams.get(targetElement);
    if (beam) {
      beam.visible = true;
      beam.material.opacity = 0.82;
    }

    this.solved = this._checkSolved();
    this.interactables.forEach((it) => it.setSolvedVisual?.(this.solved));
    const msg = this.solved
      ? 'All Sylvan Elemental Conduits Harmonized! Ancient barrier dissipated.'
      : `${ELEMENT_THEME[targetElement]?.label} energized (${this.elements.filter((e) => this.energizedMap[e]).length}/${this.elements.length}).`;
    this.onElementHit?.({
      targetElement,
      incomingElement: normalized,
      matched: !already,
      solved: this.solved,
      message: msg
    });

    if (this.solved) {
      this.onSolved?.(this);
      return {
        matched: true,
        solved: true,
        message: msg
      };
    }
    return {
      matched: true,
      solved: false,
      message: msg
    };
  }

  reset() {
    if (this.solved) return false;
    for (const el of this.elements) {
      this.energizedMap[el] = false;
      this.conduits.get(el)?.setEnergized(false);
      const beam = this._beams.get(el);
      if (beam) {
        beam.visible = false;
        beam.material.opacity = 0.08;
      }
    }
    return true;
  }

  update(dtSeconds) {
    this._elapsed += dtSeconds;
    let i = 0;
    for (const [, node] of this.conduits) {
      if (node._orbMesh) {
        node._orbMesh.position.y = 1.52 + Math.sin(this._elapsed * 2.5 + i) * 0.09;
        node._orbMesh.rotation.y += dtSeconds * (node.energized ? 2.8 : 0.7);
      }
      i += 1;
    }
  }

  exportState() {
    return {
      id: this.id,
      energizedMap: { ...this.energizedMap },
      solved: this.solved
    };
  }

  importState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (saved.energizedMap && typeof saved.energizedMap === 'object') {
      for (const el of this.elements) {
        this.energizedMap[el] = Boolean(saved.energizedMap[el]);
        this.conduits.get(el)?.setEnergized(this.energizedMap[el]);
        const beam = this._beams.get(el);
        if (beam) {
          beam.visible = this.energizedMap[el];
          beam.material.opacity = this.energizedMap[el] ? 0.82 : 0.08;
        }
      }
    }
    this.solved = Boolean(saved.solved) || this._checkSolved();
    this.interactables.forEach((it) => it.setSolvedVisual?.(this.solved));
  }

  dispose({ interactionManager, physicsWorld, damageSystem } = {}) {
    for (const entry of this._receiverIds) {
      (entry.damageSystem || damageSystem)?.unregisterReceiver(entry.id);
    }
    this._receiverIds = [];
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
    this.conduits.clear();
    this._beams.clear();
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
