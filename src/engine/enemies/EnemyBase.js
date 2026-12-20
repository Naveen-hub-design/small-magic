import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CharacterPhysicsController } from '../physics/CharacterPhysicsController.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';
import { ENEMY_DEFINITIONS } from './EnemyDefinition.js';
import { EnemyAnimationController } from './EnemyAnimationController.js';
import { EnemyDamageReceiver } from './EnemyDamageReceiver.js';
import { EnemyHealth } from './EnemyHealth.js';

/**
 * Builds an original articulated Obsidian-Runic Construct Sentinel rig & AnimationClips
 * (with Torso, Visor, Left/Right Shoulder Pauldrons, Heavy Striker Right Arm, Left Shield Arm)
 * ready for Three.js AnimationMixer blending and Rapier physics collisions.
 */
function buildConstructSentinelRig() {
  const root = new THREE.Group();
  root.name = 'ConstructSentinel_Model';

  const basaltMat = new THREE.MeshStandardMaterial({
    name: 'ConstructBasaltMat',
    color: '#2d3544',
    roughness: 0.72,
    metalness: 0.25
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    name: 'ConstructBronzeMat',
    color: '#b88b3a',
    roughness: 0.36,
    metalness: 0.82
  });
  const runeMat = new THREE.MeshStandardMaterial({
    name: 'ConstructRuneCoreMat',
    color: '#ff5d42',
    emissive: '#ff4224',
    emissiveIntensity: 1.65,
    roughness: 0.22
  });

  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.y = 0.92;
  root.add(hips);

  // Lower hover/stride pedestal plinth
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.72, 6), basaltMat);
  skirt.position.y = -0.34;
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  hips.add(skirt);

  const ringLower = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 16), bronzeMat);
  ringLower.rotation.x = Math.PI / 2;
  ringLower.position.y = -0.62;
  hips.add(ringLower);

  const torso = new THREE.Group();
  torso.name = 'Torso';
  torso.position.y = 0.22;
  hips.add(torso);

  const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.30, 0.72, 6), basaltMat);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torso.add(chestMesh);

  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), runeMat);
  coreGem.position.set(0, 0.05, 0.34);
  coreGem.scale.set(0.85, 1.35, 0.6);
  torso.add(coreGem);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 12), bronzeMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.35;
  torso.add(collar);

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.y = 0.48;
  torso.add(head);

  const helmMesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 6), basaltMat);
  helmMesh.position.y = 0.14;
  helmMesh.castShadow = true;
  head.add(helmMesh);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.12), runeMat);
  visor.position.set(0, 0.08, 0.17);
  head.add(visor);

  // Articulated Right Striker Arm
  const armR = new THREE.Group();
  armR.name = 'Arm_R';
  armR.position.set(-0.56, 0.22, 0);
  torso.add(armR);

  const pauldronR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), bronzeMat);
  pauldronR.scale.set(1.15, 0.85, 1.15);
  pauldronR.castShadow = true;
  armR.add(pauldronR);

  const forearmR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.24), basaltMat);
  forearmR.position.set(-0.04, -0.44, 0.1);
  forearmR.castShadow = true;
  armR.add(forearmR);

  const gauntletTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), runeMat);
  gauntletTip.position.set(-0.04, -0.82, 0.14);
  armR.add(gauntletTip);

  // Articulated Left Guard Arm
  const armL = new THREE.Group();
  armL.name = 'Arm_L';
  armL.position.set(0.56, 0.22, 0);
  torso.add(armL);

  const pauldronL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 0), bronzeMat);
  pauldronL.scale.set(1.1, 0.85, 1.1);
  pauldronL.castShadow = true;
  armL.add(pauldronL);

  const forearmL = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.56, 0.22), basaltMat);
  forearmL.position.set(0.04, -0.36, 0.06);
  forearmL.castShadow = true;
  armL.add(forearmL);

  // Ground shadow / targeting aura ring
  const lockRing = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.64, 24),
    new THREE.MeshBasicMaterial({ color: '#ff5242', side: THREE.DoubleSide, transparent: true, opacity: 0 })
  );
  lockRing.rotation.x = -Math.PI / 2;
  lockRing.position.y = 0.05;
  lockRing.name = 'TargetLockRing';
  root.add(lockRing);

  // Build authentic AnimationClips for Three.js AnimationMixer
  const makeEulerQuats = (triples) => {
    const out = [];
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    for (const [rx, ry, rz] of triples) {
      e.set(rx, ry, rz, 'XYZ');
      q.setFromEuler(e);
      out.push(q.x, q.y, q.z, q.w);
    }
    return out;
  };

  const clips = [
    new THREE.AnimationClip('Idle', 1.6, [
      new THREE.VectorKeyframeTrack('Hips.position', [0, 0.8, 1.6], [0, 0.92, 0, 0, 1.00, 0, 0, 0.92, 0]),
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.8, 1.6], makeEulerQuats([[0, -0.05, 0], [0.05, 0.05, 0], [0, -0.05, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.8, 1.6], makeEulerQuats([[-0.18, 0, 0], [-0.08, 0, 0.06], [-0.18, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_L.quaternion', [0, 0.8, 1.6], makeEulerQuats([[-0.12, 0, 0], [-0.22, 0, -0.06], [-0.12, 0, 0]]))
    ]),
    new THREE.AnimationClip('Walk', 0.9, [
      new THREE.VectorKeyframeTrack('Hips.position', [0, 0.45, 0.9], [0, 0.92, 0, 0, 1.02, 0, 0, 0.92, 0]),
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.45, 0.9], makeEulerQuats([[0.12, -0.1, 0], [0.16, 0.1, 0], [0.12, -0.1, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.45, 0.9], makeEulerQuats([[0.32, 0, 0], [-0.35, 0, 0], [0.32, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_L.quaternion', [0, 0.45, 0.9], makeEulerQuats([[-0.35, 0, 0], [0.32, 0, 0], [-0.35, 0, 0]]))
    ]),
    new THREE.AnimationClip('PrepareAttack', 0.55, [
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.55], makeEulerQuats([[0, 0, 0], [-0.25, -0.42, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.55], makeEulerQuats([[-0.2, 0, 0], [-2.25, 0, 0.25]])),
      new THREE.QuaternionKeyframeTrack('Arm_L.quaternion', [0, 0.55], makeEulerQuats([[0, 0, 0], [-0.55, 0.3, -0.2]]))
    ]),
    new THREE.AnimationClip('Attack', 0.45, [
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.2, 0.45], makeEulerQuats([[-0.25, -0.42, 0], [0.38, 0.48, 0], [0.1, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.2, 0.45], makeEulerQuats([[-2.25, 0, 0.25], [0.65, -0.2, -0.15], [-0.2, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_L.quaternion', [0, 0.2, 0.45], makeEulerQuats([[-0.55, 0.3, -0.2], [0.2, 0, 0], [-0.15, 0, 0]]))
    ]),
    new THREE.AnimationClip('HitReact', 0.38, [
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.14, 0.38], makeEulerQuats([[0, 0, 0], [-0.38, 0.18, -0.15], [0, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Head.quaternion', [0, 0.14, 0.38], makeEulerQuats([[0, 0, 0], [-0.45, 0, 0], [0, 0, 0]]))
    ]),
    new THREE.AnimationClip('Stagger', 1.1, [
      new THREE.VectorKeyframeTrack('Hips.position', [0, 0.35, 1.1], [0, 0.92, 0, 0, 0.80, -0.1, 0, 0.92, 0]),
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.35, 0.75, 1.1], makeEulerQuats([[0, 0, 0], [-0.42, -0.25, 0.2], [-0.32, 0.25, -0.18], [0, 0, 0]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.4, 1.1], makeEulerQuats([[0, 0, 0], [0.2, 0, 0.65], [0, 0, 0]]))
    ]),
    new THREE.AnimationClip('Death', 0.95, [
      new THREE.VectorKeyframeTrack('Hips.position', [0, 0.4, 0.95], [0, 0.92, 0, 0, 0.45, 0, 0, 0.22, -0.2]),
      new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 0.45, 0.95], makeEulerQuats([[0, 0, 0], [0.65, 0.25, 0.15], [1.45, 0.35, 0.25]])),
      new THREE.QuaternionKeyframeTrack('Arm_R.quaternion', [0, 0.45, 0.95], makeEulerQuats([[0, 0, 0], [0.3, 0, 0.8], [0.6, 0, 1.1]])),
      new THREE.QuaternionKeyframeTrack('Arm_L.quaternion', [0, 0.45, 0.95], makeEulerQuats([[0, 0, 0], [0.3, 0, -0.8], [0.6, 0, -1.0]]))
    ])
  ];

  return {
    root,
    clips,
    materials: [basaltMat, bronzeMat, runeMat],
    runeMat,
    lockRing
  };
}

/**
 * Clones a pre-loaded Blender GLB enemy or boss model template with LOD chain support
 * and binds PBR materials cleanly for runtime hit flashes & status feedback.
 */
function buildFromGLBTemplate(modelTemplate, def, profileId = 'HIGH') {
  const cloned = SkeletonUtils.clone(modelTemplate.scene);
  cloned.name = `${def.id}_GLBModel`;

  const materials = [];
  const matSet = new Set();
  const runeCandidates = [];
  const baseCandidates = [];
  const allowShadows = profileId !== 'VERY_LOW';

  // Honor profile-selected LOD children (_LOD0/_LOD1/_LOD2)
  const desiredLod = profileId === 'VERY_LOW' ? 2 : profileId === 'LOW' ? 1 : 0;
  let hasLodSuffixes = false;
  cloned.traverse((obj) => {
    if (obj.isMesh && /_LOD[012]$/i.test(obj.name)) hasLodSuffixes = true;
  });

  cloned.traverse((obj) => {
    if (!obj.isMesh) return;
    if (hasLodSuffixes) {
      const m = obj.name.match(/_LOD([012])$/i);
      if (m) {
        obj.visible = Number(m[1]) === desiredLod;
      }
    }
    obj.castShadow = allowShadows && (!hasLodSuffixes || obj.visible);
    obj.receiveShadow = true;
    if (obj.isSkinnedMesh) {
      obj.frustumCulled = false;
    }

    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedList = list.map((mat) => {
      if (!mat) return mat;
      const copy = mat.clone();
      if (!matSet.has(copy)) {
        matSet.add(copy);
        materials.push(copy);
        if (copy.emissive && copy.emissiveIntensity > 0.1) {
          runeCandidates.push(copy);
        } else {
          baseCandidates.push(copy);
        }
      }
      return copy;
    });
    obj.material = Array.isArray(obj.material) ? clonedList : clonedList[0];
  });

  // Ground alignment + lock ring + telegraph ring
  const lockRadius = Math.max(0.52, (def.radius ?? 0.45) * 1.32);
  const lockRing = new THREE.Mesh(
    new THREE.RingGeometry(lockRadius, lockRadius + 0.14, 28),
    new THREE.MeshBasicMaterial({ color: def.accentColor || '#ff5242', side: THREE.DoubleSide, transparent: true, opacity: 0 })
  );
  lockRing.rotation.x = -Math.PI / 2;
  lockRing.position.y = 0.05;
  lockRing.name = 'TargetLockRing';
  cloned.add(lockRing);

  const basaltMat = baseCandidates[0] || materials[0] || new THREE.MeshStandardMaterial({ color: '#2d3544' });
  const runeMat =
    runeCandidates[0] ||
    new THREE.MeshStandardMaterial({
      color: def.accentColor || '#ff5d42',
      emissive: def.accentColor || '#ff4224',
      emissiveIntensity: 1.5
    });

  return {
    root: cloned,
    clips: modelTemplate.animations || [],
    materials,
    basaltMat,
    runeMat,
    lockRing,
    isGLB: true
  };
}

/**
 * Reusable scene-independent Enemy entity owning Rapier physics capsule,
 * EnemyHealth (with elemental resistance & guard mitigation), articulated Three.js
 * GLB or fallback rig + AnimationController, damage receiver, telegraph rings, and knockback.
 */
export class EnemyBase {
  /**
   * @param {{
   *   id?: string,
   *   name?: string,
   *   archetypeId?: string,
   *   definition?: Record<string, any> | null,
   *   modelTemplate?: { scene: THREE.Object3D, animations: THREE.AnimationClip[] } | null,
   *   profileId?: string,
   *   spawnPosition?: [number, number, number],
   *   initialYaw?: number,
   *   maxHp?: number,
   *   staggerThreshold?: number,
   *   height?: number,
   *   radius?: number,
   *   patrolWaypoints?: Array<[number, number, number]>,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   physicsFactory?: import('../physics/PhysicsBodyFactory.js').PhysicsBodyFactory | null,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   onDamage?: (info: any) => void,
   *   onDeath?: (info: any) => void,
   *   onStagger?: (info: any) => void,
   *   onElementalFeedback?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    const fallbackDef =
      options.definition ||
      (options.archetypeId ? ENEMY_DEFINITIONS[options.archetypeId] : null) ||
      ENEMY_DEFINITIONS.sanctum_construct_sentinel;
    this.definition = fallbackDef;
    this.archetypeId = fallbackDef.id;
    this.isBoss = Boolean(options.isBoss || fallbackDef.archetype === 'boss');

    this.id = options.id ?? 'enemy_sentinel_1';
    this.name = options.name ?? fallbackDef.name ?? 'Sanctum Construct Sentinel';
    const sp = options.spawnPosition ?? [3.5, 0, 6.0];
    this.spawnPosition = new THREE.Vector3(sp[0], sp[1], sp[2]);
    this.position = this.spawnPosition.clone();
    this.yaw = options.initialYaw ?? Math.PI;
    this.sampleGroundY = options.sampleGroundY ?? (() => 0);
    this.patrolWaypoints = (options.patrolWaypoints || []).map(
      (pt) => new THREE.Vector3(pt[0], pt[1], pt[2])
    );

    this.root = new THREE.Group();
    this.root.name = `Enemy_${this.id}`;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    const rig = options.modelTemplate?.scene
      ? buildFromGLBTemplate(options.modelTemplate, fallbackDef, options.profileId ?? 'HIGH')
      : buildConstructSentinelRig();
    this.modelRoot = rig.root;
    this.usesGLBModel = Boolean(rig.isGLB);
    this.materials = rig.materials;
    this.basaltMat = rig.basaltMat || rig.materials[0];
    this.runeMat = rig.runeMat;
    this.lockRing = rig.lockRing;
    this.root.add(this.modelRoot);

    this.animController = new EnemyAnimationController({
      root: this.modelRoot,
      clips: rig.clips,
      initialClip: 'Idle'
    });
    // Preserve direct mixer/actions aliases for M4–M6 consumers & tests
    this.mixer = this.animController.mixer;
    this.actions = this.animController.actions;

    // Ground telegraph ring (active during TelegraphAttack / ATTACK_PREP)
    const teleR = Math.max(0.62, (fallbackDef.radius ?? 0.45) * 1.45);
    this.telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(teleR * 0.72, teleR, 28),
      new THREE.MeshBasicMaterial({
        color: fallbackDef.telegraphColor || '#ffaa00',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.telegraphRing.rotation.x = -Math.PI / 2;
    this.telegraphRing.position.y = 0.06;
    this.telegraphRing.visible = false;
    this.root.add(this.telegraphRing);

    // Defensive ward dome for Guardian Defend stance
    this.defendAura = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.85, (fallbackDef.radius ?? 0.5) * 1.75), 14, 10),
      new THREE.MeshBasicMaterial({
        color: '#8cc8ff',
        transparent: true,
        opacity: 0.22,
        wireframe: true,
        depthWrite: false
      })
    );
    this.defendAura.position.y = (fallbackDef.height ?? 1.9) * 0.52;
    this.defendAura.visible = false;
    this.root.add(this.defendAura);

    this.health = new EnemyHealth({
      maxHp: options.maxHp ?? fallbackDef.maxHp ?? 120,
      staggerThreshold: options.staggerThreshold ?? fallbackDef.staggerThreshold ?? 55,
      staggerDecayPerSec: fallbackDef.staggerDecayPerSec ?? 12,
      invulnerabilityCooldown: 0.08,
      resistances: fallbackDef.resistances ?? null,
      defendMitigation: fallbackDef.defendMitigation ?? 0,
      onDamage: options.onDamage,
      onStagger: options.onStagger,
      onDeath: options.onDeath
    });

    this.damageReceiver = new EnemyDamageReceiver({ enemy: this });

    this.physicsController = null;
    if (options.physicsWorld?.initialized && options.physicsFactory) {
      this.physicsController = new CharacterPhysicsController({
        physicsWorld: options.physicsWorld,
        physicsFactory: options.physicsFactory,
        footPosition: [sp[0], sp[1], sp[2]],
        height: options.height ?? fallbackDef.height ?? 1.85,
        radius: options.radius ?? fallbackDef.radius ?? 0.44,
        maxSlopeDeg: 48,
        stepHeight: 0.44,
        collisionGroups: COLLISION_GROUPS.ENEMY_BODY,
        moveFilterGroups: COLLISION_GROUPS.ENEMY_MOVE_FILTER,
        groundFilterGroups: COLLISION_GROUPS.GROUND_RAY_FILTER,
        mass: fallbackDef.mass ?? 95,
        meta: {
          tag: this.isBoss ? 'boss' : 'enemy',
          entityId: this.id,
          archetypeId: this.archetypeId,
          receiver: this.damageReceiver
        }
      });
    }

    this.velocity = new THREE.Vector3();
    this.verticalVelocity = 0;
    this.knockbackVelocity = new THREE.Vector3();
    this.grounded = true;
    this._hitFlashRemaining = 0;
    this._lockedOn = false;
    this.lastDamageElement = 'physical';
    this.animSpeedScale = 1.0;
    this.defending = false;
    this.telegraphRatio = 0;
    this.activeElementalState = {
      burning: false,
      chilled: false,
      stunned: false,
      arcaneMarked: false
    };
    this.onElementalFeedback = options.onElementalFeedback ?? null;
    this._baseBasaltColor = this.basaltMat?.color ? this.basaltMat.color.clone() : new THREE.Color('#272b35');
    this._defaultRuneHex = fallbackDef.accentColor || '#ff4224';
  }

  isAlive() {
    return this.health.alive;
  }

  getWorldPosition() {
    return this.position;
  }

  setTargetLocked(locked) {
    this._lockedOn = Boolean(locked);
    if (this.lockRing?.material) {
      this.lockRing.material.opacity = this._lockedOn && this.health.alive ? 0.85 : 0;
    }
  }

  get currentClipName() {
    return this.animController?.currentClipName ?? null;
  }

  get currentAction() {
    return this.animController?.currentAction ?? null;
  }

  playClip(clipName, fadeSec = 0.16, { force = false } = {}) {
    return this.animController?.play(clipName, fadeSec, { force }) ?? false;
  }

  setDefending(active) {
    this.defending = Boolean(active) && this.health.alive;
    this.health.setDefending?.(this.defending);
    if (this.defendAura) {
      this.defendAura.visible = this.defending;
    }
  }

  setTelegraph(active, progress = 0, color = null) {
    if (!this.telegraphRing) return;
    const show = Boolean(active) && this.health.alive;
    this.telegraphRing.visible = show;
    if (show) {
      if (color) this.telegraphRing.material.color.set(color);
      const scale = 0.85 + Math.min(1, Math.max(0, progress)) * 0.45;
      this.telegraphRing.scale.set(scale, scale, 1);
      this.telegraphRing.material.opacity = 0.45 + 0.45 * Math.sin(progress * Math.PI);
    }
  }

  setLODProfile(profileId = 'HIGH') {
    if (!this.usesGLBModel) {
      const allowShadows = profileId !== 'VERY_LOW';
      this.modelRoot.traverse((obj) => {
        if (obj.isMesh && obj !== this.lockRing) obj.castShadow = allowShadows;
      });
      return;
    }
    const desiredLod = profileId === 'VERY_LOW' ? 2 : profileId === 'LOW' ? 1 : 0;
    const allowShadows = profileId !== 'VERY_LOW';
    this.modelRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const m = obj.name.match(/_LOD([012])$/i);
      if (m) obj.visible = Number(m[1]) === desiredLod;
      obj.castShadow = allowShadows && obj.visible;
    });
  }

  flashHit(durationSec = 0.18) {
    this._hitFlashRemaining = Math.max(this._hitFlashRemaining, durationSec);
  }

  applyKnockback(vx, vz) {
    this.knockbackVelocity.x += vx;
    this.knockbackVelocity.z += vz;
  }

  setStatusModifiers(mods) {
    if (!mods) {
      this.animSpeedScale = 1.0;
      this.activeElementalState.burning = false;
      this.activeElementalState.chilled = false;
      this.activeElementalState.stunned = false;
      this.activeElementalState.arcaneMarked = false;
      return;
    }
    this.animSpeedScale = mods.stunned ? 0.25 : mods.animSpeedMultiplier ?? 1.0;
    this.activeElementalState.burning = Boolean(mods.burning);
    this.activeElementalState.chilled = Boolean(mods.chilled);
    this.activeElementalState.stunned = Boolean(mods.stunned);
    this.activeElementalState.arcaneMarked = Boolean(mods.arcaneMarked);
  }

  onElementalHit(info) {
    this.lastDamageElement = info?.element || this.lastDamageElement || 'physical';
    this.flashHit(0.20);
    this.onElementalFeedback?.({ enemy: this, ...info });
  }

  /**
   * Fixed physics step resolving enemy gravity, knockback, and AI steering through Rapier.
   */
  stepPhysics(fixedDt, moveX = 0, moveZ = 0) {
    if (!this.physicsController || !this.physicsController.enabled) return;

    this.knockbackVelocity.multiplyScalar(Math.exp(-8.5 * fixedDt));
    const totalVx = moveX + this.knockbackVelocity.x;
    const totalVz = moveZ + this.knockbackVelocity.z;

    if (!this.grounded) {
      this.verticalVelocity -= 18.5 * fixedDt;
    } else if (this.verticalVelocity < -0.5) {
      this.verticalVelocity = -0.5;
    }

    const res = this.physicsController.move(
      totalVx * fixedDt,
      this.verticalVelocity * fixedDt,
      totalVz * fixedDt
    );
    this.grounded = res.grounded;
    if (this.grounded && this.verticalVelocity < 0) {
      this.verticalVelocity = 0;
    }
  }

  updateVisuals(dt, stateId = 'IDLE') {
    if (this.physicsController && this.physicsController.enabled) {
      this.physicsController.getInterpolatedFootPosition(undefined, this.position);
    } else if (this.health.alive) {
      this.knockbackVelocity.multiplyScalar(Math.exp(-8.5 * dt));
      this.position.x += this.knockbackVelocity.x * dt;
      this.position.z += this.knockbackVelocity.z * dt;
      this.position.y = this.sampleGroundY(this.position.x, this.position.z);
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    this.animController.setTimeScale(this.animSpeedScale);
    this.animController.update(dt);
    this.health.update(dt);

    if (this.defendAura?.visible) {
      this.defendAura.rotation.y += dt * 1.4;
    }

    if (this._hitFlashRemaining > 0) {
      this._hitFlashRemaining = Math.max(0, this._hitFlashRemaining - dt);
      const flashColor =
        this.lastDamageElement === 'fire'
          ? '#ff923a'
          : this.lastDamageElement === 'ice'
          ? '#9cf3ff'
          : this.lastDamageElement === 'lightning'
          ? '#bfd8ff'
          : this.lastDamageElement === 'arcane'
          ? '#cf88ff'
          : '#ffffff';
      this.runeMat.emissive.set(flashColor);
      this.runeMat.emissiveIntensity = 3.6;
    } else if (!this.health.alive) {
      this.runeMat.emissive.set('#1a1f28');
      this.runeMat.emissiveIntensity = 0.05;
    } else if (this.activeElementalState.stunned) {
      this.runeMat.emissive.set('#96bcff');
      this.runeMat.emissiveIntensity = 2.6 + Math.sin(performance.now() * 0.03) * 0.8;
    } else if (this.activeElementalState.chilled) {
      this.runeMat.emissive.set('#59dcff');
      this.runeMat.emissiveIntensity = 2.1;
    } else if (this.activeElementalState.burning) {
      this.runeMat.emissive.set('#ff631c');
      this.runeMat.emissiveIntensity = 2.4 + Math.sin(performance.now() * 0.018) * 0.45;
    } else if (this.activeElementalState.arcaneMarked) {
      this.runeMat.emissive.set('#c46eff');
      this.runeMat.emissiveIntensity = 2.15;
    } else if (stateId === 'ATTACK_PREP' || stateId === 'TelegraphAttack') {
      this.runeMat.emissive.set(this.definition?.telegraphColor || '#ffaa00');
      this.runeMat.emissiveIntensity = 2.8;
    } else if (stateId === 'DEFEND' || stateId === 'Defend') {
      this.runeMat.emissive.set('#6cb9ff');
      this.runeMat.emissiveIntensity = 2.4;
    } else if (stateId === 'STAGGER' || stateId === 'Stagger') {
      this.runeMat.emissive.set('#44d8ff');
      this.runeMat.emissiveIntensity = 1.4;
    } else {
      this.runeMat.emissive.set(this._defaultRuneHex);
      this.runeMat.emissiveIntensity = 1.65;
    }

    if (this.basaltMat?.color) {
      if (this.activeElementalState.chilled && this.health.alive) {
        this.basaltMat.color.lerp(new THREE.Color('#355264'), Math.min(1, dt * 8));
      } else if (this.activeElementalState.burning && this.health.alive) {
        this.basaltMat.color.lerp(new THREE.Color('#3b231e'), Math.min(1, dt * 8));
      } else {
        this.basaltMat.color.lerp(this._baseBasaltColor, Math.min(1, dt * 8));
      }
    }

    if (this.lockRing) {
      this.lockRing.rotation.z += dt * 1.8;
    }
  }

  reset(newPos = this.spawnPosition) {
    this.health.reset(1.0);
    this.knockbackVelocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.grounded = true;
    this.lastDamageElement = 'physical';
    this.animSpeedScale = 1.0;
    this.setDefending(false);
    this.setTelegraph(false);
    this.setStatusModifiers(null);
    if (this.basaltMat?.color) {
      this.basaltMat.color.copy(this._baseBasaltColor);
    }
    this.position.copy(newPos);
    this.root.visible = true;
    this.physicsController?.setEnabled(true);
    this.physicsController?.setFootPosition(newPos.x, newPos.y, newPos.z);
    this.playClip('Idle', 0.08, { force: true });
    this.setTargetLocked(this._lockedOn);
  }

  dispose() {
    this.animController?.dispose();
    this.physicsController?.dispose();
    this.root.parent?.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
      }
    });
    for (const m of this.materials) m.dispose();
    if (this.lockRing?.material) this.lockRing.material.dispose();
    if (this.telegraphRing?.material) this.telegraphRing.material.dispose();
    if (this.defendAura?.material) this.defendAura.material.dispose();
  }
}
