# MILESTONE 8 REPORT — World Expansion, Story & Level Design

## 1. Executive Summary
Milestone 8 expands **Magic Game Engine** from a single sanctum benchmark into a connected four-region fantasy realm featuring an original five-chapter story (`STORY_CHAPTERS`, 8 collectible lore chronicles), four functional NPCs (`Elira`, `Kaelith`, `Torin`, `Seraphina`), a conditional branching dialogue system (`DialogueManager` + `DialogueUI`), three genuinely playable 3D environmental puzzles (`RuneAlignmentPuzzle`, `ElementalConduitPuzzle`, `AstralMirrorPuzzle`), regional side quests and World Map / Quest Journal UIs, single-region streaming & cleanup (`RegionLoader`), original Blender 5.3.1 assets, and non-destructive `SaveSchema` `v5` migration (`v1/v2/v3/v4 -> v5`).

All Milestone 1–7 systems remain intact (`milestone-1-verified`..`milestone-7-verified`, M3 Showcase 25 clips, Rapier 3D physics, WebGL 2 production baseline, native WebGPU support, and `VERY_LOW..ULTRA` hardware-invariant gameplay scaling). **Milestone 9 (Windows desktop packaging, Electron installer, release preparation) has NOT been started.**

- **Implementation Commit (M8 Code, Assets & Tests):** `68f894a` (`feat(m8): add 4 connected regions, NPCs, branching dialogue, 3 puzzles, story quests, and save v5`)
- **Pre-M8 Baseline:** `7ca4cff` (`milestone-7-verified`)
- **Pre-M8 Backups:** `backups/pre-milestone-8.bundle` (12 refs verified) & `backups/pre-milestone-8-snapshot.json`
- **Verified Hardware Configuration:** Acer Nitro NL16-71G · Intel Core i5-13420H · 16 GB RAM · NVIDIA GeForce RTX 3050 Laptop GPU 6GB
- **Untested Hardware Disclosure:** RTX 2050 Laptop 4GB and RTX 3050 Laptop 4GB were **not physically tested** on this workstation; profile/GPU budgets for those GPUs remain unverified by physical runs.

---

## 2. Implemented Features & Modules

### A. Four Connected Regions & Single-Region Streaming (`src/engine/world/`, `src/world/regions/`)
- **`RegionDefinition.js` & `RegionRegistry.js`**: Frozen schemas for **`arcane_sanctum`** (Ch. I), **`whispering_forest`** (Ch. II), **`emberfall_highlands`** (Ch. III), and **`astral_ruins`** (Ch. IV–V), plus custom time-of-day/atmosphere presets (`SYLVAN_MIST`, `EMBERFALL_DUSK`, `ASTRAL_COSMOS` added to `LightingManager.js`).
- **`WorldStateManager.js` & `WorldMapManager.js`**: Tracks active region, region unlock/discovery sets, chapter progress, puzzle states, lore chronicles, NPC visited nodes/one-time choices, dialogue history log, and World Map graph edges/quest hints.
- **`RegionLoader.js` & `RegionTransitionManager.js` & `WorldManager.js`**: Enforces strict **single-region memory residency** (`getResidentRegionIds().length === 1`). Traveling out of `arcane_sanctum` hides Sanctum geometry and disables `sanctumColliderBundles` + `DestructionSystem` + Sanctum interactables cleanly; traveling between Regions 2–4 disposes all Three.js geometries/materials/instanced meshes, exploration triggers, puzzle instances, and Rapier rigid bodies/colliders (`disposeRegionContext()`) while guarding `PhysicsWorld.removeCollider`/`removeRigidBody` idempotently.
- **Region Builders (`src/world/regions/`)**:
  - **`ForestRegionBuilder.js`**: Sculpted forest terrain & heightfield collider, glowing brook crossing, `region_forest_shrine`, instanced elder trees/canopy/glow-flora, **Secret Whispering Cavern** (`loc_forest_cavern`, `Moonpetal Spore Cluster`), `ElementalConduitPuzzle`, `npc_kaelith_wanderer`, `Sylvan Amber Relic`, and `enc_forest_stalkers`.
  - **`EmberfallRegionBuilder.js`**: Basalt mountain ridge & volcanic heightfield, molten lava fissure, traversable **Fractured Basalt Bridge Piers**, telegraphed dodgeable **Magma Vent Hazards**, `region_ember_forge`, `npc_torin_guardian`, `Ember Core Gem`, and `enc_ember_summit` (`Elemental Caster` + `Ancient Guardian`).
  - **`AstralRuinsRegionBuilder.js`**: Starlit limestone temple plinth, 6 floating orbital `region_astral_monolith` props, ruined columns, `AstralMirrorPuzzle`, **Forgotten Archive Chamber** (`loc_forgotten_chamber`), `Convergence Codex`, `npc_seraphina_archivist`, and `enc_astral_observatory`.

