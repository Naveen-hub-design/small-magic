import * as THREE from 'three';
import { AnimationController } from './AnimationController.js';

/**
 * Scene-agnostic playable / showcase character controller integrating rigged mesh LODs,
 * smooth animation state machine & blending, attachment sockets (staff + hand spell orb),
 * ground alignment, anti-foot-slide velocity-matched gait speed, jump/dodge/combat actions,
 * and clean disposal.
 */
export class CharacterController {
  /**
   * @param {{
   *   heroBundle: Awaited<ReturnType<import('./HeroAssetLoader.js').HeroAssetLoader['loadHeroInstance']>>,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   boundsRadius?: number,
   *   initialPosition?: [number, number, number],
   *   initialYaw?: number,
   *   rootMotionMode?: 'apply' | 'inPlace' | 'extractDelta'
   * }} options
   */
  constructor(options) {
    this.bundle = options.heroBundle;
    this.sampleGroundY = options.sampleGroundY ?? (() => 0);
    this.boundsRadius = options.boundsRadius ?? 32;

    this.root = new THREE.Group();
    this.root.name = `${this.bundle.heroId}_Controller`;
    this.root.add(this.bundle.rootGroup);

    const startPos = options.initialPosition ?? [0, 0, 0];
    this.position = new THREE.Vector3(startPos[0], startPos[1], startPos[2]);
    this.yaw = options.initialYaw ?? 0;
    this.velocity = new THREE.Vector3();
    this.verticalVelocity = 0;
    this.grounded = true;
    this.combatStance = false;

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

  setPosition(x, y, z, yaw = this.yaw) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.grounded = true;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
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
    if (!this.grounded) return false;
    this.grounded = false;
    this.verticalVelocity = 6.2;
    return this.animation.playState('Jump_Start', { force: true });
  }

  triggerDodge() {
    if (!this.grounded) return false;
    return this.animation.playState('Dodge', { force: true });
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

  /**
   * Drives responsive third-person movement without sliding or snapping.
   *
   * @param {number} dtSeconds
   * @param {{
   *   forward?: number,
   *   right?: number,
   *   sprint?: boolean,
   *   walkOnly?: boolean,
   *   cameraYaw?: number,
   *   inputActive?: boolean
   * }} [input]
   */
  update(dtSeconds, input = {}) {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    const fwd = input.forward ?? 0;
    const right = input.right ?? 0;
    const hasMoveInput = Math.hypot(fwd, right) > 0.05;

    const camYaw = input.cameraYaw ?? 0;
    const currState = this.animation.getCurrentState();
    const stateDef = this.animation.stateMachine.getStateDef(currState);
    const isActionLocked = Boolean(
      stateDef && !stateDef.loop && !stateDef.locomotion && currState !== 'Land' && currState !== 'Jump_Start'
    );

    if (hasMoveInput && !isActionLocked && !stateDef?.terminal) {
      const sinY = Math.sin(camYaw);
      const cosY = Math.cos(camYaw);
      // Screen-relative movement projected onto XZ ground plane
      this._moveDir.set(right * cosY + fwd * sinY, 0, -right * sinY + fwd * cosY).normalize();

      const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 11.5);

      const targetSpeed = input.sprint ? 6.8 : input.walkOnly ? 1.7 : 4.4;
      const accel = this.grounded ? 18.0 : 7.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this._moveDir.x * targetSpeed, Math.min(1, dt * accel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this._moveDir.z * targetSpeed, Math.min(1, dt * accel));
    } else if (!isActionLocked) {
      const decel = this.grounded ? 14.0 : 3.0;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * decel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * decel));
    }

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

    // Match gait clip speed to ground velocity so footsteps never slide!
    const updatedDef = this.animation.stateMachine.getStateDef();
    if (updatedDef?.locomotion && updatedDef.baseSpeed) {
      const ratio = THREE.MathUtils.clamp(horizSpeed / updatedDef.baseSpeed, 0.72, 1.35);
      this.animation.setTimeScale(ratio);
    } else {
      this.animation.setTimeScale(1.0);
    }

    const { rootDeltaLocal } = this.animation.update(dt);

    // Integrate velocity OR root-motion delta safely onto world position
    if (this.animation.rootMotionMode === 'extractDelta' && isActionLocked) {
      this._worldDeltaTmp.copy(rootDeltaLocal).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
      this.position.x += this._worldDeltaTmp.x;
      this.position.z += this._worldDeltaTmp.z;
    } else if (!isActionLocked) {
      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;
    }

    // Clamp cleanly inside walkable Sanctum/Showcase radius
    const radial = Math.hypot(this.position.x, this.position.z);
    if (radial > this.boundsRadius) {
      const s = this.boundsRadius / radial;
      this.position.x *= s;
      this.position.z *= s;
    }

    // Vertical gravity + smooth terrain grounding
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

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    // Pulse arcane spell casting focus orb during Spell_Prepare / Spell_Charge / Spell_Cast / Spell_Release
    const isSpell =
      currState === 'Spell_Prepare' ||
      currState === 'Spell_Charge' ||
      currState === 'Spell_Cast' ||
      currState === 'Spell_Release';
    const targetGlow = isSpell ? (currState === 'Spell_Charge' ? 2.4 : 1.8) : 0.0;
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
      combatStance: this.combatStance,
      lod: lodMetrics,
      animation: animDiag,
      sockets: this.bundle.attachments.getSocketNames().filter((s) => s.startsWith('Socket_')),
      recentEvents: this._footstepLog.slice(-4)
    };
  }

  dispose() {
    this._unsubEvents?.();
    this.animation.dispose();
    this._castOrbGeo.dispose();
    this._castOrbMat.dispose();
    this.bundle.dispose();
    this.root.parent?.remove(this.root);
  }
}
