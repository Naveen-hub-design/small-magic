import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';
import { SHIELD_ABILITY_DEF } from './SpellDefinition.js';

/**
 * Coordinates elemental spell cast state transitions, hold-to-charge windup, interruption rules,
 * Arcane Shield damage mitigation, instant branching lightning strikes, and swept projectile flight.
 */
export class SpellCastingController {
  /**
   * @param {{
   *   registry: import('./SpellRegistry.js').SpellRegistry,
   *   mana: import('./ManaComponent.js').ManaComponent,
   *   cooldowns: import('./CooldownManager.js').CooldownManager,
   *   damageResolver: import('./MagicDamageResolver.js').MagicDamageResolver,
   *   targeting: import('./SpellTargeting.js').SpellTargeting,
   *   spellEvents: import('./SpellEvents.js').SpellEvents,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   caster?: any,
   *   attackerId?: string,
   *   getCamera?: () => THREE.Camera | null,
   *   getMuzzleOrigin?: () => THREE.Vector3,
   *   onVfxEvent?: (type: string, payload: any) => void,
   *   onAudioEvent?: (type: string, payload: any) => void
   * }} options
   */
  constructor(options) {
    this.registry = options.registry;
    this.mana = options.mana;
    this.cooldowns = options.cooldowns;
    this.damageResolver = options.damageResolver;
    this.targeting = options.targeting;
    this.spellEvents = options.spellEvents;
    this.physicsWorld = options.physicsWorld ?? null;
    this.caster = options.caster ?? null;
    this.attackerId = options.attackerId ?? 'player_kaelen';
    this.getCamera = options.getCamera ?? (() => null);
    this.getMuzzleOrigin = options.getMuzzleOrigin ?? null;
    this.onVfxEvent = options.onVfxEvent ?? null;
    this.onAudioEvent = options.onAudioEvent ?? null;

    // Casting FSM: 'IDLE' | 'PREPARING' | 'CHARGING' | 'RELEASING'
    this.castState = 'IDLE';
    this.activeSpellId = null;
    this.holdTime = 0;
    this.chargeRatio = 0;
    this.prepareElapsed = 0;
    this.releaseTimer = 0;
    this._wantHoldCharge = false;
    this._castCommitId = 0;

    // Arcane Shield defensive state
    this.shieldActive = false;
    this.shieldRemainingSec = 0;
    this.shieldAbsorbRemaining = 0;
    this.shieldMaxDuration = SHIELD_ABILITY_DEF.durationSec;

    /** @type {Array<any>} */
    this.activeProjectiles = [];
    this._nextProjectileId = 1;

    this._originTmp = new THREE.Vector3();
    this._stepVec = new THREE.Vector3();
    this._toTargetTmp = new THREE.Vector3();
  }

  _resolveMuzzleOrigin() {
    if (this.getMuzzleOrigin) {
      const p = this.getMuzzleOrigin();
      if (p) return p.clone();
    }
    if (this.caster?.attachments?.getSocketWorldPosition) {
      const tip = this.caster.attachments.getSocketWorldPosition('Socket_Cast_R', this._originTmp);
      if (tip) {
        return new THREE.Vector3(tip.x, Math.max(tip.y, (this.caster.position?.y ?? 0) + 1.05), tip.z);
      }
    }
    const basePos = this.caster?.position ?? new THREE.Vector3();
    const yaw = this.caster?.yaw ?? 0;
    return new THREE.Vector3(
      basePos.x + Math.sin(yaw) * 0.55,
      basePos.y + 1.25,
      basePos.z + Math.cos(yaw) * 0.55
    );
  }

  canBeginCast(spellId) {
    const def = this.registry.get(spellId);
    if (!def) return { ok: false, reason: 'unknown_spell' };
    if (!this.registry.isUnlocked(spellId)) return { ok: false, reason: 'locked', spellDef: def };
    if (this.caster?.isAlive && !this.caster.isAlive()) return { ok: false, reason: 'dead', spellDef: def };
    if (this.caster?.isStaggeredOrHitLocked?.()) return { ok: false, reason: 'staggered', spellDef: def };
    if (this.caster?.isDodging?.()) return { ok: false, reason: 'dodging', spellDef: def };
    if (this.castState !== 'IDLE') {
      return { ok: false, reason: 'busy', spellDef: def };
    }
    if (!this.cooldowns.isReady(spellId)) {
      return { ok: false, reason: 'cooldown', remaining: this.cooldowns.getRemaining(spellId), spellDef: def };
    }
    if (!this.mana.canAfford(def.manaCost)) {
      return { ok: false, reason: 'insufficient_mana', required: def.manaCost, spellDef: def };
    }
    return { ok: true, spellDef: def };
  }

