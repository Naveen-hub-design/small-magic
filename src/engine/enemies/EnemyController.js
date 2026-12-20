import * as THREE from 'three';
import { ENEMY_ATTACKS } from '../combat/AttackDefinition.js';
import { EnemyCombatController } from './EnemyCombatController.js';
import { EnemyPerception } from './EnemyPerception.js';
import { EnemyStateMachine } from './EnemyStateMachine.js';

/**
 * Reusable archetype-driven AI controller managing perception, Rapier LOS, obstacle-aware
 * navigation, 14-state finite state transitions (plus seamless M4–M6 Sentinel compatibility),
 * melee/AoE/ranged combat execution, dodge/defend counters, and fixed-step simulation.
 */
export class EnemyController {
  /**
   * @param {{
   *   enemy: import('./EnemyBase.js').EnemyBase,
   *   hitDetection?: import('../combat/HitDetection.js').HitDetection | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   combatController?: EnemyCombatController | null,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   detectionRange?: number,
   *   attackRange?: number,
   *   moveSpeed?: number,
   *   attackDef?: Record<string, any>,
   *   patrolWaypoints?: Array<[number, number, number]>,
   *   legacySentinelMode?: boolean,
   *   statusEffects?: any
   * }} options
   */
  constructor(options) {
    this.enemy = options.enemy;
    this.definition = this.enemy.definition;
    this.hitDetection = options.hitDetection ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.combatEvents = options.combatEvents ?? null;
    this.physicsWorld = options.physicsWorld ?? this.hitDetection?.physicsWorld ?? null;

    this._ownsCombatController = !options.combatController;
    this.combatController =
      options.combatController ??
      new EnemyCombatController({
        physicsWorld: this.physicsWorld,
        hitDetection: this.hitDetection,
        damageSystem: this.damageSystem,
        combatEvents: this.combatEvents
      });

    const isSentinel = this.definition?.archetype === 'sentinel';
    this.legacySentinelMode = options.legacySentinelMode ?? isSentinel;

    this.detectionRange = options.detectionRange ?? this.definition?.detectionRange ?? 13.5;
    this.attackRange = options.attackRange ?? this.definition?.attackRange ?? 2.15;
    this.moveSpeed = options.moveSpeed ?? this.definition?.moveSpeed ?? 2.35;
    this.attackDef = options.attackDef ?? this.definition?.primaryAttack ?? ENEMY_ATTACKS.CONSTRUCT_SLAM;
    this.secondaryAttackDef = this.definition?.secondaryAttack ?? null;
    this.statusEffects = options.statusEffects ?? null;

    this.perception = new EnemyPerception({
      physicsWorld: this.physicsWorld,
      detectionRange: this.detectionRange,
      fovDeg: this.definition?.fovDeg ?? 140,
      closeAggroRadius: this.definition?.closeAggroRadius ?? 3.6,
      requireLineOfSight: this.legacySentinelMode ? false : (this.definition?.requireLineOfSight ?? true)
    });

    this.patrolWaypoints = (options.patrolWaypoints || this.enemy.patrolWaypoints || []).map((pt) =>
      pt instanceof THREE.Vector3 ? pt.clone() : new THREE.Vector3(pt[0], pt[1], pt[2])
    );
    this._patrolIndex = 0;
    this._patrolWaitTimer = 0;

    const initialState = this.legacySentinelMode
      ? 'IDLE'
      : this.patrolWaypoints.length >= 2
        ? 'Patrol'
        : 'Idle';

    this.stateMachine = new EnemyStateMachine({
      initialState,
      onTransition: (_from, _to, def) => {
        if (def.clip) {
          const fastBlend =
            def.canonical === 'Stagger' ||
            def.canonical === 'Attack' ||
            def.canonical === 'Dodge';
          this.enemy.playClip(def.clip, fastBlend ? 0.08 : 0.16, { force: true });
        }
        this.enemy.setDefending(def.canonical === 'Defend');
        if (def.canonical !== 'TelegraphAttack') {
          this.enemy.setTelegraph(false);
        }
        if (def.canonical === 'Dead') {
          this.enemy.setTargetLocked(false);
          this.enemy.setDefending(false);
          this.enemy.setTelegraph(false);
          this.enemy.physicsController?.setEnabled(false);
          this.statusEffects?.clearEntity?.(this.enemy.id);
          this.combatEvents?.emit('enemy_died', {
            enemyId: this.enemy.id,
            archetypeId: this.definition?.id || 'sanctum_construct_sentinel',
            isBoss: Boolean(this.enemy.isBoss),
            element: this.enemy.lastDamageElement || 'physical',
            position: this.enemy.position.clone()
          });
        }
      }
    });

    this.cooldownRemaining = 0;
    this.secondaryCooldownRemaining = 0;
    this.dodgeCooldownRemaining = 0;
    this.defendCooldownRemaining = 0;
    this.retreatCooldownRemaining = 0;
    this._desiredVel = new THREE.Vector3();
    this._hitIdsThisSwing = new Set();
    this._attackLandedThisSwing = false;
    this._activeAttackDef = this.attackDef;
    this._dodgeDir = new THREE.Vector3();
    this._strafeSign = 1;
    this._retreatDir = new THREE.Vector3();
    this._pendingStatusApply = null;
    this._attackCountSinceAlternate = 0;
    this.lastAiUpdateMs = 0;

    // Wire EnemyDamageReceiver callbacks cleanly into AI state transitions
    this.enemy.damageReceiver.onHit = (info) => {
      this.perception.triggerAlertMemory(5.0);
      if (info.died) {
        this.stateMachine.transition(this.legacySentinelMode ? 'DEATH' : 'Dead', { force: true });
        return;
      }
      if (info.triggeredStagger) {
        this.stateMachine.transition(this.legacySentinelMode ? 'STAGGER' : 'Stagger', { force: true });
        return;
      }
      const canon = this.stateMachine.getCanonicalState();
      if (this.legacySentinelMode) {
        if (this.stateMachine.currentState !== 'STAGGER') {
          this.stateMachine.transition('HIT_REACT', { force: true });
        }
        return;
      }
      // M7 archetypes: Guardians can snap into Defend guard when pressured; Stalkers can evade
      if (canon !== 'Stagger' && canon !== 'Attack' && canon !== 'Defend' && canon !== 'Dodge') {
        if (this.definition?.archetype === 'guardian' && this.defendCooldownRemaining <= 0 && !info.guarded) {
          this.stateMachine.transition('Defend', { force: true });
        } else if (this.definition?.archetype === 'stalker' && this.dodgeCooldownRemaining <= 0) {
          this._prepareDodgeDirection(info.hitPoint || this.enemy.position);
          this.stateMachine.transition('Dodge', { force: true });
        }
      }
    };
  }

