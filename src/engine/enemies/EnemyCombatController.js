import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

const MAX_POOLED_PROJECTILES = 16;

const ELEMENT_COLORS = Object.freeze({
  fire: { core: '#ffd068', halo: '#ff521c' },
  ice: { core: '#e9fcff', halo: '#49d8ff' },
  lightning: { core: '#ffffff', halo: '#7fa8ff' },
  arcane: { core: '#d89bff', halo: '#52e4ff' },
  physical: { core: '#ffe29c', halo: '#ff9642' }
});

/**
 * Reusable enemy & boss combat execution controller:
 *  - Swept Rapier melee strikes (deduplicated per swing, blocked by solid walls)
 *  - Tectonic AoE slams (radius check + Rapier wall LOS occlusion + visual ring)
 *  - Pooled elemental projectiles (100% WebGL2 & WebGPU compatible MeshBasicMaterial, capped pool)
 * Integrates seamlessly with DamageSystem, Kaelen's Dodge i-frames, and Arcane Shield mitigation.
 */
export class EnemyCombatController {
  /**
   * @param {{
   *   scene?: THREE.Scene | null,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   hitDetection?: import('../combat/HitDetection.js').HitDetection | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   vfxManager?: any,
   *   audioManager?: any
   * }} [options]
   */
  constructor(options = {}) {
    this.scene = options.scene ?? null;
    this.physicsWorld = options.physicsWorld ?? null;
    this.hitDetection = options.hitDetection ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.combatEvents = options.combatEvents ?? null;
    this.vfxManager = options.vfxManager ?? null;
    this.audioManager = options.audioManager ?? null;

    this._projectilePool = [];
    this._activeProjectiles = [];
    this._impactPool = [];
    this._activeImpacts = [];
    this._tmpDir = new THREE.Vector3();
    this._tmpOrigin = new THREE.Vector3();
    this._initSharedGeoms();
  }

  _initSharedGeoms() {
    this._orbGeom = new THREE.SphereGeometry(0.24, 10, 8);
    this._haloGeom = new THREE.SphereGeometry(0.42, 10, 8);
    this._ringGeom = new THREE.RingGeometry(0.45, 0.72, 28);
    this._ringGeom.rotateX(-Math.PI / 2);
  }

  attachScene(scene) {
    this.scene = scene;
  }

