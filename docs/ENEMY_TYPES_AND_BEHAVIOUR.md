# ENEMY TYPES AND BEHAVIOUR

## 1. Archetype Comparison Roster
| Archetype ID | Name | Role | Asset Pipeline | HP | Move Speed | Primary Attack | Defensive / Evasive Mechanic | Weaknesses | Resistances |
|---|---|---|---|---|---|---|---|---|---|
| `sanctum_construct_sentinel` | Sanctum Construct Sentinel | Courtyard Construct (M4–M6) | Articulated Built-In Rig | 120 | 2.35 m/s | `CONSTRUCT_SLAM` (16 dmg) | Staggerable @ 55 | Neutral (1.0x all) | None |
| `enemy_arcane_stalker` | Arcane Stalker | Fast Melee Predator | Blender 5.3.1 GLB (`LOD0/1/2`, 12 bones, 9 clips) | 95 | 4.55 m/s | `STALKER_REND` (14 dmg + 5.2 m/s lunge) | `Dodge` evasive sidestep on hit (`7.4 m/s`, `3.2s` CD) | Lightning (`1.45x`) | Arcane (`0.60x`) |
| `enemy_elemental_caster` | Elemental Caster | Ranged Arcane Weaver | Blender 5.3.1 GLB (`LOD0/1/2`, 10 bones, 10 clips) | 85 | 2.55 m/s | `CASTER_ORB` projectile (15 dmg, `13.5 m/s`) | `MaintainDistance` (`9.2m`) & `Retreat` (`< 4.4m`) | Physical (`1.40x`), Arcane (`1.30x`) | Fire (`0.55x`), Ice (`0.60x`) |
| `enemy_ancient_guardian` | Ancient Guardian | Heavy Siege Colossus | Blender 5.3.1 GLB (`LOD0/1/2`, 10 bones, 10 clips) | 195 | 1.85 m/s | `GUARDIAN_CLEAVE` (22 dmg) & `GUARDIAN_GROUND_SLAM` (26 dmg, `3.55m` AoE) | `Defend` ward stance (`58%` damage reduction, `1.65s`) | Fire (`1.45x`), Lightning (`1.35x`) | Physical (`0.55x`), Ice (`0.70x`) |

## 2. Detailed Enemy Profiles

### A. Arcane Stalker (`enemy_arcane_stalker`)
- **Visual Design:** Hunched digitigrade obsidian predator sculpted in Blender 5.3.1 with swept horns, glowing violet slit eyes (`#d95eff`), twin curved Void-Blade scythe arms (`Blade_L`, `Blade_R`), dorsal spine spurs, and a segmented articulated tail.
- **Combat Loop:** Patrols or stalks rapidly (`4.55 m/s`), leaps forward during `STALKER_REND` (`0.36s` crisp windup telegraph), leaves `0.62s` recovery, and triggers an evasive perpendicular `Dodge` (`0.34s` burst) when struck off cooldown.
- **Counterplay:** Punish with **Tempest Arc (Lightning)** (`+45%` weakness damage + electrical Stun) to cancel its mobility.

### B. Elemental Caster (`enemy_elemental_caster`)
- **Visual Design:** Levitating azure-gold sorcerer construct featuring flared robes, solar helm crest, rotating celestial halo conduit (`Halo`), floating left focus orb (`Orb_L`), and rune wand (`Staff_R`).
- **Combat Loop:** Maintains optimal casting range (`9.2m`), orbits laterally while awaiting cooldowns (`2.05s`), fires glowing projectiles through `EnemyCombatController` (entering brief `ApplyStatusEffect` focus stance on hit), and immediately engages `Retreat` if Kaelen closes within `4.4m`.
- **Counterplay:** Close distance using **Enhanced Dodge / Sprint** and strike with **Physical Staff Attacks** (`+40%` damage) or **Arcane Nova** (`+30%` damage) — avoid wasting Fire or Ice shots (`0.55x / 0.60x`).

### C. Ancient Guardian (`enemy_ancient_guardian`)
- **Visual Design:** Broad moss-limestone & tarnished bronze siege colossus (`2.35m` height, `165 kg` Rapier capsule) wielding a Tower Kite Shield on `Shield_L` and a towering Runic Warhammer on `Hammer_R`.
- **Combat Loop:** Relentlessly advances (`1.85 m/s`), alternates wide overhead `GUARDIAN_CLEAVE` strikes with telegraphed `GUARDIAN_GROUND_SLAM` tectonic shocks (`0.85s` warning -> `1.35s` heavy recovery punish opening), and snaps into a glowing azure `Defend` dome (`58%` damage mitigation + `65%` stagger reduction) when pressured mid-engagement.
- **Counterplay:** Bait the heavy Tectonic Slam to exploit its `1.35s` recovery window with **Pyreball Surge (Fire)** (`+45%` damage + Burn DoT) or **Tempest Arc (Lightning)** (`+35%` damage).

## 3. Original Blender 5.3.1 Asset Specifications
Every M7 enemy GLB includes:
- 3 monotonic geometric LOD tiers (`_LOD0`, `_LOD1` at ~55% tris, `_LOD2` at ~28% tris) validated via `@gltf-transform/core`.
- Unit-normalized 4-influence skeletal vertex weights (`sum == 1.0`).
- Paired `512×512` procedural PBR texture atlases (Albedo, OpenGL Tangent Normal, ORM, Emissive) compressed via Meshopt (`EXT_meshopt_compression`) and BasisU KTX2 (`KHR_texture_basisu` UASTC + ETC1S).
