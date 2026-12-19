import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';

import { PhysicsWorld } from '../../src/engine/physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from '../../src/engine/physics/PhysicsBodyFactory.js';
import { COLLISION_GROUPS } from '../../src/engine/physics/CollisionLayers.js';
import { GroundDetection } from '../../src/engine/physics/GroundDetection.js';
import { CharacterPhysicsController } from '../../src/engine/physics/CharacterPhysicsController.js';
import { PhysicsDebugRenderer } from '../../src/engine/physics/PhysicsDebugRenderer.js';
import { DestructionSystem } from '../../src/engine/physics/DestructionSystem.js';

import { InputManager } from '../../src/engine/input/InputManager.js';
import { ThirdPersonCamera } from '../../src/engine/camera/ThirdPersonCamera.js';
import { HealthComponent } from '../../src/engine/combat/HealthComponent.js';
import { CombatEvents } from '../../src/engine/combat/CombatEvents.js';
import { HitDetection } from '../../src/engine/combat/HitDetection.js';
import { DamageSystem } from '../../src/engine/combat/DamageSystem.js';
import { TargetingSystem } from '../../src/engine/combat/TargetingSystem.js';
import { CombatController } from '../../src/engine/combat/CombatController.js';
import { KAELEN_ATTACKS } from '../../src/engine/combat/AttackDefinition.js';

import { EnemyBase } from '../../src/engine/enemies/EnemyBase.js';
import { EnemyController } from '../../src/engine/enemies/EnemyController.js';

import { HardwareCompatibility } from '../../src/engine/config/HardwareCompatibility.js';
import { AdaptiveQualityController } from '../../src/engine/renderer/AdaptiveQualityController.js';

