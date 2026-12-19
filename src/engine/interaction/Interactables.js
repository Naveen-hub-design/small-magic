import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';
import { InteractableBase } from './InteractableBase.js';

/**
 * 1. Ancient Shrine — Imparts lore wisdom and grants minor arcane energy restoration.
 */
export class AncientShrineInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'shrine',
      actionLabel: options.actionLabel ?? 'Commune with Ancient Shrine',
      cooldownSec: options.cooldownSec ?? 1.2
    });
    this.loreText = options.loreText ?? 'An inscription hums: "Attune the bridge rune to unseal the eastern vault."';
    this.healAmount = options.healAmount ?? 25;
    this.onUseCallback = options.onUse ?? null;
    this._crystal = null;
    this._buildMesh(options.physicsFactory ?? null);
  }

  _buildMesh(physicsFactory) {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#5c6678', roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#c9a455',
      roughness: 0.35,
      metalness: 0.75
    });
    const glyphMat = new THREE.MeshStandardMaterial({
      color: '#4de4ff',
      emissive: '#1cc6ff',
      emissiveIntensity: 1.5,
      roughness: 0.25
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.35, 8), stoneMat);
    base.position.y = 0.175;
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.35, 6), stoneMat);
    pillar.position.y = 0.98;
    pillar.castShadow = true;
    this.root.add(pillar);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 16), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.66;
    this.root.add(collar);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glyphMat);
    crystal.position.y = 2.08;
    crystal.scale.set(0.85, 1.35, 0.85);
    this.root.add(crystal);
    this._crystal = crystal;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticCylinder({
        center: [this.position.x, this.position.y + 0.9, this.position.z],
        halfHeight: 0.9,
        radius: 0.62,
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'interactable', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  onInteract(context) {
    const healed = context.hero?.health?.heal(this.healAmount) ?? 0;
    this.onUseCallback?.(context, this);
    return {
      success: true,
      activated: true,
      loreText: this.loreText,
      healed,
      message: healed > 0 ? `${this.loreText} (+${healed} HP)` : this.loreText
    };
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._crystal) {
      this._crystal.rotation.y += dtSeconds * (this.activated ? 2.2 : 1.0);
    }
  }
}

/**
 * 2. Checkpoint Shrine — Restores player HP, unlocks respawn anchor, and triggers save persistence.
 */
export class CheckpointShrineInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'checkpoint',
      actionLabel: options.actionLabel ?? 'Attune Checkpoint & Save',
      cooldownSec: options.cooldownSec ?? 0.9
    });
    this.spawnOffset = options.spawnOffset ?? [1.8, 0, 1.2];
    this.spawnYaw = options.spawnYaw ?? 0;
    this.onActivateCheckpoint = options.onActivateCheckpoint ?? null;
    this._crystal = null;
    this._ring = null;
    this._buildMesh(options.physicsFactory ?? null);
  }

  _buildMesh(physicsFactory) {
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.62, 0.92, 6),
      new THREE.MeshStandardMaterial({ color: '#6b7582', roughness: 0.8 })
    );
    stone.position.y = 0.46;
    stone.castShadow = true;
    stone.receiveShadow = true;
    this.root.add(stone);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.045, 8, 24),
      new THREE.MeshStandardMaterial({
        color: '#46f5a8',
        emissive: '#14d482',
        emissiveIntensity: 1.2,
        roughness: 0.25
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.94;
    this.root.add(ring);
    this._ring = ring;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.25, 0),
      new THREE.MeshStandardMaterial({
        color: '#46f5a8',
        emissive: '#14d482',
        emissiveIntensity: 1.85,
        roughness: 0.2
      })
    );
    crystal.position.y = 1.32;
    crystal.scale.set(0.8, 1.4, 0.8);
    this.root.add(crystal);
    this._crystal = crystal;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticCylinder({
        center: [this.position.x, this.position.y + 0.6, this.position.z],
        halfHeight: 0.6,
        radius: 0.56,
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'interactable', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  onInteract(context) {
    const healed = context.hero?.health?.heal(999) ?? 0;
    const checkpointData = {
      id: this.id,
      name: this.label,
      position: [
        this.position.x + this.spawnOffset[0],
        this.position.y + this.spawnOffset[1],
        this.position.z + this.spawnOffset[2]
      ],
      yaw: this.spawnYaw
    };
    this.onActivateCheckpoint?.(checkpointData, context);
    return {
      success: true,
      activated: true,
      healed,
      checkpoint: checkpointData,
      message: `Checkpoint attuned: ${this.label} (Progress Saved)`
    };
  }

  importState(saved) {
    super.importState(saved);
    if (this._ring?.material) {
      this._ring.material.emissiveIntensity = this.activated ? 2.4 : 1.2;
    }
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._crystal) {
      this._crystal.rotation.y += dtSeconds * (this.activated ? 2.4 : 1.4);
      this._crystal.position.y = 1.32 + Math.sin(performance.now() * 0.003) * 0.08;
    }
  }
}

