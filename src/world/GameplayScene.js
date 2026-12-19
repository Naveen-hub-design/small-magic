import * as THREE from 'three';
import { InputManager } from '../engine/input/InputManager.js';
import { ThirdPersonCamera } from '../engine/camera/ThirdPersonCamera.js';
import { CombatEvents } from '../engine/combat/CombatEvents.js';
import { HitDetection } from '../engine/combat/HitDetection.js';
import { DamageSystem } from '../engine/combat/DamageSystem.js';
import { TargetingSystem } from '../engine/combat/TargetingSystem.js';
import { CombatController } from '../engine/combat/CombatController.js';
import { EnemyBase } from '../engine/enemies/EnemyBase.js';
import { EnemyController } from '../engine/enemies/EnemyController.js';
import { sampleWalkableHeight } from './BenchmarkSanctumScene.js';

/**
 * Playable Third-Person Action Fantasy Gameplay Mode inside Arcane Meadow Sanctum.
 * Connects Kaelen, Arcane Warden Staff, Rapier 3D PhysicsWorld, ThirdPersonCamera,
 * InputManager, 3-stage Light + Heavy + Spell Staff Combat, and the Construct Sentinel enemy.
 */
export class GameplayScene {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   camera: THREE.PerspectiveCamera,
   *   canvas: HTMLCanvasElement,
   *   physicsWorld: import('../engine/physics/PhysicsWorld.js').PhysicsWorld,
   *   physicsFactory: import('../engine/physics/PhysicsBodyFactory.js').PhysicsBodyFactory,
   *   heroController: import('../engine/character/CharacterController.js').CharacterController,
   *   destructionSystem: import('../engine/physics/DestructionSystem.js').DestructionSystem,
   *   onPauseStateChange?: (paused: boolean) => void,
   *   onCombatLog?: (event: any) => void
   * }} deps
   */
  constructor(deps) {
    this.scene = deps.scene;
    this.camera = deps.camera;
    this.canvas = deps.canvas;
    this.physicsWorld = deps.physicsWorld;
    this.physicsFactory = deps.physicsFactory;
    this.hero = deps.heroController;
    this.destruction = deps.destructionSystem;
    this.onPauseStateChange = deps.onPauseStateChange ?? null;
    this.onCombatLog = deps.onCombatLog ?? null;

    this.active = false;
    this.paused = false;

    this.playerSpawn = new THREE.Vector3(-1.8, sampleWalkableHeight(-1.8, 10.2), 10.2);
    this.enemySpawn = new THREE.Vector3(2.0, sampleWalkableHeight(2.0, 3.6), 3.6);
    this.shrinePos = new THREE.Vector3(-4.4, sampleWalkableHeight(-4.4, 8.8), 8.8);

    this.combatEvents = new CombatEvents();
    this.hitDetection = new HitDetection({ physicsWorld: this.physicsWorld });
    this.damageSystem = new DamageSystem({
      combatEvents: this.combatEvents,
      destructionSystem: this.destruction
    });
    this.targeting = new TargetingSystem({
      maxLockDistance: 18.0,
      maxBreakDistance: 24.0
    });

    this.thirdPersonCamera = new ThirdPersonCamera({
      camera: this.camera,
      physicsWorld: this.physicsWorld,
      sampleGroundY: sampleWalkableHeight,
      distance: 4.5,
      heightOffset: 1.48,
      shoulderOffset: 0.34,
      initialYaw: 0.16,
      initialPitch: 0.22
    });

    this.combatController = new CombatController({
      attackerId: this.hero.entityId,
      characterController: this.hero,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      targetingSystem: this.targeting,
      cameraController: this.thirdPersonCamera,
      scene: this.scene
    });

    this.hero.onCombatInterrupt = (reason) => {
      this.combatController.interrupt(reason);
    };

    // Register player damage receiver
    this.damageSystem.registerReceiver(this.hero.entityId, this.hero);

    // Build Training Construct Sentinel enemy
    this.enemy = new EnemyBase({
      id: 'construct_sentinel_01',
      name: 'Sanctum Construct Sentinel',
      spawnPosition: [this.enemySpawn.x, this.enemySpawn.y, this.enemySpawn.z],
      initialYaw: Math.PI,
      maxHp: 120,
      staggerThreshold: 55,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      sampleGroundY: sampleWalkableHeight,
      onDamage: (info) => this._onEnemyHit(info)
    });
    this.scene.add(this.enemy.root);

    this.enemyController = new EnemyController({
      enemy: this.enemy,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      detectionRange: 13.5,
      attackRange: 2.15,
      moveSpeed: 2.35
    });

    this.damageSystem.registerReceiver(this.enemy.id, this.enemy.damageReceiver);
    this.targeting.registerTarget(this.enemy);

    // Training Encounter Reset Shrine beacon mesh (visible in Gameplay mode)
    this.shrineGroup = this._buildEncounterShrine();
    this.shrineGroup.visible = false;
    this.scene.add(this.shrineGroup);

    this.input = new InputManager({
      targetElement: this.canvas,
      onActionPressed: (action) => this._handleActionPressed(action),
      onPauseToggle: () => this.togglePause()
    });
    this.input.setEnabled(false);

    // Listen to space key up cleanly for variable jump height control
    this._onKeyUp = (e) => {
      if (this.active && !this.paused && e.code === 'Space') {
        this.hero.releaseJump();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keyup', this._onKeyUp);
    }

    this._lastFrameInput = { forward: 0, right: 0, sprint: false, walkOnly: false };
    this._unsubCombat = this.combatEvents.on('*', (evt) => {
      this.onCombatLog?.(evt);
    });
    this._hudBannerNotice = '';
    this._noticeTimer = 0;

    // Start enemy inactive until Gameplay mode is entered cleanly
    this.enemy.root.visible = false;
    this.enemy.physicsController?.setEnabled(false);
  }

  _buildEncounterShrine() {
    const g = new THREE.Group();
    g.name = 'TrainingEncounterShrine';
    g.position.copy(this.shrinePos);

    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.9, 6),
      new THREE.MeshStandardMaterial({ color: '#6b7582', roughness: 0.8 })
    );
    stone.position.y = 0.45;
    stone.castShadow = true;
    stone.receiveShadow = true;
    g.add(stone);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: '#46f5a8',
        emissive: '#14d482',
        emissiveIntensity: 1.8,
        roughness: 0.2
      })
    );
    crystal.position.y = 1.28;
    crystal.scale.set(0.8, 1.4, 0.8);
    g.add(crystal);
    this._shrineCrystal = crystal;

    return g;
  }

  _onEnemyHit(info) {
    this._showNotice(
      info.died
        ? 'Sanctum Construct Sentinel defeated!'
        : info.triggeredStagger
          ? `Sentinel staggered! (-${info.damage} HP)`
          : `Hit Sentinel (-${info.damage} HP)`,
      1.6
    );
  }

  _showNotice(text, duration = 2.0) {
    this._hudBannerNotice = text;
    this._noticeTimer = duration;
  }

  activate() {
    this.active = true;
    this.paused = false;
    this.input.setEnabled(true);
    this.input.setPaused(false);
    this.shrineGroup.visible = true;
    this.enemy.root.visible = true;

    this.restartEncounter();
    this._showNotice('Playable Mode Active · Defeat the Sanctum Construct Sentinel!', 3.2);
  }

  deactivate() {
    this.active = false;
    this.paused = false;
    this.input.setEnabled(false);
    this.shrineGroup.visible = false;
    this.enemy.root.visible = false;
    this.enemy.physicsController?.setEnabled(false);
    this.hero.setPhysicsEnabled(false);
    this.targeting.clearLock();
    this.enemy.setTargetLocked(false);
  }

  setPaused(paused) {
    if (!this.active) return;
    this.paused = Boolean(paused);
    this.input.setPaused(this.paused);
    this.onPauseStateChange?.(this.paused);
  }

  togglePause() {
    this.setPaused(!this.paused);
  }

  restartEncounter() {
    this.paused = false;
    this.input.setPaused(false);

    // Ensure hero has authoritative Rapier capsule attached
    if (!this.hero.physicsController && this.physicsWorld?.initialized) {
      this.hero.attachPhysics(this.physicsWorld, this.physicsFactory);
    }
    this.hero.setPhysicsEnabled(true);
    this.hero.setRootMotionMode('extractDelta');
    this.hero.resetHealth(1.0);
    const spawnFaceYaw = Math.atan2(
      this.enemySpawn.x - this.playerSpawn.x,
      this.enemySpawn.z - this.playerSpawn.z
    );
    this.hero.setPosition(this.playerSpawn.x, this.playerSpawn.y, this.playerSpawn.z, spawnFaceYaw);

    this.combatController.interrupt('restart');
    this.enemy.root.visible = true;
    this.enemyController.reset(this.enemySpawn);
    this.enemy.yaw = Math.atan2(
      this.playerSpawn.x - this.enemySpawn.x,
      this.playerSpawn.z - this.enemySpawn.z
    );
    this.destruction?.resetAllProps();

    this.targeting.clearLock();
    this.enemy.setTargetLocked(false);
    this.thirdPersonCamera.resetAroundTarget(this.hero.position, spawnFaceYaw - Math.PI, 0.22);
    this._showNotice('Training Encounter Reset', 1.8);
    this.onPauseStateChange?.(false);
  }

  _handleActionPressed(action) {
    if (!this.active || this.paused) return;

    if (action === 'jump') {
      this.hero.triggerJump();
    } else if (action === 'dodge') {
      const move = this._lastFrameInput;
      let dodgeVec = null;
      if (Math.hypot(move.forward, move.right) > 0.1) {
        const camYaw = this.thirdPersonCamera.getMovementYaw();
        const s = Math.sin(camYaw);
        const c = Math.cos(camYaw);
        dodgeVec = new THREE.Vector3(-move.right * c + move.forward * s, 0, move.right * s + move.forward * c);
      }
      this.hero.triggerDodge(dodgeVec);
    } else if (action === 'lightAttack') {
      this.combatController.requestLightAttack();
    } else if (action === 'heavyAttack') {
      this.combatController.requestHeavyAttack();
    } else if (action === 'spellCast') {
      this.combatController.requestSpellCast();
    } else if (action === 'lockTarget') {
      const target = this.targeting.toggleLock(this.hero.position, this.camera);
      this.enemy.setTargetLocked(target === this.enemy);
      if (target) this._showNotice(`Target Locked: ${target.name}`, 1.2);
    } else if (action === 'interact') {
      const distShrine = this.hero.position.distanceTo(this.shrinePos);
      if (distShrine < 4.0 || !this.enemy.isAlive() || !this.hero.isAlive()) {
        this.restartEncounter();
      } else {
        // Trigger local healing pulse when away from shrine or fracture nearby prop
        const healed = this.hero.health.heal(35);
        if (healed > 0) this._showNotice(`Restored +${healed} HP`, 1.4);
      }
    }
  }

  /**
   * Executes one fixed-timestep simulation step (called cleanly by PhysicsWorld inside EngineCore).
   */
  stepFixed(fixedDt) {
    if (!this.active || this.paused) return;

    const camYaw = this.thirdPersonCamera.getMovementYaw();
    this.hero.stepPhysics(fixedDt, {
      ...this._lastFrameInput,
      cameraYaw: camYaw
    });
    this.enemyController.stepPhysics(fixedDt);
  }

  /**
   * Per-frame gameplay update: samples input, processes buffered actions, updates combat,
   * enemy AI, animation mixer blending, camera collision sweep, and HUD notice timers.
   */
  update(frameDt) {
    if (!this.active || this.paused) return;

    const dt = Math.min(0.05, Math.max(0.0001, frameDt));
    const sampled = this.input.sampleFrame(dt);
    this._lastFrameInput = {
      forward: sampled.forward,
      right: sampled.right,
      sprint: sampled.sprint,
      walkOnly: sampled.walkOnly
    };

    // Consume buffered jump / attack inputs cleanly as recovery opens
    if (this.input.consumeBufferedAction('jump') && this.hero.grounded) {
      this.hero.triggerJump();
    }
    if (this.input.consumeBufferedAction('lightAttack') && this.combatController.canStartAttack()) {
      this.combatController.requestLightAttack();
    }
    if (this.input.consumeBufferedAction('heavyAttack') && this.combatController.canStartAttack()) {
      this.combatController.requestHeavyAttack();
    }

    if (sampled.lookDeltaX || sampled.lookDeltaY) {
      this.thirdPersonCamera.addLookInput(sampled.lookDeltaX, sampled.lookDeltaY);
    }
    if (sampled.zoomDelta) {
      this.thirdPersonCamera.addZoomInput(sampled.zoomDelta);
    }

    const camYaw = this.thirdPersonCamera.getMovementYaw();
    this.hero.update(dt, {
      ...this._lastFrameInput,
      cameraYaw: camYaw
    });

    this.combatController.update(dt);
    this.enemyController.updateAI(dt, this.hero);
    this.enemyController.updateVisuals(dt);

    const lockedPos = this.targeting.update(this.hero.position);
    if (!lockedPos) {
      this.enemy.setTargetLocked(false);
    }

    const isSprinting =
      this._lastFrameInput.sprint && this._lastFrameInput.forward > 0.1 && this.hero.grounded && !this.combatController.isAttacking();

    this.thirdPersonCamera.update(dt, {
      targetPosition: this.hero.position,
      sprinting: isSprinting,
      lockTargetPosition: lockedPos,
      excludeCollider: this.hero.physicsController?.collider
    });

    if (this._shrineCrystal) {
      this._shrineCrystal.rotation.y += dt * 1.4;
      this._shrineCrystal.position.y = 1.28 + Math.sin(performance.now() * 0.003) * 0.08;
    }

    if (this._noticeTimer > 0) {
      this._noticeTimer = Math.max(0, this._noticeTimer - dt);
      if (this._noticeTimer <= 0) this._hudBannerNotice = '';
    }
  }

  getDiagnostics() {
    const enemyDiag = this.enemyController.getDiagnostics();
    return {
      active: this.active,
      paused: this.paused,
      pointerLocked: this.input.pointerLocked,
      notice: this._hudBannerNotice,
      player: {
        hp: this.hero.health.currentHp,
        maxHp: this.hero.health.maxHp,
        alive: this.hero.health.alive,
        stagger: Number(this.hero.health.currentStagger.toFixed(1)),
        invulnerable: this.hero.isInvulnerable(),
        grounded: this.hero.grounded,
        slopeDeg: this.hero.physicsController?.lastGroundInfo?.slopeAngleDeg ?? 0,
        combat: this.combatController.getDiagnostics()
      },
      enemy: enemyDiag,
      targetingLocked: Boolean(this.targeting.lockedTarget),
      camera: {
        distance: Number(this.thirdPersonCamera.currentDistance.toFixed(2)),
        desiredDistance: Number(this.thirdPersonCamera.desiredDistance.toFixed(2)),
        yaw: Number(this.thirdPersonCamera.yaw.toFixed(2)),
        pitch: Number(this.thirdPersonCamera.pitch.toFixed(2))
      }
    };
  }

  dispose() {
    if (typeof window !== 'undefined' && this._onKeyUp) {
      window.removeEventListener('keyup', this._onKeyUp);
    }
    this._unsubCombat?.();
    this.input.dispose();
    this.combatController.dispose();
    this.enemy.dispose();
    this.shrineGroup.parent?.remove(this.shrineGroup);
    this.shrineGroup.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      }
    });
  }
}
