import * as THREE from 'three';

/**
 * Controls the Ancient Astral Warden's arena boundary containment, perimeter runestone
 * visuals, Phase 2/3 telegraphed area-denial Astral hazard zones, and phase lighting tint.
 */
export class BossArenaController {
  /**
   * @param {{
   *   scene?: THREE.Scene | null,
   *   center?: [number, number, number],
   *   radius?: number,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   telegraphSystem?: import('./BossTelegraphSystem.js').BossTelegraphSystem | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   lightingManager?: any
   * }} [options]
   */
  constructor(options = {}) {
    this.scene = options.scene ?? null;
    const c = options.center ?? [-20.5, 0, -9.5];
    this.center = new THREE.Vector3(c[0], c[1], c[2]);
    this.radius = options.radius ?? 9.0;
    this.sampleGroundY = options.sampleGroundY ?? ((_x, _z) => this.center.y);
    this.center.y = this.sampleGroundY(this.center.x, this.center.z);

    this.telegraphSystem = options.telegraphSystem ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.lightingManager = options.lightingManager ?? null;

    this.active = false;
    this.currentPhaseNum = 1;
    this._hazardTimer = 0;
    this._hazardIdSeq = 1;
    this._hazards = [];
    this._hazardPool = [];

    this._arenaGroup = new THREE.Group();
    this._arenaGroup.name = 'BossArena_AstralWarden';
    this._boundaryMat = null;
    this._pylonMats = [];
    this._hazardDiscGeom = new THREE.CircleGeometry(1.0, 24);
    this._hazardDiscGeom.rotateX(-Math.PI / 2);

    this._buildArenaVisuals();
  }

  _buildArenaVisuals() {
    this._boundaryMat = new THREE.MeshBasicMaterial({
      color: '#52e4ff',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringGeom = new THREE.RingGeometry(this.radius - 0.14, this.radius + 0.08, 48);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeom, this._boundaryMat);
    ringMesh.position.set(this.center.x, this.center.y + 0.08, this.center.z);
    this._arenaGroup.add(ringMesh);

    const pylonGeom = new THREE.CylinderGeometry(0.18, 0.28, 1.9, 6);
    const capGeom = new THREE.OctahedronGeometry(0.22, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#242b3b', roughness: 0.78, metalness: 0.2 });

    const count = 8;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const px = this.center.x + Math.cos(ang) * (this.radius + 0.35);
      const pz = this.center.z + Math.sin(ang) * (this.radius + 0.35);
      const py = this.sampleGroundY(px, pz);

      const pylon = new THREE.Mesh(pylonGeom, stoneMat);
      pylon.position.set(px, py + 0.92, pz);
      this._arenaGroup.add(pylon);

      const runeMat = new THREE.MeshStandardMaterial({
        color: '#52e4ff',
        emissive: '#3bb8ff',
        emissiveIntensity: 0.85,
        roughness: 0.2
      });
      const crystal = new THREE.Mesh(capGeom, runeMat);
      crystal.position.set(px, py + 2.08, pz);
      this._arenaGroup.add(crystal);
      this._pylonMats.push(runeMat);
    }

    if (this.scene) {
      this.scene.add(this._arenaGroup);
    }
  }

  attachScene(scene) {
    this.scene = scene;
    if (this.scene && this._arenaGroup.parent !== this.scene) {
      this.scene.add(this._arenaGroup);
    }
  }

  setVisible(visible) {
    this._arenaGroup.visible = Boolean(visible);
  }

  setCombatActive(active) {
    this.active = Boolean(active);
    if (this._boundaryMat) {
      this._boundaryMat.opacity = this.active ? 0.76 : 0.24;
    }
    if (!this.active) {
      this.clearHazards();
      this.lightingManager?.setWeatherModifiers?.({ sunMultiplier: 1.0, magicMultiplier: 1.0 });
    }
  }

  applyPhaseAtmosphere(phaseDef) {
    this.currentPhaseNum = phaseDef.phase;
    this._hazardTimer = phaseDef.arenaHazardIntervalSec > 0 ? phaseDef.arenaHazardIntervalSec * 0.45 : 0;
    const col = phaseDef.lightingColor || '#52e4ff';
    this._boundaryMat?.color.set(col);
    for (const m of this._pylonMats) {
      m.emissive.set(col);
      m.emissiveIntensity = 1.2 + phaseDef.phase * 0.55;
    }
    if (this.active && this.lightingManager?.setWeatherModifiers) {
      this.lightingManager.setWeatherModifiers({
        sunMultiplier: phaseDef.lightingIntensity ?? 0.86,
        magicMultiplier: 1.15 + phaseDef.phase * 0.15
      });
    }
  }

  /**
   * Checks whether `(pos.x, pos.z)` falls inside the circular boss arena.
   */
  containsPoint(pos, margin = 0) {
    if (!pos) return false;
    const d = Math.hypot(pos.x - this.center.x, pos.z - this.center.z);
    return d <= Math.max(0.5, this.radius - margin);
  }

  /**
   * Clamps a position cleanly inside the arena perimeter with optional radial margin.
   */
  clampPosition(pos, margin = 0.8) {
    const dx = pos.x - this.center.x;
    const dz = pos.z - this.center.z;
    const dist = Math.hypot(dx, dz);
    const maxR = Math.max(1.0, this.radius - margin);
    if (dist > maxR && dist > 1e-4) {
      const scale = maxR / dist;
      return {
        clamped: true,
        x: this.center.x + dx * scale,
        z: this.center.z + dz * scale
      };
    }
    return { clamped: false, x: pos.x, z: pos.z };
  }

  /**
   * Spawns a telegraphed area-denial Astral Vortex pool strictly inside the arena.
   */
  spawnHazardPool(targetPos, opts = {}) {
    const clamped = this.clampPosition(targetPos || this.center, 2.5);
    const hx = clamped.x;
    const hz = clamped.z;
    const hy = this.sampleGroundY(hx, hz);
    const poolRadius = opts.radius ?? 2.15;
    const telegraphDur = opts.telegraphDuration ?? 0.95;
    const activeDur = opts.activeDuration ?? 3.1;
    const color = opts.color ?? (this.currentPhaseNum >= 3 ? '#d474ff' : '#58e2ff');

    let meshSlot = this._hazardPool.pop();
    if (!meshSlot) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this._hazardDiscGeom, mat);
      meshSlot = { mesh, mat };
    } else {
      meshSlot.mat.color.set(color);
    }

