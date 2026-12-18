import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { CullingSystem } from '../../src/engine/renderer/CullingSystem.js';

describe('CullingSystem and LOD Selection', () => {
  it('culls objects outside camera frustum or beyond maxDistance', () => {
    const culling = new CullingSystem();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 150);
    camera.position.set(0, 5, 20);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const visibleObj = new THREE.Group();
    const behindObj = new THREE.Group();
    const farObj = new THREE.Group();

    culling.registerCullable(visibleObj, { center: [0, 0, 0], radius: 2, maxDistance: 60 });
    culling.registerCullable(behindObj, { center: [0, 0, 45], radius: 2, maxDistance: 60 });
    culling.registerCullable(farObj, { center: [0, 0, -90], radius: 2, maxDistance: 40 });

    const stats = culling.update(camera);
    expect(visibleObj.visible).toBe(true);
    expect(behindObj.visible).toBe(false);
    expect(farObj.visible).toBe(false);
    expect(stats.visibleNodes).toBe(1);
    expect(stats.culledNodes).toBe(2);
  });

  it('selects LOD levels by scaled camera distance with anti-popping hysteresis', () => {
    const culling = new CullingSystem();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 200);
    const lod = new THREE.LOD();
    const m0 = new THREE.Object3D();
    const m1 = new THREE.Object3D();
    const m2 = new THREE.Object3D();
    lod.addLevel(m0, 0);
    lod.addLevel(m1, 20);
    lod.addLevel(m2, 45);
    lod.updateMatrixWorld();

    culling.registerLOD(lod, 3.0);

    // Near camera -> LOD0
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    culling.update(camera);
    expect(m0.visible).toBe(true);
    expect(m1.visible).toBe(false);

    // Past 20m -> switches to LOD1
    camera.position.set(0, 0, 22);
    culling.update(camera);
    expect(m1.visible).toBe(true);
    expect(m0.visible).toBe(false);

    // Stepping back to 19m (within 3m hysteresis band 17..20) keeps LOD1 to avoid popping
    camera.position.set(0, 0, 19);
    culling.update(camera);
    expect(m1.visible).toBe(true);

    // Stepping clearly inside 16m restores LOD0
    camera.position.set(0, 0, 15.5);
    culling.update(camera);
    expect(m0.visible).toBe(true);

    // Profile scaling compresses distances
    culling.setLODDistanceScale(0.5);
    camera.position.set(0, 0, 24);
    culling.update(camera);
    expect(m2.visible).toBe(true);
  });
});
