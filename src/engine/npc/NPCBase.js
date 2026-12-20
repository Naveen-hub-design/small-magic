import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Reusable visual and animation wrapper for M8 NPCs.
 * Instantiates cloned Blender `npc_world_wanderer` skeletons with role-specific cloth tints,
 * crest crystal indicators, and smooth `Idle` / `Talk` / `Wave` / `Bow` crossfade playback.
 */
export class NPCBase {
  constructor({ definition, templateAsset = null }) {
    this.definition = definition;
    this.id = definition.id;
    this.root = new THREE.Group();
    this.root.name = `NPC_${definition.id}`;

    this.modelRoot = null;
    this.mixer = null;
    /** @type {Map<string, THREE.AnimationAction>} */
    this.actions = new Map();
    this.activeClip = 'Idle';
    this._indicatorMesh = null;
    this._indicatorMat = null;
    this._elapsed = 0;

    if (templateAsset?.templateScene) {
      this._buildFromAsset(templateAsset);
    } else {
      this._buildFallbackVisual();
    }
    this._buildIndicator();
  }

  _buildFromAsset(templateAsset) {
    const clone = SkeletonUtils.clone(templateAsset.templateScene);
    clone.name = `NPCModel_${this.id}`;
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material && typeof child.material.clone === 'function') {
          const mat = child.material.clone();
          const low = `${child.name} ${mat.name || ''}`.toLowerCase();
          if (low.includes('gem') || low.includes('orb')) {
            mat.color?.setHex(this.definition.crystalColor);
            mat.emissive?.setHex(this.definition.crystalColor);
            mat.emissiveIntensity = 1.4;
          } else if (low.includes('trim') || low.includes('sash')) {
            mat.color?.setHex(this.definition.trimColor);
          } else {
            mat.color?.setHex(this.definition.cloakColor).lerp(new THREE.Color(0xffffff), 0.25);
            mat.emissive?.setHex(this.definition.crystalColor);
            mat.emissiveIntensity = Math.max(0.45, mat.emissiveIntensity || 0.65);
          }
          child.material = mat;
        }
      }
    });
    this.modelRoot = clone;
    this.root.add(clone);

    if (Array.isArray(templateAsset.animations) && templateAsset.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(clone);
      for (const clip of templateAsset.animations) {
        const action = this.mixer.clipAction(clip);
        this.actions.set(clip.name, action);
      }
      const idle = this.actions.get('Idle') || this.actions.values().next().value;
      idle?.reset().play();
      this.activeClip = idle?.getClip()?.name ?? 'Idle';
    }
  }

  _buildFallbackVisual() {
    const group = new THREE.Group();
    const robe = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.35, 10),
      new THREE.MeshStandardMaterial({ color: this.definition.cloakColor, roughness: 0.72 })
    );
    robe.position.y = 0.68;
    group.add(robe);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xe6c3a5, roughness: 0.58 })
    );
    head.position.y = 1.54;
    group.add(head);

    this.modelRoot = group;
    this.root.add(group);
  }

  _buildIndicator() {
    this._indicatorMat = new THREE.MeshStandardMaterial({
      color: this.definition.crystalColor,
      emissive: this.definition.crystalColor,
      emissiveIntensity: 1.4,
      roughness: 0.2
    });
    this._indicatorMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), this._indicatorMat);
    this._indicatorMesh.position.set(0, 2.28, 0);
    this.root.add(this._indicatorMesh);
  }

  playAnimation(clipName, fadeSec = 0.22) {
    if (!this.mixer || !this.actions.has(clipName)) {
      this.activeClip = clipName;
      return false;
    }
    const next = this.actions.get(clipName);
    const prev = this.actions.get(this.activeClip);
    if (prev && prev !== next) {
      prev.fadeOut(fadeSec);
    }
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fadeSec).play();
    this.activeClip = clipName;
    return true;
  }

  setQuestIndicatorActive(active) {
    if (this._indicatorMesh) {
      this._indicatorMesh.visible = Boolean(active);
    }
  }

  update(dtSeconds) {
    this._elapsed += dtSeconds;
    this.mixer?.update(dtSeconds);
    if (this._indicatorMesh && this._indicatorMesh.visible) {
      this._indicatorMesh.position.y = 2.28 + Math.sin(this._elapsed * 2.8) * 0.08;
      this._indicatorMesh.rotation.y += dtSeconds * 1.9;
    }
  }

  dispose() {
    this.mixer?.stopAllAction?.();
    this.actions.clear();
    this.root.parent?.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
        else obj.material?.dispose?.();
      }
    });
  }
}
