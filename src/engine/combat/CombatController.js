import * as THREE from 'three';
import { KAELEN_ATTACKS } from './AttackDefinition.js';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Staff & Spell Combat Controller coordinating combo chains (3-stage light combo,
 * heavy breaker strike, arcane spell cast), attack cooldowns, hit-window validation via
 * HitDetection, pooled strike impact sparks, and interruption handling.
 */
export class CombatController {
  /**
   * @param {{
   *   attackerId?: string,
   *   characterController: import('../character/CharacterController.js').CharacterController,
   *   hitDetection: import('./HitDetection.js').HitDetection,
   *   damageSystem: import('./DamageSystem.js').DamageSystem,
   *   combatEvents: import('./CombatEvents.js').CombatEvents,
   *   targetingSystem?: import('./TargetingSystem.js').TargetingSystem | null,
   *   cameraController?: import('../camera/ThirdPersonCamera.js').ThirdPersonCamera | null,
   *   scene?: THREE.Scene | null,
   *   attackTable?: Record<string, any>
   * }} options
   */
  constructor(options) {
    this.attackerId = options.attackerId ?? 'player_kaelen';
    this.character = options.characterController;
    this.hitDetection = options.hitDetection;
    this.damageSystem = options.damageSystem;
    this.combatEvents = options.combatEvents;
    this.targeting = options.targetingSystem ?? null;
    this.camera = options.cameraController ?? null;
    this.scene = options.scene ?? null;
    this.attacks = options.attackTable ?? KAELEN_ATTACKS;

    this.activeAttack = null;
    this.attackElapsed = 0;
    this.cooldownRemaining = 0;
    this.queuedComboAttack = null;
    this._hitIdsThisSwing = new Set();
    this._hitWindowOpened = false;
    this._hitCountThisSwing = 0;
    this._strikeOriginTmp = new THREE.Vector3();

    // Pooled melee/spell impact burst points (fixed allocation, zero per-hit heap alloc)
    this._sparkPool = [];
    this._sparkMesh = null;
    if (this.scene) {
      this._initSparkPool();
    }
  }