  /**
   * Starts casting or holding a charge for an elemental spell.
   * Passing `immediate: true` releases a standard uncharged cast in the same tick cleanly.
   */
  beginCast(spellId, { holdCharge = false, immediate = false } = {}) {
    const check = this.canBeginCast(spellId);
    if (!check.ok) {
      this.spellEvents?.emit('cast_rejected', { spellId, reason: check.reason });
      return { started: false, ...check };
    }

    const def = check.spellDef;
    this.activeSpellId = def.id;
    this.holdTime = 0;
    this.chargeRatio = 0;
    this.prepareElapsed = 0;
    this._wantHoldCharge = Boolean(holdCharge && def.chargeable);

    if (immediate) {
      this.castState = 'RELEASING';
      return this._commitRelease(0);
    }

    this.castState = 'PREPARING';
    this.caster?.setCombatStance?.(true);
    this.caster?.playSpellAnimation?.(def.prepareClip || 'Spell_Prepare', { force: true });

    this.onVfxEvent?.('charge_start', {
      spellDef: def,
      origin: this._resolveMuzzleOrigin(),
      caster: this.caster
    });
    this.onAudioEvent?.('charge_start', { spellId: def.id, element: def.element });

    this.spellEvents?.emit('cast_started', {
      spellId: def.id,
      element: def.element,
      chargeable: def.chargeable
    });

    return { started: true, spellId: def.id, state: this.castState };
  }

  /**
   * Called when player releases the cast/charge button (LMB up).
   */
  releaseCast() {
    if (this.castState !== 'PREPARING' && this.castState !== 'CHARGING') {
      return { released: false, reason: 'not_casting' };
    }
    this._wantHoldCharge = false;
    const finalCharge = this.castState === 'CHARGING' ? Math.max(0.25, this.chargeRatio) : 0;
    return this._commitRelease(finalCharge);
  }

  _commitRelease(chargeRatio = 0) {
    const def = this.registry.get(this.activeSpellId);
    if (!def) {
      this._resetCastState();
      return { released: false, reason: 'missing_def' };
    }

    let effectiveCharge = Math.max(0, Math.min(1, chargeRatio));
    let cost = def.manaCost;
    if (effectiveCharge > 0 && def.chargeable) {
      const chargeCost = def.chargeManaCost ?? def.manaCost;
      if (this.mana.canAfford(chargeCost)) {
        cost = chargeCost;
      } else {
        // Gracefully downgrade to uncharged cast if player only has enough mana for base cast
        effectiveCharge = 0;
      }
    }

    if (!this.mana.consume(cost)) {
      this._resetCastState();
      this.spellEvents?.emit('cast_rejected', { spellId: def.id, reason: 'insufficient_mana' });
      return { released: false, reason: 'insufficient_mana' };
    }

    this.cooldowns.startCooldown(def.id, def.cooldown);
    this.castState = 'RELEASING';
    this.releaseTimer = Math.max(0.22, Math.min(0.32, (def.castDuration ?? 0.50) * (1 - (def.releaseNorm ?? 0.3))));

    const clipName =
      effectiveCharge > 0.05
        ? def.releaseClip || 'Spell_Release'
        : def.castClip || def.fallbackClip || 'Spell_Cast';
    this.caster?.playSpellAnimation?.(clipName, { force: true, fallbackClip: def.fallbackClip || 'Spell_Cast' });

    const baseOrigin = this._resolveMuzzleOrigin();
    const casterPos = this.caster?.position ?? new THREE.Vector3();
    const aim = this.targeting.resolveAim({
      casterPos,
      casterYaw: this.caster?.yaw ?? 0,
      origin: baseOrigin,
      camera: this.getCamera(),
      maxRange: def.maxRange
    });

    // Align caster towards resolved spell aim BEFORE computing final forward muzzle origin
    if (this.caster && aim.direction) {
      const aimYaw = Math.atan2(aim.direction.x, aim.direction.z);
      if (Number.isFinite(aimYaw)) {
        this.caster.yaw = aimYaw;
        if (this.caster.root) {
          this.caster.root.rotation.y = aimYaw;
          this.caster.root.updateMatrixWorld(true);
        }
      }
    }
    const origin = new THREE.Vector3(
      casterPos.x + aim.direction.x * 0.28,
      Math.max(baseOrigin.y, casterPos.y + 1.12),
      casterPos.z + aim.direction.z * 0.28
    );

    this._castCommitId += 1;
    const castId = `${def.id}_${this._castCommitId}`;

    this.onVfxEvent?.('charge_end', { spellDef: def, released: true });
    this.onAudioEvent?.('spell_release', {
      spellId: def.id,
      element: def.element,
      charged: effectiveCharge > 0.05
    });

    let spawnInfo = null;
    if (def.delivery === 'instant_bolt') {
      spawnInfo = this._executeInstantBolt({
        castId,
        spellDef: def,
        origin,
        direction: aim.direction,
        chargeRatio: effectiveCharge,
        casterPos
      });
    } else {
      spawnInfo = this._spawnProjectile({
        castId,
        spellDef: def,
        origin,
        direction: aim.direction,
        target: aim.target,
        chargeRatio: effectiveCharge,
        casterPos
      });
    }

    this.spellEvents?.emit('spell_released', {
      castId,
      spellId: def.id,
      element: def.element,
      charged: effectiveCharge > 0.05,
      chargeRatio: effectiveCharge,
      manaCost: cost,
      origin: origin.clone(),
      direction: aim.direction.clone(),
      spawnInfo
    });

    return {
      released: true,
      castId,
      spellId: def.id,
      charged: effectiveCharge > 0.05,
      chargeRatio: effectiveCharge,
      manaCost: cost
    };
  }