### B. Original Story, Lore, NPCs & Branching Dialogue (`src/engine/npc/`)
- **Five-Chapter Arc (`STORY_CHAPTERS`)**: *Ch. I — The Awakening* -> *Ch. II — The Whispering Forest* -> *Ch. III — The Emberfall Oath* -> *Ch. IV — The Forgotten Astral Civilization* -> *Ch. V — The Broken Convergence*, paired with 8 lore chronicles (`LORE_FRAGMENTS`).
- **Four Functional NPCs (`NPCDefinition.js`, `NPCRegistry.js`, `NPCBase.js`, `NPCController.js`)**:
  - **Elira, Sanctum Keeper** (`npc_elira_keeper`, `arcane_sanctum`)
  - **Kaelith, Forest Wanderer** (`npc_kaelith_wanderer`, `whispering_forest`)
  - **Torin, Emberfall Guardian** (`npc_torin_guardian`, `emberfall_highlands`)
  - **Seraphina, Astral Archivist** (`npc_seraphina_archivist`, `astral_ruins`)
- **`DialogueManager.js` & `DialogueUI.js`**: Evaluates flag/item/quest/region prerequisites, filters one-time (`once: true`) options once selected, prevents rapid double-triggering (`250ms` debounce), records choices into `dialogueHistory`, applies effects safely, and unpauses cleanly on `Esc`/close.

### C. Environmental Puzzles (`src/engine/puzzles/`)
1. **`RuneAlignmentPuzzle.js`** (`puzzle_sanctum_alignment`): Three `90°`-rotatable rune pillars (`Dawn / Tide / Ember / Astral`) on the Sanctum South-East terrace (`[3.5, y, 17.2]`) with color-clue pedestal (`[1, 2, 3]`) and reset plinth.
2. **`ElementalConduitPuzzle.js`** (`puzzle_forest_conduits`): Three Rapier-backed elemental altars (`fire`, `ice`, `lightning`) wired into `DamageSystem`; wrong elements are harmlessly rejected with feedback while matching magic charges beams to unseal the **Sylvan Amber Relic**.
3. **`AstralMirrorPuzzle.js`** (`puzzle_astral_mirrors`): Three rotatable 3D starlight prism mirrors tracing consecutive beam segments from Emitter to Vault Lens to unseal the **Convergence Codex**.

### D. Quests, UI, Audio, Save v5 & Engine Integration
- **Items & Quests (`ItemRegistry.js`, `QuestDefinition.js`)**: Added `sylvan_amber_relic`, `ember_core_gem`, `convergence_codex`, `astral_resonance_key` and quests `story_whispering_roots`, `side_forest_botany`, `story_emberfall_oath`, `story_forgotten_civilization`, and `story_broken_convergence`.
- **UI (`WorldMapUI.js`, `QuestJournalUI.js`, `BenchmarkHUD.js`, `index.html`)**: Interactive Realm Atlas Map (`U` / `N`) showing connected unlocked vs locked regions and unlock criteria; multi-tab Warden Journal (`O` / `L`) for Quests, Lore Chronicles, and Dialogue Log; top-center Region/Chapter pill (`#gp-world-pill`); regional enemy panel visibility toggling.
- **Input & Audio (`InputManager.js`, `MagicAudioManager.js`)**: Added pause-exempt `mapToggle` (`U`/`N`), `journalToggle` (`O`/`L`), and dialogue choice hotkeys (`1–4`); synthesized region-transition, puzzle step/solved, and dialogue cues.
- **Save `v5` (`SaveSchema.js`, `SaveMigration.js`, `GameplayScene.js`)**: Bumped `CURRENT_SAVE_VERSION = 5`, validating and migrating `v1`, `v2`, `v3`, and `v4` saves into `v5` cleanly, plus async outer-region reload streaming (`loader.activeRegionId` check + pending sync deduplication).

---

## 3. Blender 5.3.1 Asset & Compression Inventory (`tools/blender/create_m8_world_assets.py`)
All assets authored procedurally with `512×512` PBR maps, `EXT_meshopt_compression`, and `KHR_texture_basisu` KTX2 (`CC0-1.0`):

