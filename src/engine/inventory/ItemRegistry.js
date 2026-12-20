import { ITEM_CATEGORIES, createItemDefinition } from './ItemDefinition.js';

export const DEFAULT_FANTASY_ITEMS = [
  createItemDefinition({
    id: 'astral_shard',
    name: 'Astral Crystal Shard',
    description: 'Crystallized Sanctuary mana pulsing along ancient stone conduits.',
    category: ITEM_CATEGORIES.MATERIAL,
    stackable: true,
    maxStack: 10,
    usable: false,
    badgeColor: '#52efff'
  }),
  createItemDefinition({
    id: 'sunpetal_potion',
    name: 'Sunpetal Draught',
    description: 'Brewed meadow herbs that restore 45 HP cleanly in combat.',
    category: ITEM_CATEGORIES.CONSUMABLE,
    stackable: true,
    maxStack: 5,
    usable: true,
    badgeColor: '#56f2a2',
    effect: { type: 'heal', amount: 45 }
  }),
  createItemDefinition({
    id: 'warden_elixir',
    name: 'Warden Starlight Elixir',
    description: 'Refined Sanctum elixir that restores Kaelen to full health (100 HP).',
    category: ITEM_CATEGORIES.CONSUMABLE,
    stackable: true,
    maxStack: 3,
    usable: true,
    badgeColor: '#ffcf6e',
    effect: { type: 'heal', amount: 100 }
  }),
  createItemDefinition({
    id: 'sanctum_sigil_key',
    name: 'Waystone Sigil Key',
    description: 'Ancient bronze-and-crystal cipher capable of unsealing Sanctum gates.',
    category: ITEM_CATEGORIES.KEY,
    stackable: true,
    maxStack: 3,
    usable: false,
    badgeColor: '#ffd166'
  }),
  createItemDefinition({
    id: 'runic_core_fragment',
    name: 'Construct Runic Core',
    description: 'Fractured heart of a Sanctum guardian humming with residual energy.',
    category: ITEM_CATEGORIES.RELIC,
    stackable: true,
    maxStack: 5,
    usable: false,
    badgeColor: '#ff7052'
  }),
  createItemDefinition({
    id: 'astral_sovereign_crown',
    name: 'Astral Sovereign Crown',
    description: 'Starforged astral diadem claimed upon defeating The Ancient Astral Warden.',
    category: ITEM_CATEGORIES.RELIC,
    stackable: false,
    maxStack: 1,
    usable: false,
    badgeColor: '#76e8ff'
  }),
  createItemDefinition({
    id: 'ironwood_charm',
    name: 'Ironwood Vitality Charm',
    description: 'Carved oak ward that mends 30 HP on activation.',
    category: ITEM_CATEGORIES.CONSUMABLE,
    stackable: true,
    maxStack: 2,
    usable: true,
    badgeColor: '#8ad86b',
    effect: { type: 'heal', amount: 30 }
  }),
  createItemDefinition({
    id: 'sylvan_amber_relic',
    name: 'Sylvan Amber Relic',
    description: 'Fossilized heartwood resin glowing with revitalized forest ley-magic.',
    category: ITEM_CATEGORIES.RELIC,
    stackable: false,
    maxStack: 1,
    usable: false,
    badgeColor: '#ffd166'
  }),
  createItemDefinition({
    id: 'ember_core_gem',
    name: 'Ember Core Gem',
    description: 'Volcanic starstone tempered in the Emberfall Summit Forge.',
    category: ITEM_CATEGORIES.KEY,
    stackable: false,
    maxStack: 1,
    usable: false,
    badgeColor: '#ff7043'
  }),
  createItemDefinition({
    id: 'convergence_codex',
    name: 'Convergence Codex',
    description: 'Illuminated Astral treatise detailing the Great Rift and Sovereign Nexus.',
    category: ITEM_CATEGORIES.RELIC,
    stackable: false,
    maxStack: 1,
    usable: false,
    badgeColor: '#b58aff'
  }),
  createItemDefinition({
    id: 'astral_resonance_key',
    name: 'Astral Resonance Key',
    description: 'Master harmonic cipher attuning Kaelen to the Broken Convergence Horizon.',
    category: ITEM_CATEGORIES.KEY,
    stackable: false,
    maxStack: 1,
    usable: false,
    badgeColor: '#62f2ff'
  })
];

/**
 * Central item catalog validating IDs cleanly and preventing unknown entries.
 */
export class ItemRegistry {
  constructor(initialItems = DEFAULT_FANTASY_ITEMS) {
    /** @type {Map<string, ReturnType<typeof createItemDefinition>>} */
    this._defs = new Map();
    for (const item of initialItems) {
      this.register(item);
    }
  }

  register(spec) {
    const def = spec?.id && Object.isFrozen(spec) ? spec : createItemDefinition(spec);
    this._defs.set(def.id, def);
    return def;
  }

  has(itemId) {
    return typeof itemId === 'string' && this._defs.has(itemId);
  }

  get(itemId) {
    if (typeof itemId !== 'string') return null;
    return this._defs.get(itemId) ?? null;
  }

  getAll() {
    return Array.from(this._defs.values());
  }
}
