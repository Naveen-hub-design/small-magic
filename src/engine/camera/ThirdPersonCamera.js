import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Responsive Third-Person Follow & Orbit Camera featuring mouse look rotation,
 * pitch clamping, Rapier physics obstacle collision avoidance, spring smoothing,
 * sprint FOV punch, target-lock framing bias, and combat impact shake.
 */
export class ThirdPersonCamera {
  /**
   * @param {{
   *   camera: THREE.PerspectiveCamera,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   distance?: number,
   *   heightOffset?: number,
   *   shoulderOffset?: number,
   *   sensitivity?: number,
   *   baseFov?: number,
   *   sprintFov?: number
   * }} options
   */
  constructor(options) {
    this.camera = options.camera;
    this.physicsWorld = options.physicsWorld ?? null;
    this.sampleGroundY = options.sampleGroundY ?? null;

    this.yaw = options.initialYaw ?? 0.35;
    this.pitch = options.initialPitch ?? 0.24;
    this.minPitch = -0.35;
    this.maxPitch = 1.15;

    this.desiredDistance = options.distance ?? 4.5;
    this.currentDistance = this.desiredDistance;
    this.minDistance = 1.9;
    this.maxDistance = 8.8;
    this.cameraCollisionRadius = 0.26;

    this.heightOffset = options.heightOffset ?? 1.48;
    this.shoulderOffset = options.shoulderOffset ?? 0.32;
    this.sensitivity = options.sensitivity ?? 0.0026;
    this.baseFov = options.baseFov ?? 52;
    this.sprintFov = options.sprintFov ?? 59;

    this._smoothedPivot = new THREE.Vector3();
    this._initializedPivot = false;
    this._rayDirTmp = new THREE.Vector3();
    this._idealPosTmp = new THREE.Vector3();
    this._lookTargetTmp = new THREE.Vector3();

    this._shakeIntensity = 0;
    this._shakeDuration = 0;
    this._shakeElapsed = 0;
  }

  setPhysicsWorld(physicsWorld) {
    this.physicsWorld = physicsWorld;
  }

  setSettings({ distance, heightOffset, sensitivity, shoulderOffset } = {}) {
    if (typeof distance === 'number') {
      this.desiredDistance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
    }
    if (typeof heightOffset === 'number') {
      this.heightOffset = THREE.MathUtils.clamp(heightOffset, 0.9, 2.4);
    }
    if (typeof sensitivity === 'number') {
      this.sensitivity = THREE.MathUtils.clamp(sensitivity, 0.0005, 0.01);
    }
    if (typeof shoulderOffset === 'number') {
      this.shoulderOffset = THREE.MathUtils.clamp(shoulderOffset, -1.0, 1.0);
    }
  }

  resetAroundTarget(targetPosition, yaw = this.yaw, pitch = 0.24) {
    this.yaw = yaw;
    this.pitch = THREE.MathUtils.clamp(pitch, this.minPitch, this.maxPitch);
    this.currentDistance = this.desiredDistance;
    this._smoothedPivot.set(
      targetPosition.x,
      targetPosition.y + this.heightOffset,
      targetPosition.z
    );
    this._initializedPivot = true;
  }

