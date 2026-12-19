# Magic Game Engine — Staff Combat, Health & Enemy Foundation

**Combat Modules (`src/engine/combat/`):** `AttackDefinition.js`, `CombatEvents.js`, `HealthComponent.js`, `HitDetection.js`, `DamageSystem.js`, `TargetingSystem.js`, `CombatController.js`  
**Enemy Modules (`src/engine/enemies/`):** `EnemyStateMachine.js`, `EnemyBase.js`, `EnemyDamageReceiver.js`, `EnemyController.js`

---

## 1. Staff Combat Attacks & Combo Timing (`AttackDefinition.js`)

| Attack ID | Input | Animation Clip | Damage | Stagger | Knockback | Reach / Arc | Hit Window | Cooldown |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | :--- | ---: |
| `LIGHT_1` | LMB / `J` | `Attack_Staff` | 24 | 28 | 4.2 m/s | `2.35 m` / `130°` | `0.24 – 0.56` | `0.14 s` |
| `LIGHT_2` | LMB / `J` (combo) | `Attack_Melee` | 28 | 34 | 4.8 m/s | `2.25 m` / `135°` | `0.25 – 0.56` | `0.14 s` |
| `LIGHT_3` | LMB / `J` (finisher) | `Attack_Staff` | 42 | 62 | 7.6 m/s | `2.70 m` / `165°` | `0.24 – 0.60` | `0.34 s` |
| `HEAVY_1` | RMB / `K` | `Attack_Staff` | 54 | 88 | 9.4 m/s | `2.80 m` / `170°` | `0.30 – 0.62` | `0.65 s` |
| `SPELL_CAST` | `Q` | `Spell_Cast` | 38 | 52 | 6.4 m/s | `10.5 m` / Bolt | `0.28 – 0.56` | `0.95 s` |

## 2. Physics-Validated Hit Detection & Damage Rules

1. **Window Synchronization:** `HitDetection` only executes shape overlaps / swept sphere casts during normalized `[hitWindow[0], hitWindow[1]]` progress.
2. **No Per-Frame Duplicate Hits:** `CombatController` tracks `alreadyHitIds` per swing so each enemy or crate takes at most one hit per strike.
3. **Facing Cone & Obstacle Checks:** Targets behind the attacker (`dot(fwd, dir) < cos(arcDeg / 2)`) or shielded behind stone pillars/walls (`castRay` check) are rejected cleanly.
4. **Dodge I-Frames & Interrupts:** `HealthComponent` blocks incoming damage while `CharacterController.isDodging()` (`0.44 s`), and hit reactions/dodge cleanly interrupt open attack windups.
5. **Destructible Interaction:** Striking intact `DESTRUCTIBLE` crates/urns fractures them cleanly via `DamageSystem` -> `DestructionSystem.fractureProp()`.

## 3. Training Construct Sentinel AI (`EnemyBase` / `EnemyController`)

- **Model & Rig:** Articulated obsidian-and-bronze sentinel with torso, visor, rune core gem, flanking pauldrons, heavy striker arm, and 7 `AnimationClip` tracks blended via `THREE.AnimationMixer` (`Idle`, `Walk`, `PrepareAttack`, `Attack`, `HitReact`, `Stagger`, `Death`).
- **State Machine:** `IDLE -> ALERT (0.65s telegraph) -> APPROACH (2.35 m/s) -> ATTACK_PREP (0.55s golden visor glow) -> ATTACK_ACTIVE (0.28s) -> ATTACK_RECOVERY -> ALERT`.
- **Stagger & Death:** Exceeding `staggerThreshold` (`55`) forces `STAGGER` (`1.35s` cyan vulnerability); reaching `0 / 120 HP` plays `DEATH`, disables the Rapier collider, clears target lock, and awaits encounter reset (`E` at shrine or Pause Menu).
