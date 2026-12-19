import * as THREE from 'three';
import { VFXPool } from './VFXPool.js';

/**
 * Pooled elemental projectile visual silhouettes and motion-wake ghost spheres.
 * Gives Fire, Ice, and Arcane projectiles unmistakable distinct 3D forms.
 */
export class ProjectileTrail {
  constructor(scene, shaderLibrary, particleSystem, options = {}) {
    this.scene = scene;
    this.shaderLibrary = shaderLibrary;
    this.particles = particleSystem;
    this.trailDensity = 1.0;

    this.coreGeo = new THREE.SphereGeometry(0.24, 14, 12);
    this.iceSpearGeo = new THREE.ConeGeometry(0.16, 0.92, 6);
    this.iceSpearGeo.rotateX(Math.PI / 2);
    this.ringGeo = new THREE.TorusGeometry(0.36, 0.032, 8, 22);
    this.wakeGeo = new THREE.SphereGeometry(0.13, 8, 6);

    this.materials = {
      fire: shaderLibrary.createElementalCoreMaterial('fire'),
      ice: shaderLibrary.createElementalCoreMaterial('ice'),
      lightning: shaderLibrary.createElementalCoreMaterial('lightning'),
      arcane: shaderLibrary.createElementalCoreMaterial('arcane')
    };

    this.wakeMaterials = {
      fire: new THREE.MeshBasicMaterial({ color: '#ff7d2a', transparent: true, opacity: 0.65, depthWrite: false }),
      ice: new THREE.MeshBasicMaterial({ color: '#8ef0ff', transparent: true, opacity: 0.65, depthWrite: false }),
      lightning: new THREE.MeshBasicMaterial({ color: '#b4ccff', transparent: true, opacity: 0.72, depthWrite: false }),
      arcane: new THREE.MeshBasicMaterial({ color: '#9c78ff', transparent: true, opacity: 0.65, depthWrite: false })
    };

    /** @type {Map<string, any>} */
    this.activeProjectiles = new Map();
    /** @type {Array<{ mesh: THREE.Mesh, life: number, maxLife: number, startScale: number }>} */
    this.activeWakes = [];

    this.projPool = new VFXPool({
      initialSize: options.projPoolSize ?? 8,
      maxSize: 18,
      factory: () => {
        const root = new THREE.Group();
        const coreMesh = new THREE.Mesh(this.coreGeo, this.materials.arcane);
        const iceMesh = new THREE.Mesh(this.iceSpearGeo, this.materials.ice);
        const ringA = new THREE.Mesh(this.ringGeo, this.materials.arcane);
        const ringB = new THREE.Mesh(this.ringGeo, this.materials.arcane);
        ringB.rotation.y = Math.PI * 0.5;
        root.add(coreMesh, iceMesh, ringA, ringB);
        root.userData = { coreMesh, iceMesh, ringA, ringB };
        root.visible = false;
        this.scene?.add(root);
        return root;
      },
      onAcquire: (root) => {
        root.visible = true;
      },
      onRelease: (root) => {
        root.visible = false;
      },
      onDispose: (root) => {
        this.scene?.remove(root);
      }
    });

    this.wakePool = new VFXPool({
      initialSize: options.wakePoolSize ?? 24,
      maxSize: 64,
      factory: () => {
        const m = new THREE.Mesh(this.wakeGeo, this.wakeMaterials.arcane);
        m.visible = false;
        this.scene?.add(m);
        return m;
      },
      onAcquire: (m) => {
        m.visible = true;
      },
      onRelease: (m) => {
        m.visible = false;
      },
      onDispose: (m) => {
        this.scene?.remove(m);
      }
    });

    this._lookTarget = new THREE.Vector3();
    this._dirTmp = new THREE.Vector3();
  }

  setProfileQuality({ trailDensity = 1.0 } = {}) {
    this.trailDensity = Math.max(0.25, Math.min(1.0, trailDensity));
  }

  rebuildMaterials() {
    for (const k of Object.keys(this.materials)) {
      this.materials[k]?.dispose?.();
      this.materials[k] = this.shaderLibrary.createElementalCoreMaterial(k);
    }
  }

