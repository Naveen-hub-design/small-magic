# NPC & Branching Dialogue System (`src/engine/npc/`)

## Architecture
NPCs extend `InteractableBase` through `NPCController`, reusing M5's Rapier raycast obstruction prevention (`hasLineOfSight`), facing-cone checks, range filtering, cooldown debouncing, and interaction prompts.

- **`NPCDefinition.js` & `NPCRegistry.js`**: Registers the four functional regional NPCs anchored to terrain heights via `npc_world_wanderer`.
- **`NPCBase.js`**: Clones the rigged 10-bone Blender GLB (`SkeletonUtils.clone`), assigns role cloak/trim/crystal tints, animates `Idle`, `Talk`, `Wave`, and `Bow`, and drives floating overhead quest-crystal indicators.
- **`DialogueManager.js`**: Evaluates conditional branch predicates (`flag`, `anyFlags`, `notAllFlags`, `regionUnlocked`, `hasItem`, `questActive`, `questCompleted`, `minChapter`), hides already-chosen `once: true` options, prevents duplicate triggers from rapid key repeats (`250ms` debounce), executes world/quest/item/lore/chapter effects, logs choices into `dialogueHistory`, and resets hero pause state cleanly on close.
- **`DialogueUI.js`**: Responsive overlay panel (`#gp-dialogue-panel`) navigable via pointer clicks, keyboard keys `1–4`, or `Esc`.

---

## Original Cast of Four Functional NPCs

| NPC ID | Character | Region | Cloak Palette | Role & Progression Function |
|---|---|---|---|---|
| `npc_elira_keeper` | **Elira, Sanctum Keeper** | `arcane_sanctum` | Sapphire & Gold (`#3b6cb7`) | Explains Sanctum history (`lore_sanctum_origin`), hints at the Rune Alignment sequence, and unlocks `whispering_forest` (starting Chapter II). |
| `npc_kaelith_wanderer` | **Kaelith, Forest Wanderer** | `whispering_forest` | Emerald & Leaf (`#2c6e49`) | Explains Elemental Conduits, reveals the hidden cavern quest `side_forest_botany`, checks `sylvan_amber_relic`, and unlocks `emberfall_highlands` (Chapter III). |
| `npc_torin_guardian` | **Torin, Emberfall Guardian** | `emberfall_highlands` | Crimson & Ember (`#8a3022`) | Warns of magma vents & broken piers, checks `ember_core_gem`, grants Forge lore, and unlocks `astral_ruins` (Chapter IV). |
| `npc_seraphina_archivist` | **Seraphina, Astral Archivist** | `astral_ruins` | Amethyst & Cyan (`#5a3e8f`) | Reveals the Great Rift truth, explains the Astral Mirror array, and awards `astral_resonance_key` launching **Chapter V** upon inspecting `convergence_codex`. |