  _spawnProjectile({ castId, spellDef, origin, direction, target, chargeRatio, casterPos }) {
    const id = `proj_${this._nextProjectileId++}`;
    const speed = spellDef.projectileSpeed * (1 + chargeRatio * 0.14);
    const radius = spellDef.projectileRadius * (1 + chargeRatio * 0.28);

    const projectile = {
      id,
      castId,
      spellDef,
      element: spellDef.element,
      chargeRatio,
      origin: origin.clone(),
      casterPos: casterPos.clone(),
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      speed,
      radius,
      homingStrength: spellDef.homingStrength ?? 0,
      target,
      elapsed: 0,
      maxLifetimeSec: spellDef.maxLifetimeSec ?? 1.8,
      distanceTraveled: 0,
      maxRange: spellDef.maxRange ?? 26,
      hitTargetIds: new Set(),
      alive: true
    };

    this.activeProjectiles.push(projectile);
    this.onVfxEvent?.('projectile_spawn', {
      id,
      spellDef,
      position: projectile.position.clone(),
      direction: direction.clone(),
      chargeRatio
    });

    // Catch point-blank overlapping enemies immediately at spawn before first displacement
    if (this._checkPointBlankOverlap(projectile)) {
      this.activeProjectiles.pop();
      return { projectileId: id, immediatePointBlankHit: true };
    }

    return { projectileId: id };
  }

