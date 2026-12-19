import * as THREE from 'three';
import { VFXPool } from './VFXPool.js';

/**
 * Pooled elemental impact shockwaves, branching 3D lightning bolts, crystal frost bursts,
 * Arcane Shield dome barrier assembly, and strictly capped (max 2) flash PointLights.
 */
export class ImpactEffect {
  constructor(scene, shaderLibrary, options = {}) {
    this.scene = scene;
    this.shaderLibrary = shaderLibrary;
    this.allowFlashLights = options.allowFlashLights !== false;

    this.ringGeo = new THREE.TorusGeometry(0.65, 0.055, 8, 28);
    this.ringGeo.rotateX(Math.PI / 2);
    this.flashSphereGeo = new THREE.SphereGeometry(0.48, 12, 10);
    this.shieldSphereGeo = new THREE.SphereGeometry(1.18, 24, 18);
    this.shieldHaloGeo = new THREE.TorusGeometry(1.25, 0.03, 8, 36);
    this.shieldHaloGeo.rotateX(Math.PI / 2);

    this.ringMaterials = {
      fire: new THREE.MeshBasicMaterial({ color: '#ff7d24', transparent: true, opacity: 0.9, depthWrite: false }),
      ice: new THREE.MeshBasicMaterial({ color: '#82edff', transparent: true, opacity: 0.9, depthWrite: false }),
      lightning: new THREE.MeshBasicMaterial({ color: '#b4ccff', transparent: true, opacity: 0.95, depthWrite: false }),
      arcane: new THREE.MeshBasicMaterial({ color: '#a86dff', transparent: true, opacity: 0.9, depthWrite: false }),
      shield: new THREE.MeshBasicMaterial({ color: '#58ecff', transparent: true, opacity: 0.85, depthWrite: false })
    };

    /** @type {Array<{ mesh: THREE.Mesh, life: number, maxLife: number, startScale: number, endScale: number }>} */
    this.activeRings = [];
    /** @type {Array<{ line: THREE.Line, life: number, maxLife: number }>} */
    this.activeBolts = [];
    /** @type {Array<{ light: THREE.PointLight, life: number, maxLife: number, peakIntensity: number }>} */
    this.activeLights = [];

    this.ringPool = new VFXPool({
      initialSize: 8,
      maxSize: 20,
      factory: () => {
        const m = new THREE.Mesh(this.ringGeo, this.ringMaterials.arcane);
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

    // Pre-allocated 14-vertex zigzag lightning lines (zero per-frame BufferGeometry allocation)
    this.boltLineMaterial = new THREE.LineBasicMaterial({
      color: '#cfe3ff',
      transparent: true,
      opacity: 0.95
    });
    this.boltPool = new VFXPool({
      initialSize: 6,
      maxSize: 12,
      factory: () => {
        const pts = new Float32Array(14 * 3);
        const geo = new THREE.BufferGeometry();
        const attr = new THREE.BufferAttribute(pts, 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('position', attr);
        const line = new THREE.Line(geo, this.boltLineMaterial);
        line.visible = false;
        line.frustumCulled = false;
        this.scene?.add(line);
        return line;
      },
      onAcquire: (line) => {
        line.visible = true;
      },
      onRelease: (line) => {
        line.visible = false;
      },
      onDispose: (line) => {
        this.scene?.remove(line);
        line.geometry.dispose();
      }
    });

    // Max 2 pooled dynamic point lights to protect RTX 2050/3050 budgets
    this.lightPool = new VFXPool({
      initialSize: 2,
      maxSize: 2,
      factory: () => {
        const light = new THREE.PointLight('#ff9a44', 0, 9.5, 2.0);
        light.visible = false;
        this.scene?.add(light);
        return light;
      },
      onAcquire: (l) => {
        l.visible = true;
      },
      onRelease: (l) => {
        l.intensity = 0;
        l.visible = false;
      },
      onDispose: (l) => {
        this.scene?.remove(l);
      }
    });

    // Arcane Shield dome visual assembly
    this.shieldMat = shaderLibrary.createShieldDomeMaterial();
    this.shieldGroup = new THREE.Group();
    this.shieldGroup.name = 'MagicEngine_ArcaneShieldDome';
    this.shieldDomeMesh = new THREE.Mesh(this.shieldSphereGeo, this.shieldMat);
    this.shieldHaloMesh = new THREE.Mesh(this.shieldHaloGeo, this.ringMaterials.shield);
    this.shieldGroup.add(this.shieldDomeMesh, this.shieldHaloMesh);
    this.shieldGroup.visible = false;
    this.scene?.add(this.shieldGroup);

    // Charge spire orb hovering near casting hand
    this.chargeMat = shaderLibrary.createElementalCoreMaterial('arcane');
    this.chargeOrbMesh = new THREE.Mesh(this.flashSphereGeo, this.chargeMat);
    this.chargeOrbMesh.name = 'MagicEngine_ChargeOrb';
    this.chargeOrbMesh.visible = false;
    this.scene?.add(this.chargeOrbMesh);

    this._shieldCaster = null;
    this._shieldHitFlash = 0;
  }

  setProfileQuality({ allowFlashLights = true } = {}) {
    this.allowFlashLights = Boolean(allowFlashLights);
    if (!this.allowFlashLights) {
      this.activeLights.length = 0;
      this.lightPool.releaseAll();
    }
  }

  rebuildMaterials() {
    this.shieldMat?.dispose?.();
    this.shieldMat = this.shaderLibrary.createShieldDomeMaterial();
    this.shieldDomeMesh.material = this.shieldMat;

    this.chargeMat?.dispose?.();
    this.chargeMat = this.shaderLibrary.createElementalCoreMaterial('arcane');
    this.chargeOrbMesh.material = this.chargeMat;
  }

  spawnShockwave(position, { element = 'arcane', startScale = 0.45, endScale = 3.2, duration = 0.36 } = {}) {
    const mesh = this.ringPool.acquire();
    if (!mesh) return;
    mesh.material = this.ringMaterials[element] || this.ringMaterials.arcane;
    mesh.position.set(position.x, position.y + 0.14, position.z);
    mesh.scale.setScalar(startScale);
    this.activeRings.push({ mesh, life: duration, maxLife: duration, startScale, endScale });
  }

  spawnFlashLight(position, colorHex = '#ff9442', intensity = 4.2, duration = 0.24) {
    if (!this.allowFlashLights) return;
    const light = this.lightPool.acquire();
    if (!light) return;
    light.color.set(colorHex);
    light.position.set(position.x, position.y + 0.65, position.z);
    light.intensity = intensity;
    this.activeLights.push({ light, life: duration, maxLife: duration, peakIntensity: intensity });
  }

  spawnLightningBolt(start, end, branches = []) {
    this._emitBoltSegment(start, end, 0.24, 0.55);
    if (Array.isArray(branches)) {
      for (const bEnd of branches) {
        this._emitBoltSegment(end, bEnd, 0.22, 0.42);
      }
    }
    this.spawnFlashLight(end, '#9cc2ff', 5.2, 0.22);
    this.spawnShockwave(end, { element: 'lightning', startScale: 0.4, endScale: 2.3, duration: 0.26 });
  }

  _emitBoltSegment(start, end, duration, jitterAmount) {
    const line = this.boltPool.acquire();
    if (!line) return;
    const attr = line.geometry.getAttribute('position');
    const arr = attr.array;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const env = Math.sin(t * Math.PI);
      arr[i * 3] = start.x + (end.x - start.x) * t + (Math.random() - 0.5) * jitterAmount * env;
      arr[i * 3 + 1] = start.y + (end.y - start.y) * t + (Math.random() - 0.5) * jitterAmount * 0.7 * env;
      arr[i * 3 + 2] = start.z + (end.z - start.z) * t + (Math.random() - 0.5) * jitterAmount * env;
    }
    attr.needsUpdate = true;
    this.activeBolts.push({ line, life: duration, maxLife: duration });
  }

  showChargeOrb(origin, element = 'arcane', chargeRatio = 0) {
    const c = {
      fire: '#ff6e24',
      ice: '#6ce8ff',
      lightning: '#9cbaff',
      arcane: '#63e8ff'
    }[element] || '#63e8ff';
    if (this.chargeMat.uniforms?.uColorOuter) {
      this.chargeMat.uniforms.uColorOuter.value.set(c);
    } else if (this.chargeMat.color) {
      this.chargeMat.color.set(c);
    }
    this.chargeOrbMesh.position.copy(origin);
    this.chargeOrbMesh.scale.setScalar(0.28 + chargeRatio * 0.58);
    this.chargeOrbMesh.visible = true;
  }

  hideChargeOrb() {
    this.chargeOrbMesh.visible = false;
  }

  activateShieldDome(caster) {
    this._shieldCaster = caster;
    this._shieldHitFlash = 0.65;
    this.shieldGroup.visible = true;
    this._syncShieldTransform();
  }

  triggerShieldHitFlash() {
    this._shieldHitFlash = 1.0;
  }

  deactivateShieldDome() {
    this.shieldGroup.visible = false;
    this._shieldCaster = null;
    this._shieldHitFlash = 0;
  }

  _syncShieldTransform() {
    const c = this._shieldCaster;
    if (!c) return;
    const pos = c.position;
    if (pos) {
      this.shieldGroup.position.set(pos.x, pos.y + 1.08, pos.z);
    }
  }

  update(dt) {
    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.ringPool.release(r.mesh);
        this.activeRings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - p, 2);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * eased);
    }

    for (let i = this.activeBolts.length - 1; i >= 0; i--) {
      const b = this.activeBolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.boltPool.release(b.line);
        this.activeBolts.splice(i, 1);
      }
    }

