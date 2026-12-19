import * as THREE from 'three';

/**
 * Toggleable Rapier 3D wireframe debug renderer.
 * Allocates zero buffers while disabled and strips RGBA vertex colors cleanly
 * when rendering Rapier collider shapes during development or QA verification.
 */
export class PhysicsDebugRenderer {
  /**
   * @param {import('three').Scene} scene
   * @param {import('./PhysicsWorld.js').PhysicsWorld} physicsWorld
   */
  constructor(scene, physicsWorld) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.enabled = false;

    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthTest: true
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.name = 'RapierPhysicsDebugLines';
    this.lines.visible = false;
    this.lines.frustumCulled = false;
    this.lines.userData.neverCastShadow = true;
    this.lines.userData.excludeFromAO = true;
    this.scene?.add(this.lines);

    this._rgbBuffer = new Float32Array(0);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.lines.visible = this.enabled;
  }

  update() {
    if (!this.enabled || !this.physicsWorld?.world || this.physicsWorld.disposed) {
      this.lines.visible = false;
      return;
    }
    const { vertices, colors } = this.physicsWorld.world.debugRender();
    const vertCount = vertices.length / 3;
    if (vertCount === 0) {
      this.lines.visible = false;
      return;
    }

    if (this._rgbBuffer.length < vertCount * 3) {
      this._rgbBuffer = new Float32Array(vertCount * 3);
    }
    for (let i = 0; i < vertCount; i += 1) {
      this._rgbBuffer[i * 3] = colors[i * 4];
      this._rgbBuffer[i * 3 + 1] = colors[i * 4 + 1];
      this._rgbBuffer[i * 3 + 2] = colors[i * 4 + 2];
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    this.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this._rgbBuffer.subarray(0, vertCount * 3), 3)
    );
    this.geometry.computeBoundingSphere();
    this.lines.visible = true;
  }

  dispose() {
    this.lines.parent?.remove(this.lines);
    this.geometry.dispose();
    this.material.dispose();
  }
}
