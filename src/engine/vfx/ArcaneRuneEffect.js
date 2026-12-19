import * as THREE from 'three';
import { VFXPool } from './VFXPool.js';

/**
 * Manages pooled 3D arcane rune circles and ground elemental decals (scorch/frost/lightning/arcane sigils)
 * with smooth radial fade-in/out and zero dynamic material allocation leaks.
 */
export class ArcaneRuneEffect {
  constructor(scene, shaderLibrary, options = {}) {
    this.scene = scene;
    this.shaderLibrary = shaderLibrary;
    this.sharedGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedGeo.rotateX(-Math.PI / 2);

    this.materials = {
      fire: shaderLibrary.createRuneCircleMaterial('fire'),
      ice: shaderLibrary.createRuneCircleMaterial('ice'),
      lightning: shaderLibrary.createRuneCircleMaterial('lightning'),
      arcane: shaderLibrary.createRuneCircleMaterial('arcane')
    };

    /** @type {Array<{ mesh: THREE.Mesh, elapsed: number, duration: number, startScale: number, endScale: number, spin: number }>} */
    this.activeDecals = [];

    this.pool = new VFXPool({
      initialSize: options.poolSize ?? 10,
      maxSize: options.maxSize ?? 24,
      factory: () => {
        const mesh = new THREE.Mesh(this.sharedGeo, this.materials.arcane);
        mesh.visible = false;
        mesh.renderOrder = 3;
        this.scene?.add(mesh);
        return mesh;
      },
      onAcquire: (mesh) => {
        mesh.visible = true;
      },
      onRelease: (mesh) => {
        mesh.visible = false;
      },
      onDispose: (mesh) => {
        this.scene?.remove(mesh);
      }
    });
  }

  spawnGroundRune(position, { element = 'arcane', startScale = 1.6, endScale = 2.8, duration = 0.75, spin = 1.8 } = {}) {
    const mesh = this.pool.acquire();
    if (!mesh) return null;
    mesh.material = this.materials[element] || this.materials.arcane;
    mesh.position.set(position.x, position.y + 0.04, position.z);
    mesh.scale.setScalar(startScale);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.activeDecals.push({ mesh, elapsed: 0, duration, startScale, endScale, spin });
    return mesh;
  }

  rebuildMaterials() {
    for (const key of Object.keys(this.materials)) {
      this.materials[key]?.dispose?.();
      this.materials[key] = this.shaderLibrary.createRuneCircleMaterial(key);
    }
  }

  update(dt) {
    for (let i = this.activeDecals.length - 1; i >= 0; i--) {
      const entry = this.activeDecals[i];
      entry.elapsed += dt;
      const t = Math.min(1, entry.elapsed / Math.max(0.05, entry.duration));
      if (t >= 1) {
        this.pool.release(entry.mesh);
        this.activeDecals.splice(i, 1);
        continue;
      }
      const s = entry.startScale + (entry.endScale - entry.startScale) * (1 - Math.pow(1 - t, 2));
      entry.mesh.scale.setScalar(s);
      entry.mesh.rotation.y += entry.spin * dt;
      if (entry.mesh.material.uniforms?.uOpacity) {
        entry.mesh.material.uniforms.uOpacity.value = Math.sin(t * Math.PI);
      }
    }
  }

  clearAll() {
    this.activeDecals.length = 0;
    this.pool.releaseAll();
  }

  dispose() {
    this.activeDecals.length = 0;
    this.pool.dispose();
    this.sharedGeo.dispose();
    for (const mat of Object.values(this.materials)) {
      mat?.dispose?.();
    }
  }
}
