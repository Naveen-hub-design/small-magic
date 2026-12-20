# ENEMY AI ARCHITECTURE

## 1. Overview
Milestone 7 introduces a data-driven, reusable Enemy AI and Combat framework built natively on **Rapier 3D 0.21.0**, **Three.js 0.187.0**, and the shared `DamageSystem` / `HitDetection` / `StatusEffectManager` infrastructure established in M4–M6.

All AI timing, cooldowns, perception cones, dodge evasion delays, recovery punish openings, and fixed-step velocities execute deterministically through fixed simulation steps (`dt`) cleanly decoupled from frame rate and visual graphics profiles (`VERY_LOW` through `ULTRA`).

## 2. Core Modules (`src/engine/enemies/`)
| Module | Responsibility |
|---|---|
| `EnemyDefinition.js` | Frozen archetype specs (`CONSTRUCT_SENTINEL`, `ARCANE_STALKER`, `ELEMENTAL_CASTER`, `ANCIENT_GUARDIAN`) covering HP, stagger, mass, speed, FOV, cooldowns, resistances, and attack defs. |
| `EnemyRegistry.js` | Archetype lookup catalog (`defaultEnemyRegistry`) separating M4–M6 sentinel definitions cleanly from M7 archetype rosters. |
| `EnemyResistanceSystem.js` | Canonical `[0.25, 2.0]` elemental/physical multiplier evaluator & single-pass damage modifier with HUD feedback tags. |
| `EnemyHealth.js` | Extends `HealthComponent` with elemental resistance resolution and `Defend` stance damage mitigation (`defendMitigation`). |
| `EnemyStateMachine.js` | 14-state canonical FSM preserving full M4–M6 Sentinel keys (`IDLE..DEATH`) and enforcing permanent terminal locking once `Dead`. |
| `EnemyPerception.js` | Distance, forward FOV cone, close-proximity earshot (`closeAggroRadius`), hit alert memory, Rapier solid-wall `castRay` line-of-sight (`CAMERA_RAY_FILTER`), whisker obstacle avoidance, and distance-based AI LOD throttling beyond 26 m. |
| `EnemyCombatController.js` | Executes swept Rapier melee strikes, radial AoE tectonic slams (respecting solid-wall LOS), and pooled elemental projectiles (max pool cap 16, WebGL2/WebGPU compatible). |
| `EnemyAnimationController.js` | Reusable `AnimationMixer` controller with crossfades, speed modulation (`animSpeedScale` for Chill slow / Stun), and clip alias mapping. |
| `EnemyBase.js` | Entity wrapper binding loaded Blender GLB `SkeletonUtils` clone (or articulated rig proxy), `EnemyHealth`, Rapier `CharacterPhysicsController`, ground telegraph ring, and `Defend` ward aura. |
| `EnemyDamageReceiver.js` | Routes `DamageSystem` hits cleanly through `EnemyHealth.applyElementalDamage`, knockback, hit flash, and weakness/resistance/guard HUD banners. |
| `EnemyController.js` | Main AI orchestrator coordinating perception, state transitions, obstacle-aware steering, attack alternation, dodge/defend reactions, and CPU cost telemetry (`aiUpdateMs`). |

## 3. Canonical 14-State AI State Machine
```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Patrol : Has Waypoints
    Patrol --> Idle : Waypoint Pause
    Idle --> DetectPlayer : Player Perceived
    Patrol --> DetectPlayer : Player Perceived
    DetectPlayer --> Approach : Target > AttackRange
    DetectPlayer --> TelegraphAttack : In Range & Ready
    DetectPlayer --> MaintainDistance : In Range & On Cooldown
    DetectPlayer --> Retreat : Distance < retreatDistance
    Retreat --> MaintainDistance : Escape Cooldown
    Approach --> TelegraphAttack : In Range & Ready
    MaintainDistance --> TelegraphAttack : Cooldown Expired
    TelegraphAttack --> Attack : prepareDuration Elapsed
    Attack --> ApplyStatusEffect : Status Payload Landed
    Attack --> Recover : activeDuration Elapsed
    ApplyStatusEffect --> Recover : Effect Window Done
    Recover --> DetectPlayer : recoveryDuration Elapsed
    DetectPlayer --> Dodge : Stalker Evades On Hit
    Approach --> Dodge : Stalker Evades
    Dodge --> DetectPlayer : dodgeDuration Elapsed
    DetectPlayer --> Defend : Guardian Raises Shield
    Approach --> Defend : Guardian Pressured
    Defend --> DetectPlayer : defendDuration Elapsed
    TelegraphAttack --> Stagger : Stagger / Lightning Stun
    Approach --> Stagger : Stagger / Lightning Stun
    Recover --> Stagger : Stagger / Lightning Stun
    Stagger --> DetectPlayer : Recovery Complete
    Idle --> Dead : HP == 0 (Terminal Lock)
    Attack --> Dead : HP == 0 (Terminal Lock)
    Stagger --> Dead : HP == 0 (Terminal Lock)
```

## 4. Perception, Solid Obstacles & AI Performance Optimization
- **Line-of-Sight Occlusion:** `EnemyPerception.hasLineOfSight` casts a Rapier ray from enemy eye level (`y + 1.25`) to target torso (`y + 1.1`) against `COLLISION_GROUPS.CAMERA_RAY_FILTER`. Enemies do not spot targets or unleash attacks through solid stone columns, ruins walls, cliffs, or the Hamlet Cottage.
- **Obstacle-Aware Navigation:** When forward whisker rays (`1.35 m` probe at `y + 0.85`) detect solid geometry, `computeObstacleAwareDirection` sweeps `±0.68`, `±1.18`, and `±1.54` rad feelers to smoothly steer around pillars and boulders.
- **Distance AI LOD:** Idle or patrolling enemies farther than `26 m` from Kaelen evaluate perception raycasts at `5 Hz` (`0.20s` interval) instead of every frame, cutting idle CPU cost cleanly without ever altering active combat fairness.