    meshSlot.mesh.position.set(hx, hy + 0.06, hz);
    meshSlot.mesh.scale.setScalar(poolRadius);
    meshSlot.mesh.visible = false;
    if (this.scene && meshSlot.mesh.parent !== this.scene) {
      this.scene.add(meshSlot.mesh);
    }

    const teleId = `arena_haz_${this._hazardIdSeq++}`;
    this._hazards.push({
      id: teleId,
      position: new THREE.Vector3(hx, hy, hz),
      radius: poolRadius,
      color,
      telegraphDur,
      activeDur,
      elapsed: 0,
      tickCooldown: 0,
      activated: false,
      visual: meshSlot
    });

    this.telegraphSystem?.showTelegraph({
      id: teleId,
      position: { x: hx, y: hy, z: hz },
      radius: poolRadius,
      color,
      progress: 0.08
    });
  }

  _releaseHazard(h) {
    this.telegraphSystem?.hideTelegraph(h.id);
    h.visual.mesh.visible = false;
    h.visual.mesh.parent?.remove(h.visual.mesh);
    this._hazardPool.push(h.visual);
  }

  clearHazards() {
    for (const h of this._hazards) {
      this._releaseHazard(h);
    }
    this._hazards.length = 0;
  }

  update(dt, phaseDef, targetEntity, bossId = 'ancient_astral_warden') {
    if (!this.active) return;

    // Periodic Phase 2 / Phase 3 area-denial hazards centered near player (with full 0.95s dodge telegraph)
    if (
      phaseDef &&
      phaseDef.arenaHazardIntervalSec > 0 &&
      targetEntity?.position &&
      this._hazards.length < (phaseDef.maxConcurrentHazards ?? 2)
    ) {
      this._hazardTimer -= dt;
      if (this._hazardTimer <= 0) {
        this._hazardTimer = phaseDef.arenaHazardIntervalSec;
        this.spawnHazardPool(targetEntity.position);
      }
    }

    for (let i = this._hazards.length - 1; i >= 0; i--) {
      const h = this._hazards[i];
      h.elapsed += dt;

      if (!h.activated) {
        const p = Math.min(1, h.elapsed / h.telegraphDur);
        this.telegraphSystem?.showTelegraph({
          id: h.id,
          position: h.position,
          radius: h.radius,
          color: h.color,
          progress: p
        });
        if (h.elapsed >= h.telegraphDur) {
          h.activated = true;
          h.elapsed = 0;
          h.tickCooldown = 0;
          this.telegraphSystem?.hideTelegraph(h.id);
          h.visual.mesh.visible = true;
        }
      }
      if (h.activated) {
        const pulse = 0.36 + Math.sin(h.elapsed * 9.5) * 0.14;
        h.visual.mat.opacity = pulse;
        h.tickCooldown = Math.max(0, h.tickCooldown - dt);

        if (h.tickCooldown <= 0 && targetEntity?.position && (!targetEntity.isAlive || targetEntity.isAlive())) {
          const dist = Math.hypot(
            targetEntity.position.x - h.position.x,
            targetEntity.position.z - h.position.z
          );
          if (dist <= h.radius - 0.15) {
            h.tickCooldown = 0.92;
            const receiver =
              targetEntity.damageReceiver ||
              this.damageSystem?.receivers.get(targetEntity.id || 'player_kaelen');
            if (receiver) {
              this.damageSystem?.applyHit({
                attackerId: bossId,
                attackerPos: h.position,
                targetHit: {
                  targetId: targetEntity.id || 'player_kaelen',
                  meta: { entityId: targetEntity.id || 'player_kaelen', receiver },
                  point: targetEntity.position.clone()
                },
                attackDef: {
                  id: 'ASTRAL_HAZARD_POOL',
                  element: 'arcane',
                  damage: 10,
                  staggerDamage: 8,
                  knockbackSpeed: 2.2
                }
              });
            }
          }
        }

        if (h.elapsed >= h.activeDur) {
          this._releaseHazard(h);
          this._hazards.splice(i, 1);
        }
      }
    }
  }

  getActiveHazardCount() {
    return this._hazards.length;
  }

  dispose() {
    this.setCombatActive(false);
    for (const h of this._hazardPool) {
      h.mat.dispose();
    }
    this._hazardPool.length = 0;
    this._arenaGroup.parent?.remove(this._arenaGroup);
    this._arenaGroup.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose?.();
      }
    });
    this._boundaryMat?.dispose();
    for (const m of this._pylonMats) m.dispose();
    this._hazardDiscGeom.dispose();
  }
}