  _turnToward(targetPos, dt, speed = 7.5) {
    const dx = targetPos.x - this.enemy.position.x;
    const dz = targetPos.z - this.enemy.position.z;
    if (Math.hypot(dx, dz) < 0.05) return;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - this.enemy.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.enemy.yaw += diff * Math.min(1, dt * speed);
  }

  _prepareDodgeDirection(threatPos) {
    const dx = this.enemy.position.x - (threatPos?.x ?? this.enemy.position.x);
    const dz = this.enemy.position.z - (threatPos?.z ?? this.enemy.position.z);
    const len = Math.hypot(dx, dz) || 1;
    // Perpendicular sidestep plus slight backstep
    const px = (-dz / len) * this._strafeSign + (dx / len) * 0.35;
    const pz = (dx / len) * this._strafeSign + (dz / len) * 0.35;
    this._strafeSign *= -1;
    this._dodgeDir.set(px, 0, pz).normalize();
  }

  setStatusEffectManager(statusEffects) {
    this.statusEffects = statusEffects;
  }

  _chooseNextAttack(dist) {
    this._attackCountSinceAlternate += 1;
    if (
      this.secondaryAttackDef &&
      this.secondaryCooldownRemaining <= 0 &&
      (dist <= (this.secondaryAttackDef.reach ?? 3.5) || this._attackCountSinceAlternate >= 3)
    ) {
      this._attackCountSinceAlternate = 0;
      return this.secondaryAttackDef;
    }
    return this.attackDef;
  }

  /**
   * Fixed-simulation AI decision update. Never depends on graphics profile or frame rate.
   */
  updateAI(dtSeconds, targetEntity) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    this.stateMachine.stepTime(dt);
    this.perception.stepTimers(dt);