/**
 * 3. Wooden Chest — Opens animated hinged lid once and awards items directly to InventoryManager.
 */
export class WoodenChestInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'chest',
      actionLabel: options.actionLabel ?? 'Open Supply Chest',
      oneShot: true
    });
    this.loot = Array.isArray(options.loot)
      ? options.loot.map((l) => ({ itemId: l.itemId, quantity: l.quantity ?? 1 }))
      : [];
    this.yaw = options.yaw ?? 0;
    this.root.rotation.y = this.yaw;
    this._lidPivot = null;
    this._lidTargetAngle = 0;
    this._buildMesh(options.physicsFactory ?? null);
  }

  _buildMesh(physicsFactory) {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4426', roughness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d8ab4e', roughness: 0.32, metalness: 0.82 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#ffd978',
      emissive: '#f5a623',
      emissiveIntensity: 1.1,
      roughness: 0.3
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.56, 0.72), woodMat);
    body.position.y = 0.28;
    body.castShadow = true;
    body.receiveShadow = true;
    this.root.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.1, 0.76), brassMat);
    trim.position.y = 0.53;
    this.root.add(trim);

    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.08), glowMat);
    clasp.position.set(0, 0.52, 0.39);
    this.root.add(clasp);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.56, -0.36);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 0.74), woodMat);
    lid.position.set(0, 0.11, 0.36);
    lid.castShadow = true;
    lidPivot.add(lid);
    this.root.add(lidPivot);
    this._lidPivot = lidPivot;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticBox({
        center: [this.position.x, this.position.y + 0.42, this.position.z],
        halfExtents: [0.58, 0.42, 0.42],
        rotationY: this.yaw,
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'interactable', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  onInteract(context) {
    const granted = [];
    if (context.inventory) {
      for (const entry of this.loot) {
        const res = context.inventory.addItem(entry.itemId, entry.quantity);
        if (res.added > 0) {
          granted.push({ itemId: entry.itemId, quantity: res.added });
        }
      }
    }
    this._lidTargetAngle = -Math.PI * 0.52;
    const summary = granted.map((g) => `${g.quantity}x ${g.itemId}`).join(', ');
    return {
      success: true,
      activated: true,
      granted,
      message: granted.length > 0 ? `Looted chest: ${summary}` : `Opened ${this.label}`
    };
  }

  importState(saved) {
    super.importState(saved);
    if (this.activated || this.interactedCount > 0) {
      this._lidTargetAngle = -Math.PI * 0.52;
      if (this._lidPivot) this._lidPivot.rotation.x = this._lidTargetAngle;
    } else {
      this._lidTargetAngle = 0;
      if (this._lidPivot) this._lidPivot.rotation.x = 0;
    }
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._lidPivot) {
      this._lidPivot.rotation.x = THREE.MathUtils.lerp(
        this._lidPivot.rotation.x,
        this._lidTargetAngle,
        Math.min(1, dtSeconds * 8)
      );
    }
  }
}

/**
 * 4. Rune Switch — Energizes linked Arcane circuits (such as unlocking the Waystone Passage Door).
 */
