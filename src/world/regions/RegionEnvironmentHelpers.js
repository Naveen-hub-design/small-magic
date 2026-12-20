import * as THREE from 'three';
import { InteractableBase } from '../../engine/interaction/InteractableBase.js';
import { COLLISION_GROUPS } from '../../engine/physics/CollisionLayers.js';
import { REGION_DEFINITIONS } from '../../engine/world/RegionDefinition.js';

export function buildRegionTerrainMesh({
  size = 110,
  segments = 72,
  sampleHeight,
  colorFn,
  roughness = 0.9,
  metalness = 0.04,
  name = 'RegionTerrain'
}) {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sampleHeight(x, z);
    pos.setY(i, y);
    colorFn(x, y, z, tmp);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    name: `${name}Mat`,
    vertexColors: true,
    roughness,
    metalness
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.userData.neverCastShadow = true;
  return mesh;
}

export class RegionPortalInteractable extends InteractableBase {
  constructor({ id, targetRegionId, position, color = 0x52efff, worldState, onTravel }) {
    const def = REGION_DEFINITIONS[targetRegionId];
    super({
      id,
      label: `Waygate to ${def?.name ?? targetRegionId}`,
      actionLabel: `Travel to ${def?.name ?? targetRegionId}`,
      category: 'region_portal',
      position,
      focusOffsetY: 1.5,
      interactionRadius: 3.6,
      facingCosThreshold: -0.45,
      cooldownSec: 0.75,
      oneShot: false
    });
    this.targetRegionId = targetRegionId;
    this.worldState = worldState;
    this.onTravel = onTravel;
    this.color = color;
    this._ringMat = null;
    this._ringMesh = null;
    this._elapsed = 0;
    this._buildVisual();
  }

  _buildVisual() {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.72, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: 0x343d4f, roughness: 0.8, metalness: 0.2 })
    );
    base.position.y = 0.18;
    base.receiveShadow = true;
    this.root.add(base);

    const archMat = new THREE.MeshStandardMaterial({ color: 0x4b5770, roughness: 0.7, metalness: 0.24 });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.52), archMat);
    leftPillar.position.set(-1.35, 1.7, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.52), archMat);
    rightPillar.position.set(1.35, 1.7, 0);
    rightPillar.castShadow = true;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.48, 0.62), archMat);
    lintel.position.set(0, 3.45, 0);
    this.root.add(leftPillar, rightPillar, lintel);

    this._ringMat = new THREE.MeshStandardMaterial({
      color: this.color,
      emissive: this.color,
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.3
    });
    this._ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.09, 10, 24), this._ringMat);
    this._ringMesh.position.y = 1.75;
    this.root.add(this._ringMesh);
  }

  canInteract(context) {
    const unlocked = this.worldState ? this.worldState.isRegionUnlocked(this.targetRegionId) : true;
    const def = REGION_DEFINITIONS[this.targetRegionId];
    this.locked = !unlocked;
    this.lockReason = unlocked ? '' : def?.unlockRequirementText || 'Region Locked';
    return super.canInteract(context);
  }

  onInteract() {
    this.onTravel?.(this.targetRegionId);
    return { success: true, targetRegionId: this.targetRegionId };
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    this._elapsed += dtSeconds;
    const unlocked = this.worldState ? this.worldState.isRegionUnlocked(this.targetRegionId) : true;
    if (this._ringMesh) {
      this._ringMesh.rotation.z += dtSeconds * (unlocked ? 1.1 : 0.2);
    }
    if (this._ringMat) {
      this._ringMat.emissive.setHex(unlocked ? this.color : 0x8a3d3d);
      this._ringMat.emissiveIntensity = unlocked
        ? 1.45 + Math.sin(this._elapsed * 3.1) * 0.35
        : 0.35;
    }
  }
}

