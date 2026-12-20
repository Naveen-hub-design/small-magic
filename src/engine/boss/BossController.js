import * as THREE from 'three';
import { ASTRAL_WARDEN_BOSS_DEF } from './BossDefinition.js';
import { BossPhaseManager } from './BossPhaseManager.js';
import { BossTelegraphSystem } from './BossTelegraphSystem.js';
import { BossArenaController } from './BossArenaController.js';
import { BossAttackController } from './BossAttackController.js';
import { EnemyBase } from '../enemies/EnemyBase.js';
import { EnemyCombatController } from '../enemies/EnemyCombatController.js';
import { EnemyStateMachine } from '../enemies/EnemyStateMachine.js';

/**
 * Reusable Boss encounter orchestrator connecting the Boss rig (`boss_astral_warden`),
 * gameplay-driven 3-phase transitions, telegraphed attacks, circular arena boundaries &
 * area-denial hazards, elemental reactions, defeat & victory sequence, and persistent rewards.
 */
export class BossController {
  /**
   * @param {{
   *   scene?: THREE.Scene | null,
   *   definition?: Record<string, any>,
   *   modelTemplate?: { scene: THREE.Object3D, animations: THREE.AnimationClip[] } | null,
   *   profileId?: string,
   *   arenaCenter?: [number, number, number],
   *   sampleGroundY?: (x: number, z: number) => number,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   physicsFactory?: import('../physics/PhysicsBodyFactory.js').PhysicsBodyFactory | null,
   *   hitDetection?: import('../combat/HitDetection.js').HitDetection | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   combatController?: EnemyCombatController | null,
   *   lightingManager?: any,
   *   rewardHandler?: import('./BossRewardHandler.js').BossRewardHandler | null,
   *   bossHealthUI?: import('./BossHealthUI.js').BossHealthUI | null,
   *   statusEffects?: any,
   *   onBossBanner?: (title: string, subtitle: string) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.definition = options.definition ?? ASTRAL_WARDEN_BOSS_DEF;
    this.scene = options.scene ?? null;
    this.combatEvents = options.combatEvents ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.statusEffects = options.statusEffects ?? null;
    this.rewardHandler = options.rewardHandler ?? null;
    this.bossHealthUI = options.bossHealthUI ?? null;
    this.onBossBanner = options.onBossBanner ?? null;

    const sampleY = options.sampleGroundY ?? (() => 0);
    const ac = options.arenaCenter ?? [-20.5, 0, -9.5];
    const arenaY = sampleY(ac[0], ac[2]);

    this._ownsCombat = !options.combatController;
    this.combatController =
      options.combatController ??
      new EnemyCombatController({
        scene: this.scene,
        physicsWorld: options.physicsWorld ?? null,
        hitDetection: options.hitDetection ?? null,
        damageSystem: options.damageSystem ?? null,
        combatEvents: this.combatEvents
      });

    this.telegraphSystem = new BossTelegraphSystem({ scene: this.scene, maxSlots: 10 });
    this.arenaController = new BossArenaController({
      scene: this.scene,
      center: [ac[0], arenaY, ac[2]],
      radius: this.definition.arenaRadius ?? 9.0,
      sampleGroundY: sampleY,
      telegraphSystem: this.telegraphSystem,
      damageSystem: this.damageSystem,
      lightingManager: options.lightingManager ?? null
    });

    this.enemy = new EnemyBase({
      id: options.bossEntityId ?? 'boss_astral_warden_01',
      name: this.definition.name,
      archetypeId: this.definition.id,
      definition: this.definition,
      isBoss: true,
      modelTemplate: options.modelTemplate ?? null,
      profileId: options.profileId ?? 'HIGH',
      spawnPosition: [ac[0], arenaY, ac[2] - 2.2],
      initialYaw: 0.25,
      physicsWorld: options.physicsWorld ?? null,
      physicsFactory: options.physicsFactory ?? null,
      sampleGroundY: sampleY
    });
    if (this.scene) {
      this.scene.add(this.enemy.root);
    }

    this.phaseManager = new BossPhaseManager({
      phases: this.definition.phases,
      onPhaseChanged: (info) => this._handlePhaseChanged(info)
    });

    this.attackController = new BossAttackController({
      bossEnemy: this.enemy,
      combatController: this.combatController,
      telegraphSystem: this.telegraphSystem,
      arenaController: this.arenaController,
      attacks: this.definition.attacks
    });

    this.stateMachine = new EnemyStateMachine({
      initialState: 'Idle',
      onTransition: (_from, _to, def) => {
        if (def.canonical === 'PhaseShift') {
          this.enemy.playClip('PhaseShift', 0.12, { force: true });
        } else if (def.canonical === 'TelegraphAttack' && this.attackController.activeAttack?.clipTelegraph) {
          this.enemy.playClip(this.attackController.activeAttack.clipTelegraph, 0.14, { force: true });
        } else if (def.canonical === 'Attack' && this.attackController.activeAttack?.clipAttack) {
          this.enemy.playClip(this.attackController.activeAttack.clipAttack, 0.08, { force: true });
        } else if (def.clip) {
          this.enemy.playClip(def.clip, def.canonical === 'Stagger' ? 0.08 : 0.16, { force: true });
        }
        if (def.canonical === 'Dead') {
          this._handleBossDeath();
        }
      }
    });

    this.encounterActive = false;
    this.defeated = false;
    this.victoryHandled = false;
    this.cooldownRemaining = 0;
    this._desiredVel = new THREE.Vector3();
    this.lastAiUpdateMs = 0;
    this._lastPhaseBanner = '';
    this._bannerTimer = 0;

    this.damageSystem?.registerReceiver(this.enemy.id, this.enemy.damageReceiver);

    // Wire hit events -> phase evaluation + stagger + defeat
    this.enemy.damageReceiver.onHit = (info) => {
      if (info.died) {
        this.stateMachine.transition('Dead', { force: true });
        return;
      }
      const ratio = this.enemy.health.currentHp / Math.max(1, this.enemy.health.maxHp);
      this.phaseManager.evaluateHealthRatio(ratio);

      if (this.phaseManager.isTransitioning) {
        return;
      }

      if (info.triggeredStagger) {
        this.attackController.cancelTelegraph();
        this.stateMachine.transition('Stagger', { force: true });
      }
    };
  }

  _handlePhaseChanged(info) {
    this.attackController.cancelTelegraph();
    this.arenaController.applyPhaseAtmosphere(this.phaseManager.currentPhase);
    this.enemy.playClip('PhaseShift', 0.12, { force: true });
    this.stateMachine.transition('DetectPlayer', { force: true });
    this.cooldownRemaining = 0.8;

    // Dramatic outward astral burst ring
    this.combatController.spawnImpactRing(
      this.enemy.position,
      5.2,
      info.toPhase === 3 ? '#d474ff' : '#58e2ff',
      0.65
    );

    this._lastPhaseBanner = info.phaseName;
    this._bannerTimer = 3.0;
    this.onBossBanner?.(this.definition.name, info.phaseName);
    this.combatEvents?.emit('boss_phase_changed', {
      bossId: this.definition.id,
      enemyId: this.enemy.id,
      ...info
    });
  }

  _handleBossDeath() {
    if (this.victoryHandled) return;
    this.victoryHandled = true;
    this.defeated = true;
    this.encounterActive = false;

    this.attackController.cancelTelegraph();
    this.telegraphSystem.clearAll();
    this.arenaController.setCombatActive(false);
    this.enemy.setTargetLocked(false);
    this.enemy.physicsController?.setEnabled(false);
    this.statusEffects?.clearEntity?.(this.enemy.id);

    this.combatController.spawnImpactRing(this.enemy.position, 6.2, '#ffd166', 0.85);

    const rewardSummary = this.rewardHandler
      ? this.rewardHandler.grantBossVictoryRewards(this.definition.id, this.definition.rewards)
      : { granted: false, items: [] };

    this._lastPhaseBanner = 'VICTORY — ASTRAL WARDEN VANQUISHED';
    this._bannerTimer = 4.0;
    this.onBossBanner?.('VICTORY', `${this.definition.name} Defeated`);
    this.combatEvents?.emit('boss_defeated', {
      bossId: this.definition.id,
      enemyId: this.enemy.id,
      element: this.enemy.lastDamageElement || 'physical',
      position: this.enemy.position.clone(),
      rewardSummary
    });
    this.combatEvents?.emit('enemy_died', {
      enemyId: this.enemy.id,
      archetypeId: this.definition.id,
      isBoss: true,
      element: this.enemy.lastDamageElement || 'physical',
      position: this.enemy.position.clone()
    });
  }

  activateEncounter() {
    if (this.defeated || this.encounterActive) return false;
    this.encounterActive = true;
    this.enemy.root.visible = true;
    this.enemy.physicsController?.setEnabled(true);
    this.arenaController.setCombatActive(true);
    this.arenaController.applyPhaseAtmosphere(this.phaseManager.currentPhase);
    this.stateMachine.transition('DetectPlayer', { force: true });
    this._lastPhaseBanner = this.phaseManager.currentPhase.name;
    this._bannerTimer = 2.8;
    this.onBossBanner?.(this.definition.name, this.phaseManager.currentPhase.name);
    this.combatEvents?.emit('boss_activated', {
      bossId: this.definition.id,
      enemyId: this.enemy.id
    });
    return true;
  }

  _turnToward(targetPos, dt, speed = 6.2) {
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

  updateAI(dtSeconds, targetEntity) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    this.stateMachine.stepTime(dt);
    this.phaseManager.update(dt);
    if (this._bannerTimer > 0) {
      this._bannerTimer = Math.max(0, this._bannerTimer - dt);
    }

    const phaseDef = this.phaseManager.currentPhase;
    const statusMods = this.statusEffects ? this.statusEffects.getModifiers(this.enemy.id) : null;
    this.enemy.setStatusModifiers(statusMods);
    this._desiredVel.set(0, 0, 0);

    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    }

    const state = this.stateMachine.getCanonicalState();
    if (state === 'Dead' || !this.enemy.health.alive) {
      if (state !== 'Dead') this.stateMachine.transition('Dead', { force: true });
      if (this._ownsCombat) this.combatController.update(dt);
      if (t0 > 0) this.lastAiUpdateMs = performance.now() - t0;
      return;
    }

    // Check phase transition gate purely from HP state
    this.phaseManager.evaluateHealthRatio(
      this.enemy.health.currentHp / Math.max(1, this.enemy.health.maxHp)
    );

    if (!this.encounterActive) {
      if (targetEntity?.position && this.arenaController.containsPoint(targetEntity.position, 0.4)) {
        this.activateEncounter();
      } else {
        if (this._ownsCombat) this.combatController.update(dt);
        if (t0 > 0) this.lastAiUpdateMs = performance.now() - t0;
        return;
      }
    }

    // Update active arena hazards in Phase 2 & 3
    this.arenaController.update(dt, phaseDef, targetEntity, this.definition.id);

    // Pause attack selection briefly during PhaseShift roar transition
    if (this.phaseManager.isTransitioning) {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 4.0);
      if (this._ownsCombat) this.combatController.update(dt);
      if (t0 > 0) this.lastAiUpdateMs = performance.now() - t0;
      return;
    }

    if (statusMods?.stunned && state !== 'Stagger') {
      this.attackController.cancelTelegraph();
      this.stateMachine.transition('Stagger', { force: true });
    }

    if (this.stateMachine.getCanonicalState() === 'Stagger') {
      if (this.stateMachine.stateElapsed >= 1.15) {
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
      if (this._ownsCombat) this.combatController.update(dt);
      if (t0 > 0) this.lastAiUpdateMs = performance.now() - t0;
      return;
    }

    const cur = this.stateMachine.getCanonicalState();
    if (cur === 'TelegraphAttack') {
      if (targetEntity?.position) this._turnToward(targetEntity.position, dt, 4.4);
      const atk = this.attackController.activeAttack;
      this.attackController.updateTelegraph(this.stateMachine.stateElapsed, targetEntity?.position);
      if (!atk || this.stateMachine.stateElapsed >= atk.prepareDuration) {
        this.attackController.cancelTelegraph();
        this.stateMachine.transition('Attack', { force: true });
      }
    } else if (cur === 'Attack') {
      const atk = this.attackController.activeAttack;
      if (atk) {
        this.attackController.executeActiveWindow(this.stateMachine.stateElapsed, targetEntity);
        if (this.stateMachine.stateElapsed >= atk.activeDuration) {
          this.cooldownRemaining = (atk.cooldown ?? 1.8) * (phaseDef.cooldownMultiplier ?? 1.0);
          this.stateMachine.transition('Recover', { force: true });
        }
      } else {
        this.stateMachine.transition('Recover', { force: true });
      }
    } else if (cur === 'Recover') {
      const recDur = this.attackController.activeAttack?.recoveryDuration ?? 1.05;
      if (this.stateMachine.stateElapsed >= recDur) {
        this.stateMachine.transition('DetectPlayer', { force: true });
      }
    } else if (targetEntity?.position && (!targetEntity.isAlive || targetEntity.isAlive())) {
      this._turnToward(targetEntity.position, dt, 5.8);
      const dist = Math.hypot(
        targetEntity.position.x - this.enemy.position.x,
        targetEntity.position.z - this.enemy.position.z
      );
      const moveMult = (statusMods?.moveSpeedMultiplier ?? 1.0) * (phaseDef.moveSpeedMultiplier ?? 1.0);

      if (this.cooldownRemaining <= 0) {
        const chosen = this.attackController.selectNextAttack(phaseDef, dist);
        const effReach = chosen.reach ?? 3.2;
        if (dist <= effReach) {
          this.attackController.beginTelegraph(chosen);
          this.stateMachine.transition('TelegraphAttack', { force: true });
          if (this._ownsCombat) this.combatController.update(dt);
          if (t0 > 0) this.lastAiUpdateMs = performance.now() - t0;
          return;
        }
      }

      if (dist > 2.65) {
        this.stateMachine.transition('Approach');
        const speed = (this.definition.moveSpeed ?? 3.15) * moveMult;
        const dx = targetEntity.position.x - this.enemy.position.x;
        const dz = targetEntity.position.z - this.enemy.position.z;
        this._desiredVel.set((dx / dist) * speed, 0, (dz / dist) * speed);
      } else {
        this.stateMachine.transition('MaintainDistance');
      }
    }

    if (this._ownsCombat) {
      this.combatController.update(dt);
    }
    if (t0 > 0) {
      this.lastAiUpdateMs = performance.now() - t0;
    }
  }

  stepPhysics(fixedDt) {
    if (!this.enemy.health.alive) return;

    // Keep Boss contained inside circular arena perimeter cleanly
    const clampRes = this.arenaController.clampPosition(this.enemy.position, 1.05);
    let vx = this._desiredVel.x;
    let vz = this._desiredVel.z;
    if (clampRes.clamped) {
      const pullX = clampRes.x - this.enemy.position.x;
      const pullZ = clampRes.z - this.enemy.position.z;
      vx += pullX * 4.5;
      vz += pullZ * 4.5;
    }
    this.enemy.stepPhysics(fixedDt, vx, vz);
  }

  updateVisuals(dt) {
    this.enemy.updateVisuals(dt, this.stateMachine.currentState);
    this.bossHealthUI?.update(this.getDiagnostics());
  }

  reset({ fullReset = true } = {}) {
    this.cooldownRemaining = 0;
    this._desiredVel.set(0, 0, 0);
    this.attackController.reset();
    this.telegraphSystem.clearAll();
    this.arenaController.clearHazards();
    this.arenaController.setCombatActive(false);

    if (fullReset) {
      this.encounterActive = false;
      this.defeated = false;
      this.victoryHandled = false;
      this.phaseManager.reset();
      this._lastPhaseBanner = '';
      this._bannerTimer = 0;
      const cy = this.arenaController.center;
      this.enemy.reset(new THREE.Vector3(cy.x, cy.y, cy.z - 2.2));
      this.stateMachine.reset('Idle');
    }
  }

  setVisibleAndEnabled(visible, physicsEnabled) {
    const show = Boolean(visible) && !this.defeated;
    this.enemy.root.visible = Boolean(visible);
    this.arenaController.setVisible(visible);
    this.enemy.physicsController?.setEnabled(show && Boolean(physicsEnabled));
    if (!visible) {
      this.arenaController.setCombatActive(false);
    }
  }

  getDiagnostics() {
    const phase = this.phaseManager.currentPhase;
    return {
      id: this.enemy.id,
      bossId: this.definition.id,
      name: this.definition.name,
      title: this.definition.title,
      active: this.encounterActive,
      defeated: this.defeated,
      alive: this.enemy.health.alive,
      hp: this.enemy.health.currentHp,
      maxHp: this.enemy.health.maxHp,
      hpRatio: Number((this.enemy.health.currentHp / Math.max(1, this.enemy.health.maxHp)).toFixed(3)),
      phase: phase.phase,
      phaseId: phase.id,
      phaseName: phase.name,
      highestPhase: this.phaseManager.highestReachedPhase,
      isTransitioning: this.phaseManager.isTransitioning,
      state: this.stateMachine.getCanonicalState(),
      currentAttack: this.attackController.activeAttack?.id || null,
      activeHazards: this.arenaController.getActiveHazardCount(),
      activeTelegraphs: this.telegraphSystem.getActiveCount(),
      rewardClaimed: this.rewardHandler ? this.rewardHandler.hasClaimedReward(this.definition.id) : false,
      aiUpdateMs: Number(this.lastAiUpdateMs.toFixed(4)),
      usesGLBModel: this.enemy.usesGLBModel,
      bannerText: this._bannerTimer > 0 ? this._lastPhaseBanner : '',
      position: [
        Number(this.enemy.position.x.toFixed(2)),
        Number(this.enemy.position.y.toFixed(2)),
        Number(this.enemy.position.z.toFixed(2))
      ]
    };
  }

  dispose() {
    this.damageSystem?.unregisterReceiver(this.enemy.id);
    this.attackController.reset();
    this.telegraphSystem.dispose();
    this.arenaController.dispose();
    if (this._ownsCombat) {
      this.combatController.dispose();
    }
    this.enemy.dispose();
  }
}
