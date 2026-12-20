# Environmental Puzzles (`src/engine/puzzles/`)

Three interactive 3D puzzle mechanics span the M8 regions. Every puzzle features visual progression clues, Rapier physics collision, state persistence (`world.puzzles`), QuestManager integration (`type: 'puzzle'`), audio cues, and dedicated Reset pedestals while unsolved.

## 1. Sanctum Rune Alignment (`RuneAlignmentPuzzle.js`)
- **Location:** Arcane Sanctum — South-East Terrace (`[3.5, y, 17.2]`).
- **Gameplay Mechanic:** Three stone pillars rotate smoothly in `90°` increments cycling across four emissive runes: **Dawn** (`0`, gold), **Tide** (`1`, cyan), **Ember** (`2`, flame-orange), and **Astral** (`3`, violet).
- **Readability Clue & Recovery:** The central **Reset Pedestal** displays three miniature colored clue crystals indicating target sequence `[1, 2, 3]` (**Tide → Ember → Astral**). Players can reset unaligned pillars back to `[0, 0, 0]` anytime via the Reset Pedestal.
- **Reward:** Harmonizing sets `sanctum_seal_harmonized = true`, unsealing Elira's dialogue path to the **Whispering Forest**.

## 2. Sylvan Elemental Conduits (`ElementalConduitPuzzle.js`)
- **Location:** Whispering Forest (`[8.0, y, -14.0]`).
- **Gameplay Mechanic:** Three elemental altars (**Pyre Conduit / Fire**, **Rime Conduit / Ice**, **Tempest Conduit / Lightning**) register Rapier `INTERACTABLE_BODY` hit receivers into `DamageSystem`. Casting Kaelen's matching M6 spell (`ember_orb`, `frost_lance`, `storm_bolt` / projectile or Lightning Ray) energizes each altar and projects a matching mana beam to the central Balance Stone.
- **Misorder / Wrong Element Handling:** Striking a conduit with the wrong element is rejected harmlessly with an explanatory HUD banner telling the player which element is needed; the central **Conduit Balance Stone** lets players reset unfinished networks cleanly.
- **Reward:** Unlocks the nearby **Sylvan Amber Relic** pedestal and completes objective `wobj_solve_conduits`.

## 3. Astral Light Reflection Mirrors (`AstralMirrorPuzzle.js`)
- **Location:** Astral Ruins — Northern Temple Court (`[0, y, -14.5]`).
- **Gameplay Mechanic:** A **Starlight Emitter** projects a live 3D beam segment toward Mirror 1 → Mirror 2 → Mirror 3 → **Vault Lens Receptor**. Each mirror prism rotates in `90°` directional steps when interacted (`E`). `getLitStageCount()` dynamically lights only consecutive aligned beam segments so players immediately see where the light path breaks.
- **Recovery & Reward:** Includes a Prism Calibration Pedestal (Reset). Aligning target `[1, 2, 0]` completes the starlight circuit, illuminates the Vault Lens, and unseals the **Convergence Codex** inside the **Forgotten Archive Chamber**.