  spawn(id, { element = 'arcane', position, direction, chargeRatio = 0 }) {
    const root = this.projPool.acquire();
    if (!root) return;

    const { coreMesh, iceMesh, ringA, ringB } = root.userData;
    const mat = this.materials[element] || this.materials.arcane;
    const scaleBoost = 1 + chargeRatio * 0.48;

    coreMesh.visible = element !== 'ice';
    iceMesh.visible = element === 'ice';
    ringA.visible = element === 'arcane' || element === 'fire';
    ringB.visible = element === 'arcane';

    coreMesh.material = mat;
    iceMesh.material = mat;
    ringA.material = mat;
    ringB.material = mat;

    root.position.copy(position);
    root.scale.setScalar(scaleBoost);
    if (direction && direction.lengthSq() > 1e-4) {
      this._lookTarget.copy(position).add(direction);
      root.lookAt(this._lookTarget);
    }

    this.activeProjectiles.set(id, {
      id,
      root,
      element,
      chargeRatio,
      wakeAccum: 0,
      lastPos: position.clone(),
      direction: direction ? direction.clone().normalize() : new THREE.Vector3(0, 0, 1)
    });
  }

  updateProjectile(id, { position, velocity }) {
    const entry = this.activeProjectiles.get(id);
    if (!entry) return;

    entry.root.position.copy(position);
    if (velocity && velocity.lengthSq() > 1e-4) {
      this._dirTmp.copy(velocity).normalize();
      this._lookTarget.copy(position).add(this._dirTmp);
      entry.root.lookAt(this._lookTarget);
      entry.direction.copy(this._dirTmp);
    }

    const { ringA, ringB } = entry.root.userData;
    if (ringA.visible) ringA.rotation.z += 0.14;
    if (ringB.visible) ringB.rotation.x += 0.11;

    const stepDist = entry.lastPos.distanceTo(position);
    entry.wakeAccum += stepDist;
    const wakeSpacing = 0.52 / this.trailDensity;
    if (entry.wakeAccum >= wakeSpacing) {
      entry.wakeAccum = 0;
      const wakeMesh = this.wakePool.acquire();
      if (wakeMesh) {
        wakeMesh.material = this.wakeMaterials[entry.element] || this.wakeMaterials.arcane;
        wakeMesh.position.copy(position);
        const sc = (0.75 + entry.chargeRatio * 0.45) * (entry.element === 'ice' ? 0.72 : 1.0);
        wakeMesh.scale.setScalar(sc);
        this.activeWakes.push({ mesh: wakeMesh, life: 0.24, maxLife: 0.24, startScale: sc });
      }
      if (this.particles && this.trailDensity >= 0.4) {
        this.particles.emitDirectionalWake(
          position,
          entry.direction,
          entry.element,
          this.trailDensity >= 0.85 ? 2 : 1
        );
      }
    }
    entry.lastPos.copy(position);
  }

  despawn(id) {
    const entry = this.activeProjectiles.get(id);
    if (!entry) return;
    this.projPool.release(entry.root);
    this.activeProjectiles.delete(id);
  }

  update(dt) {
    for (let i = this.activeWakes.length - 1; i >= 0; i--) {
      const w = this.activeWakes[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.wakePool.release(w.mesh);
        this.activeWakes.splice(i, 1);
        continue;
      }
      const ratio = w.life / w.maxLife;
      w.mesh.scale.setScalar(w.startScale * ratio);
    }
  }

  clearAll() {
    for (const id of Array.from(this.activeProjectiles.keys())) {
      this.despawn(id);
    }
    this.activeWakes.length = 0;
    this.wakePool.releaseAll();
  }

  dispose() {
    this.clearAll();
    this.projPool.dispose();
    this.wakePool.dispose();
    this.coreGeo.dispose();
    this.iceSpearGeo.dispose();
    this.ringGeo.dispose();
    this.wakeGeo.dispose();
    for (const m of Object.values(this.materials)) m?.dispose?.();
    for (const m of Object.values(this.wakeMaterials)) m?.dispose?.();
  }
}