    if (this.cooldownRemaining > 0) this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    if (this.secondaryCooldownRemaining > 0) this.secondaryCooldownRemaining = Math.max(0, this.secondaryCooldownRemaining - dt);
    if (this.dodgeCooldownRemaining > 0) this.dodgeCooldownRemaining = Math.max(0, this.dodgeCooldownRemaining - dt);
    if (this.defendCooldownRemaining > 0) this.defendCooldownRemaining = Math.max(0, this.defendCooldownRemaining - dt);
    if (this.retreatCooldownRemaining > 0) this.retreatCooldownRemaining = Math.max(0, this.retreatCooldownRemaining - dt);

    const statusMods = this.statusEffects ? this.statusEffects.getModifiers(this.enemy.id) : null;
    this.enemy.setStatusModifiers(statusMods);

    this._desiredVel.set(0, 0, 0);

    if (this.legacySentinelMode) {
      this._updateLegacySentinel(dt, targetEntity, statusMods);
    } else {
      this._updateArchetypeAI(dt, targetEntity, statusMods);
    }

    if (this._ownsCombatController) {
      this.combatController.update(dt);
    }

    if (t0 > 0) {
      this.lastAiUpdateMs = performance.now() - t0;
    }
  }

  _updateLegacySentinel(dt, targetEntity, statusMods) {
    const state = this.stateMachine.currentState;
    if (state === 'DEATH' || !this.enemy.health.alive) {
      if (state !== 'DEATH') this.stateMachine.transition('DEATH', { force: true });
      return;
    }
    if (statusMods?.stunned) {
      if (state !== 'STAGGER') this.stateMachine.transition('STAGGER', { force: true });
      return;
    }
    if (state === 'HIT_REACT') {
      if (this.stateMachine.stateElapsed >= 0.36) this.stateMachine.transition('ALERT', { force: true });
      return;
    }
    if (state === 'STAGGER') {
      if (this.stateMachine.stateElapsed >= 1.15) this.stateMachine.transition('ALERT', { force: true });
      return;
    }
    if (state === 'ATTACK_PREP') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 5.0);
      this.enemy.setTelegraph(
        true,
        this.stateMachine.stateElapsed / Math.max(0.1, this.attackDef.prepareDuration),
        this.definition?.telegraphColor
      );
      if (this.stateMachine.stateElapsed >= this.attackDef.prepareDuration) {
        this._hitIdsThisSwing.clear();
        this._attackLandedThisSwing = false;
        this.stateMachine.transition('ATTACK_ACTIVE', { force: true });
      }
      return;
    }
    if (state === 'ATTACK_ACTIVE') {
      if (!this._attackLandedThisSwing) {
        const res = this.combatController.executeMeleeAttack({
          attackerEnemy: this.enemy,
          attackDef: this.attackDef,
          alreadyHitIds: this._hitIdsThisSwing
        });
        if (res.hitCount > 0) this._attackLandedThisSwing = true;
      }
      if (this.stateMachine.stateElapsed >= this.attackDef.activeDuration) {
        this.cooldownRemaining = this.attackDef.cooldown;
        this.stateMachine.transition('ATTACK_RECOVERY', { force: true });
      }
      return;
    }
    if (state === 'ATTACK_RECOVERY') {
      if (this.stateMachine.stateElapsed >= this.attackDef.recoveryDuration) {
        this.stateMachine.transition('ALERT', { force: true });
      }
      return;
    }

    const targetAlive = targetEntity && (targetEntity.isAlive ? targetEntity.isAlive() : true);
    if (!targetAlive || !targetEntity?.position) {
      this.stateMachine.transition('IDLE');
      return;
    }

    const dx = targetEntity.position.x - this.enemy.position.x;
    const dz = targetEntity.position.z - this.enemy.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > this.detectionRange) {
      this.stateMachine.transition('IDLE');
      return;
    }

    this._turnToward(targetEntity.position, dt, 7.2);
    if (state === 'IDLE') {
      this.stateMachine.transition('ALERT');
      return;
    }
    if (state === 'ALERT' && this.stateMachine.stateElapsed < 0.65 && dist > this.attackRange) {
      return;
    }
    if (dist <= this.attackRange) {
      if (this.cooldownRemaining <= 0) {
        this.stateMachine.transition('ATTACK_PREP', { force: true });
      } else {
        this.stateMachine.transition('ALERT');
      }
      return;
    }

    this.stateMachine.transition('APPROACH');
    const moveMult = statusMods?.moveSpeedMultiplier ?? 1.0;
    const effSpeed = this.moveSpeed * moveMult;
    this._desiredVel.set((dx / dist) * effSpeed, 0, (dz / dist) * effSpeed);
  }

  _updateArchetypeAI(dt, targetEntity, statusMods) {
    const state = this.stateMachine.getCanonicalState();
    const moveMult = statusMods?.moveSpeedMultiplier ?? 1.0;

    if (state === 'Dead' || !this.enemy.health.alive) {
      if (state !== 'Dead') this.stateMachine.transition('Dead', { force: true });
      return;
    }

    if (statusMods?.stunned) {
      if (state !== 'Stagger') this.stateMachine.transition('Stagger', { force: true });
      return;
    }

    if (state === 'Stagger') {
      if (this.stateMachine.stateElapsed >= 1.1) {
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
      return;
    }

    if (state === 'Dodge') {
      const dodgeDur = this.definition?.dodgeDuration ?? 0.34;
      const dodgeSpd = (this.definition?.dodgeSpeed ?? 6.8) * moveMult;
      this._desiredVel.set(this._dodgeDir.x * dodgeSpd, 0, this._dodgeDir.z * dodgeSpd);
      if (this.stateMachine.stateElapsed >= dodgeDur) {
        this.dodgeCooldownRemaining = this.definition?.dodgeCooldown ?? 3.2;
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
      return;
    }

    if (state === 'Defend') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 4.5);
      const defendDur = this.definition?.defendDuration ?? 1.6;
      if (this.stateMachine.stateElapsed >= defendDur) {
        this.defendCooldownRemaining = this.definition?.defendCooldown ?? 5.0;
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
      return;
    }

    if (state === 'ApplyStatusEffect') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 5.5);
      if (this.stateMachine.stateElapsed >= 0.42) {
        this.stateMachine.transition('Recover', { force: true });
      }
      return;
    }

    if (state === 'TelegraphAttack') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 5.2);
      const atk = this._activeAttackDef || this.attackDef;
      this.enemy.setTelegraph(
        true,
        this.stateMachine.stateElapsed / Math.max(0.1, atk.prepareDuration),
        this.definition?.telegraphColor
      );
      if (this.stateMachine.stateElapsed >= atk.prepareDuration) {
        this._hitIdsThisSwing.clear();
        this._attackLandedThisSwing = false;
        this.stateMachine.transition('Attack', { force: true });
      }
      return;
    }

    if (state === 'Attack') {
      const atk = this._activeAttackDef || this.attackDef;
      if (atk.kind === 'ranged_projectile') {
        if (!this._attackLandedThisSwing) {
          this._attackLandedThisSwing = true;
          const tPos = targetEntity?.position;
          const dx = tPos ? tPos.x - this.enemy.position.x : Math.sin(this.enemy.yaw);
          const dz = tPos ? tPos.z - this.enemy.position.z : Math.cos(this.enemy.yaw);
          this.combatController.fireProjectile({
            attackerEnemy: this.enemy,
            attackDef: atk,
            dirX: dx,
            dirZ: dz,
            targetEntity
          });
        }
      } else if (atk.kind === 'aoe_slam') {
        if (!this._attackLandedThisSwing && this.stateMachine.stateElapsed >= 0.08) {
          this._attackLandedThisSwing = true;
          this.combatController.executeAoESlam({
            attackerEnemy: this.enemy,
            attackDef: atk,
            originPos: this.enemy.position,
            targetEntity,
            alreadyHitIds: this._hitIdsThisSwing
          });
        }
      } else {
        // Melee attack (with optional Stalker lunge)
        if (atk.lungeSpeed && this.stateMachine.stateElapsed < 0.14) {
          const lunge = atk.lungeSpeed * moveMult;
          this._desiredVel.set(Math.sin(this.enemy.yaw) * lunge, 0, Math.cos(this.enemy.yaw) * lunge);
        }
        if (!this._attackLandedThisSwing) {
          const res = this.combatController.executeMeleeAttack({
            attackerEnemy: this.enemy,
            attackDef: atk,
            alreadyHitIds: this._hitIdsThisSwing
          });
          if (res.hitCount > 0) this._attackLandedThisSwing = true;
        }
      }

      if (this.stateMachine.stateElapsed >= atk.activeDuration) {
        if (atk === this.secondaryAttackDef) {
          this.secondaryCooldownRemaining = atk.cooldown ?? 3.4;
        }
        this.cooldownRemaining = atk.cooldown ?? 1.4;

        if (atk.statusApplyDuration && this._attackLandedThisSwing) {
          this.stateMachine.transition('ApplyStatusEffect', { force: true });
        } else {
          this.stateMachine.transition('Recover', { force: true });
        }
      }
      return;
    }

    if (state === 'Recover') {
      const recDur = (this._activeAttackDef || this.attackDef).recoveryDuration ?? 0.72;
      if (this.stateMachine.stateElapsed >= recDur) {
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
      return;
    }

    // Perception evaluation (with distance AI LOD throttling for far idle units)
    const targetAlive = targetEntity && (targetEntity.isAlive ? targetEntity.isAlive() : true);
    const targetPos = targetAlive && targetEntity?.position ? targetEntity.position : null;
    const rawDist = targetPos
      ? Math.hypot(targetPos.x - this.enemy.position.x, targetPos.z - this.enemy.position.z)
      : Infinity;

    if (!this.perception.shouldEvaluateAI(rawDist, state, dt)) {
      return;
    }

    const perc = this.perception.evaluateTarget(
      this.enemy.position,
      this.enemy.yaw,
      targetPos,
      this.enemy.physicsController?.collider ?? null,
      this.enemy.physicsController?.body ?? null
    );

    if (!perc.detected) {
      this._stepPatrolOrIdle(dt, moveMult);
      return;
    }

    this._turnToward(targetPos, dt, 7.6);

    if (state === 'Idle' || state === 'Patrol') {
      this.stateMachine.transition('DetectPlayer', { force: true });
      return;
    }
    if (state === 'DetectPlayer' && this.stateMachine.stateElapsed < 0.36 && perc.dist > this.attackRange) {
      return;
    }

    // Caster Retreat & MaintainDistance tactical logic
    const retreatDist = this.definition?.retreatDistance ?? 0;
    if (retreatDist > 0 && perc.dist < retreatDist && this.retreatCooldownRemaining <= 0) {
      this.stateMachine.transition('Retreat');
      const awayX = -(perc.dx / Math.max(0.1, perc.dist));
      const awayZ = -(perc.dz / Math.max(0.1, perc.dist));
      const steer = this.perception.computeObstacleAwareDirection(
        this.enemy.position,
        awayX,
        awayZ,
        this.enemy.physicsController?.collider ?? null,
        this.enemy.physicsController?.body ?? null
      );
      const speed = this.moveSpeed * 1.15 * moveMult;
      this._desiredVel.set(steer.x * speed, 0, steer.z * speed);
      if (this.stateMachine.stateElapsed >= 0.85) {
        this.retreatCooldownRemaining = this.definition?.retreatCooldown ?? 2.6;
      }
      return;
    }

    // Ready to Telegraph Attack when in effective attack range & off cooldown
    const chosenAtk = this._chooseNextAttack(perc.dist);
    const effectiveRange = chosenAtk.reach ?? this.attackRange;
    if (perc.dist <= effectiveRange) {
      if (this.cooldownRemaining <= 0 && perc.hasLineOfSight) {
        this._activeAttackDef = chosenAtk;
        this.stateMachine.transition('TelegraphAttack', { force: true });
        return;
      }
      // Maintain spacing / orbit strafe while waiting on cooldown
      this.stateMachine.transition('MaintainDistance');
      const prefDist = this.definition?.preferredDistance ?? effectiveRange * 0.85;
      const radialPush = perc.dist < prefDist - 0.8 ? -0.45 : perc.dist > prefDist + 0.8 ? 0.45 : 0;
      const nx = perc.dx / Math.max(0.1, perc.dist);
      const nz = perc.dz / Math.max(0.1, perc.dist);
      const strafeX = -nz * this._strafeSign * 0.6 + nx * radialPush;
      const strafeZ = nx * this._strafeSign * 0.6 + nz * radialPush;
      const speed = this.moveSpeed * 0.58 * moveMult;
      this._desiredVel.set(strafeX * speed, 0, strafeZ * speed);
      return;
    }

    // Approach target smoothly with obstacle-avoidance whisker steering
    this.stateMachine.transition('Approach');
    const steer = this.perception.computeObstacleAwareDirection(
      this.enemy.position,
      perc.dx,
      perc.dz,
      this.enemy.physicsController?.collider ?? null,
      this.enemy.physicsController?.body ?? null
    );
    const effSpeed = this.moveSpeed * moveMult;
    this._desiredVel.set(steer.x * effSpeed, 0, steer.z * effSpeed);
  }

  _stepPatrolOrIdle(dt, moveMult) {
    if (this.patrolWaypoints.length < 2) {
      this.stateMachine.transition('Idle');
      return;
    }
    if (this._patrolWaitTimer > 0) {
      this._patrolWaitTimer = Math.max(0, this._patrolWaitTimer - dt);
      this.stateMachine.transition('Idle');
      return;
    }

    const wp = this.patrolWaypoints[this._patrolIndex];
    const dx = wp.x - this.enemy.position.x;
    const dz = wp.z - this.enemy.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= 0.65) {
      this._patrolIndex = (this._patrolIndex + 1) % this.patrolWaypoints.length;
      this._patrolWaitTimer = 1.0;
      this.stateMachine.transition('Idle');
      return;
    }

    this.stateMachine.transition('Patrol');
    this._turnToward(wp, dt, 4.5);
    const patrolSpeed = (this.definition?.patrolSpeed ?? 1.4) * moveMult;
    const steer = this.perception.computeObstacleAwareDirection(
      this.enemy.position,
      dx,
      dz,
      this.enemy.physicsController?.collider ?? null,
      this.enemy.physicsController?.body ?? null
    );
    this._desiredVel.set(steer.x * patrolSpeed, 0, steer.z * patrolSpeed);
  }

  stepPhysics(fixedDt) {
    this.enemy.stepPhysics(fixedDt, this._desiredVel.x, this._desiredVel.z);
  }

  updateVisuals(dt) {
    this.enemy.updateVisuals(dt, this.stateMachine.currentState);
  }

  reset(spawnPos) {
    this.cooldownRemaining = 0;
    this.secondaryCooldownRemaining = 0;
    this.dodgeCooldownRemaining = 0;
    this.defendCooldownRemaining = 0;
    this.retreatCooldownRemaining = 0;
    this._patrolIndex = 0;
    this._patrolWaitTimer = 0;
    this._desiredVel.set(0, 0, 0);
    this._hitIdsThisSwing.clear();
    this.perception.alertMemoryRemaining = 0;
    this.statusEffects?.clearEntity?.(this.enemy.id);
    this.enemy.reset(spawnPos);
    const resetState = this.legacySentinelMode
      ? 'IDLE'
      : this.patrolWaypoints.length >= 2
        ? 'Patrol'
        : 'Idle';
    this.stateMachine.reset(resetState);
  }

  getDiagnostics() {
    return {
      id: this.enemy.id,
      archetypeId: this.definition?.id || 'sanctum_construct_sentinel',
      name: this.enemy.name,
      state: this.stateMachine.currentState,
      canonicalState: this.stateMachine.getCanonicalState(),
      alive: this.enemy.health.alive,
      defending: this.enemy.defending,
      hp: this.enemy.health.currentHp,
      maxHp: this.enemy.health.maxHp,
      stagger: Number(this.enemy.health.currentStagger.toFixed(1)),
      staggerThreshold: this.enemy.health.staggerThreshold,
      lastDamageElement: this.enemy.lastDamageElement,
      lastResistanceRelation: this.enemy.health.lastResistanceRelation,
      activeStatuses: this.statusEffects
        ? this.statusEffects.getActiveEffects(this.enemy.id).map((e) => e.type)
        : [],
      aiUpdateMs: Number(this.lastAiUpdateMs.toFixed(4)),
      usesGLBModel: this.enemy.usesGLBModel,
      position: [
        Number(this.enemy.position.x.toFixed(2)),
        Number(this.enemy.position.y.toFixed(2)),
        Number(this.enemy.position.z.toFixed(2))
      ]
    };
  }
}