export class RuneSwitchInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'switch',
      actionLabel: options.actionLabel ?? 'Activate Rune Switch',
      cooldownSec: options.cooldownSec ?? 0.65
    });
    this.linkedTargetIds = Array.isArray(options.linkedTargetIds) ? [...options.linkedTargetIds] : [];
    this.onActivateSwitch = options.onActivateSwitch ?? null;
    this._orb = null;
    this._buildMesh(options.physicsFactory ?? null);
  }

  getActionText() {
    return this.activated ? 'Rune Switch Energized' : this.actionLabel;
  }

  _buildMesh(physicsFactory) {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#4d5666', roughness: 0.78 });
    const runeMat = new THREE.MeshStandardMaterial({
      color: '#ff944d',
      emissive: '#ff6a1a',
      emissiveIntensity: 1.4,
      roughness: 0.25
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.28, 0.86), stoneMat);
    base.position.y = 0.14;
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);

    const obelisk = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.28, 0.42), stoneMat);
    obelisk.position.y = 0.88;
    obelisk.castShadow = true;
    this.root.add(obelisk);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), runeMat);
    orb.position.y = 1.72;
    this.root.add(orb);
    this._orb = orb;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticBox({
        center: [this.position.x, this.position.y + 0.8, this.position.z],
        halfExtents: [0.46, 0.8, 0.46],
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'interactable', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  _applyVisualState() {
    if (!this._orb?.material) return;
    if (this.activated) {
      this._orb.material.color.set('#47f3ff');
      this._orb.material.emissive.set('#14d8f5');
      this._orb.material.emissiveIntensity = 2.4;
    } else {
      this._orb.material.color.set('#ff944d');
      this._orb.material.emissive.set('#ff6a1a');
      this._orb.material.emissiveIntensity = 1.4;
    }
  }

  onInteract(context) {
    this.activated = true;
    this._applyVisualState();
    this.onActivateSwitch?.(this, context);
    return {
      success: true,
      activated: true,
      linkedTargetIds: [...this.linkedTargetIds],
      message: 'Bridge Rune Switch energized — Waystone Seal weakened!'
    };
  }

  importState(saved) {
    super.importState(saved);
    this._applyVisualState();
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._orb) {
      this._orb.rotation.y += dtSeconds * (this.activated ? 3.2 : 0.9);
      this._orb.rotation.x += dtSeconds * (this.activated ? 1.1 : 0.25);
    }
  }
}

/**
 * 5. Locked Door / Waystone Passage Barrier — Physically blocks traversal via Rapier collider
 * until unsealed by a Rune Switch or required key item, then swings/lowers open cleanly.
 */