  _checkPointBlankOverlap(p) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed || !pw.RAPIER) return false;
    const excludeCollider = this.caster?.physicsController?.collider ?? null;
    const excludeRigidBody = this.caster?.physicsController?.rigidBody ?? null;
    const shape = new pw.RAPIER.Ball(p.radius + 0.12);
    const overlaps = pw.overlapShape(
      shape,
      { x: p.position.x, y: p.position.y, z: p.position.z },
      null,
      {
        filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
        excludeCollider,
        excludeRigidBody
      }
    );
    for (const ov of overlaps) {
      const targetId = ov.meta?.entityId || ov.meta?.destructibleId;
      if (!targetId || targetId === this.attackerId) continue;
      const tPos = ov.collider.translation();
      const hitPt = new THREE.Vector3(tPos.x, p.position.y, tPos.z);
      this.damageResolver.resolveTargetHit({
        attackerId: this.attackerId,
        attackerPos: p.casterPos,
        targetHit: { targetId, collider: ov.collider, meta: ov.meta, point: hitPt, distance: hitPt.distanceTo(p.position) },
        spellDef: p.spellDef,
        chargeRatio: p.chargeRatio,
        damageMultiplier: 1.0,
        hitTargetIds: p.hitTargetIds
      });
      this.damageResolver.resolveAoEImpact({
        attackerId: this.attackerId,
        impactPos: hitPt,
        spellDef: p.spellDef,
        chargeRatio: p.chargeRatio,
        damageMultiplier: 0.72,
        hitTargetIds: p.hitTargetIds,
        excludeCollider
      });
      this._terminateProjectile(p, hitPt, true, 'point_blank_hit');
      return true;
    }
    return false;
  }

  _executeInstantBolt({ castId, spellDef, origin, direction, chargeRatio, casterPos }) {
    const pw = this.physicsWorld;
    const hitTargetIds = new Set();
    const excludeCollider = this.caster?.physicsController?.collider ?? null;
    const excludeRigidBody = this.caster?.physicsController?.rigidBody ?? null;

    let endPoint = origin.clone().addScaledVector(direction, spellDef.maxRange);
    let primaryHit = null;

    if (pw?.initialized && !pw.disposed && pw.RAPIER) {
      const pbShape = new pw.RAPIER.Ball((spellDef.projectileRadius ?? 0.52) + 0.14);
      const pbOverlaps = pw.overlapShape(
        pbShape,
        { x: origin.x, y: origin.y, z: origin.z },
        null,
        {
          filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
          excludeCollider,
          excludeRigidBody
        }
      );
      for (const ov of pbOverlaps) {
        const tId = ov.meta?.entityId || ov.meta?.destructibleId;
        if (!tId || tId === this.attackerId) continue;
        const tp = ov.collider.translation();
        endPoint = new THREE.Vector3(tp.x, origin.y, tp.z);
        primaryHit = { targetId: tId, collider: ov.collider, meta: ov.meta, point: endPoint, distance: 0 };
        break;
      }

      if (!primaryHit) {
        const shape = new pw.RAPIER.Ball(spellDef.projectileRadius ?? 0.52);
        const castHit = pw.castShape(
          shape,
          { x: origin.x, y: origin.y, z: origin.z },
          null,
          { x: direction.x, y: direction.y, z: direction.z },
          spellDef.maxRange,
          {
            filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
            excludeCollider,
            excludeRigidBody
          }
        );

        if (castHit) {
          const hitPt = castHit.witness
            ? new THREE.Vector3(castHit.witness.x, castHit.witness.y, castHit.witness.z)
            : origin.clone().addScaledVector(direction, castHit.distance);
          endPoint = hitPt;
          const meta = castHit.meta;
          const targetId = meta?.entityId || meta?.destructibleId;
          if (targetId && targetId !== this.attackerId) {
            primaryHit = {
              targetId,
              collider: castHit.collider,
              meta,
              point: hitPt,
              distance: castHit.distance
            };
          }
        }
      }
    }

    const hitPoints = [endPoint.clone()];
    if (primaryHit) {
      this.damageResolver.resolveTargetHit({
        attackerId: this.attackerId,
        attackerPos: casterPos,
        targetHit: primaryHit,
        spellDef,
        chargeRatio,
        damageMultiplier: 1.0,
        hitTargetIds
      });
    }

    // Branching chain arc to up to 2 nearby enemies within chainRadius
    const chainPoints = [];
    if (pw?.initialized && !pw.disposed && pw.RAPIER && spellDef.chainRadius > 0) {
      const chainShape = new pw.RAPIER.Ball(spellDef.chainRadius);
      const nearby = pw.overlapShape(
        chainShape,
        { x: endPoint.x, y: endPoint.y, z: endPoint.z },
        null,
        { filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER, excludeCollider }
      );
      let chainCount = 0;
      for (const ov of nearby) {
        if (chainCount >= 2) break;
        const targetId = ov.meta?.entityId;
        if (!targetId || targetId === this.attackerId || hitTargetIds.has(targetId)) continue;
        const tPos = ov.collider.translation();
        const pt = new THREE.Vector3(tPos.x, tPos.y + 0.35, tPos.z);
        this.damageResolver.resolveTargetHit({
          attackerId: this.attackerId,
          attackerPos: endPoint,
          targetHit: { targetId, collider: ov.collider, meta: ov.meta, point: pt, distance: pt.distanceTo(endPoint) },
          spellDef,
          chargeRatio,
          damageMultiplier: 0.65,
          hitTargetIds
        });
        chainPoints.push(pt);
        hitPoints.push(pt.clone());
        chainCount += 1;
      }
    }

    this.onVfxEvent?.('lightning_bolt', {
      castId,
      spellDef,
      start: origin.clone(),
      end: endPoint.clone(),
      chainPoints,
      hadHit: Boolean(primaryHit),
      chargeRatio
    });
    this.onAudioEvent?.('spell_impact', {
      spellId: spellDef.id,
      element: spellDef.element,
      hitTarget: Boolean(primaryHit),
      point: endPoint.clone()
    });

    return { endPoint, chainCount: chainPoints.length, primaryHitId: primaryHit?.targetId ?? null };
  }

  /**
   * Summons Kaelen's Arcane Shield barrier with mana & cooldown checks.
   */
  activateShield() {
    if (this.caster?.isAlive && !this.caster.isAlive()) return { activated: false, reason: 'dead' };
    if (this.caster?.isStaggeredOrHitLocked?.()) return { activated: false, reason: 'staggered' };
    if (!this.cooldowns.isReady(SHIELD_ABILITY_DEF.id)) {
      return {
        activated: false,
        reason: 'cooldown',
        remaining: this.cooldowns.getRemaining(SHIELD_ABILITY_DEF.id)
      };
    }
    if (!this.mana.consume(SHIELD_ABILITY_DEF.manaCost)) {
      this.spellEvents?.emit('shield_rejected', { reason: 'insufficient_mana' });
      return { activated: false, reason: 'insufficient_mana' };
    }

    // Cancel any active charge safely if activating defensive barrier immediately
    if (this.castState === 'PREPARING' || this.castState === 'CHARGING') {
      this.interrupt('shield_override');
    }

    this.shieldActive = true;
    this.shieldRemainingSec = SHIELD_ABILITY_DEF.durationSec;
    this.shieldAbsorbRemaining = SHIELD_ABILITY_DEF.maxAbsorbHp;
    this.cooldowns.startCooldown(SHIELD_ABILITY_DEF.id, SHIELD_ABILITY_DEF.cooldownSec);

    this.caster?.playSpellAnimation?.(SHIELD_ABILITY_DEF.activateClip, {
      force: true,
      fallbackClip: SHIELD_ABILITY_DEF.fallbackClip
    });

    this.onVfxEvent?.('shield_activate', {
      abilityDef: SHIELD_ABILITY_DEF,
      caster: this.caster,
      durationSec: this.shieldRemainingSec
    });
    this.onAudioEvent?.('shield_activate', { abilityId: SHIELD_ABILITY_DEF.id });
    this.spellEvents?.emit('shield_activated', {
      durationSec: this.shieldRemainingSec,
      maxAbsorbHp: this.shieldAbsorbRemaining
    });

    return {
      activated: true,
      durationSec: this.shieldRemainingSec,
      maxAbsorbHp: this.shieldAbsorbRemaining
    };
  }

  /**
   * Filters incoming player damage through active Arcane Shield barrier.
   */
  mitigateIncomingDamage(rawDamage) {
    if (!this.shieldActive || rawDamage <= 0 || this.shieldRemainingSec <= 0) {
      return { mitigatedDamage: rawDamage, absorbed: 0, shieldBlocked: false, shieldBroken: false };
    }

    const desiredAbsorb = rawDamage * SHIELD_ABILITY_DEF.mitigationRatio;
    const absorbed = Math.min(this.shieldAbsorbRemaining, desiredAbsorb);
    this.shieldAbsorbRemaining = Math.max(0, this.shieldAbsorbRemaining - absorbed);
    const mitigatedDamage = Math.max(1, Math.round(rawDamage - absorbed));

    const broken = this.shieldAbsorbRemaining <= 0.01;
    this.caster?.playSpellAnimation?.(SHIELD_ABILITY_DEF.reactClip, {
      force: true,
      fallbackClip: SHIELD_ABILITY_DEF.fallbackClip
    });

    this.onVfxEvent?.('shield_hit', {
      absorbed,
      broken,
      caster: this.caster
    });
    this.onAudioEvent?.('shield_hit', { absorbed, broken });
    this.spellEvents?.emit('shield_hit', {
      rawDamage,
      absorbed: Math.round(absorbed),
      remainingDamage: mitigatedDamage,
      absorbRemaining: this.shieldAbsorbRemaining,
      broken
    });

    if (broken) {
      this._expireShield('broken');
    }

    return {
      mitigatedDamage,
      absorbed,
      shieldBlocked: true,
      shieldBroken: broken
    };
  }

  _expireShield(reason = 'expired') {
    if (!this.shieldActive) return;
    this.shieldActive = false;
    this.shieldRemainingSec = 0;
    this.shieldAbsorbRemaining = 0;
    this.onVfxEvent?.('shield_expire', { reason, caster: this.caster });
    this.spellEvents?.emit('shield_expired', { reason });
  }

  /**
   * Interrupts windup/charge cleanly without spawning a phantom projectile.
   */
  interrupt(reason = 'interrupted') {
    if (this.castState === 'IDLE') return false;
    const prevSpellId = this.activeSpellId;
    const wasCharging = this.castState === 'PREPARING' || this.castState === 'CHARGING';
    this._resetCastState();
    if (wasCharging) {
      this.onVfxEvent?.('charge_end', { spellId: prevSpellId, released: false, reason });
      this.onAudioEvent?.('charge_cancel', { spellId: prevSpellId, reason });
      this.spellEvents?.emit('cast_interrupted', { spellId: prevSpellId, reason });
    }
    return true;
  }

  _resetCastState() {
    this.castState = 'IDLE';
    this.activeSpellId = null;
    this.holdTime = 0;
    this.chargeRatio = 0;
    this.prepareElapsed = 0;
    this.releaseTimer = 0;
    this._wantHoldCharge = false;
  }

  update(dt) {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    if (safeDt <= 0) return;

    // 1. Update Shield lifetime
    if (this.shieldActive) {
      this.shieldRemainingSec -= safeDt;
      if (this.shieldRemainingSec <= 0) {
        this._expireShield('duration');
      }
    }

    // 2. Update active cast / hold-charge progression
    if (this.castState === 'PREPARING') {
      const def = this.registry.get(this.activeSpellId);
      if (!def || this.caster?.isStaggeredOrHitLocked?.() || (this.caster?.isAlive && !this.caster.isAlive())) {
        this.interrupt('caster_incapacitated');
      } else {
        this.prepareElapsed += safeDt;
        this.holdTime += safeDt;
        const releaseAt = Math.max(0.12, (def.castDuration ?? 0.56) * (def.releaseNorm ?? 0.3));
        if (this._wantHoldCharge && def.chargeable && this.holdTime >= (def.minChargeSec ?? 0.25)) {
          this.castState = 'CHARGING';
          this.caster?.playSpellAnimation?.(def.chargeClip || 'Spell_Charge', { force: true });
          this.spellEvents?.emit('charge_loop_entered', { spellId: def.id });
        } else if (!this._wantHoldCharge && this.prepareElapsed >= releaseAt) {
          this._commitRelease(0);
        }
      }
    } else if (this.castState === 'CHARGING') {
      const def = this.registry.get(this.activeSpellId);
      if (!def || this.caster?.isStaggeredOrHitLocked?.() || (this.caster?.isAlive && !this.caster.isAlive())) {
        this.interrupt('caster_incapacitated');
      } else {
        this.holdTime += safeDt;
        const span = Math.max(0.2, (def.maxChargeSec ?? 1.1) - (def.minChargeSec ?? 0.25));
        this.chargeRatio = Math.max(0, Math.min(1, (this.holdTime - (def.minChargeSec ?? 0.25)) / span));
        this.onVfxEvent?.('charge_tick', {
          spellDef: def,
          chargeRatio: this.chargeRatio,
          origin: this._resolveMuzzleOrigin()
        });
      }
    } else if (this.castState === 'RELEASING') {
      this.releaseTimer -= safeDt;
      if (this.releaseTimer <= 0) {
        this._resetCastState();
      }
    }

    // 3. Step all active elemental projectiles with Rapier swept collision
    this._updateProjectiles(safeDt);
  }

  _updateProjectiles(dt) {
    const pw = this.physicsWorld;
    const excludeCollider = this.caster?.physicsController?.collider ?? null;
    const excludeRigidBody = this.caster?.physicsController?.rigidBody ?? null;

    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const p = this.activeProjectiles[i];
      if (!p.alive) {
        this.activeProjectiles.splice(i, 1);
        continue;
      }

      p.elapsed += dt;
      if (p.elapsed >= p.maxLifetimeSec || p.distanceTraveled >= p.maxRange) {
        this._terminateProjectile(p, p.position.clone(), false, 'expired');
        this.activeProjectiles.splice(i, 1);
        continue;
      }

      // Soft homing steering when locked/targeted
      if (p.homingStrength > 0 && p.target && (typeof p.target.isAlive !== 'function' || p.target.isAlive())) {
        const tPos = p.target.getWorldPosition ? p.target.getWorldPosition() : p.target.position;
        if (tPos) {
          this._toTargetTmp.set(tPos.x - p.position.x, tPos.y + 1.0 - p.position.y, tPos.z - p.position.z);
          if (this._toTargetTmp.lengthSq() > 1e-4) {
            this._toTargetTmp.normalize();
            const curDir = p.velocity.clone().normalize();
            curDir.lerp(this._toTargetTmp, Math.min(1, p.homingStrength * dt * 4.5)).normalize();
            p.velocity.copy(curDir).multiplyScalar(p.speed);
          }
        }
      }

      const stepDist = p.speed * dt;
      const stepDir = this._stepVec.copy(p.velocity).normalize();
      let collided = false;

      if (pw?.initialized && !pw.disposed && pw.RAPIER && stepDist > 1e-4) {
        const shape = new pw.RAPIER.Ball(p.radius);
        const castHit = pw.castShape(
          shape,
          { x: p.position.x, y: p.position.y, z: p.position.z },
          null,
          { x: stepDir.x, y: stepDir.y, z: stepDir.z },
          stepDist,
          {
            filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
            excludeCollider,
            excludeRigidBody
          }
        );

        if (castHit) {
          const hitPt = castHit.witness
            ? new THREE.Vector3(castHit.witness.x, castHit.witness.y, castHit.witness.z)
            : p.position.clone().addScaledVector(stepDir, castHit.distance);
          const meta = castHit.meta;
          const targetId = meta?.entityId || meta?.destructibleId;

          if (targetId && targetId !== this.attackerId) {
            this.damageResolver.resolveTargetHit({
              attackerId: this.attackerId,
              attackerPos: p.casterPos,
              targetHit: {
                targetId,
                collider: castHit.collider,
                meta,
                point: hitPt,
                distance: castHit.distance
              },
              spellDef: p.spellDef,
              chargeRatio: p.chargeRatio,
              damageMultiplier: 1.0,
              hitTargetIds: p.hitTargetIds
            });
          }

          // Trigger elemental AoE splash (per-cast deduplicated so primary target is not hit twice)
          this.damageResolver.resolveAoEImpact({
            attackerId: this.attackerId,
            impactPos: hitPt,
            spellDef: p.spellDef,
            chargeRatio: p.chargeRatio,
            damageMultiplier: 0.72,
            hitTargetIds: p.hitTargetIds,
            excludeCollider
          });

          this._terminateProjectile(p, hitPt, Boolean(targetId), targetId ? 'target_hit' : 'world_hit');
          collided = true;
        }
      }

      if (collided) {
        this.activeProjectiles.splice(i, 1);
        continue;
      }

      p.position.addScaledVector(p.velocity, dt);
      p.distanceTraveled += stepDist;

      this.onVfxEvent?.('projectile_update', {
        id: p.id,
        spellDef: p.spellDef,
        position: p.position.clone(),
        velocity: p.velocity.clone(),
        elapsed: p.elapsed,
        chargeRatio: p.chargeRatio
      });
    }
  }

  _terminateProjectile(p, impactPos, hitTarget, reason) {
    p.alive = false;
    this.onVfxEvent?.('projectile_impact', {
      id: p.id,
      spellDef: p.spellDef,
      position: impactPos.clone(),
      hitTarget,
      reason,
      chargeRatio: p.chargeRatio
    });
    if (reason !== 'expired' || p.spellDef.element === 'fire') {
      this.onAudioEvent?.('spell_impact', {
        spellId: p.spellDef.id,
        element: p.spellDef.element,
        hitTarget,
        point: impactPos.clone()
      });
    }
    this.spellEvents?.emit('projectile_terminated', {
      projectileId: p.id,
      castId: p.castId,
      spellId: p.spellDef.id,
      reason,
      hitTarget,
      position: impactPos.clone()
    });
  }

  clearAll() {
    this._resetCastState();
    this._expireShield('clear');
    for (const p of this.activeProjectiles) {
      p.alive = false;
      this.onVfxEvent?.('projectile_despawn', { id: p.id });
    }
    this.activeProjectiles.length = 0;
  }
}
