import * as THREE from 'three';
import { COLLISION_GROUPS } from './CollisionLayers.js';

/**
 * Pooled Destruction System supporting optional Rapier 3D colliders for intact
 * destructible props while maintaining bounded instanced wood/stone debris and particles.
 */
export class DestructionSystem {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   sampleHeight: (x: number, z: number) => number,
   *   physicsWorld?: import('./PhysicsWorld.js').PhysicsWorld | null,
   *   physicsFactory?: import('./PhysicsBodyFactory.js').PhysicsBodyFactory | null,
   *   onImpact?: (position: THREE.Vector3, kind: string) => void
   * }} options
   */
  constructor(options) {
    this.scene = options.scene;
    this.sampleHeight = options.sampleHeight;
    this.physicsWorld = options.physicsWorld ?? null;
    this.physicsFactory = options.physicsFactory ?? null;
    this.onImpact = options.onImpact ?? null;

    this.props = []; // { id, kind: 'wood' | 'stone', mesh, originPos, originRot, collider, intact }
    this.woodPoolSize = 96;
    this.stonePoolSize = 96;
    this.particlePoolSize = 180;

    this.woodDebrisMesh = null;
    this.stoneDebrisMesh = null;
    this.woodPool = [];
    this.stonePool = [];
    this.particlePoints = null;
    this.particlePool = [];

    this._dummy = new THREE.Object3D();
    this._rng = 9001;
    this._cursor = 0;
    this._initialized = false;
  }

  _nextRandom() {
    this._rng = (this._rng * 1664525 + 1013904223) >>> 0;
    return this._rng / 4294967296;
  }

  initialize() {
    if (this._initialized) return;

    // 1. Pooled wood splinter debris
    const woodGeo = new THREE.BoxGeometry(0.14, 0.08, 0.42);
    const woodMat = new THREE.MeshStandardMaterial({
      name: 'WoodDebrisMat',
      color: '#6e492b',
      roughness: 0.85
    });
    this.woodDebrisMesh = new THREE.InstancedMesh(woodGeo, woodMat, this.woodPoolSize);
    this.woodDebrisMesh.name = 'PooledWoodDebris';
    this.woodDebrisMesh.castShadow = true;
    this.woodDebrisMesh.count = 0;
    this.scene.add(this.woodDebrisMesh);

    for (let i = 0; i < this.woodPoolSize; i += 1) {
      this.woodPool.push(this._makeDebrisSlot());
    }

    // 2. Pooled carved stone shard debris
    const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
    stoneGeo.scale(1.1, 0.72, 0.9);
    const stoneMat = new THREE.MeshStandardMaterial({
      name: 'StoneDebrisMat',
      color: '#9aa0a6',
      roughness: 0.82
    });
    this.stoneDebrisMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, this.stonePoolSize);
    this.stoneDebrisMesh.name = 'PooledStoneDebris';
    this.stoneDebrisMesh.castShadow = true;
    this.stoneDebrisMesh.count = 0;
    this.scene.add(this.stoneDebrisMesh);

    for (let i = 0; i < this.stonePoolSize; i += 1) {
      this.stonePool.push(this._makeDebrisSlot());
    }

    // 3. Pooled impact dust & arcane spark bursts
    const positions = new Float32Array(this.particlePoolSize * 3);
    const colors = new Float32Array(this.particlePoolSize * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const pMat = new THREE.PointsMaterial({
      name: 'ImpactBurstParticles',
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    this.particlePoints = new THREE.Points(pGeo, pMat);
    this.particlePoints.name = 'PooledDestructionParticles';
    this.particlePoints.geometry.setDrawRange(0, 0);
    this.scene.add(this.particlePoints);

    for (let i = 0; i < this.particlePoolSize; i += 1) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color('#ffdca8'),
        age: 0,
        maxAge: 0.85
      });
    }

    this._initialized = true;
  }

  _makeDebrisSlot() {
    return {
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      scale: 1,
      age: 0,
      maxAge: 4.5
    };
  }

  /**
   * Registers a destructible object with Rapier-ready collision metadata.
   *
   * @param {{
   *   id: string,
   *   kind: 'wood' | 'stone',
   *   object: THREE.Object3D,
   *   collider: {
   *     shape: 'box' | 'cylinder',
   *     halfExtents: [number, number, number],
   *     mass: number,
   *     friction?: number,
   *     restitution?: number,
   *     fractureThreshold?: number
   *   }
   * }} entry
   */
  registerDestructible(entry) {
    if (!this._initialized) this.initialize();

    const isRapierReady = Boolean(this.physicsWorld?.initialized && !this.physicsWorld.disposed && this.physicsFactory);
    const prop = {
      id: entry.id,
      kind: entry.kind,
      object: entry.object,
      originPos: entry.object.position.clone(),
      originRot: entry.object.rotation.clone(),
      intact: true,
      _physicsHandle: null,
      collider: {
        shape: entry.collider.shape,
        halfExtents: [...entry.collider.halfExtents],
        mass: entry.collider.mass,
        friction: entry.collider.friction ?? 0.65,
        restitution: entry.collider.restitution ?? 0.25,
        fractureThreshold: entry.collider.fractureThreshold ?? 12,
        isRapierBacked: isRapierReady
      }
    };

    if (isRapierReady) {
      const hx = prop.collider.halfExtents[0];
      const hy = prop.collider.halfExtents[1];
      const hz = prop.collider.halfExtents[2];
      const center = [
        entry.object.position.x,
        entry.object.position.y + hy,
        entry.object.position.z
      ];
      const meta = {
        tag: 'destructible',
        destructibleId: prop.id,
        kind: prop.kind,
        surface: prop.kind
      };
      prop._physicsHandle =
        prop.collider.shape === 'cylinder'
          ? this.physicsFactory.createStaticCylinder({
              center,
              halfHeight: hy,
              radius: hx,
              collisionGroups: COLLISION_GROUPS.DESTRUCTIBLE_PROP,
              friction: prop.collider.friction,
              restitution: prop.collider.restitution,
              meta
            })
          : this.physicsFactory.createStaticBox({
              center,
              halfExtents: [hx, hy, hz],
              rotationY: entry.object.rotation.y,
              collisionGroups: COLLISION_GROUPS.DESTRUCTIBLE_PROP,
              friction: prop.collider.friction,
              restitution: prop.collider.restitution,
              meta
            });
    }

    entry.object.userData.destructibleId = prop.id;
    entry.object.traverse((child) => {
      child.userData.destructibleId = prop.id;
    });

    this.props.push(prop);
    return prop;
  }

  fractureProp(id, impulseDir = new THREE.Vector3(0, 1, 0), impulseMagnitude = 6.5) {
    const prop = this.props.find((p) => p.id === id);
    if (!prop || !prop.intact) return false;

    prop.intact = false;
    prop.object.visible = false;
    if (prop._physicsHandle?.collider && !this.physicsWorld?.disposed) {
      prop._physicsHandle.collider.setEnabled(false);
    }

    const origin = prop.object.position;
    const pool = prop.kind === 'wood' ? this.woodPool : this.stonePool;
    const shardsToSpawn = prop.kind === 'wood' ? 14 : 16;

    let spawned = 0;
    for (let i = 0; i < pool.length && spawned < shardsToSpawn; i += 1) {
      const slot = pool[i];
      if (slot.active) continue;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 3.8 + this._nextRandom() * 1.4;
      slot.scale = 0.75 + this._nextRandom() * 0.65;

      slot.pos.set(
        origin.x + (this._nextRandom() - 0.5) * 0.7,
        origin.y + 0.35 + this._nextRandom() * 0.7,
        origin.z + (this._nextRandom() - 0.5) * 0.7
      );

      slot.vel.set(
        (this._nextRandom() - 0.5) * 5.2 + impulseDir.x * impulseMagnitude * 0.4,
        2.8 + this._nextRandom() * 4.4,
        (this._nextRandom() - 0.5) * 5.2 + impulseDir.z * impulseMagnitude * 0.4
      );

      slot.rot.set(
        this._nextRandom() * Math.PI * 2,
        this._nextRandom() * Math.PI * 2,
        this._nextRandom() * Math.PI * 2
      );
      slot.angVel.set(
        (this._nextRandom() - 0.5) * 10,
        (this._nextRandom() - 0.5) * 10,
        (this._nextRandom() - 0.5) * 10
      );
      spawned += 1;
    }

    // Spawn impact particle burst from fixed pool
    const burstColor = prop.kind === 'stone' ? new THREE.Color('#5be8ff') : new THREE.Color('#e6bc85');
    let particlesSpawned = 0;
    for (let i = 0; i < this.particlePool.length && particlesSpawned < 24; i += 1) {
      const pt = this.particlePool[i];
      if (pt.active) continue;
      pt.active = true;
      pt.age = 0;
      pt.maxAge = 0.65 + this._nextRandom() * 0.5;
      pt.color.copy(burstColor);
      pt.pos.set(
        origin.x + (this._nextRandom() - 0.5) * 0.5,
        origin.y + 0.5 + this._nextRandom() * 0.5,
        origin.z + (this._nextRandom() - 0.5) * 0.5
      );
      pt.vel.set(
        (this._nextRandom() - 0.5) * 4.6,
        1.5 + this._nextRandom() * 3.8,
        (this._nextRandom() - 0.5) * 4.6
      );
      particlesSpawned += 1;
    }

    this.onImpact?.(origin.clone(), prop.kind);
    return true;
  }

  triggerNextFracture() {
    const intactProps = this.props.filter((p) => p.intact);
    if (intactProps.length === 0) {
      this.resetAllProps();
      return { action: 'reset', intactCount: this.props.length };
    }
    const target = intactProps[this._cursor % intactProps.length];
    this._cursor += 1;
    this.fractureProp(target.id);
    return { action: 'fractured', propId: target.id, kind: target.kind };
  }

  resetAllProps() {
    for (const p of this.props) {
      p.intact = true;
      p.object.visible = true;
      p.object.position.copy(p.originPos);
      p.object.rotation.copy(p.originRot);
      if (p._physicsHandle?.collider && !this.physicsWorld?.disposed) {
        p._physicsHandle.collider.setEnabled(true);
      }
    }
    for (const s of this.woodPool) s.active = false;
    for (const s of this.stonePool) s.active = false;
    for (const pt of this.particlePool) pt.active = false;
    if (this.woodDebrisMesh) this.woodDebrisMesh.count = 0;
    if (this.stoneDebrisMesh) this.stoneDebrisMesh.count = 0;
    if (this.particlePoints) this.particlePoints.geometry.setDrawRange(0, 0);
  }

  _stepDebrisPool(pool, instMesh, dt) {
    if (!instMesh) return 0;
    let activeCount = 0;
    for (let i = 0; i < pool.length; i += 1) {
      const s = pool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }

      s.vel.y -= 14.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.rot.x += s.angVel.x * dt;
      s.rot.y += s.angVel.y * dt;
      s.rot.z += s.angVel.z * dt;

      const groundY = this.sampleHeight(s.pos.x, s.pos.z) + 0.08;
      if (s.pos.y < groundY) {
        s.pos.y = groundY;
        s.vel.y = Math.abs(s.vel.y) * 0.28;
        s.vel.x *= 0.65;
        s.vel.z *= 0.65;
        s.angVel.multiplyScalar(0.58);
      }

      const fadeStart = s.maxAge * 0.72;
      const shrink = s.age > fadeStart ? 1 - (s.age - fadeStart) / (s.maxAge - fadeStart) : 1;
      this._dummy.position.copy(s.pos);
      this._dummy.rotation.copy(s.rot);
      this._dummy.scale.setScalar(s.scale * Math.max(0.01, shrink));
      this._dummy.updateMatrix();
      instMesh.setMatrixAt(activeCount, this._dummy.matrix);
      activeCount += 1;
    }

    instMesh.count = activeCount;
    instMesh.visible = activeCount > 0;
    if (activeCount > 0) {
      instMesh.instanceMatrix.needsUpdate = true;
    }
    return activeCount;
  }

  update(dt = 0.016) {
    if (!this._initialized) return;

    this._stepDebrisPool(this.woodPool, this.woodDebrisMesh, dt);
    this._stepDebrisPool(this.stonePool, this.stoneDebrisMesh, dt);

    if (this.particlePoints) {
      const posAttr = this.particlePoints.geometry.getAttribute('position');
      const colAttr = this.particlePoints.geometry.getAttribute('color');
      let pCount = 0;

      for (let i = 0; i < this.particlePool.length; i += 1) {
        const pt = this.particlePool[i];
        if (!pt.active) continue;
        pt.age += dt;
        if (pt.age >= pt.maxAge) {
          pt.active = false;
          continue;
        }
        pt.vel.y -= 5.2 * dt;
        pt.pos.addScaledVector(pt.vel, dt);
        const fade = 1 - pt.age / pt.maxAge;
        posAttr.setXYZ(pCount, pt.pos.x, pt.pos.y, pt.pos.z);
        colAttr.setXYZ(pCount, pt.color.r * fade, pt.color.g * fade, pt.color.b * fade);
        pCount += 1;
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      this.particlePoints.geometry.setDrawRange(0, pCount);
      this.particlePoints.visible = pCount > 0;
    }
  }

  setVisibleAndEnabled(enabled) {
    const show = Boolean(enabled);
    for (const p of this.props) {
      if (p.mesh) {
        p.mesh.visible = show && p.intact;
      }
      if (p._physicsHandle?.collider) {
        p._physicsHandle.collider.setEnabled(show && p.intact);
      }
    }
    if (this.woodDebrisMesh) this.woodDebrisMesh.visible = show;
    if (this.stoneDebrisMesh) this.stoneDebrisMesh.visible = show;
    if (this.particlePoints) this.particlePoints.visible = show && this.particlePoints.geometry.drawRange.count > 0;
  }

  getStats() {
    const intactCount = this.props.filter((p) => p.intact).length;
    const activeWoodDebris = this.woodPool.filter((s) => s.active).length;
    const activeStoneDebris = this.stonePool.filter((s) => s.active).length;
    const activeParticles = this.particlePool.filter((p) => p.active).length;

    return {
      totalDestructibles: this.props.length,
      intactCount,
      fracturedCount: this.props.length - intactCount,
      activeDebris: activeWoodDebris + activeStoneDebris,
      activeParticles,
      poolCapacity: {
        woodDebris: this.woodPoolSize,
        stoneDebris: this.stonePoolSize,
        particles: this.particlePoolSize
      },
      rapierIntegrated: Boolean(this.physicsWorld?.initialized && !this.physicsWorld.disposed)
    };
  }

  dispose() {
    if (this.physicsWorld && !this.physicsWorld.disposed) {
      for (const p of this.props) {
        if (p._physicsHandle?.collider) {
          this.physicsWorld.removeCollider(p._physicsHandle.collider, false);
        }
        if (p._physicsHandle?.body) {
          this.physicsWorld.removeRigidBody(p._physicsHandle.body);
        }
        p._physicsHandle = null;
      }
    }
    this.woodDebrisMesh?.geometry.dispose();
    this.woodDebrisMesh?.material.dispose();
    this.stoneDebrisMesh?.geometry.dispose();
    this.stoneDebrisMesh?.material.dispose();
    this.particlePoints?.geometry.dispose();
    this.particlePoints?.material.dispose();
  }
}
