import * as THREE from 'three';
import { AnimationController } from './AnimationController.js';
import { HealthComponent } from '../combat/HealthComponent.js';
import { CharacterPhysicsController } from '../physics/CharacterPhysicsController.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Scene-agnostic playable / showcase character controller integrating rigged mesh LODs,
 * smooth animation state machine & blending, attachment sockets (staff + hand spell orb),
 * optional Rapier 3D kinematic capsule physics, variable jump height, dodge i-frames,
 * ground detection, anti-foot-slide velocity-matched gait speed, HealthComponent, and disposal.
 */
export class CharacterController {
  /**
   * @param {{
   *   heroBundle: Awaited<ReturnType<import('./HeroAssetLoader.js').HeroAssetLoader['loadHeroInstance']>>,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   boundsRadius?: number,
   *   initialPosition?: [number, number, number],
   *   initialYaw?: number,
   *   rootMotionMode?: 'apply' | 'inPlace' | 'extractDelta',
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   physicsFactory?: import('../physics/PhysicsBodyFactory.js').PhysicsBodyFactory | null,
   *   maxHp?: number
   * }} options
   */
  constructor(options) {
    this.bundle = options.heroBundle;
    this.sampleGroundY = options.sampleGroundY ?? (() => 0);
    this.boundsRadius = options.boundsRadius ?? 32;
    this.entityId = options.entityId ?? 'player_kaelen';

    this.root = new THREE.Group();
    this.root.name = `${this.bundle.heroId}_Controller`;
    this.root.add(this.bundle.rootGroup);

    const startPos = options.initialPosition ?? [0, 0, 0];
    this.position = new THREE.Vector3(startPos[0], startPos[1], startPos[2]);
    this.yaw = options.initialYaw ?? 0;
    this.velocity = new THREE.Vector3();
    this.impulseVelocity = new THREE.Vector3();
    this.verticalVelocity = 0;
    this.grounded = true;
    this.combatStance = false;

    this.health = new HealthComponent({
      maxHp: options.maxHp ?? 100,
      staggerThreshold: 70,
      staggerDecayPerSec: 18,
      invulnerabilityCooldown: 0.28,
      onDamage: (info) => this._handlePlayerDamage(info),
      onDeath: () => this._handlePlayerDeath()
    });

    this._dodgeRemaining = 0;
    this._jumpHoldRemaining = 0;
    this._resolvedHorizSpeed = 0;
    this.physicsController = null;
    this.physicsEnabled = false;
    this.onCombatInterrupt = null;
    this.shieldDamageFilter = null;

    if (options.physicsWorld?.initialized && options.physicsFactory) {
      this.attachPhysics(options.physicsWorld, options.physicsFactory);
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    this.animation = new AnimationController({
      root: this.bundle.rootGroup,
      clips: this.bundle.clips,
      morphMeshes: this.bundle.morphMeshes,
      rootMotionMode: options.rootMotionMode ?? 'extractDelta'
    });

    // Subtle pooled casting hand glow focus orb attached dynamically on Socket_Cast_L & Staff tip
    this._castOrbMat = new THREE.MeshStandardMaterial({
      color: 0x56eeff,
      emissive: 0x2de0ff,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0,
      roughness: 0.15,
      metalness: 0.0,
      depthWrite: false
    });
    this._castOrbGeo = new THREE.IcosahedronGeometry(0.065, 2);
    this._castOrbLeft = new THREE.Mesh(this._castOrbGeo, this._castOrbMat);
    this._castOrbLeft.name = 'Hero_CastFocusOrb_L';
    this._castOrbLeft.visible = false;

    if (this.bundle.attachments.hasSocket('Socket_Cast_L')) {
      this.bundle.attachments.attach('Socket_Cast_L', this._castOrbLeft, {
        offset: [0, 0.04, 0]
      });
    }

    // Track normalized movement input (x: strafe, z: forward/back relative to camera yaw)
    this._moveDir = new THREE.Vector3();
    this._worldDeltaTmp = new THREE.Vector3();
    this._lastFootstepTime = 0;
    this._footstepLog = [];

    this._unsubEvents = this.animation.events.onEvent((evt) => {
      if (evt.name.startsWith('footstep_') || evt.name === 'land_impact') {
        this._footstepLog.push({ ...evt, at: performance.now() });
        if (this._footstepLog.length > 16) this._footstepLog.shift();
      }
    });
  }

  attachPhysics(physicsWorld, physicsFactory) {
    if (this.physicsController) {
      this.physicsController.dispose();
    }
    this.physicsController = new CharacterPhysicsController({
      physicsWorld,
      physicsFactory,
      footPosition: [this.position.x, this.position.y, this.position.z],
      height: 1.72,
      radius: 0.32,
      maxSlopeDeg: 50,
      stepHeight: 0.45,
      snapDistance: 0.35,
      collisionGroups: COLLISION_GROUPS.PLAYER_BODY,
      moveFilterGroups: COLLISION_GROUPS.CHARACTER_MOVE_FILTER,
      groundFilterGroups: COLLISION_GROUPS.GROUND_RAY_FILTER,
      mass: 68,
      meta: {
        tag: 'player',
        entityId: this.entityId,
        receiver: this
      }
    });
    this.physicsEnabled = true;
    this.physicsController.setEnabled(true);
    return this.physicsController;
  }

  setPhysicsEnabled(enabled) {
    this.physicsEnabled = Boolean(enabled) && Boolean(this.physicsController);
    this.physicsController?.setEnabled(this.physicsEnabled);
  }

  setPosition(x, y, z, yaw = this.yaw) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.velocity.set(0, 0, 0);
    this.impulseVelocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.grounded = true;
    this._dodgeRemaining = 0;
    this.physicsController?.setFootPosition(x, y, z);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  isAlive() {
    return this.health.alive;
  }

  isInvulnerable() {
    return this.health.isInvulnerable() || this._dodgeRemaining > 0;
  }

  isDodging() {
    return this._dodgeRemaining > 0 || this.animation.getCurrentState() === 'Dodge';
  }

  isStaggeredOrHitLocked() {
    const s = this.animation.getCurrentState();
    return s === 'Hit_React' || s === 'Stagger' || s === 'Knockdown' || s === 'Death';
  }

  applyImpulseXZ(vx, vz) {
    this.impulseVelocity.x += vx;
    this.impulseVelocity.z += vz;
  }

  receiveDamage(payload) {
    if (!this.health.alive) return { applied: false, reason: 'dead', damage: 0 };
    if (this.isDodging()) {
      return { applied: false, reason: 'dodge_iframe', damage: 0 };
    }

    let finalDamage = payload.damage;
    let finalStagger = payload.staggerDamage ?? 20;
    let finalKnockback = payload.knockback;
    let shieldBlocked = false;

    if (typeof this.shieldDamageFilter === 'function') {
      const shieldRes = this.shieldDamageFilter(payload.damage);
      if (shieldRes?.shieldBlocked) {
        shieldBlocked = true;
        finalDamage = shieldRes.mitigatedDamage;
        finalStagger = 0; // Shield braces impact without staggering caster
        if (finalKnockback) {
          finalKnockback = {
            x: finalKnockback.x * 0.25,
            z: finalKnockback.z * 0.25
          };
        }
      }
    }

    const res = this.health.applyDamage(finalDamage, {
      staggerDamage: finalStagger,
      attackerId: payload.attackerId,
      knockback: finalKnockback,
      shieldBlocked
    });
    if (res.applied && finalKnockback) {
      this.applyImpulseXZ(finalKnockback.x, finalKnockback.z);
    }
    return { ...res, shieldBlocked };
  }

  _handlePlayerDamage(info) {
    if (info.died) return;
    if (info.shieldBlocked || this.animation.getCurrentState() === 'Shield_React') {
      // Shield_React handles visual reaction without canceling shield brace
      return;
    }
    this.onCombatInterrupt?.('hit');
    if (info.triggeredStagger) {
      this.animation.playState('Stagger', { force: true });
    } else {
      this.animation.playState('Hit_React', { force: true });
    }
  }

  _handlePlayerDeath() {
    this.onCombatInterrupt?.('death');
    this.velocity.set(0, 0, 0);
    this.impulseVelocity.set(0, 0, 0);
    this.animation.playState('Death', { force: true });
  }

  resetHealth(hpRatio = 1.0) {
    this.health.reset(hpRatio);
    this._dodgeRemaining = 0;
    this.impulseVelocity.set(0, 0, 0);
    this.animation.stateMachine.reset('Idle_Breathing');
    this.animation.playState('Idle_Breathing', { force: true });
  }

  setRootMotionMode(mode) {
    this.animation.setRootMotionMode(mode);
  }

  playAnimation(stateName, opts = {}) {
    return this.animation.playState(stateName, opts);
  }

  setCombatStance(enabled) {
    this.combatStance = Boolean(enabled);
  }

  triggerJump() {
    if (!this.grounded || !this.health.alive || this.isStaggeredOrHitLocked()) return false;
    this.grounded = false;
    this.verticalVelocity = 6.9;
    this._jumpHoldRemaining = 0.22;
    if (this.physicsController) {
      this.physicsController.grounded = false;
    }
    return this.animation.playState('Jump_Start', { force: true });
  }

  releaseJump() {
    this._jumpHoldRemaining = 0;
    if (this.verticalVelocity > 4.8) {
      this.verticalVelocity = Math.max(4.8, this.verticalVelocity * 0.68);
    }
  }

  triggerDodge(inputDir = null, opts = {}) {
    if (!this.grounded || !this.health.alive || this.isDodging()) return false;
    this.onCombatInterrupt?.('dodge');
    if (inputDir && Math.hypot(inputDir.x, inputDir.z) > 0.1) {
      this.yaw = Math.atan2(inputDir.x, inputDir.z);
    }
    const speed = opts.impulseSpeed ?? 7.6;
    this._dodgeRemaining = opts.durationSec ?? 0.44;
    this.health.setExternalInvulnerable(true);
    this.impulseVelocity.set(Math.sin(this.yaw) * speed, 0, Math.cos(this.yaw) * speed);
    return this.animation.playState('Dodge', { force: true });
  }

  playSpellAnimation(stateName, opts = {}) {
    this.combatStance = true;
    const played = this.animation.playState(stateName, opts);
    if (!played && opts.fallbackClip) {
      return this.animation.playState(opts.fallbackClip, opts);
    }
    return played;
  }

  triggerStaffAttack() {
    this.combatStance = true;
    return this.animation.playState('Attack_Staff', { force: true });
  }

  triggerMeleeAttack() {
    this.combatStance = true;
    return this.animation.playState('Attack_Melee', { force: true });
  }

  triggerSpellPrepare() {
    this.combatStance = true;
    return this.animation.playState('Spell_Prepare', { force: true });
  }

  triggerSpellCast() {
    this.combatStance = true;
    return this.animation.playState('Spell_Cast', { force: true });
  }

  triggerHitReact() {
    return this.animation.playState('Hit_React', { force: true });
  }

  triggerVictory() {
    return this.animation.playState('Victory', { force: true });
  }

  _computeControlMovement(dt, input) {
    const fwd = input.forward ?? 0;
    const right = input.right ?? 0;
    const hasMoveInput = Math.hypot(fwd, right) > 0.05;

    const camYaw = input.cameraYaw ?? 0;
    const currState = this.animation.getCurrentState();
    const stateDef = this.animation.stateMachine.getStateDef(currState);
    const isActionLocked = Boolean(
      stateDef && !stateDef.loop && !stateDef.locomotion && currState !== 'Land' && currState !== 'Jump_Start'
    );

    if (hasMoveInput && !isActionLocked && !stateDef?.terminal && this.health.alive) {
      const sinY = Math.sin(camYaw);
      const cosY = Math.cos(camYaw);
      // True screen-relative basis: forward=(sinY,0,cosY), screenRight=forward×up=(-cosY,0,sinY)
      this._moveDir.set(-right * cosY + fwd * sinY, 0, right * sinY + fwd * cosY).normalize();

      const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * (this.grounded ? 12.5 : 6.0));

      const targetSpeed = input.sprint ? 6.8 : input.walkOnly ? 1.7 : 4.4;
      const accel = this.grounded ? 18.0 : 7.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this._moveDir.x * targetSpeed, Math.min(1, dt * accel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this._moveDir.z * targetSpeed, Math.min(1, dt * accel));
    } else {
      const decel = isActionLocked ? 12.0 : this.grounded ? 15.0 : 3.2;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * decel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * decel));
    }

    return { currState, stateDef, isActionLocked };
  }

  /**
   * Executes one deterministic fixed-timestep Rapier movement & collision sweep.
   * Driven by PhysicsWorld.step() in Gameplay mode.
   */
  stepPhysics(fixedDt, input = {}) {
    if (!this.physicsEnabled || !this.physicsController) return;
    if (this._dodgeRemaining > 0) {
      this._dodgeRemaining = Math.max(0, this._dodgeRemaining - fixedDt);
      if (this._dodgeRemaining <= 0) {
        this.health.setExternalInvulnerable(false);
      }
    }
    this.impulseVelocity.multiplyScalar(Math.exp(-8.5 * fixedDt));

    const { isActionLocked } = this._computeControlMovement(fixedDt, input);
    const vx = (isActionLocked && !this.isDodging() ? 0 : this.velocity.x) + this.impulseVelocity.x;
    const vz = (isActionLocked && !this.isDodging() ? 0 : this.velocity.z) + this.impulseVelocity.z;

    if (!this.grounded) {
      this.verticalVelocity -= 18.5 * fixedDt;
    } else if (this.verticalVelocity <= 0) {
      this.verticalVelocity = -2.2;
    }

    const res = this.physicsController.move(vx * fixedDt, this.verticalVelocity * fixedDt, vz * fixedDt);
    this._resolvedHorizSpeed = Math.hypot(res.movedX, res.movedZ) / Math.max(1e-4, fixedDt);

    const wasGrounded = this.grounded;
    this.grounded = res.grounded;
    if (this.grounded && this.verticalVelocity < 0) {
      if (!wasGrounded && this.verticalVelocity < -4.2 && !isActionLocked) {
        this.animation.playState('Land', { force: true });
      }
      this.verticalVelocity = 0;
    }
  }

  update(dtSeconds, input = {}) {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    this.health.update(dt);

    if (this.physicsEnabled && this.physicsController) {
      const currState = this.animation.getCurrentState();
      const stateDef = this.animation.stateMachine.getStateDef(currState);
      const isActionLocked = Boolean(
        stateDef && !stateDef.loop && !stateDef.locomotion && currState !== 'Land' && currState !== 'Jump_Start'
      );

      const horizSpeed = this.grounded ? this._resolvedHorizSpeed : Math.hypot(this.velocity.x, this.velocity.z);
      if (!isActionLocked && !stateDef?.terminal && !input.suppressLocomotion) {
        this.animation.stateMachine.updateLocomotion({
          speed: horizSpeed,
          sprint: Boolean(input.sprint),
          grounded: this.grounded,
          verticalVel: this.verticalVelocity,
          combat: this.combatStance
        });
      }

      const updatedDef = this.animation.stateMachine.getStateDef();
      if (updatedDef?.locomotion && updatedDef.baseSpeed) {
        const ratio = THREE.MathUtils.clamp(horizSpeed / updatedDef.baseSpeed, 0.72, 1.35);
        this.animation.setTimeScale(ratio);
      } else {
        this.animation.setTimeScale(1.0);
      }

      this.animation.update(dt);
      this.physicsController.getInterpolatedFootPosition(undefined, this.position);
    } else {
      const { currState, stateDef, isActionLocked } = this._computeControlMovement(dt, input);
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (!isActionLocked && !stateDef?.terminal && !input.suppressLocomotion) {
        this.animation.stateMachine.updateLocomotion({
          speed: horizSpeed,
          sprint: Boolean(input.sprint),
          grounded: this.grounded,
          verticalVel: this.verticalVelocity,
          combat: this.combatStance
        });
      }

      const updatedDef = this.animation.stateMachine.getStateDef();
      if (updatedDef?.locomotion && updatedDef.baseSpeed) {
        const ratio = THREE.MathUtils.clamp(horizSpeed / updatedDef.baseSpeed, 0.72, 1.35);
        this.animation.setTimeScale(ratio);
      } else {
        this.animation.setTimeScale(1.0);
      }

      const { rootDeltaLocal } = this.animation.update(dt);
      if (this.animation.rootMotionMode === 'extractDelta' && isActionLocked) {
        this._worldDeltaTmp.copy(rootDeltaLocal).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
        this.position.x += this._worldDeltaTmp.x;
        this.position.z += this._worldDeltaTmp.z;
      } else if (!isActionLocked && !input.suppressLocomotion) {
        this.position.x += this.velocity.x * dt;
        this.position.z += this.velocity.z * dt;
      }

      const radial = Math.hypot(this.position.x, this.position.z);
      if (radial > this.boundsRadius) {
        const s = this.boundsRadius / radial;
        this.position.x *= s;
        this.position.z *= s;
      }

      const groundY = this.sampleGroundY(this.position.x, this.position.z);
      if (!this.grounded) {
        this.verticalVelocity -= 18.5 * dt;
        this.position.y += this.verticalVelocity * dt;
        if (this.position.y <= groundY) {
          this.position.y = groundY;
          this.verticalVelocity = 0;
          this.grounded = true;
        }
      } else {
        this.position.y = groundY;
      }
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    const animState = this.animation.getCurrentState();
    const isSpell =
      animState === 'Spell_Prepare' ||
      animState === 'Spell_Charge' ||
      animState === 'Spell_Cast' ||
      animState === 'Spell_Release' ||
      animState === 'Cast_Fire' ||
      animState === 'Cast_Ice' ||
      animState === 'Cast_Lightning' ||
      animState === 'Cast_Arcane' ||
      animState === 'Shield_Activate';
    const targetGlow = isSpell ? (animState === 'Spell_Charge' ? 2.4 : 1.8) : 0.0;
    this._castOrbMat.emissiveIntensity = THREE.MathUtils.lerp(this._castOrbMat.emissiveIntensity, targetGlow, Math.min(1, dt * 10));
    this._castOrbMat.opacity = THREE.MathUtils.lerp(this._castOrbMat.opacity, isSpell ? 0.85 : 0.0, Math.min(1, dt * 10));
    this._castOrbLeft.visible = this._castOrbMat.opacity > 0.03;
    if (this._castOrbLeft.visible) {
      const pulse = 1.0 + Math.sin(performance.now() * 0.012) * 0.16;
      this._castOrbLeft.scale.setScalar(pulse);
    }
  }

  getDiagnostics(camera = null) {
    const lodMetrics = this.bundle.getLODMetrics(camera);
    const animDiag = this.animation.getDiagnostics();
    return {
      position: [Number(this.position.x.toFixed(2)), Number(this.position.y.toFixed(2)), Number(this.position.z.toFixed(2))],
      yawDeg: Number(((this.yaw * 180) / Math.PI).toFixed(1)),
      grounded: this.grounded,
      physicsBacked: this.physicsEnabled,
      groundInfo: this.physicsController?.lastGroundInfo ?? null,
      combatStance: this.combatStance,
      health: {
        hp: this.health.currentHp,
        maxHp: this.health.maxHp,
        alive: this.health.alive,
        invulnerable: this.isInvulnerable()
      },
      lod: lodMetrics,
      animation: animDiag,
      sockets: this.bundle.attachments.getSocketNames().filter((s) => s.startsWith('Socket_')),
      recentEvents: this._footstepLog.slice(-4)
    };
  }

  dispose() {
    this._unsubEvents?.();
    this.physicsController?.dispose();
    this.animation.dispose();
    this._castOrbGeo.dispose();
    this._castOrbMat.dispose();
    this.bundle.dispose();
    this.root.parent?.remove(this.root);
  }
}
