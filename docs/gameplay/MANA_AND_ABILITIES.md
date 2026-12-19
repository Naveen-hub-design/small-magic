# Mana, Defensive Abilities, Upgrades & Save v3 Persistence

## 1. Astral Mana Resource (`ManaComponent`)
- **Capacity**: `100 MP` (`maxMana`).
- **Post-Cast Regen Delay**: `0.75 s` after any mana consumption.
- **Regeneration Rate**: `8.5 MP/s` deterministic simulation-step accumulation.
- Fair Charge Handling: Base mana check occurs before cast start; charge mana cost (`chargeManaCost`) is consumed upon release (falling back cleanly to uncharged base cost if player spent partial mana or lacks extra charge reserve, and never burning mana if interrupted mid-charge).

## 2. Defensive & Movement Abilities

### Arcane Shield (`Aegis of the Sanctum`)
- **Trigger**: Right Mouse (`MouseRight`) or `V` (`LT` on Gamepad).
- **Cost & Cooldown**: `20 Mana`, `5.0 s` cooldown, `3.5 s` active barrier duration.
- **Mitigation**: Absorbs **`80%` of incoming damage** up to **`65 HP`** max shield absorb pool while suppressing incoming hit-stagger so Kaelen remains braced (`Shield_React` animation) instead of staggered.
- **Visual & Audio Feedback**: Spawns a rotating translucent Fresnel hex-lattice dome (`MagicShaderLibrary.createShieldDomeMaterial()`) + equatorial runic halo around Kaelen, flashes bright gold-white when blocking strikes, and plays harmonic Web Audio deflection chimes.

### Enhanced Dodge (`Astral Step`)
- **Trigger**: `Ctrl` / `R` (`dodge`).
- **Cost & Cooldown**: `8 Mana`, `1.8 s` cooldown, `0.48 s` dodge window, `9.8 m/s` dash impulse speed (vs standard `7.6 m/s`, `0.44 s`), leaving temporary invulnerability unchanged (no permanent i-frames).
- Falls back cleanly to standard dodge when `Astral Step` is on cooldown or mana is below `8 MP`.

## 3. Sanctum Spell Shrines & Progression (`magic_warden_trial`)
Kaelen begins with **Astral Surge (Arcane, Slot 4)** unlocked and unlocks the remaining three elements by discovering and attuning Sanctum Conduits (`SpellShrineInteractable`):
1. **Pyromancy Training Shrine** `(4.8, y, 7.6)` — Discovers `loc_magic_shrine` and unlocks **Fire (`fire_pyre`, Slot 1)**.
2. **Glacial Tome Pedestal** `(8.8, y, 7.6)` — Unlocks **Ice (`ice_lance`, Slot 2)**.
3. **Tempest Conduit Spire** `(2.4, y, 10.6)` — Unlocks **Lightning (`lightning_arc`, Slot 3)**.

Spell Upgrades (`SpellUpgradeManager`) consume `1 Astral Crystal Shard` (`astral_shard`) inside Pause -> Spellbook & Upgrades (`Rank 1 -> Rank 3`), scaling damage `+22%` and AoE `+14%` per rank without changing cooldowns or cast timing rules.

## 4. Save Schema `v3` & Backward Compatibility (`SaveSchema` + `SaveMigration`)
- Bumps `CURRENT_SAVE_VERSION` from `2` to `3`, persisting `magic: { unlockedSpells, selectedSpellId, upgrades, mana, shieldUnlocked }`.
- `migrateSaveData` preserves **100% compatibility** with both Milestone 4/5 **`v1`** saves and Milestone 5 **`v2`** saves by upgrading them non-destructively into canonical `v3` format with validated default `magic` progression.
- Corrupted/NaN save payloads remain strictly rejected (`validateSaveData`) with automatic verified backup recovery.
