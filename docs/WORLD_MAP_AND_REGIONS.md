# World Map & Connected Fantasy Regions

All four playable regions share the hero controller, third-person camera, elemental magic system, melee combat, enemy AI, and save schema while offering distinct geography, traversal hazards, puzzles, landmarks, and visual themes.

## Connected Progression Graph
1. **Region 1 — Arcane Sanctum (`arcane_sanctum`)** *(Chapter I — Unlocked by default)*
   - **Theme & Preset:** Golden afternoon sunlit covenant valley (`GOLDEN_HOUR`, `CLEAR_MEADOW`).
   - **Preserved M1–M7 Content:** Sanctuary Dais, Cottage, Arcane Pond, Stone Bridge, Construct Sentinel, Waystone Door, Elemental Shrines, Encounters (`enc_meadow_stalkers`, `enc_ruins_mix`), and Boss Arena (`enc_astral_boss`).
   - **M8 Expansions:** **Keeper Elira** (`npc_elira_keeper`), **Sanctum Rune Alignment Puzzle** (`puzzle_sanctum_alignment` at `[3.5, y, 17.2]`), **Warden Covenant Stele** lore tablet, and **Forest Waygate** (`[-18.2, y, 5.6]`).

2. **Region 2 — Whispering Forest (`whispering_forest`)** *(Chapter II — Unlocked by harmonizing Sanctum Runes or defeating the Astral Warden + speaking with Elira)*
   - **Theme & Preset:** Bioluminescent canopy mist (`SYLVAN_MIST`, `MISTY_BREEZE`).
   - **Level Design & Landmarks:** Glowing emerald stream crossed by a mossy stepping bridge (`x = -5.2`), instanced elder trees & glow-flora (`ForestElderTrunks`, `ForestElderCanopy`, `ForestGlowFlora`), Blender asset `region_forest_shrine`, **Secret Whispering Cavern** (`[-20.5, y, -6.5]`, `Moonpetal Spore Cluster` hidden stash), **Elemental Conduit Puzzle** (`puzzle_forest_conduits`), **Forest Wanderer Kaelith** (`npc_kaelith_wanderer`), **Sylvan Amber Relic**, and encounter `enc_forest_stalkers`.

3. **Region 3 — Emberfall Highlands (`emberfall_highlands`)** *(Chapter III — Unlocked by harmonizing Forest Elemental Conduits, collecting Sylvan Amber Relic, and speaking with Kaelith)*
   - **Theme & Preset:** Volcanic cinder dusk & rainstorm (`EMBERFALL_DUSK`, `ARCANE_STORM`).
   - **Level Design & Landmarks:** Basalt mountain plateau split by an active molten magma fissure (`z ≈ -1.5`), crossed via **Fractured Basalt Bridge Piers** (`x = 0, z ∈ [-4.1, -1.5, 1.2]`), **Telegraphed Magma Vent Hazards** (evadable with dodge i-frames), Blender asset `region_ember_forge`, **Guardian Torin** (`npc_torin_guardian`), **Ember Core Gem**, Highland cache, and mixed encounter `enc_ember_summit` (`Elemental Caster` + `Ancient Guardian`).

4. **Region 4 — Astral Ruins (`astral_ruins`)** *(Chapter IV–V — Unlocked by recovering Ember Core Gem and speaking with Torin)*
   - **Theme & Preset:** Celestial voidlight courtyard (`ASTRAL_COSMOS`, `TWILIGHT_BLOOM`).
   - **Level Design & Landmarks:** Terraced starlit temple plinths ringed by 6 orbiting Blender monoliths (`region_astral_monolith`), ruined colonnade, **Astral Light Reflection Puzzle** (`puzzle_astral_mirrors`), **Forgotten Archive Chamber** (`[13.5, y, -13.5]`), **Archivist Seraphina** (`npc_seraphina_archivist`), **Convergence Codex**, **Astral Resonance Key**, and encounter `enc_astral_observatory`.

---

## World Map UI (`WorldMapUI.js`)
- Toggled via **U** / **N**, HUD pill button **Map (U)**, or the Pause Menu.
- Renders SVG path connectivity lines (`passable` vs `sealed`), clickable region nodes (`CURRENT`, `OPEN`, `NEW PATH`, `SEALED`), unlock prerequisite descriptions, regional quest counts, and one-click fast travel to any unlocked region.
