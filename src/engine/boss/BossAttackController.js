import { ASTRAL_WARDEN_ATTACKS } from './BossDefinition.js';

/**
 * Selects, telegraphs, executes, and recovers Boss multi-phase attack patterns
 * cleanly synchronized with BossTelegraphSystem and EnemyCombatController.
 */
export class BossAttackController {
  /**
   * @param {{
   *   bossEnemy: import('../enemies/EnemyBase.js').EnemyBase,
   *   combatController: import('../enemies/EnemyCombatController.js').EnemyCombatController,
   *   telegraphSystem: import('./BossTelegraphSystem.js').BossTelegraphSystem,
   *   arenaController: import('./BossArenaController.js').BossArenaController,
   *   attacks?: Record<string, any>
   * }} options
   */
  constructor(options) {
    this.bossEnemy = options.bossEnemy;
    this.combatController = options.combatController;
    this.telegraphSystem = options.telegraphSystem;
    this.arenaController = options.arenaController;
    this.attacks = options.attacks ?? ASTRAL_WARDEN_ATTACKS;

    this.activeAttack = null;
    this._telegraphId = null;
    this._hitIds = new Set();
    this._meleeHitDone = false;
    this._pulseDone = false;
    this._attackSeqIndex = 0;
  }

  selectNextAttack(phaseDef, distToPlayer) {
    const allowedIds = phaseDef?.allowedAttacks || ['BOSS_HALBERD_SWEEP'];
    const pool = allowedIds.map((id) => this.attacks[id]).filter(Boolean);
    if (pool.length === 0) return this.attacks.BOSS_HALBERD_SWEEP;

    // Prefer ranged volley when player is > 5.8m away in Phases 2/3
    if (distToPlayer > 5.8) {
      const volley = pool.find((a) => a.kind === 'ranged_volley');
      if (volley) return volley;
    }

    // Otherwise cycle through phase attacks deterministically so boss showcases all patterns
    const chosen = pool[this._attackSeqIndex % pool.length];
    this._attackSeqIndex += 1;
    return chosen;
  }

  beginTelegraph(attackDef) {
    this.cancelTelegraph();
    this.activeAttack = attackDef;
    this._hitIds.clear();
    this._meleeHitDone = false;
    this._pulseDone = false;

    const teleRadius = attackDef.aoeRadius ?? attackDef.reach ?? 3.4;
    this._telegraphId = this.telegraphSystem?.showTelegraph({
      id: `boss_atk_${this.bossEnemy.id}`,
      position: this.bossEnemy.position,
      radius: teleRadius,
      color: attackDef.telegraphColor || '#66e2ff',
      progress: 0.08
    });
  }

  updateTelegraph(elapsed, targetPos = null) {
    const atk = this.activeAttack;
    if (!atk || !this._telegraphId) return;
    const progress = Math.min(1, elapsed / Math.max(0.1, atk.prepareDuration));
    const teleRadius = atk.aoeRadius ?? atk.reach ?? 3.4;
    this.telegraphSystem?.showTelegraph({
      id: this._telegraphId,
      position: this.bossEnemy.position,
      radius: teleRadius,
      color: atk.telegraphColor || '#66e2ff',
      progress
    });
    if (atk.kind === 'ranged_volley' && targetPos) {
      // slight aim tracking is handled by BossController turn rate
    }
  }

  cancelTelegraph() {
    if (this._telegraphId) {
      this.telegraphSystem?.hideTelegraph(this._telegraphId);
      this._telegraphId = null;
    }
  }

  executeActiveWindow(elapsed, targetEntity) {
    const atk = this.activeAttack;
    if (!atk) return;

    if (atk.kind === 'melee') {
      if (!this._meleeHitDone) {
        const res = this.combatController.executeMeleeAttack({
          attackerEnemy: this.bossEnemy,
          attackDef: atk,
          alreadyHitIds: this._hitIds
        });
        if (res.hitCount > 0) this._meleeHitDone = true;
      }
      return;
    }

    if (atk.kind === 'aoe_slam') {
      if (!this._pulseDone && elapsed >= 0.06) {
        this._pulseDone = true;
        this.combatController.executeAoESlam({
          attackerEnemy: this.bossEnemy,
          attackDef: atk,
          originPos: this.bossEnemy.position,
          targetEntity,
          alreadyHitIds: this._hitIds
        });
      }
      return;
    }

    if (atk.kind === 'ranged_volley') {
      if (!this._meleeHitDone) {
        this._meleeHitDone = true;
        const tPos = targetEntity?.position;
        const baseDx = tPos ? tPos.x - this.bossEnemy.position.x : Math.sin(this.bossEnemy.yaw);
        const baseDz = tPos ? tPos.z - this.bossEnemy.position.z : Math.cos(this.bossEnemy.yaw);
        const baseAngle = Math.atan2(baseDx, baseDz);
        const count = atk.projectileCount ?? 3;
        const spread = atk.spreadRad ?? 0.24;
        const half = (count - 1) * 0.5;
        for (let i = 0; i < count; i++) {
          const ang = baseAngle + (i - half) * spread;
          this.combatController.fireProjectile({
            attackerEnemy: this.bossEnemy,
            attackDef: atk,
            dirX: Math.sin(ang),
            dirZ: Math.cos(ang),
            originHeight: 1.95,
            targetEntity
          });
        }
      }
      return;
    }

    if (atk.kind === 'combo_pulse') {
      // Stage 1: wide Halberd cleave; Stage 2: delayed Astral Convergence Pulse -> Fair Recover window
      if (!this._meleeHitDone) {
        const res = this.combatController.executeMeleeAttack({
          attackerEnemy: this.bossEnemy,
          attackDef: atk,
          alreadyHitIds: this._hitIds
        });
        if (res.hitCount > 0) this._meleeHitDone = true;
      }
      if (!this._pulseDone && elapsed >= 0.26) {
        this._pulseDone = true;
        this._hitIds.clear(); // Radial burst can punish overly greedy hugging after halberd sweep
        this.combatController.executeAoESlam({
          attackerEnemy: this.bossEnemy,
          attackDef: {
            ...atk,
            id: `${atk.id}_PULSE`,
            damage: atk.pulseDamage ?? atk.damage,
            aoeRadius: atk.aoeRadius ?? 4.4
          },
          originPos: this.bossEnemy.position,
          targetEntity,
          alreadyHitIds: this._hitIds
        });
      }
    }
  }

  reset() {
    this.cancelTelegraph();
    this.activeAttack = null;
    this._hitIds.clear();
    this._attackSeqIndex = 0;
  }
}
