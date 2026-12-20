# ENCOUNTER & PROGRESSION DESIGN

## 1. Encounter Architecture (`src/engine/encounters/`)
- **`EnemySpawnManager.js`**: Manages ground-snapped safe spawning, preloaded Blender GLB cloning (`AssetStreamingManager`), active entity limit clamping (`maxActiveEnemies = 8`), duplicate spawn ID prevention, and timed corpse despawn cleanup (`3.2s` post-death) unregistering Rapier bodies and `DamageSystem` / `TargetingSystem` hooks.
- **`EncounterManager.js`**: Evaluates proximity activation, manual Challenge Obelisk invocation, objective completion events (`encounter_completed`, `boss_defeated`), reset lifecycles, and persistent `completedEncounters` serialization.

## 2. Sanctum Playable Encounter Roster
| Encounter ID | Zone / Center XZ | Trigger Radius | Spawn Composition | Gameplay Focus |
|---|---|---|---|---|
| `enc_meadow_stalkers` | Western Meadow `[-13.5, -3.5]` | `5.8 m` | 2× **Arcane Stalker** | Agile melee pursuit, evasive `Dodge`, Lightning weakness validation, obstacle-clear open terrain. |
| `enc_ruins_mix` | Northern High Ruins `[-2.2, -11.5]` | `5.8 m` | 1× **Arcane Stalker**, 1× **Elemental Caster**, 1× **Ancient Guardian** | Coordinated melee + ranged projectile retreat + shielded brute synergy forcing element swapping (Physical/Arcane vs Caster, Fire/Lightning vs Guardian). |
| `enc_astral_boss` | Summit Arena `[-20.5, -9.5]` | `8.6 m` (or Challenge Obelisk `[-12.2, -9.5]`) | **The Ancient Astral Warden** | 3-phase apex boss battle inside `9.0 m` perimeter boundary with telegraphed pools and victory crown reward. |

*Note: All encounter zones avoid existing M2–M6 static boulders, tree trunks, cottage props, bridge parapets, and quest shrines verified in `SanctumPhysicsColliders.js`.*

## 3. Quest, Reward Deduplication & Save v4 Compatibility
- **M7 Quest (`sanctum_gauntlet` — *Trials of the Astral Sanctum*):**
  1. Subdue the Western Meadow Stalkers (`enc_meadow_stalkers`)
  2. Break the High Ruins Vanguard (`enc_ruins_mix`)
  3. Vanquish The Ancient Astral Warden (`ancient_astral_warden`)
  Tracked live inside the HUD's **`Gauntlet`** quest tab (`BenchmarkHUD.js`).
- **Unique Boss Rewards & Anti-Exploit Guards:** Defeating the Boss awards **`Astral Sovereign Crown`** (`astral_sovereign_crown`, Relic), **`2× Astral Crystal Shard`**, and **`1× Warden Starlight Elixir`**. Both `BossRewardHandler.claimedBossRewards` and `EncounterManager.completedEncounters` persist in **`SaveSchema` v4** (`CURRENT_SAVE_VERSION = 4`), preventing duplicate reward farming across reloads or encounter resets.
- **Backward Save Migration (`SaveMigration.js`):** Existing M5 (`v1`, `v2`) and M6 (`v3`) saves migrate cleanly to `v4` with zero loss of unlocked spells, inventory items, quests, or checkpoints.
