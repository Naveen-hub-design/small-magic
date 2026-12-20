# ELEMENTAL RESISTANCE & DAMAGE SYSTEM

## 1. Unified Formula (`EnemyResistanceSystem.js`)
Every incoming hit (Physical melee, Fire, Ice, Lightning, or Arcane spell, including Burn DoT ticks) routes through a **single canonical resolution pass** in `EnemyDamageReceiver` -> `EnemyHealth.applyElementalDamage`:

```js
clampedMultiplier = clamp(resistanceProfile[element] ?? 1.0, 0.25, 2.00)
rawModified       = round(rawDamage * clampedMultiplier)
postGuardDamage   = isDefending && !bypassGuard
                      ? max(1, round(rawModified * (1.0 - defendMitigation)))
                      : rawModified
finalDamage       = rawDamage > 0 ? max(1, postGuardDamage) : 0
```

### Design Invariants
- **Single-Pass Calculation:** `MagicDamageResolver` passes unmodified base+upgrade+charge damage + `element` down to `DamageSystem`; elemental resistances are evaluated **only inside `EnemyHealth`**, eliminating accidental double multiplication.
- **Bounded Limits (`[0.25, 2.0]`):** Even misconfigured future archetype definitions cannot cause zero-damage invincibility bugs, negative healing exploits, or `NaN` health corruption.
- **Stagger Scaling:** Weaknesses (`multiplier >= 1.20`) deal `+20%` extra stagger pressure (`1.2x`), whereas an active `Defend` guard (`Ancient Guardian`) cuts incoming stagger by `65%` (`0.35x`).

## 2. Archetype & Boss Resistance Matrix
| Entity | Fire | Ice | Lightning | Arcane | Physical |
|---|---|---|---|---|---|
| **Construct Sentinel** | `1.00x` | `1.00x` | `1.00x` | `1.00x` | `1.00x` |
| **Arcane Stalker** | `1.00x` | `1.05x` | **`1.45x` (Weak)** | `0.60x` (Resist) | `1.00x` |
| **Elemental Caster** | `0.55x` (Resist) | `0.60x` (Resist) | `1.10x` | **`1.30x` (Weak)** | **`1.40x` (Weak)** |
| **Ancient Guardian** | **`1.45x` (Weak)** | `0.70x` (Resist) | **`1.35x` (Weak)** | `1.00x` | `0.55x` (Resist) |
| **Ancient Astral Warden (Boss)** | **`1.30x` (Weak)** | `1.10x` | `1.00x` | `0.70x` (Resist) | `0.95x` |

## 3. Player UI Feedback & Elemental Reactions
- **HUD Classification Badge (`#gp-resist-pill`):**
  - `multiplier >= 1.20` -> Displays golden **`WEAKNESS (+X%) · ELEMENT`** banner.
  - `multiplier <= 0.78` -> Displays muted azure **`RESIST (-Y%) · ELEMENT`** banner.
  - `defending === true` -> Displays **`GUARDED`** indicator.
- **Enemy Material & Status Effects:** Existing M6 `StatusEffectManager` ties seamlessly to all M7 entities and the Boss (`CHILL_SLOW` reduces `animSpeedScale` & movement velocity; `BURN` ticks Fire damage using the enemy's Fire multiplier; `SHOCK_STUN` triggers `Stagger`; `ARCANE_MARK` amplifies incoming magic pressure).