    for (let i = this.activeLights.length - 1; i >= 0; i--) {
      const l = this.activeLights[i];
      l.life -= dt;
      if (l.life <= 0) {
        this.lightPool.release(l.light);
        this.activeLights.splice(i, 1);
        continue;
      }
      l.light.intensity = l.peakIntensity * (l.life / l.maxLife);
    }

    if (this.shieldGroup.visible) {
      this._syncShieldTransform();
      this.shieldHaloMesh.rotation.z += dt * 2.2;
      this.shieldDomeMesh.rotation.y -= dt * 0.85;
      this._shieldHitFlash = Math.max(0, this._shieldHitFlash - dt * 2.6);
      if (this.shieldMat.uniforms?.uHitFlash) {
        this.shieldMat.uniforms.uHitFlash.value = this._shieldHitFlash;
      }
    }
  }

  clearAll() {
    this.activeRings.length = 0;
    this.activeBolts.length = 0;
    this.activeLights.length = 0;
    this.ringPool.releaseAll();
    this.boltPool.releaseAll();
    this.lightPool.releaseAll();
    this.hideChargeOrb();
    this.deactivateShieldDome();
  }

  dispose() {
    this.clearAll();
    this.ringPool.dispose();
    this.boltPool.dispose();
    this.lightPool.dispose();
    this.scene?.remove(this.shieldGroup);
    this.scene?.remove(this.chargeOrbMesh);
    this.ringGeo.dispose();
    this.flashSphereGeo.dispose();
    this.shieldSphereGeo.dispose();
    this.shieldHaloGeo.dispose();
    this.boltLineMaterial.dispose();
    this.shieldMat?.dispose?.();
    this.chargeMat?.dispose?.();
    for (const m of Object.values(this.ringMaterials)) m?.dispose?.();
  }
}