export class LockedDoorInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'door',
      actionLabel: options.actionLabel ?? 'Open Waystone Passage',
      locked: options.locked !== undefined ? options.locked : true,
      lockReason: options.lockReason ?? 'Sealed — Energize the Bridge Rune Switch first',
      cooldownSec: 0.5
    });
    this.yaw = options.yaw ?? 0;
    this.root.rotation.y = this.yaw;
    this.requiredItemId = options.requiredItemId ?? null;
    this.switchPowered = Boolean(options.switchPowered);
    this.isOpen = Boolean(options.isOpen);
    this.onDoorOpened = options.onDoorOpened ?? null;
    this._barrierMesh = null;
    this._gateAnimT = this.isOpen ? 1 : 0;
    this._buildMesh(options.physicsFactory ?? null);
    this._syncDoorPhysicsAndVisuals(true);
  }

  setSwitchPowered(powered) {
    this.switchPowered = Boolean(powered);
    if (this.switchPowered) {
      this.locked = false;
      this.lockReason = '';
    }
    this._syncDoorPhysicsAndVisuals(false);
  }

  canInteract(context = {}) {
    if (this.isOpen) {
      return { allowed: false, locked: false, reason: 'Passage Open' };
    }
    const hasKey = Boolean(this.requiredItemId && context.inventory?.hasItem?.(this.requiredItemId, 1));
    if (!this.locked || this.switchPowered || hasKey) {
      return { allowed: true, locked: false, reason: '' };
    }
    return {
      allowed: false,
      locked: true,
      reason: this.lockReason || 'Locked'
    };
  }

  _buildMesh(physicsFactory) {
    const barrierMat = new THREE.MeshStandardMaterial({
      color: '#ff6f59',
      emissive: '#ff4224',
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.72,
      roughness: 0.25
    });

    const barrier = new THREE.Mesh(new THREE.BoxGeometry(2.55, 3.2, 0.26), barrierMat);
    barrier.position.y = 1.6;
    barrier.castShadow = false;
    this.root.add(barrier);
    this._barrierMesh = barrier;

    // Stone threshold bar at base
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.16, 0.56),
      new THREE.MeshStandardMaterial({ color: '#5b6370', roughness: 0.85 })
    );
    sill.position.y = 0.08;
    sill.receiveShadow = true;
    this.root.add(sill);

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticBox({
        center: [this.position.x, this.position.y + 1.6, this.position.z],
        halfExtents: [1.32, 1.65, 0.32],
        rotationY: this.yaw,
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'locked_door', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  _syncDoorPhysicsAndVisuals(snap = false) {
    if (this.collider) {
      this.collider.setEnabled(!this.isOpen);
    }
    if (this._barrierMesh?.material) {
      if (this.switchPowered && !this.isOpen) {
        this._barrierMesh.material.color.set('#47f3ff');
        this._barrierMesh.material.emissive.set('#1cd8f5');
      } else if (!this.switchPowered) {
        this._barrierMesh.material.color.set('#ff6f59');
        this._barrierMesh.material.emissive.set('#ff4224');
      }
    }
    if (snap && this._barrierMesh) {
      this._gateAnimT = this.isOpen ? 1 : 0;
      this._barrierMesh.visible = !this.isOpen;
      this._barrierMesh.scale.y = this.isOpen ? 0.01 : 1.0;
    }
  }

  onInteract(context) {
    this.locked = false;
    this.isOpen = true;
    this.activated = true;
    this.enabled = false;
    if (this.requiredItemId && !this.switchPowered && context.inventory?.hasItem?.(this.requiredItemId, 1)) {
      context.inventory.removeItem(this.requiredItemId, 1);
    }
    this._syncDoorPhysicsAndVisuals(false);
    this.onDoorOpened?.(this, context);
    return {
      success: true,
      activated: true,
      isOpen: true,
      message: 'Waystone Passage unsealed — path ahead is open!'
    };
  }

  exportState() {
    return {
      ...super.exportState(),
      switchPowered: this.switchPowered,
      isOpen: this.isOpen
    };
  }

  importState(saved) {
    super.importState(saved);
    this.switchPowered = Boolean(saved?.switchPowered);
    this.isOpen = Boolean(saved?.isOpen);
    if (this.isOpen) {
      this.locked = false;
      this.enabled = false;
    }
    this._syncDoorPhysicsAndVisuals(true);
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._barrierMesh) {
      const target = this.isOpen ? 1 : 0;
      this._gateAnimT = THREE.MathUtils.lerp(this._gateAnimT, target, Math.min(1, dtSeconds * 6));
      this._barrierMesh.scale.y = Math.max(0.01, 1.0 - this._gateAnimT);
      this._barrierMesh.position.y = 1.6 * (1.0 - this._gateAnimT);
      this._barrierMesh.material.opacity = 0.72 * (1.0 - this._gateAnimT);
      this._barrierMesh.visible = this._gateAnimT < 0.96;
    }
  }
}

/**
 * 6. Collectible Crystal — Gleaming levitating shard collected once into InventoryManager.
 */
