# Milestone 6 — Modular Magic System Architecture

## 1. Overview
The Magic Game Engine **Magic System** (`src/engine/magic/`) provides a data-driven, scene-independent magical combat and status framework integrated directly into existing M1–M5 gameplay subsystems (`CharacterController`, `DamageSystem`, `TargetingSystem`, `PhysicsWorld`, `EnemyController`, `InventoryManager`, `QuestManager`, and `SaveManager`).

Core simulation rules—mana costs, cast durations, cooldown timers, projectile trajectories, elemental status durations, shield mitigation, and upgrade scaling—are **100% deterministic and hardware-invariant** across all five graphics profiles (`VERY_LOW`, `LOW`, `MEDIUM`, `HIGH`, `ULTRA`). Only visual VFX density scales via `VFXManager`.

## 2. Module Map (`src/engine/magic/`)
- `MagicManager.js`: Top-level orchestrator exposing unified actions (`selectSpell`, `selectSlot`, `unlockSpell`, `upgradeSpell`, `beginPrimaryCast`, `releasePrimaryCast`, `castQuickSelectedSpell`, `activateShield`, `triggerEnhancedDodge`, `processIncomingPlayerDamage`), HUD serialization (`getHUDState`), save export/import, and cleanup.
- `SpellDefinition.js`: Immutable specifications (`ELEMENTS`, `SPELL_DEFINITIONS`, `SHIELD_ABILITY_DEF`, `ENHANCED_DODGE_DEF`) driving cast timings, projectiles, AoE radii, and status specs.
- `SpellRegistry.js`: Tracks registered spells, unlock states (`arcane_nova` unlocked by default; `fire_pyre`, `ice_lance`, `lightning_arc` unlocked at Sanctum Shrines), slot index order (`1–4`), and persistence export/import.
- `SpellCastingController.js`: Implements casting FSM (`IDLE -> PREPARING -> CHARGING -> RELEASING`), swept Rapier collision detection (`castShape` + immediate point-blank `overlapShape` guard), branching chain lightning bolts, casting interruptions, and Arcane Shield mitigation.
- `SpellTargeting.js`: Resolves cast trajectories from locked target (`TargetingSystem.lockedTarget`), forward cone soft-aim assistance, or camera yaw alignment, plus wall line-of-sight raychecks (`COLLISION_GROUPS.CAMERA_RAY_FILTER`).
- `MagicDamageResolver.js`: Computes Rank (`SpellUpgradeManager`) and Charge multipliers, enforces strict **per-cast target deduplication** (`hitTargetIds: Set`) across direct hit and radial AoE overlap, routes hits through `DamageSystem.applyHit(...)`, and applies status effects on living targets.
- `StatusEffectManager.js`: Deterministic per-entity scheduler handling `BURN` periodic ticks, `CHILL_SLOW` movement/animation reduction, `SHOCK_STUN` temporary stagger + `2.2 s` anti-stunlock immunity window, and `ARCANE_RESONANCE` damage amplification.
- `ManaComponent.js`: Manages `maxMana` (`100`), `currentMana`, consumption, post-cast regen delay (`0.75 s`), and steady linear regeneration (`8.5 MP/s`).
- `CooldownManager.js`: Frame-time deterministic per-ID timer tracking remaining seconds and normalized sweep ratios for HUD slots.
- `SpellUpgradeManager.js`: Manages `Rank 1 -> Rank 3` spell progression consuming `astral_shard` inventory items (`+22%` damage & `+14%` AoE per rank).
- `SpellEvents.js`: Pub/sub dispatcher emitting typed spell lifecycle events with bounded history (`80` entries).

## 3. Input Mapping & Cast Flow
- **Keys `1`–`4`**: Select elemental spell slot (`Fire`, `Ice`, `Lightning`, `Arcane`).
- **Left Mouse / `F`**: Begin cast (`PREPARING`); holding (`>= 0.25 s` on chargeable spells) transitions to `CHARGING` (`Spell_Charge`); releasing fires projectile/bolt.
- **Right Mouse / `V`**: Activate `Arcane Shield` (`Aegis of the Sanctum`).
- **`Q`**: Quick instant cast of currently selected unlocked spell.
- **`Ctrl` / `R`**: Enhanced Dodge (`Astral Step`) when mana & cooldown allow, falling back to standard Dodge otherwise.
- **Gamepad Support**: `RB` (primary cast / hold), `LT` (Arcane Shield), D-Pad Left/Right (cycle unlocked spells).

## 4. Interruption & Physics Guarantees
- Suffering `Hit_React`, `Stagger`, `Death`, or initiating `Dodge` / `Shield_Activate` / melee swings calls `MagicManager.interruptCasting(reason)`, cancelling `PREPARING` / `CHARGING` immediately without consuming full spell cooldown or spawning phantom projectiles.
- Swept Rapier queries use `COLLISION_GROUPS.PLAYER_ATTACK_FILTER` so walls stop projectiles cleanly and destructible crates/urns shatter on elemental impact.