| Asset ID | Category | Source GLB | Compressed GLB | Rig / Clips | LOD Triangles (`LOD0 / LOD1 / LOD2`) |
|---|---|---|---|---|---|
| `npc_world_wanderer` | `standard` | `643.0 KB` | `384.4 KB` | `10` joints / `4` clips | `964 / 520 / 268` |
| `region_forest_shrine` | `environment` | `520.8 KB` | `333.1 KB` | Static prop | `676 / 364 / 182` |
| `region_ember_forge` | `environment` | `480.2 KB` | `318.6 KB` | Static prop | `576 / 310 / 154` |
| `region_astral_monolith` | `environment` | `530.2 KB` | `334.7 KB` | Static prop | `712 / 384 / 192` |

---

## 4. Verification & Test Results

1. **Asset Validation (`npm run assets:validate`)**: **PASS** — `17` manifest assets (`5 hero`, `7 standard`, `5 environment`), `0` errors, `0` warnings.
2. **Vitest Unit Suite (`npm test`)**: **18 / 18 files PASSED (55 / 55 tests PASSED)** — includes all M1–M7 tests plus `tests/unit/M8WorldStoryAndPuzzles.test.js` (`5` comprehensive tests covering M8 GLBs/manifest, region streaming & Rapier body cleanup, 4 NPCs & Dialogue branches, 3 Puzzles + reset + DamageSystem conduit hits, `v1..v4 -> v5` save migration, backup recovery, and 5-profile invariance).
3. **Production Build (`npm run build`)**: **PASS** — Vite 7.3.8 transformed `172` modules cleanly (`dist/`).
4. **Full Chrome Playwright E2E Suite (`8 / 8 PASSED`, `0` console errors, `0` page errors):**
   - `benchmark-chrome.spec.js` (M2 Sanctum) — **PASS** (`52.1s`)
   - `hero-character.spec.js` (M3 Showcase, 25 clips) — **PASS** (`34.6s`)
   - `gameplay-combat.spec.js` (M4 Physics & Combat) — **PASS** (`55.0s`)
   - `m5-progression.spec.js` #1 (M5 Quest & Reload Persistence) — **PASS** (`59.3s`)
   - `m5-progression.spec.js` #2 (720p UI, Corrupt Save Recovery, Profiles & WebGPU) — **PASS** (`26.8s`)
   - `m6-magic-system.spec.js` (M6 Spells, VFX, Sentinel Reactions & Reload) — **PASS** (`49.2s`)
   - `m7-enemies-and-boss.spec.js` (M7 Archetypes, Squad, 3-Phase Boss, Crown & Profiles) — **PASS** (`49.7s`)
   - `m8-world-story-puzzles.spec.js` (M8 4-Region Journey, 4 NPCs, 3 Puzzles, World Map, Quest Journal, Save v5 Reload, `1280×720` Zero-Overlap Check, `VERY_LOW..ULTRA` Benchmarks, WebGPU) — **PASS** (`35.1s`)

---

## 5. Chrome Performance Measurements (`1920×1080`, RTX 3050 Laptop 6GB, WebGL 2 VSync 60 Hz)

Measured directly in `tests/e2e/m8-world-story-puzzles.spec.js` across a full reload and cross-region return into Arcane Sanctum:

| Profile | FPS | 1% Low FPS | Avg Frame Time | Scene Draws | Scene Triangles | Physics Step | AI Update CPU | Last Region Load | Est. GPU Mem | JS Heap |
|---|---|---|---|---|---|---|---|---|---|---|
| `VERY_LOW` | **`60.0`** | `58.1` | `16.67 ms` | `249` | `117,486` | `0.564 ms` | `0 ms` | `1.9 ms` | `192.16 MB` | `115.77 MB` |
| `LOW` | **`60.0`** | `58.5` | `16.67 ms` | `261` | `149,074` | `0.617 ms` | `0 ms` | `1.9 ms` | `196.43 MB` | `119.33 MB` |
| `MEDIUM` | **`60.0`** | `57.8` | `16.67 ms` | `287` | `233,734` | `0.519 ms` | `0 ms` | `1.9 ms` | `207.73 MB` | `124.16 MB` |
| `HIGH` | **`60.0`** | `58.5` | `16.67 ms` | `309` | `336,448` | `0.741 ms` | `0.1 ms` | `1.9 ms` | `215.02 MB` | `115.54 MB` |
| `ULTRA` | **`60.0`** | `57.8` | `16.67 ms` | `338` | `419,661` | `0.659 ms` | `0 ms` | `1.9 ms` | `215.02 MB` | `91.18 MB` |