  _initSparkPool() {
    const count = 48;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.28,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._sparkMesh = new THREE.Points(geo, mat);
    this._sparkMesh.name = 'CombatHitSparksPool';
    this._sparkMesh.frustumCulled = false;
    this._sparkMesh.geometry.setDrawRange(0, 0);
    this.scene.add(this._sparkMesh);

    for (let i = 0; i < count; i += 1) {
      this._sparkPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color('#5ef0ff'),
        age: 0,
        maxAge: 0.38
      });
    }
  }

  spawnHitSparks(point, isHeavy = false) {
    if (!this._sparkMesh) return;
    const baseColor = isHeavy ? new THREE.Color('#ffd369') : new THREE.Color('#47ecff');
    let spawned = 0;
    for (let i = 0; i < this._sparkPool.length && spawned < 12; i += 1) {
      const s = this._sparkPool[i];
      if (s.active) continue;
      s.active = true;
      s.age = 0;
      s.maxAge = 0.26 + (i % 5) * 0.04;
      s.color.copy(baseColor);
      s.pos.copy(point).add(new THREE.Vector3(0, 0.2, 0));
      const ang = (spawned / 12) * Math.PI * 2 + point.x;
      const spd = isHeavy ? 5.8 : 4.2;
      s.vel.set(Math.cos(ang) * spd, 1.8 + (spawned % 3) * 1.1, Math.sin(ang) * spd);
      spawned += 1;
    }
  }

  isAttacking() {
    return this.activeAttack !== null;
  }

  canStartAttack() {
    if (!this.character?.health?.alive) return false;
    if (this.character.isStaggeredOrHitLocked?.()) return false;
    if (this.character.isDodging?.()) return false;
    if (this.activeAttack) return false;
    return this.cooldownRemaining <= 0;
  }

  requestLightAttack() {
    if (!this.character?.health?.alive) return false;

    if (this.activeAttack && this.activeAttack.comboWindow) {
      const norm = this.attackElapsed / Math.max(0.05, this.activeAttack.duration);
      if (norm >= this.activeAttack.comboWindow[0] && norm <= this.activeAttack.comboWindow[1]) {
        const nextId = this.activeAttack.nextCombo;
        if (nextId && this.attacks[nextId]) {
          this.queuedComboAttack = nextId;
          return true;
        }
      }
      return false;
    }

    return this._startAttack('LIGHT_1');
  }

  requestHeavyAttack() {
    if (!this.character?.health?.alive) return false;
    return this._startAttack('HEAVY_1');
  }

  requestSpellCast() {
    if (!this.character?.health?.alive) return false;
    return this._startAttack('SPELL_CAST');
  }

  _startAttack(attackId) {
    const def = this.attacks[attackId];
    if (!def || !this.canStartAttack()) return false;

    // Face locked target automatically on strike initiation
    const lockPos = this.targeting?.lockedTarget?.getWorldPosition?.();
    if (lockPos) {
      const dx = lockPos.x - this.character.position.x;
      const dz = lockPos.z - this.character.position.z;
      if (Math.hypot(dx, dz) > 0.1) {
        this.character.yaw = Math.atan2(dx, dz);
      }
    }

    this.activeAttack = def;
    this.attackElapsed = 0;
    this.queuedComboAttack = null;
    this._hitIdsThisSwing.clear();
    this._hitWindowOpened = false;
    this._hitCountThisSwing = 0;

    this.character.setCombatStance(true);
    this.character.animation.playState(def.clip, { force: true });

    if (def.forwardLunge > 0 && this.character.grounded) {
      const lunge = def.forwardLunge;
      this.character.applyImpulseXZ(
        Math.sin(this.character.yaw) * lunge,
        Math.cos(this.character.yaw) * lunge
      );
    }

    this.combatEvents?.emit('attack_started', {
      attackerId: this.attackerId,
      attackId: def.id,
      type: def.type
    });
    return true;
  }

  interrupt(reason = 'external') {
    if (!this.activeAttack) return;
    const prevId = this.activeAttack.id;
    this.activeAttack = null;
    this.attackElapsed = 0;
    this.queuedComboAttack = null;
    this._hitIdsThisSwing.clear();
    this._hitWindowOpened = false;
    this.combatEvents?.emit('attack_interrupted', { attackerId: this.attackerId, attackId: prevId, reason });
  }

  _evaluateActiveHits() {
    const def = this.activeAttack;
    if (!def || !this.hitDetection) return;

    // Compute exact strike point using character sockets where present
    const socketPos = this.character.bundle?.attachments?.getSocketWorldPosition?.(
      def.type === 'spell' ? 'Socket_Cast_Center' : 'Socket_Staff_R'
    );
    if (socketPos) {
      this._strikeOriginTmp.copy(socketPos);
    } else {
      this._strikeOriginTmp.set(
        this.character.position.x,
        this.character.position.y + 1.05,
        this.character.position.z
      );
    }

    const excludeCollider = this.character.physicsController?.collider ?? null;
    const excludeRigidBody = this.character.physicsController?.body ?? null;

    let hits = [];
    if (def.type === 'spell') {
      const spellHit = this.hitDetection.queryRangedSpellHit({
        attackerId: this.attackerId,
        attackerPos: this.character.position,
        attackerYaw: this.character.yaw,
        attackDef: def,
        strikeOrigin: this._strikeOriginTmp,
        filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
        excludeCollider,
        excludeRigidBody,
        alreadyHitIds: this._hitIdsThisSwing
      });
      if (spellHit) hits = [spellHit];
    } else {
      hits = this.hitDetection.queryMeleeHits({
        attackerId: this.attackerId,
        attackerPos: this.character.position,
        attackerYaw: this.character.yaw,
        attackDef: def,
        strikeOrigin: this._strikeOriginTmp,
        filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
        excludeCollider,
        excludeRigidBody,
        alreadyHitIds: this._hitIdsThisSwing
      });
    }

    for (const h of hits) {
      const res = this.damageSystem?.applyHit({
        attackerId: this.attackerId,
        attackerPos: this.character.position,
        targetHit: h,
        attackDef: def
      });
      if (res?.applied) {
        this._hitCountThisSwing += 1;
        this.spawnHitSparks(h.point, def.type === 'heavy' || def.type === 'light_finisher');
        if (this.camera && def.shake) {
          this.camera.addShake(def.shake[0], def.shake[1]);
        }
        this.combatEvents?.emit('hit_confirmed', {
          attackerId: this.attackerId,
          targetId: h.targetId,
          attackId: def.id,
          damage: def.damage,
          point: h.point.clone()
        });
      }
    }
  }

  _updateSparks(dt) {
    if (!this._sparkMesh) return;
    const posAttr = this._sparkMesh.geometry.getAttribute('position');
    const colAttr = this._sparkMesh.geometry.getAttribute('color');
    let count = 0;

    for (const s of this._sparkPool) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }
      s.vel.y -= 12.0 * dt;
      s.pos.addScaledVector(s.vel, dt);
      const fade = 1 - s.age / s.maxAge;
      posAttr.setXYZ(count, s.pos.x, s.pos.y, s.pos.z);
      colAttr.setXYZ(count, s.color.r * fade, s.color.g * fade, s.color.b * fade);
      count += 1;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this._sparkMesh.geometry.setDrawRange(0, count);
    this._sparkMesh.visible = count > 0;
  }

  update(dtSeconds) {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    }

    this._updateSparks(dt);

    if (!this.activeAttack) return;

    this.attackElapsed += dt;
    const def = this.activeAttack;
    const norm = this.attackElapsed / Math.max(0.05, def.duration);

    if (norm >= def.hitWindow[0] && norm <= def.hitWindow[1]) {
      if (!this._hitWindowOpened) {
        this._hitWindowOpened = true;
        this.combatEvents?.emit('hit_window_open', {
          attackerId: this.attackerId,
          attackId: def.id
        });
      }
      this._evaluateActiveHits();
    }

    // Chain buffered combo right at end of active window/early recovery
    if (this.queuedComboAttack && norm >= 0.72) {
      const nextId = this.queuedComboAttack;
      this.activeAttack = null;
      this.cooldownRemaining = 0;
      this._startAttack(nextId);
      return;
    }

    if (this.attackElapsed >= def.duration) {
      const finishedId = def.id;
      this.cooldownRemaining = def.cooldown ?? 0.16;
      this.activeAttack = null;
      this.attackElapsed = 0;
      this.queuedComboAttack = null;
      this._hitIdsThisSwing.clear();
      this._hitWindowOpened = false;
      this.combatEvents?.emit('attack_finished', {
        attackerId: this.attackerId,
        attackId: finishedId,
        hitsLanded: this._hitCountThisSwing
      });
    }
  }

  getDiagnostics() {
    return {
      isAttacking: this.isAttacking(),
      activeAttackId: this.activeAttack?.id ?? null,
      queuedCombo: this.queuedComboAttack,
      cooldownRemaining: Number(this.cooldownRemaining.toFixed(2)),
      hitWindowActive: Boolean(
        this.activeAttack &&
          this.attackElapsed / Math.max(0.05, this.activeAttack.duration) >= this.activeAttack.hitWindow[0] &&
          this.attackElapsed / Math.max(0.05, this.activeAttack.duration) <= this.activeAttack.hitWindow[1]
      )
    };
  }

  dispose() {
    if (this._sparkMesh) {
      this._sparkMesh.parent?.remove(this._sparkMesh);
      this._sparkMesh.geometry.dispose();
      this._sparkMesh.material.dispose();
      this._sparkMesh = null;
    }
  }
}
