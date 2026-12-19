import * as THREE from 'three';
import { ENEMY_ATTACKS } from '../combat/AttackDefinition.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';
import { EnemyStateMachine } from './EnemyStateMachine.js';

/**
 * Scene-agnostic AI controller driving EnemyBase through IDLE, ALERT, APPROACH,
 * telegraphed ATTACK_PREP, swept-collider ATTACK_ACTIVE, RECOVERY, HIT_REACT,
 * STAGGER, and DEATH states cleanly synced with physics.
 */
export class EnemyController {
  /**
   * @param {{
   *   enemy: import('./EnemyBase.js').EnemyBase,
   *   hitDetection?: import('../combat/HitDetection.js').HitDetection | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   detectionRange?: number,
   *   attackRange?: number,
   *   moveSpeed?: number,
   *   attackDef?: Record<string, any>
   * }} options
   */
  constructor(options) {
    this.enemy = options.enemy;
    this.hitDetection = options.hitDetection ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.combatEvents = options.combatEvents ?? null;

    this.detectionRange = options.detectionRange ?? 13.0;
    this.attackRange = options.attackRange ?? 2.15;
    this.moveSpeed = options.moveSpeed ?? 2.35;
    this.attackDef = options.attackDef ?? ENEMY_ATTACKS.CONSTRUCT_SLAM;
    this.statusEffects = options.statusEffects ?? null;

    this.stateMachine = new EnemyStateMachine({
      onTransition: (_from, _to, def) => {
        if (def.clip) {
          this.enemy.playClip(def.clip, def.id === 'HIT_REACT' || def.id === 'ATTACK_ACTIVE' ? 0.08 : 0.16, {
            force: true
          });
        }
        if (def.id === 'DEATH') {
          this.enemy.setTargetLocked(false);
          this.enemy.physicsController?.setEnabled(false);
          this.statusEffects?.clearEntity?.(this.enemy.id);
          this.combatEvents?.emit('enemy_died', {
            enemyId: this.enemy.id,
            element: this.enemy.lastDamageElement || 'physical',
            position: this.enemy.position.clone()
          });
        }
      }
    });

    this.cooldownRemaining = 0;
    this._desiredVel = new THREE.Vector3();
    this._hitIdsThisSwing = new Set();
    this._attackLandedThisSwing = false;

    // Wire EnemyDamageReceiver callbacks cleanly into AI reactions
    this.enemy.damageReceiver.onHit = (info) => {
      if (info.died) {
        this.stateMachine.transition('DEATH', { force: true });
      } else if (info.triggeredStagger) {
        this.stateMachine.transition('STAGGER', { force: true });
      } else if (this.stateMachine.currentState !== 'STAGGER') {
        this.stateMachine.transition('HIT_REACT', { force: true });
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

  setStatusEffectManager(statusEffects) {
    this.statusEffects = statusEffects;
  }

  /**
   * Evaluates AI decision tree, melee attack timing windows, elemental status effects, and desired velocity.
   *
   * @param {number} dtSeconds
   * @param {{ position: THREE.Vector3, isAlive?: () => boolean } | null} targetEntity
   */
  updateAI(dtSeconds, targetEntity) {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    this.stateMachine.stepTime(dt);
    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    }

    const statusMods = this.statusEffects ? this.statusEffects.getModifiers(this.enemy.id) : null;
    this.enemy.setStatusModifiers(statusMods);

    this._desiredVel.set(0, 0, 0);
    const state = this.stateMachine.currentState;

    if (state === 'DEATH' || !this.enemy.health.alive) {
      if (state !== 'DEATH') this.stateMachine.transition('DEATH', { force: true });
      return;
    }

    if (statusMods?.stunned) {
      if (state !== 'STAGGER') {
        this.stateMachine.transition('STAGGER', { force: true });
      }
      return;
    }

    // Recover from HitReact or Stagger after duration expires
    if (state === 'HIT_REACT') {
      if (this.stateMachine.stateElapsed >= 0.36) {
        this.stateMachine.transition('ALERT', { force: true });
      }
      return;
    }

    if (state === 'STAGGER') {
      if (this.stateMachine.stateElapsed >= 1.15) {
        this.stateMachine.transition('ALERT', { force: true });
      }
      return;
    }

    if (state === 'ATTACK_PREP') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 5.0);
      if (this.stateMachine.stateElapsed >= this.attackDef.prepareDuration) {
        this._hitIdsThisSwing.clear();
        this._attackLandedThisSwing = false;
        this.stateMachine.transition('ATTACK_ACTIVE', { force: true });
      }
      return;
    }

    if (state === 'ATTACK_ACTIVE') {
      // Evaluate swept melee impact cleanly during active attack window
      if (!this._attackLandedThisSwing && this.hitDetection && this.damageSystem) {
        const hits = this.hitDetection.queryMeleeHits({
          attackerId: this.enemy.id,
          attackerPos: this.enemy.position,
          attackerYaw: this.enemy.yaw,
          attackDef: this.attackDef,
          filterGroups: COLLISION_GROUPS.ENEMY_ATTACK_FILTER,
          excludeCollider: this.enemy.physicsController?.collider ?? null,
          excludeRigidBody: this.enemy.physicsController?.body ?? null,
          alreadyHitIds: this._hitIdsThisSwing
        });
        for (const h of hits) {
          const res = this.damageSystem.applyHit({
            attackerId: this.enemy.id,
            attackerPos: this.enemy.position,
            targetHit: h,
            attackDef: this.attackDef
          });
          if (res?.applied) {
            this._attackLandedThisSwing = true;
          }
        }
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

    // Perception & approach logic when target is present & alive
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

    // Brief dramatic alert telegraph upon first spotting the player before closing distance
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

  stepPhysics(fixedDt) {
    this.enemy.stepPhysics(fixedDt, this._desiredVel.x, this._desiredVel.z);
  }

  updateVisuals(dt) {
    this.enemy.updateVisuals(dt, this.stateMachine.currentState);
  }

  reset(spawnPos) {
    this.cooldownRemaining = 0;
    this._desiredVel.set(0, 0, 0);
    this._hitIdsThisSwing.clear();
    this.statusEffects?.clearEntity?.(this.enemy.id);
    this.enemy.reset(spawnPos);
    this.stateMachine.reset('IDLE');
  }

  getDiagnostics() {
    return {
      id: this.enemy.id,
      name: this.enemy.name,
      state: this.stateMachine.currentState,
      alive: this.enemy.health.alive,
      hp: this.enemy.health.currentHp,
      maxHp: this.enemy.health.maxHp,
      stagger: Number(this.enemy.health.currentStagger.toFixed(1)),
      staggerThreshold: this.enemy.health.staggerThreshold,
      lastDamageElement: this.enemy.lastDamageElement,
      activeStatuses: this.statusEffects ? this.statusEffects.getActiveEffects(this.enemy.id).map((e) => e.type) : [],
      position: [
        Number(this.enemy.position.x.toFixed(2)),
        Number(this.enemy.position.y.toFixed(2)),
        Number(this.enemy.position.z.toFixed(2))
      ]
    };
  }
}
