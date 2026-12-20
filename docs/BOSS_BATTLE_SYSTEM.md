# BOSS BATTLE SYSTEM — THE ANCIENT ASTRAL WARDEN

## 1. Architecture (`src/engine/boss/`)
- **`BossDefinition.js`**: Immutable data configuration defining The Ancient Astral Warden (`ancient_astral_warden`, 380 max HP, 3 phases, 4 signature attacks, resistance table, and victory rewards).
- **`BossPhaseManager.js`**: Evaluates phase progression strictly against live gameplay HP ratio (`currentHp / maxHp`), triggering clean `1.25s` PhaseShift transitions with poise protection.
- **`BossTelegraphSystem.js`**: Pooled WebGL2/WebGPU-safe ground danger rings (`MeshBasicMaterial` outer perimeter + animated expanding inner warning disk) signaling attack radius & exact detonation timing.
- **`BossArenaController.js`**: Enforces the `9.0 m` circular Summit Arena (`[-20.5, y, -9.5]`), illuminates perimeter runestone pylons per phase, clamps boss boundary movement cleanly, spawns timed Phase 2/3 telegraphed area-denial Astral Vortex pools, and tints ambient `LightingManager` atmosphere.
- **`BossAttackController.js`**: Selects phase-appropriate attack combos (`BOSS_HALBERD_SWEEP`, `BOSS_CELESTIAL_SLAM`, `BOSS_ASTRAL_VOLLEY`, `BOSS_CONVERGENCE_COMBO`) and routes impacts through `EnemyCombatController` / `DamageSystem` respecting solid obstacles and Kaelen's Dodge i-frames / Arcane Shield.
- **`BossController.js`**: Connects `boss_astral_warden` Blender GLB rig (`3.2m`, dual concentric astrolabe halos + Starforged Halberd), phase logic, AI loop, defeat sequence, and victory events.
- **`BossRewardHandler.js` & `BossHealthUI.js`**: Grants unique relic `astral_sovereign_crown`, `2x astral_shard`, and `1x warden_elixir` strictly once per profile save while syncing the dedicated top-center Boss Health HUD (`#gp-boss-panel`) with `30%` and `65%` phase dividers.

## 2. Three-Phase Boss State Progression
```mermaid
flowchart LR
    P1["Phase I — Awakening\n(> 65% HP | 380..248 HP)\nMelee Sweep & Celestial Slam"] -->|HP <= 65%| PS2["Phase Shift Transition\n1.25s Shockwave & Azure Tint"]
    PS2 --> P2["Phase II — Astral Power\n(30%..65% HP | 247..115 HP)\nSpeed x1.12 | CD x0.88\n+ 3-Bolt Astral Volley\n+ Telegraphed Astral Pools (max 2)"]
    P2 -->|HP <= 30%| PS3["Phase Shift Transition\n1.25s Shockwave & Violet Convergence"]
    PS3 --> P3["Phase III — Final Convergence\n(<= 30% HP | 114..0 HP)\nSpeed x1.22 | CD x0.78\n+ Sovereign Convergence Storm Combo\n+ 1.55s Fair Counter-Window\n+ Up to 3 Astral Pools"]
    P3 -->|HP == 0| VIC["Boss Defeated\nDeath Animation & Crown Reward (1x Only)"]
```

## 3. Fairness, Telegraphs & Arena Containment
1. **No Unavoidable Damage:** Every AoE Slam (`0.92s` telegraph), Area-Denial Astral Pool (`0.95s` ground ring fill warning), and Convergence Storm (`0.85s` telegraph) gives clear spatial + timing readability to step aside or time an **Enhanced Dodge** or **Arcane Shield (80% absorption)**.
2. **Guaranteed Punish Windows:** Even in Phase III (`BOSS_CONVERGENCE_COMBO`), finishing the combo enforces a `1.55s` recovery beat where the Boss remains stationary for Kaelen's melee/Fire spell counterattacks.
3. **Hardware-Invariant Combat:** Boss HP, damage values, phase thresholds (`65%`, `30%`), cooldown multipliers (`1.0`, `0.88`, `0.78`), and hazard durations remain bit-for-bit identical across `VERY_LOW`, `LOW`, `MEDIUM`, `HIGH`, and `ULTRA` profiles.