describe('Milestone 4 — Rapier Physics, Camera, Input, Combat, Enemy & Hardware Systems', () => {
  it('initializes Rapier PhysicsWorld, ground heightfield, static wall collision, jump/land, and clean disposal', async () => {
    const pw = new PhysicsWorld({ fixedTimeStep: 1 / 60 });
    await pw.init();
    expect(pw.initialized).toBe(true);

    const factory = new PhysicsBodyFactory(pw);
    factory.createHeightfieldCollider({
      sizeX: 40,
      sizeZ: 40,
      segmentsX: 20,
      segmentsZ: 20,
      sampleHeightFn: () => 0
    });

    // Place a solid static wall directly ahead at Z = +2.5
    factory.createStaticBox({
      center: [0, 1.5, 2.5],
      halfExtents: [4, 2, 0.5],
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'test_wall' }
    });

    const charPhys = new CharacterPhysicsController({
      physicsWorld: pw,
      physicsFactory: factory,
      footPosition: [0, 0, 0]
    });
    pw.step(1 / 60);

    const gd = new GroundDetection(pw);
    const groundInfo = gd.detectGround({
      footPosition: { x: 0, y: 0, z: 0 },
      excludeCollider: charPhys.collider
    });
    expect(groundInfo.grounded).toBe(true);
    expect(groundInfo.walkable).toBe(true);
    expect(Math.abs(groundInfo.groundY)).toBeLessThan(0.08);

    // Move character forward into solid wall across fixed steps -> must stop cleanly before z=2.0
    for (let i = 0; i < 40; i += 1) {
      pw.step(1 / 60, (dt) => {
        charPhys.move(0, -1.5 * dt, 5.0 * dt);
      });
    }
    expect(charPhys.currFootPos.z).toBeLessThan(2.05);
    expect(charPhys.currFootPos.z).toBeGreaterThan(1.4);

    // Verify jump up + gravity landing cleanly back to ground
    charPhys.setFootPosition(-6, 0, 0);
    let vy = 6.5;
    let peakY = 0;
    for (let i = 0; i < 70; i += 1) {
      pw.step(1 / 60, (dt) => {
        vy -= 18.5 * dt;
        const r = charPhys.move(0, vy * dt, 0);
        peakY = Math.max(peakY, charPhys.currFootPos.y);
        if (r.grounded && vy < 0) vy = 0;
      });
    }
    expect(peakY).toBeGreaterThan(0.8);
    expect(Math.abs(charPhys.currFootPos.y)).toBeLessThan(0.1);
    expect(charPhys.grounded).toBe(true);

    // Debug renderer handles toggle & dispose cleanly
    const scene = new THREE.Scene();
    const dbg = new PhysicsDebugRenderer(scene, pw);
    dbg.setEnabled(true);
    dbg.update();
    expect(dbg.lines.visible).toBe(true);
    dbg.dispose();

    charPhys.dispose();
    pw.dispose();
    expect(pw.disposed).toBe(true);
  });

  it('prevents ThirdPersonCamera wall clipping via Rapier raycast and smooths sprint FOV', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const factory = new PhysicsBodyFactory(pw);

    // Place a solid pillar directly behind origin at z = 2.0 blocking default 4.5m camera
    factory.createStaticBox({
      center: [0, 1.8, 2.0],
      halfExtents: [2.0, 2.0, 0.3],
      collisionGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
      meta: { tag: 'cottage_wall' }
    });
    pw.step(1 / 60);

    const cam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 200);
    const tpCam = new ThirdPersonCamera({
      camera: cam,
      physicsWorld: pw,
      distance: 4.5,
      initialYaw: 0,
      initialPitch: 0,
      shoulderOffset: 0
    });

    const target = new THREE.Vector3(0, 0, 0);
    let camState = null;
    for (let i = 0; i < 15; i += 1) {
      camState = tpCam.update(1 / 60, { targetPosition: target, sprinting: true });
    }

    expect(camState.colliding).toBe(true);
    expect(camState.distance).toBeLessThan(2.0);
    expect(cam.position.z).toBeLessThan(1.85);
    expect(cam.fov).toBeGreaterThan(53.5);

    // Verify pitch clamp bounds
    tpCam.addLookInput(0, -10000);
    expect(tpCam.pitch).toBeGreaterThanOrEqual(tpCam.minPitch);
    tpCam.addLookInput(0, 10000);
    expect(tpCam.pitch).toBeLessThanOrEqual(tpCam.maxPitch);

    pw.dispose();
  });

  it('normalizes diagonal movement, buffers inputs, handles rebinding & pause inside InputManager', () => {
    const input = new InputManager();
    input.setEnabled(true);

    input.triggerSyntheticCodeDown('KeyW');
    input.triggerSyntheticCodeDown('KeyD');
    const frameDiag = input.sampleFrame(0.016);
    expect(Math.hypot(frameDiag.forward, frameDiag.right)).toBeCloseTo(1.0, 3);
    expect(frameDiag.hasMovementInput).toBe(true);

    // Buffered action consumption
    input.triggerSyntheticCodeDown('KeyJ');
    expect(input.hasBufferedAction('lightAttack')).toBe(true);
    expect(input.consumeBufferedAction('lightAttack')).toBe(true);
    expect(input.consumeBufferedAction('lightAttack')).toBe(false);

    // Rebinding works
    expect(input.rebindAction('heavyAttack', ['KeyH'])).toBe(true);
    expect(input.getBindings().heavyAttack).toEqual(['KeyH']);

    // Pausing clears active held keys cleanly
    input.setPaused(true);
    const pausedFrame = input.sampleFrame(0.016);
    expect(pausedFrame.forward).toBe(0);
    expect(pausedFrame.right).toBe(0);

    input.dispose();
  });

  it('enforces attack hit windows, facing arc checks, single-hit dedup, stagger, death, and Rapier destructible breakage', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const factory = new PhysicsBodyFactory(pw);
    const scene = new THREE.Scene();

    factory.createHeightfieldCollider({
      sizeX: 40,
      sizeZ: 40,
      segmentsX: 16,
      segmentsZ: 16,
      sampleHeightFn: () => 0
    });

    const combatEvents = new CombatEvents();
    const hitDetection = new HitDetection({ physicsWorld: pw });
    const destruction = new DestructionSystem({
      scene,
      sampleHeight: () => 0,
      physicsWorld: pw,
      physicsFactory: factory
    });
    destruction.initialize();
    expect(destruction.getStats().rapierIntegrated).toBe(true);

    const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    crateMesh.position.set(0, 0.5, 1.8);
    destruction.registerDestructible({
      id: 'crate_combat_test',
      kind: 'wood',
      object: crateMesh,
      collider: { shape: 'box', halfExtents: [0.5, 0.5, 0.5], mass: 15 }
    });

    const damageSystem = new DamageSystem({ combatEvents, destructionSystem: destruction });

    // Create two enemies: Enemy Front at z=+1.6, Enemy Behind at z=-1.8
    const enemyFront = new EnemyBase({
      id: 'enemy_front',
      spawnPosition: [0, 0, 1.6],
      maxHp: 70,
      staggerThreshold: 40,
      physicsWorld: pw,
      physicsFactory: factory
    });
    const enemyBehind = new EnemyBase({
      id: 'enemy_behind',
      spawnPosition: [0, 0, -1.8],
      maxHp: 70,
      physicsWorld: pw,
      physicsFactory: factory
    });
    const ctrlFront = new EnemyController({ enemy: enemyFront, hitDetection, damageSystem, combatEvents });
    const ctrlBehind = new EnemyController({ enemy: enemyBehind, hitDetection, damageSystem, combatEvents });
    damageSystem.registerReceiver(enemyFront.id, enemyFront.damageReceiver);
    damageSystem.registerReceiver(enemyBehind.id, enemyBehind.damageReceiver);

    // Lightweight player stub compatible with CombatController
    const animMock = {
      playState: vi.fn(() => true),
      getCurrentState: () => 'Attack_Staff'
    };
    const mockPlayer = {
      entityId: 'player_kaelen',
      position: new THREE.Vector3(0, 0, 0),
      yaw: 0, // Facing +Z
      grounded: true,
      health: new HealthComponent({ maxHp: 100 }),
      animation: animMock,
      setCombatStance: vi.fn(),
      applyImpulseXZ: vi.fn()
    };

    const targeting = new TargetingSystem();
    targeting.registerTarget(enemyFront);
    targeting.registerTarget(enemyBehind);
    expect(targeting.findBestTarget(mockPlayer.position)).toBe(enemyFront);

    const combat = new CombatController({
      characterController: mockPlayer,
      hitDetection,
      damageSystem,
      combatEvents,
      targetingSystem: targeting,
      scene
    });

    // Step simulation once to sync Rapier transforms
    pw.step(1 / 60);

    // Initiate Light Attack 1 (facing +Z towards enemyFront & crate, away from enemyBehind)
    expect(combat.requestLightAttack()).toBe(true);
    // Queue combo attack 2 mid-swing
    combat.attackElapsed = KAELEN_ATTACKS.LIGHT_1.duration * 0.45;
    // Actually let update() drive elapsed naturally over fixed steps
    combat.attackElapsed = 0;

    let maxHitsOnFront = 0;
    const dmgListener = combatEvents.on('damage_applied', (e) => {
      if (e.targetId === 'enemy_front') maxHitsOnFront += 1;
    });

    for (let i = 0; i < 45; i += 1) {
      if (i === 18) {
        expect(combat.requestLightAttack()).toBe(true); // Queue LIGHT_2 inside combo window!
      }
      combat.update(0.02);
      enemyFront.updateVisuals(0.02, ctrlFront.stateMachine.currentState);
    }

    // Swing 1 + chained Swing 2 should each apply at most 1 hit -> never per-frame duplicate!
    expect(maxHitsOnFront).toBe(2);
    expect(enemyFront.health.currentHp).toBe(18); // 70 - 24 - 28 = 18
    // Enemy behind attacker must receive ZERO damage
    expect(enemyBehind.health.currentHp).toBe(70);
    // Destructible crate in front arc shattered by Rapier hit detection!
    expect(destruction.getStats().intactCount).toBe(0);
    // Enemy front staggered (>= 40 stagger built up)
    expect(ctrlFront.stateMachine.currentState).toBe('STAGGER');

    // Finish enemy with Heavy Attack -> Death locks enemy & disables collider
    combat.cooldownRemaining = 0;
    combat.activeAttack = null;
    expect(combat.requestHeavyAttack()).toBe(true);
    for (let i = 0; i < 35; i += 1) {
      combat.update(0.02);
      enemyFront.updateVisuals(0.02, ctrlFront.stateMachine.currentState);
    }
    expect(enemyFront.health.alive).toBe(false);
    expect(ctrlFront.stateMachine.currentState).toBe('DEATH');
    expect(enemyFront.physicsController.enabled).toBe(false);

    dmgListener();
    combat.dispose();
    enemyFront.dispose();
    enemyBehind.dispose();
    destruction.dispose();
    pw.dispose();
  });

  it('assesses hardware holistically and steps visual quality without altering invariant physics/combat rules', () => {
    const lowSpec = HardwareCompatibility.assessCapabilities(
      {
        webgl2Supported: true,
        hardwareConcurrency: 2,
        deviceMemoryGB: 4,
        maxTextureSize: 4096,
        maxSamples: 0,
        halfFloatRenderTarget: false,
        gpuTier: { id: 'INTEGRATED_FALLBACK', recommendedProfile: 'LOW' }
      },
      { benchmarkFrameMs: 31.5 }
    );
    expect(lowSpec.recommendedProfile).toBe('VERY_LOW');
    expect(lowSpec.invariantSimulationGuarantee).toBe(true);

    const steps = [];
    const aq = new AdaptiveQualityController({
      initialProfileId: 'HIGH',
      targetFps: 60,
      onProfileStep: (nextId) => steps.push(nextId)
    });
    aq._cooldownFrames = 0;
    for (let i = 0; i < 140; i += 1) {
      aq.update(32, 0.78, 0.78);
    }
    expect(steps.length).toBeGreaterThanOrEqual(1);
    expect(steps[0]).toBe('MEDIUM');

    // Attack rules remain invariant across hardware classes
    expect(KAELEN_ATTACKS.LIGHT_1.damage).toBe(24);
    expect(KAELEN_ATTACKS.HEAVY_1.damage).toBe(54);
  });
});
