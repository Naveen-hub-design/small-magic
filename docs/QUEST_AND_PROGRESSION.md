# Quest, Journal, Items & Save v5 Migration (`QuestJournalUI` & `SaveSchema v5`)

## Extended Quest Progression (`QuestDefinition.js` & `QuestJournalUI.js`)
Milestone 8 extends `QuestManager` (`v5` persistent state) without disturbing M5 (`sanctum_awakening`), M6 (`magic_warden_trial`), or M7 (`sanctum_gauntlet`).

| Quest ID | Category | Key Objectives | Rewards |
|---|---|---|---|
| `story_whispering_roots` | Main Story (Ch. II) | Enter Whispering Forest, speak with Kaelith, solve `puzzle_forest_conduits`, collect `sylvan_amber_relic`. | `sunpetal_potion x1`, `Sylvan Steward` |
| `side_forest_botany` | Regional Side Quest | Discover Secret Whispering Cavern, collect `item_forest_moonpetal_spore`, *(Optional)* clear `enc_forest_stalkers`. | `ironwood_charm x1`, `Grove Explorer` |
| `story_emberfall_oath` | Main Story (Ch. III) | Arrive in Emberfall Highlands, speak with Torin, reach Summit Caldera Forge, collect `ember_core_gem`. | `warden_elixir x1`, `Forgeborne Warden` |
| `story_forgotten_civilization` | Main Story (Ch. IV) | Ascend to Astral Ruins, speak with Seraphina, align `puzzle_astral_mirrors`, collect `convergence_codex`. | `astral_shard x2`, `Astral Truthseeker` |
| `story_broken_convergence` | Main Story (Ch. V) | Explore Forgotten Archive Chamber, clear `enc_astral_observatory`. | `warden_elixir x1`, `Herald of the Convergence` |

### Warden Journal UI (`QuestJournalUI.js`, hotkey `O` / `L`)
- Three tabs: **Quests** (tracked & completed breakdown + one-click Track Quest switcher), **Lore Chronicles** (8 unlockable story fragments), and **Dialogue Log** (recent NPC statements and Kaelen's selected replies).

---

## New Original Fantasy Items (`ItemRegistry.js`)
- **`sylvan_amber_relic`** (Relic, non-stackable) — Recovered from the unsealed Sylvan Conduit altar.
- **`ember_core_gem`** (Key Item, non-stackable) — Tempered core stone recovered atop Emberfall Summit Forge.
- **`convergence_codex`** (Relic, non-stackable) — Illuminated treatise inside the Astral Ruins Forgotten Chamber.
- **`astral_resonance_key`** (Key Item, non-stackable) — Awarded by Seraphina in Chapter V.

---

## Save Schema `v5` & Migration (`SaveSchema.js`, `SaveMigration.js`)
`CURRENT_SAVE_VERSION` upgraded cleanly from `4` to `5`.
- Adds `world`: `currentRegionId`, `discoveredRegions`, `unlockedRegions`, `storyChapter`, `worldFlags`, `puzzleStates`, `loreFragments`, `npcDialogueState`, `dialogueHistory`, `regionExitPositions`.
- Legacy saves (`v1`, `v2`, `v3`, and `v4`) migrate deterministically to `v5` while keeping all prior M5–M7 progression intact (`sanctum_awakening`, `magic_warden_trial`, inventory, spells, upgrades, encounters, boss crown).
- `GameplayScene.loadProgress()` checks `targetRegion !== worldManager.loader.activeRegionId` and deduplicates async outer-region reload streaming cleanly (`loadProgressAsync()`).