  addLookInput(deltaX, deltaY) {
    this.yaw -= deltaX * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + deltaY * this.sensitivity,
      this.minPitch,
      this.maxPitch
    );
  }

  addZoomInput(zoomDelta) {
    if (!zoomDelta) return;
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance + zoomDelta,
      this.minDistance,
      this.maxDistance
    );
  }

  addShake(intensity = 0.14, durationSeconds = 0.22) {
    this._shakeIntensity = Math.max(this._shakeIntensity, intensity);
    this._shakeDuration = Math.max(this._shakeDuration, durationSeconds);
    this._shakeElapsed = 0;
  }

  /**
   * Computes camera view yaw compatible with `CharacterController` screen-relative movement
   * (`right * cos + fwd * sin` -> forward = direction from camera eye toward character).
   */
  getMovementYaw() {
    return this.yaw + Math.PI;
  }

  /**
   * Updates camera position, Rapier collision pull-in, sprint FOV, lock-on yaw assist, and shake.
   *
   * @param {number} dtSeconds
   * @param {{
   *   targetPosition: THREE.Vector3,
   *   sprinting?: boolean,
   *   lockTargetPosition?: THREE.Vector3 | null,
   *   excludeCollider?: any
   * }} params
   */
  update(dtSeconds, params) {
    const dt = Math.min(0.05, Math.max(0.0001, dtSeconds));
    const targetPos = params.targetPosition;
    const rawPivotX = targetPos.x;
    const rawPivotY = targetPos.y + this.heightOffset;
    const rawPivotZ = targetPos.z;

    if (!this._initializedPivot) {
      this._smoothedPivot.set(rawPivotX, rawPivotY, rawPivotZ);
      this._initializedPivot = true;
    } else {
      const followRate = 1.0 - Math.exp(-15.0 * dt);
      this._smoothedPivot.x = THREE.MathUtils.lerp(this._smoothedPivot.x, rawPivotX, followRate);
      this._smoothedPivot.y = THREE.MathUtils.lerp(this._smoothedPivot.y, rawPivotY, followRate);
      this._smoothedPivot.z = THREE.MathUtils.lerp(this._smoothedPivot.z, rawPivotZ, followRate);
    }

    // Subtle target-lock camera yaw framing bias when locked onto an enemy
    if (params.lockTargetPosition) {
      const toCamX = this._smoothedPivot.x - params.lockTargetPosition.x;
      const toCamZ = this._smoothedPivot.z - params.lockTargetPosition.z;
      if (Math.hypot(toCamX, toCamZ) > 0.4) {
        const desiredYaw = Math.atan2(toCamX, toCamZ);
        let diff = desiredYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * (1.0 - Math.exp(-6.5 * dt));
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.22, 1.0 - Math.exp(-4.0 * dt));
      }
    }

    // Offset pivot slightly toward camera right shoulder for clear sightlines around Kaelen
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const pivotX = this._smoothedPivot.x + rightX * this.shoulderOffset;
    const pivotY = this._smoothedPivot.y;
    const pivotZ = this._smoothedPivot.z + rightZ * this.shoulderOffset;

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    this._rayDirTmp.set(sinY * cosP, sinP, cosY * cosP).normalize();

    // Rapier camera collision avoidance along sightline ray + floor terrain clamping
    let resolvedDistance = this.desiredDistance;
    if (this.physicsWorld?.initialized && !this.physicsWorld.disposed) {
      const hit = this.physicsWorld.castRay(
        { x: pivotX, y: pivotY, z: pivotZ },
        { x: this._rayDirTmp.x, y: this._rayDirTmp.y, z: this._rayDirTmp.z },
        this.desiredDistance + this.cameraCollisionRadius,
        {
          filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
          solid: true,
          excludeCollider: params.excludeCollider
        }
      );
      if (hit) {
        resolvedDistance = Math.max(0.65, hit.distance - this.cameraCollisionRadius);
      }
    }

    // Snap inward immediately to avoid clipping walls, relax outward smoothly when clear
    if (resolvedDistance < this.currentDistance) {
      this.currentDistance = THREE.MathUtils.lerp(
        this.currentDistance,
        resolvedDistance,
        1.0 - Math.exp(-26.0 * dt)
      );
    } else {
      this.currentDistance = THREE.MathUtils.lerp(
        this.currentDistance,
        resolvedDistance,
        1.0 - Math.exp(-8.0 * dt)
      );
    }

    this._idealPosTmp.set(
      pivotX + this._rayDirTmp.x * this.currentDistance,
      pivotY + this._rayDirTmp.y * this.currentDistance,
      pivotZ + this._rayDirTmp.z * this.currentDistance
    );

    if (this.sampleGroundY) {
      const minEyeY = this.sampleGroundY(this._idealPosTmp.x, this._idealPosTmp.z) + 0.35;
      if (this._idealPosTmp.y < minEyeY) {
        this._idealPosTmp.y = minEyeY;
      }
    }

    // Apply decaying combat shake if active
    let shakeX = 0;
    let shakeY = 0;
    if (this._shakeIntensity > 0.001 && this._shakeDuration > 0) {
      this._shakeElapsed += dt;
      const t = Math.min(1, this._shakeElapsed / this._shakeDuration);
      const env = (1 - t) * (1 - t);
      shakeX = Math.sin(this._shakeElapsed * 54.0) * this._shakeIntensity * env;
      shakeY = Math.cos(this._shakeElapsed * 43.0) * this._shakeIntensity * env * 0.8;
      if (t >= 1) {
        this._shakeIntensity = 0;
        this._shakeDuration = 0;
      }
    }

    this.camera.position.set(
      this._idealPosTmp.x + shakeX,
      this._idealPosTmp.y + shakeY,
      this._idealPosTmp.z
    );

    this._lookTargetTmp.set(
      pivotX + shakeX * 0.4,
      pivotY - 0.14 + shakeY * 0.4,
      pivotZ
    );
    this.camera.lookAt(this._lookTargetTmp);

    // Smooth sprint FOV punch
    const targetFov = params.sprinting ? this.sprintFov : this.baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1.0 - Math.exp(-8.5 * dt));
      this.camera.updateProjectionMatrix();
    }

    return {
      distance: Number(this.currentDistance.toFixed(2)),
      desiredDistance: Number(this.desiredDistance.toFixed(2)),
      colliding: resolvedDistance < this.desiredDistance - 0.08,
      yaw: this.yaw,
      pitch: this.pitch
    };
  }
}
