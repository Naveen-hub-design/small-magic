import * as THREE from 'three';

/**
 * Manages character equipment and VFX attachment sockets (weapon grip, hand cast points,
 * stow slots, head crown, chest focus core). Decoupled from specific meshes so Hero,
 * Enemies, and Bosses share the exact same interface.
 */
export class CharacterAttachmentManager {
  /**
   * @param {THREE.Object3D} characterRoot
   */
  constructor(characterRoot) {
    this.root = characterRoot;
    /** @type {Map<string, THREE.Object3D>} */
    this.sockets = new Map();
    /** @type {Map<string, { object: THREE.Object3D, disposeOnDetach: boolean }>} */
    this.attachments = new Map();

    this._refreshSocketMap();
  }

  _refreshSocketMap() {
    this.sockets.clear();
    if (!this.root) return;
    this.root.traverse((obj) => {
      if (obj.isBone || obj.name?.startsWith('Socket_')) {
        if (obj.name) {
          this.sockets.set(obj.name, obj);
        }
      }
    });
  }

  getSocketNames() {
    return Array.from(this.sockets.keys());
  }

  hasSocket(socketName) {
    return this.sockets.has(socketName);
  }

  getSocketNode(socketName) {
    return this.sockets.get(socketName) || null;
  }

  /**
   * Attaches any Three.js object (weapon mesh/LOD, glowing orb, shield, VFX emitter)
   * cleanly onto `socketName` with optional local offset/rotation/scale.
   *
   * @param {string} socketName
   * @param {THREE.Object3D} object3D
   * @param {{
   *   offset?: [number, number, number],
   *   rotationEuler?: [number, number, number],
   *   scale?: number | [number, number, number],
   *   disposeOnDetach?: boolean
   * }} [options]
   */
  attach(socketName, object3D, options = {}) {
    const socket = this.sockets.get(socketName);
    if (!socket) {
      throw new Error(`Attachment socket "${socketName}" not found on character hierarchy.`);
    }
    if (this.attachments.has(socketName)) {
      this.detach(socketName);
    }

    if (options.offset) {
      object3D.position.set(...options.offset);
    } else {
      object3D.position.set(0, 0, 0);
    }

    if (options.rotationEuler) {
      object3D.rotation.set(...options.rotationEuler);
    } else {
      object3D.rotation.set(0, 0, 0);
    }

    if (typeof options.scale === 'number') {
      object3D.scale.setScalar(options.scale);
    } else if (Array.isArray(options.scale)) {
      object3D.scale.set(...options.scale);
    } else {
      object3D.scale.set(1, 1, 1);
    }

    socket.add(object3D);
    this.attachments.set(socketName, {
      object: object3D,
      disposeOnDetach: Boolean(options.disposeOnDetach)
    });
    return object3D;
  }

  /**
   * Moves an existing equipped object cleanly from one socket to another (e.g., Hand <-> Back stow).
   */
  moveAttachment(fromSocket, toSocket, options = {}) {
    const record = this.attachments.get(fromSocket);
    if (!record) return null;
    const obj = record.object;
    record.object.parent?.remove(obj);
    this.attachments.delete(fromSocket);
    return this.attach(toSocket, obj, { ...options, disposeOnDetach: record.disposeOnDetach });
  }

  getAttachment(socketName) {
    return this.attachments.get(socketName)?.object || null;
  }

  detach(socketName) {
    const record = this.attachments.get(socketName);
    if (!record) return null;
    record.object.parent?.remove(record.object);
    if (record.disposeOnDetach) {
      record.object.traverse((node) => {
        node.geometry?.dispose?.();
        const mats = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
        for (const m of mats) m?.dispose?.();
      });
    }
    this.attachments.delete(socketName);
    return record.object;
  }

  getSocketWorldPosition(socketName, outVec = new THREE.Vector3()) {
    const socket = this.sockets.get(socketName);
    if (!socket) return null;
    this.root.updateMatrixWorld(true);
    return socket.getWorldPosition(outVec);
  }

  getSocketWorldQuaternion(socketName, outQuat = new THREE.Quaternion()) {
    const socket = this.sockets.get(socketName);
    if (!socket) return null;
    this.root.updateMatrixWorld(true);
    return socket.getWorldQuaternion(outQuat);
  }

  dispose() {
    for (const key of Array.from(this.attachments.keys())) {
      this.detach(key);
    }
    this.sockets.clear();
  }
}
