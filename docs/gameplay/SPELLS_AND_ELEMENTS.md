# Elemental Spells, Status Effects & Sentinel Reactions

## 1. Elemental Spell Families

| Slot | ID | Display Name | Delivery | Mana (Base / Charge) | Cooldown | Base / Charged Dmg | AoE Radius | Status Effect |
|---|---|---|---|---|---|---|---|---|
| `1` | `fire_pyre` | Pyreball Surge | Projectile (Explosive) | `18 / 28` | `1.05 s` | `34 / ~60` | `2.75 m / 4.20 m` | `BURN` (`5 dmg / 0.6s`, `2.4 s`) |
| `2` | `ice_lance` | Glacial Lance | Fast Crystal Spear (`23 m/s`) | `16 / 26` | `0.90 s` | `28 / ~46` | `1.90 m / 3.10 m` | `CHILL_SLOW` (`0.48x` move, `0.55x` anim, `3.2 s`) |
| `3` | `lightning_arc` | Tempest Arc | Instant Bolt + Chain (`<= 2` hops, `4.5 m`) | `20` | `1.25 s` | `32` (`65%` chain) | `1.40 m` | `SHOCK_STUN` (`0.90 s` + `2.2 s` immunity) |
| `4` | `arcane_nova` | Astral Surge | Homing Rune Orb (`0.45` tracking) | `15 / 27` | `0.85 s` | `32 / ~59` | `2.25 m / 3.80 m` | `ARCANE_RESONANCE` (`1.15x` incoming dmg, `3.0 s`) |

## 2. Distinct Gameplay Identities
- **Fire (`fire_pyre`)**: Wide pyromantic detonation ideal for hitting clustered enemies or destructible props and applying sustained DoT (`BURN`) damage ticks routed through `DamageSystem` and burning ember particles.
- **Ice (`ice_lance`)**: High-velocity crystalline pierce (`23 m/s`, tight `0.34 m` silhouette) exerting high stagger (`54`) and slowing Sentinel approach speed & attack swing speed cleanly.
- **Lightning (`lightning_arc`)**: Instantaneous staff-to-target electric strike via Rapier `castShape` (plus point-blank `overlapShape`) that chains secondary voltage arcs up to `4.5 m` and interrupts enemy windups (`STAGGER`), protected by `2.2 s` shock immunity upon expiry to prevent permanent stunlock.
- **Arcane (`arcane_nova`)**: Unlocked from game start; orbits locked targets gently (`homingStrength: 0.45`), exerts strong kinetic knockback (`8.6`), and weakens enemy resistance via `ARCANE_RESONANCE`.

## 3. Blender 5.3 Ability Animation Integration
Generated non-destructively from `assets/source/hero/hero_arcane_warden.blend` via `tools/blender/animate_magic_abilities.py` into `assets/source/hero/hero_magic_animations.blend` (`757.6 KB`) and `public/assets/hero_magic_animations.glb` (`5.18 MB`), keeping M3 Showcase base clip count untouched (`25` clips) while registering `6` additional clips (`31` total) in `GameplayScene`:
- `Cast_Fire` (`0.67 s`, `spell_release @ 0.34`)
- `Cast_Ice` (`0.60 s`, `spell_release @ 0.30`)
- `Cast_Lightning` (`0.53 s`, `spell_release @ 0.28`)
- `Cast_Arcane` (`0.67 s`, `spell_release @ 0.36`)
- `Shield_Activate` (`0.53 s`, `shield_barrier_open @ 0.22`)
- `Shield_React` (`0.40 s`, `shield_deflect @ 0.15`)

## 4. Enemy Elemental Reactions (`EnemyBase` & `EnemyController`)
- `StatusEffectManager.getModifiers(enemy.id)` feeds live modifiers into `EnemyController.updateAI(...)` and `EnemyBase.setStatusModifiers(...)`.
- **`CHILL_SLOW`**: Multiplies Sentinel movement speed (`0.48x`) and scales `AnimationMixer` update speed (`animSpeedScale`), tinting basalt stone & runes frosted cyan.
- **`BURN`**: Emits fiery orange pulse on Sentinel core runes and triggers `5 HP` ember ticks every `0.6 s` with pooled spark bursts.
- **`SHOCK_STUN`**: Interrupts active attacks cleanly into `STAGGER`, recovers smoothly back to `ALERT`, and blocks immediate re-stun during `cooldownImmunitySec`.
- **Elemental Death**: Defeating Sentinel triggers element-matched shockwave + particle bursts (`elemental_death` VFX event).