  _acquireProjectileVisual(element) {
    let slot = this._projectilePool.pop();
    const palette = ELEMENT_COLORS[element] || ELEMENT_COLORS.arcane;
    if (!slot) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: palette.core });
      const haloMat = new THREE.MeshBasicMaterial({
        color: palette.halo,
        transparent: true,
        opacity: 0.56,
        depthWrite: false
      });
      const core = new THREE.Mesh(this._orbGeom, coreMat);
      const halo = new THREE.Mesh(this._haloGeom, haloMat);
      group.add(core);
      group.add(halo);
      slot = { group, coreMat, haloMat };
    } else {
      slot.coreMat.color.set(palette.core);
      slot.haloMat.color.set(palette.halo);
    }
    slot.group.visible = true;
    if (this.scene && slot.group.parent !== this.scene) {
      this.scene.add(slot.group);
    }
    return slot;
  }

  _releaseProjectileSlot(slot) {
    if (!slot) return;
    slot.group.visible = false;
    slot.group.parent?.remove(slot.group);
    if (this._projectilePool.length < MAX_POOLED_PROJECTILES) {
      this._projectilePool.push(slot);
    } else {
      slot.coreMat.dispose();
      slot.haloMat.dispose();
    }
  }

  spawnImpactRing(position, radius = 2.8, color = '#ffaa44', duration = 0.45) {
    if (!this.scene) return;
    let fx = this._impactPool.pop();
    if (!fx) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this._ringGeom, mat);
      fx = { mesh, mat, elapsed: 0, duration, maxRadius: radius };
    } else {
      fx.mat.color.set(color);
      fx.elapsed = 0;
      fx.duration = duration;
      fx.maxRadius = radius;
    }
    fx.mesh.position.set(position.x, position.y + 0.08, position.z);
    fx.mesh.scale.setScalar(0.35);
    fx.mesh.visible = true;
    if (fx.mesh.parent !== this.scene) this.scene.add(fx.mesh);
    this._activeImpacts.push(fx);
  }

  /**
   * Executes swept melee attack during active attack frames with per-swing deduplication.
   */
  executeMeleeAttack({ attackerEnemy, attackDef, alreadyHitIds }) {
    if (!this.hitDetection || !this.damageSystem || !attackerEnemy?.health?.alive) {
      return { hitCount: 0 };
    }

    const hits = this.hitDetection.queryMeleeHits({
      attackerId: attackerEnemy.id,
      attackerPos: attackerEnemy.position,
      attackerYaw: attackerEnemy.yaw,
      attackDef,
      filterGroups: COLLISION_GROUPS.ENEMY_ATTACK_FILTER,
      excludeCollider: attackerEnemy.physicsController?.collider ?? null,
      excludeRigidBody: attackerEnemy.physicsController?.body ?? null,
      alreadyHitIds
    });

    let hitCount = 0;
    for (const h of hits) {
      alreadyHitIds?.add(h.targetId);
      const res = this.damageSystem.applyHit({
        attackerId: attackerEnemy.id,
        attackerPos: attackerEnemy.position,
        targetHit: h,
        attackDef
      });
      if (res?.applied) hitCount += 1;
    }
    return { hitCount };
  }

  /**
   * Executes an AoE ground impact centered around `originPos` (or enemy position),
   * validating solid-wall obstruction and per-swing deduplication.
   */
  executeAoESlam({ attackerEnemy, attackDef, originPos = null, targetEntity = null, alreadyHitIds }) {
    if (!attackerEnemy?.health?.alive || !this.damageSystem) return { hitCount: 0 };

    const center = originPos || attackerEnemy.position;
    const aoeRadius = attackDef.aoeRadius ?? attackDef.reach ?? 3.4;
    this.spawnImpactRing(center, aoeRadius, attackDef.element === 'arcane' ? '#7be3ff' : '#ffbf49', 0.48);

    const targets = [];
    if (targetEntity) targets.push(targetEntity);

    let hitCount = 0;
    for (const tgt of targets) {
      const tgtId = tgt.id || 'player_kaelen';
      if (alreadyHitIds?.has(tgtId)) continue;
      if (typeof tgt.isAlive === 'function' && !tgt.isAlive()) continue;

      const tPos = tgt.getWorldPosition ? tgt.getWorldPosition() : tgt.position;
      if (!tPos) continue;
      const dist = Math.hypot(tPos.x - center.x, tPos.z - center.z);
      if (dist > aoeRadius) continue;

      // Ensure solid obstacle isn't shielding between slam origin and player
      if (this.physicsWorld?.initialized && !this.physicsWorld.disposed && dist > 0.4) {
        const blocked = this.physicsWorld.castRay(
          { x: center.x, y: center.y + 0.8, z: center.z },
          { x: (tPos.x - center.x) / dist, y: 0, z: (tPos.z - center.z) / dist },
          dist - 0.3,
          {
            filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
            excludeCollider: attackerEnemy.physicsController?.collider ?? null
          }
        );
        if (blocked) continue;
      }

      alreadyHitIds?.add(tgtId);
      const receiver = tgt.damageReceiver || this.damageSystem.receivers.get(tgtId);
      if (!receiver) continue;

      const res = this.damageSystem.applyHit({
        attackerId: attackerEnemy.id,
        attackerPos: center,
        targetHit: {
          targetId: tgtId,
          meta: { entityId: tgtId, receiver },
          point: tPos.clone()
        },
        attackDef
      });
      if (res?.applied) hitCount += 1;
    }

    return { hitCount };
  }

  /**
   * Fires a pooled elemental projectile from `attackerEnemy` aimed along `dirXZ`.
   */
  fireProjectile({
    attackerEnemy,
    attackDef,
    dirX,
    dirZ,
    originHeight = 1.32,
    speedMultiplier = 1.0,
    targetEntity = null
  }) {
    if (!attackerEnemy?.health?.alive) return null;

    if (this._activeProjectiles.length >= MAX_POOLED_PROJECTILES) {
      const oldest = this._activeProjectiles.shift();
      this._releaseProjectileSlot(oldest.visual);
    }

    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const speed = (attackDef.projectileSpeed ?? 13.0) * speedMultiplier;
    const element = attackDef.element || 'arcane';
    const spawnPos = new THREE.Vector3(
      attackerEnemy.position.x + nx * 0.72,
      attackerEnemy.position.y + originHeight,
      attackerEnemy.position.z + nz * 0.72
    );

    const visual = this._acquireProjectileVisual(element);
    visual.group.position.copy(spawnPos);

    const proj = {
      attackerId: attackerEnemy.id,
      excludeCollider: attackerEnemy.physicsController?.collider ?? null,
      excludeRigidBody: attackerEnemy.physicsController?.body ?? null,
      attackDef,
      element,
      position: spawnPos,
      velocity: new THREE.Vector3(nx * speed, 0, nz * speed),
      speed,
      radius: attackDef.radius ?? 0.36,
      elapsed: 0,
      maxLifetime: attackDef.maxLifetimeSec ?? 1.75,
      targetEntity,
      visual,
      alive: true
    };
    this._activeProjectiles.push(proj);
    this.combatEvents?.emit('enemy_projectile_fired', {
      attackerId: attackerEnemy.id,
      element,
      attackId: attackDef.id,
      position: spawnPos.clone()
    });
    return proj;
  }

  update(dt) {
    // Update shockwave rings
    for (let i = this._activeImpacts.length - 1; i >= 0; i--) {
      const fx = this._activeImpacts[i];
      fx.elapsed += dt;
      const t = Math.min(1, fx.elapsed / fx.duration);
      const scale = 0.35 + (fx.maxRadius / 0.72) * t;
      fx.mesh.scale.set(scale, scale, 1);
      fx.mat.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        fx.mesh.visible = false;
        fx.mesh.parent?.remove(fx.mesh);
        this._impactPool.push(fx);
        this._activeImpacts.splice(i, 1);
      }
    }

    // Step enemy projectiles with Rapier solid wall & player collider sweeps
    for (let i = this._activeProjectiles.length - 1; i >= 0; i--) {
      const p = this._activeProjectiles[i];
      p.elapsed += dt;
      if (!p.alive || p.elapsed >= p.maxLifetime) {
        this._releaseProjectileSlot(p.visual);
        this._activeProjectiles.splice(i, 1);
        continue;
      }

      const stepDist = p.speed * dt;
      const dirX = p.velocity.x / p.speed;
      const dirZ = p.velocity.z / p.speed;
      let impacted = false;

      if (this.physicsWorld?.initialized && !this.physicsWorld.disposed) {
        const hit = this.physicsWorld.castRay(
          { x: p.position.x, y: p.position.y, z: p.position.z },
          { x: dirX, y: 0, z: dirZ },
          stepDist + p.radius,
          {
            filterGroups: COLLISION_GROUPS.ENEMY_ATTACK_FILTER,
            excludeCollider: p.excludeCollider,
            excludeRigidBody: p.excludeRigidBody
          }
        );

        if (hit) {
          const hitMeta = hit.meta || {};
          const hitPoint = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z);
          if (hitMeta.tag === 'player' || hitMeta.entityId === 'player_kaelen') {
            this.damageSystem?.applyHit({
              attackerId: p.attackerId,
              attackerPos: p.position,
              targetHit: {
                targetId: hitMeta.entityId || 'player_kaelen',
                meta: hitMeta,
                point: hitPoint
              },
              attackDef: p.attackDef
            });
          }
          this.spawnImpactRing(hitPoint, 1.35, ELEMENT_COLORS[p.element]?.halo || '#7be3ff', 0.3);
          impacted = true;
        }
      } else if (p.targetEntity?.position) {
        // Fallback proximity sphere overlap for headless unit tests without Rapier world
        const tPos = p.targetEntity.getWorldPosition
          ? p.targetEntity.getWorldPosition()
          : p.targetEntity.position;
        const nextX = p.position.x + p.velocity.x * dt;
        const nextZ = p.position.z + p.velocity.z * dt;
        if (Math.hypot(tPos.x - nextX, tPos.z - nextZ) <= p.radius + 0.55) {
          const receiver = p.targetEntity.damageReceiver || this.damageSystem?.receivers.get('player_kaelen');
          if (receiver) {
            this.damageSystem?.applyHit({
              attackerId: p.attackerId,
              attackerPos: p.position,
              targetHit: {
                targetId: p.targetEntity.id || 'player_kaelen',
                meta: { entityId: p.targetEntity.id || 'player_kaelen', receiver },
                point: tPos.clone()
              },
              attackDef: p.attackDef
            });
          }
          impacted = true;
        }
      }

      if (impacted) {
        p.alive = false;
        this._releaseProjectileSlot(p.visual);
        this._activeProjectiles.splice(i, 1);
        continue;
      }

      p.position.addScaledVector(p.velocity, dt);
      p.visual.group.position.copy(p.position);
      const pulse = 1 + Math.sin(p.elapsed * 22) * 0.14;
      p.visual.group.scale.setScalar(pulse);
    }
  }

  getActiveProjectileCount() {
    return this._activeProjectiles.length;
  }

  clearAll() {
    for (const p of this._activeProjectiles) {
      this._releaseProjectileSlot(p.visual);
    }
    this._activeProjectiles.length = 0;
    for (const fx of this._activeImpacts) {
      fx.mesh.visible = false;
      fx.mesh.parent?.remove(fx.mesh);
      this._impactPool.push(fx);
    }
    this._activeImpacts.length = 0;
  }

  dispose() {
    this.clearAll();
    for (const slot of this._projectilePool) {
      slot.coreMat.dispose();
      slot.haloMat.dispose();
    }
    this._projectilePool.length = 0;
    for (const fx of this._impactPool) {
      fx.mat.dispose();
    }
    this._impactPool.length = 0;
    this._orbGeom.dispose();
    this._haloGeom.dispose();
    this._ringGeom.dispose();
  }
}
