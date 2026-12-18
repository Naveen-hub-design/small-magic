import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { DestructionSystem } from '../../src/engine/physics/DestructionSystem.js';

describe('DestructionSystem Pooled Lifecycle', () => {
  it('registers wood & stone destructibles, fractures with bounded pools, steps physics, and resets cleanly', () => {
    const scene = new THREE.Scene();
    const onImpact = vi.fn();
    const destruction = new DestructionSystem({
      scene,
      sampleHeight: () => 0,
      onImpact
    });
    destruction.initialize();

    const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    crateMesh.position.set(-5, 0.5, 4);
    const urnMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1), new THREE.MeshBasicMaterial());
    urnMesh.position.set(6, 0.5, -3);

    destruction.registerDestructible({
      id: 'crate_1',
      kind: 'wood',
      object: crateMesh,
      collider: { shape: 'box', halfExtents: [0.5, 0.5, 0.5], mass: 18 }
    });
    destruction.registerDestructible({
      id: 'urn_1',
      kind: 'stone',
      object: urnMesh,
      collider: { shape: 'cylinder', halfExtents: [0.4, 0.5, 0.4], mass: 25 }
    });

    expect(destruction.getStats().intactCount).toBe(2);
    expect(destruction.props[0].collider.isRapierBacked).toBe(false);

    // Fracture crate
    const fractured = destruction.fractureProp('crate_1', new THREE.Vector3(1, 0, 0), 8);
    expect(fractured).toBe(true);
    expect(crateMesh.visible).toBe(false);
    expect(onImpact).toHaveBeenCalledTimes(1);

    // Duplicate fracture on already-broken prop returns false
    expect(destruction.fractureProp('crate_1')).toBe(false);

    // Step simulation and verify active debris + particles stay bounded within pool sizes
    destruction.update(0.05);
    let stats = destruction.getStats();
    expect(stats.intactCount).toBe(1);
    expect(stats.fracturedCount).toBe(1);
    expect(stats.activeDebris).toBeGreaterThan(0);
    expect(stats.activeDebris).toBeLessThanOrEqual(stats.poolCapacity.woodDebris + stats.poolCapacity.stoneDebris);

    // Fracture urn, then verify triggerNextFracture resets when all props are broken
    destruction.triggerNextFracture();
    expect(destruction.getStats().intactCount).toBe(0);
    const resetRes = destruction.triggerNextFracture();
    expect(resetRes.action).toBe('reset');
    stats = destruction.getStats();
    expect(stats.intactCount).toBe(2);
    expect(stats.activeDebris).toBe(0);
    expect(crateMesh.visible).toBe(true);
    expect(urnMesh.visible).toBe(true);

    destruction.dispose();
  });
});