export class LoreTabletInteractable extends InteractableBase {
  constructor({ id, label, loreId, position, color = 0x7ae2ff, onRead }) {
    super({
      id,
      label,
      actionLabel: 'Inspect Ancient Chronicle',
      category: 'lore_tablet',
      position,
      focusOffsetY: 1.1,
      interactionRadius: 3.1,
      facingCosThreshold: -0.4,
      cooldownSec: 0.5,
      oneShot: false
    });
    this.loreId = loreId;
    this.onRead = onRead;

    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.55, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x3b4458, roughness: 0.85, metalness: 0.14 })
    );
    stone.position.y = 0.78;
    stone.castShadow = true;
    this.root.add(stone);

    const inlay = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.92, 0.32),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.05,
        roughness: 0.28
      })
    );
    inlay.position.y = 0.82;
    this.root.add(inlay);
  }

  onInteract() {
    this.onRead?.(this.loreId);
    return { success: true, loreId: this.loreId };
  }
}

export class RelicCollectibleInteractable extends InteractableBase {
  constructor({ id, label, itemId, quantity = 1, position, color = 0xffcf6e, locked = false, lockReason = '', onCollect }) {
    super({
      id,
      label,
      actionLabel: `Collect ${label}`,
      category: 'relic_collectible',
      position,
      focusOffsetY: 0.9,
      interactionRadius: 3.1,
      facingCosThreshold: -0.45,
      cooldownSec: 0.4,
      oneShot: true,
      locked,
      lockReason
    });
    this.itemId = itemId;
    this.quantity = quantity;
    this.onCollect = onCollect;
    this._gem = null;
    this._elapsed = 0;

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.52, 0.58, 8),
      new THREE.MeshStandardMaterial({ color: 0x394354, roughness: 0.8 })
    );
    pedestal.position.y = 0.29;
    this.root.add(pedestal);

    this._gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 1),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: locked ? 0.35 : 1.7,
        roughness: 0.2
      })
    );
    this._gem.position.y = 0.98;
    this.root.add(this._gem);
  }

  setUnlocked(unlocked = true) {
    this.locked = !unlocked;
    if (unlocked) this.lockReason = '';
    if (this._gem?.material) {
      this._gem.material.emissiveIntensity = unlocked ? 1.8 : 0.35;
    }
  }

  onInteract() {
    if (this._gem) this._gem.visible = false;
    this.onCollect?.(this.itemId, this.quantity, this.id);
    return { success: true, itemId: this.itemId, quantity: this.quantity };
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    this._elapsed += dtSeconds;
    if (this._gem && this._gem.visible) {
      this._gem.position.y = 0.98 + Math.sin(this._elapsed * 2.4) * 0.08;
      this._gem.rotation.y += dtSeconds * 1.4;
    }
  }
}

export function attachInteractableCylinder(item, physicsWorld, physicsFactory, colliders, radius = 0.58, halfHeight = 0.9) {
  if (!physicsWorld || !physicsFactory || item.collider) return null;
  const col = physicsFactory.createStaticCylinder({
    center: [item.position.x, item.position.y + halfHeight, item.position.z],
    halfHeight,
    radius,
    collisionGroups: COLLISION_GROUPS.INTERACTABLE_BODY,
    meta: { tag: 'interactable', interactableId: item.id }
  });
  if (col) {
    item.collider = col.collider;
    item.rigidBody = col.body;
    item.physicsWorld = physicsWorld;
    colliders.push(col);
  }
  return col;
}

export function buildInstancedCylinders({
  count,
  positions,
  geo,
  mat,
  name,
  castShadow = true,
  receiveShadow = true
}) {
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.name = name;
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i += 1) {
    const p = positions[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    dummy.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

export function disposeRegionContext(ctx, systems = {}) {
  if (!ctx) return;
  const { interactionManager, physicsWorld, explorationManager } = systems;

  for (const id of ctx.interactableIds || []) {
    interactionManager?.unregister(id, { dispose: true });
  }
  for (const locId of ctx.explorationLocationIds || []) {
    explorationManager?.unregisterLocation?.(locId);
  }
  if (physicsWorld && !physicsWorld.disposed) {
    for (const bundle of ctx.colliders || []) {
      if (bundle?.collider) physicsWorld.removeCollider(bundle.collider);
      if (bundle?.body) physicsWorld.removeRigidBody(bundle.body);
    }
  }
  ctx.root?.parent?.remove(ctx.root);
  ctx.root?.traverse((obj) => {
    if (obj.isMesh || obj.isInstancedMesh) {
      obj.geometry?.dispose?.();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
      else obj.material?.dispose?.();
    }
  });
}
