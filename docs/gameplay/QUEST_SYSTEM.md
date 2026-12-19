# Quest & Objective System (Milestone 5)

**Modules:**
- [QuestManager.js](file:///d:/New%20magic%20game/src/engine/quests/QuestManager.js)
- [QuestDefinition.js](file:///d:/New%20magic%20game/src/engine/quests/QuestDefinition.js)
- [ObjectiveTracker.js](file:///d:/New%20magic%20game/src/engine/quests/ObjectiveTracker.js)
- [QuestRewardSystem.js](file:///d:/New%20magic%20game/src/engine/quests/QuestRewardSystem.js)
- [QuestEvents.js](file:///d:/New%20magic%20game/src/engine/quests/QuestEvents.js)

---

## 1. Architecture Overview

`QuestManager` maintains active/completed quest instances driven by world events (`discover`, `interact`, `collect`, `defeat`). Each quest wraps an `ObjectiveTracker` tracking required and `optional: true` objectives independently so out-of-order exploration never soft-locks progression.

When all non-optional objectives reach `completed === true`:
1. Quest status transitions to `'completed'`.
2. `QuestRewardSystem.grantRewards()` distributes items into `InventoryManager` and applies health restoration once (enforced by `grantedQuests` deduplication).
3. `QuestEvents` emits `quest_completed` and pushes a HUD toast notification.

---

## 2. Introductory Quest: `sanctum_awakening` ("Awakening the Sealed Waystone")

| Objective ID | Type | Target | Required |
|---|---|---|---:|
| `obj_discover_shrine` | `discover` | `loc_first_shrine` | Yes |
| `obj_activate_checkpoint` | `interact` | `shrine_checkpoint_sanctum` | Yes |
| `obj_collect_crystal` | `collect` | `astral_shard` | Yes |
| `obj_activate_switch` | `interact` | `switch_bridge_rune` | Yes |
| `obj_open_passage` | `interact` | `door_eastern_waystone` | Yes |
| `obj_defeat_sentinel` | `defeat` | `construct_sentinel_01` | Yes |
| `obj_optional_chest` | `interact` | `chest_cottage_cache` | Optional |

**Completion Rewards:** `1x Warden Starlight Elixir`, `1x Construct Runic Core`, full health restore (`healRatio: 1.0`), and title **Sanctum Warden Initiate**.