- **Native WebGPU Verification (`?renderer=webgpu&mode=gameplay`):** Booted into Chapter V Astral Ruins with `activeBackend: "webgpu"`, `fallbackUsed: false`, `fallbackReason: null`, and zero console/page errors.
- **Comparison vs M7 (`HIGH`, `1920×1080`):** M8 sustains **60.0 FPS VSync lock** (`58.5` 1% low vs `58.8` in M7, `215.02 MB` est. GPU memory vs `204.82 MB` in M7) while adding multi-region streaming, World Map, Quest Journal, 4 NPCs, and Sanctum Rune Alignment puzzle geometry (`309` scene draws in Sanctum overlooking the expanded terrace; `60–68` scene draws in streamed outer regions).

---

## 6. Captured Gameplay Screenshots (`docs/screenshots/m8/`)
- [`docs/screenshots/m8/m8-sanctum-elira-puzzle.png`](screenshots/m8/m8-sanctum-elira-puzzle.png) — Harmonized Sanctum Rune Alignment Pillars, Keeper Elira, Sanctuary shrines, and Forest Waygate.
- [`docs/screenshots/m8/m8-world-map.png`](screenshots/m8/m8-world-map.png) — Realm Atlas World Map UI showing unlocked Whispering Forest vs sealed Emberfall/Astral regions.
- [`docs/screenshots/m8/m8-whispering-forest.png`](screenshots/m8/m8-whispering-forest.png) — Whispering Forest glowing conduits, energy link beams, Sylvan Amber Relic, and `region_forest_shrine`.
- [`docs/screenshots/m8/m8-emberfall-highlands.png`](screenshots/m8/m8-emberfall-highlands.png) — Emberfall Highlands basalt cliffs, molten magma chasm, fractured stone bridge piers, Summit Forge, and Torin.
- [`docs/screenshots/m8/m8-astral-ruins.png`](screenshots/m8/m8-astral-ruins.png) — Astral Ruins courtyard conversation with Archivist Seraphina upon entering Chapter V.
- [`docs/screenshots/m8/m8-quest-journal.png`](screenshots/m8/m8-quest-journal.png) — Warden Journal & Chronicles UI displaying unlocked Chapter I–V lore entries.
- [`docs/screenshots/m8/m8-1280x720-hud.png`](screenshots/m8/m8-1280x720-hud.png) — Responsive `1280×720` layout on `ULTRA` with zero bounding-box HUD overlap.
- [`docs/screenshots/m8/m8-webgpu.png`](screenshots/m8/m8-webgpu.png) — Native WebGPU runtime verification after reload persistence in Astral Ruins.

---

## 7. Known Limitations
- **Synthesized Ambient & Cue Audio Only:** Regional transition/puzzle/dialogue cues use procedural Web Audio synthesis (`MagicAudioManager`); recorded multi-layer environmental ambient tracks and voice-over audio assets remain deferred.
- **Compositor Focus Sensitivity Under Automated Headed Chromium:** During multi-minute Windows desktop runs, occluded or backgrounded `headless: false` Chrome tabs can be DWM-throttled to `2 Hz` unless brought to front (`page.bringToFront()`).
- **Physical GPU Scope:** Physically verified on **NVIDIA RTX 3050 Laptop 6GB** only; **RTX 2050 4GB** and **RTX 3050 4GB** remain untested on physical hardware.

---

## 8. Companion Documentation
- [WORLD_ARCHITECTURE.md](WORLD_ARCHITECTURE.md)
- [WORLD_MAP_AND_REGIONS.md](WORLD_MAP_AND_REGIONS.md)
- [STORY_AND_LORE.md](STORY_AND_LORE.md)
- [NPC_AND_DIALOGUE_SYSTEM.md](NPC_AND_DIALOGUE_SYSTEM.md)
- [QUEST_AND_PROGRESSION.md](QUEST_AND_PROGRESSION.md)
- [ENVIRONMENTAL_PUZZLES.md](ENVIRONMENTAL_PUZZLES.md)
- [WORLD_ASSET_PIPELINE.md](WORLD_ASSET_PIPELINE.md)
- [ASSET_LICENSES.md](ASSET_LICENSES.md)