export class CollectibleCrystalInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'collectible',
      actionLabel: options.actionLabel ?? 'Collect Crystal Shard',
      oneShot: true
    });
    this.itemId = options.itemId ?? 'astral_shard';
    this.quantity = options.quantity ?? 1;
    this.colorHex = options.colorHex ?? '#52efff';
    this.onCollected = options.onCollected ?? null;
    this._crystalMesh = null;
    this._buildMesh(options.physicsFactory ?? null);
  }

  _buildMesh(physicsFactory) {
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.36, 0.42, 6),
      new THREE.MeshStandardMaterial({ color: '#555e6d', roughness: 0.8 })
    );
    pedestal.position.y = 0.21;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.root.add(pedestal);

    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: this.colorHex,
        emissive: this.colorHex,
        emissiveIntensity: 1.85,
        roughness: 0.15,
        metalness: 0.15
      })
    );
    shard.position.y = 0.96;
    shard.scale.set(0.75, 1.45, 0.75);
    this.root.add(shard);
    this._crystalMesh = shard;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticCylinder({
        center: [this.position.x, this.position.y + 0.75, this.position.z],
        halfHeight: 0.7,
        radius: 0.38,
        sensor: true,
        collisionGroups: COLLISION_GROUPS.INTERACT_SENSOR,
        meta: { tag: 'collectible', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  onInteract(context) {
    const addedRes = context.inventory?.addItem(this.itemId, this.quantity) ?? { added: this.quantity };
    if (addedRes.added <= 0) {
      return { success: false, reason: 'Inventory is full!' };
    }
    this._applyCollectedState(true);
    this.onCollected?.(this, context);
    return {
      success: true,
      activated: true,
      itemId: this.itemId,
      quantity: addedRes.added,
      message: `Collected ${this.label}`
    };
  }

  _applyCollectedState(collected) {
    if (this._crystalMesh) {
      this._crystalMesh.visible = !collected;
    }
    if (this.collider) {
      this.collider.setEnabled(!collected);
    }
  }

  importState(saved) {
    super.importState(saved);
    const collected = this.activated || this.interactedCount > 0;
    this._applyCollectedState(collected);
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._crystalMesh?.visible) {
      this._crystalMesh.rotation.y += dtSeconds * 2.1;
      this._crystalMesh.position.y = 0.96 + Math.sin(performance.now() * 0.004) * 0.1;
    }
  }
}

/**
 * 7. Elemental Spell Shrine / Tome Conduit — Unlocks a new elemental spell family cleanly.
 */
export class SpellShrineInteractable extends InteractableBase {
  constructor(options) {
    super({
      ...options,
      category: 'spell_shrine',
      actionLabel: options.actionLabel ?? 'Attune Elemental Spell Conduit',
      cooldownSec: options.cooldownSec ?? 0.9
    });
    this.spellId = options.spellId ?? 'fire_pyre';
    this.colorHex = options.colorHex ?? '#ff6e24';
    this.onUnlockSpell = options.onUnlockSpell ?? null;
    this._crystal = null;
    this._ring = null;
    this._buildMesh(options.physicsFactory ?? null);
  }

  _buildMesh(physicsFactory) {
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.98, 8),
      new THREE.MeshStandardMaterial({ color: '#454e5d', roughness: 0.78 })
    );
    stone.position.y = 0.49;
    stone.castShadow = true;
    stone.receiveShadow = true;
    this.root.add(stone);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.04, 8, 22),
      new THREE.MeshStandardMaterial({
        color: this.colorHex,
        emissive: this.colorHex,
        emissiveIntensity: 1.65,
        roughness: 0.22
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.05;
    this.root.add(ring);
    this._ring = ring;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: this.colorHex,
        emissive: this.colorHex,
        emissiveIntensity: 2.1,
        roughness: 0.18,
        metalness: 0.15
      })
    );
    crystal.position.y = 1.46;
    crystal.scale.set(0.82, 1.38, 0.82);
    this.root.add(crystal);
    this._crystal = crystal;

    if (physicsFactory) {
      this.physicsWorld = physicsFactory.physicsWorld;
      const b = physicsFactory.createStaticCylinder({
        center: [this.position.x, this.position.y + 0.65, this.position.z],
        halfHeight: 0.65,
        radius: 0.52,
        collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
        meta: { tag: 'interactable', interactableId: this.id, category: this.category }
      });
      this.rigidBody = b.body;
      this.collider = b.collider;
    }
  }

  onInteract(context) {
    const res = this.onUnlockSpell?.(this.spellId, context, this);
    this.activated = true;
    this.enabled = false;
    if (this._ring?.material) {
      this._ring.material.emissiveIntensity = 2.6;
    }
    return {
      success: true,
      activated: true,
      spellId: this.spellId,
      message: res?.message || `Attuned ${this.label}`
    };
  }

  importState(saved) {
    super.importState(saved);
    this.enabled = !(this.activated || this.interactedCount > 0);
    if (this._ring?.material) {
      this._ring.material.emissiveIntensity = this.activated ? 2.6 : 1.65;
    }
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    if (this._crystal) {
      this._crystal.rotation.y += dtSeconds * (this.activated ? 2.4 : 1.2);
      this._crystal.position.y = 1.46 + Math.sin(performance.now() * 0.0035) * 0.07;
    }
    if (this._ring) {
      this._ring.rotation.z += dtSeconds * 0.8;
    }
  }
}
