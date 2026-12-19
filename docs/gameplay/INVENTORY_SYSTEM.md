# Inventory System (Milestone 5)

**Modules:**
- [InventoryManager.js](file:///d:/New%20magic%20game/src/engine/inventory/InventoryManager.js)
- [ItemDefinition.js](file:///d:/New%20magic%20game/src/engine/inventory/ItemDefinition.js)
- [ItemRegistry.js](file:///d:/New%20magic%20game/src/engine/inventory/ItemRegistry.js)
- [InventoryUI.js](file:///d:/New%20magic%20game/src/engine/inventory/InventoryUI.js)

---

## 1. Item Registry & Fantasy Catalog

All items validate against `ItemRegistry` using frozen schemas created by `createItemDefinition`:

| Item ID | Name | Category | Max Stack | Usable | Effect / Role |
|---|---|---|---:|---|---|
| `astral_shard` | Astral Crystal Shard | `material` | 10 | No | Quest / Sanctum collectible |
| `sunpetal_potion` | Sunpetal Draught | `consumable` | 5 | Yes | Restores `+45` HP |
| `warden_elixir` | Warden Starlight Elixir | `consumable` | 3 | Yes | Restores `+100` HP |
| `sanctum_sigil_key` | Waystone Sigil Key | `key` | 3 | No | Alternate unsealing key for Waystone gates |
| `runic_core_fragment` | Construct Runic Core | `relic` | 5 | No | Guardian defeat / quest relic |
| `ironwood_charm` | Ironwood Vitality Charm | `consumable` | 2 | Yes | Restores `+30` HP |

---

## 2. Capacity, Stacking & Validation Guarantees

- Default slot capacity: `12` distinct slots.
- `addItem(id, qty)`: rejects unregistered IDs and non-positive / non-integer quantities, merges onto partial existing stacks up to `maxStack`, and returns explicit `overflow` counts if capacity is reached.
- `removeItem(id, qty)`: validates available stock before mutating slots and purges empty slots (`qty === 0`).
- `useItem(id, context)`: executes healing against `HealthComponent.heal(...)` only while damaged (`already_full_health` returns cleanly without wasting charges).
- `importState()`: re-validates every restored save slot through `ItemRegistry` and `addItem()`.
- `InventoryUI`: opens/closes cleanly via `I` / `B` / Pause menu / `Esc`, uses a single delegated click handler on the grid container, and releases all DOM listeners on `dispose()`.
