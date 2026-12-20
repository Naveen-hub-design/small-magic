/**
 * Focused quest schema definitions teaching Sanctum exploration, interaction, and combat.
 */
export const QUEST_DEFINITIONS = Object.freeze({
  sanctum_awakening: Object.freeze({
    id: 'sanctum_awakening',
    title: 'Awakening the Sealed Waystone',
    description:
      'Explore the Arcane Meadow Sanctum, attune to its shrines, gather an Astral Crystal Shard, unseal the Eastern Waystone Passage, and defeat the Sanctum Construct Sentinel.',
    autoActivate: true,
    objectives: Object.freeze([
      Object.freeze({
        id: 'obj_discover_shrine',
        title: 'Discover the First Sanctum Shrine',
        type: 'discover',
        targetId: 'loc_first_shrine',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_activate_checkpoint',
        title: 'Attune at the Checkpoint Shrine',
        type: 'interact',
        targetId: 'shrine_checkpoint_sanctum',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_collect_crystal',
        title: 'Collect an Astral Crystal Shard',
        type: 'collect',
        targetId: 'astral_shard',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_activate_switch',
        title: 'Energize the Bridge Rune Switch',
        type: 'interact',
        targetId: 'switch_bridge_rune',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_open_passage',
        title: 'Open the Sealed Waystone Passage',
        type: 'interact',
        targetId: 'door_eastern_waystone',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_defeat_sentinel',
        title: 'Defeat the Sanctum Construct Sentinel',
        type: 'defeat',
        targetId: 'construct_sentinel_01',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_optional_chest',
        title: 'Optional: Loot the Cottage Supply Chest',
        type: 'interact',
        targetId: 'chest_cottage_cache',
        targetCount: 1,
        optional: true
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([
        Object.freeze({ itemId: 'warden_elixir', quantity: 1 }),
        Object.freeze({ itemId: 'runic_core_fragment', quantity: 1 })
      ]),
      healRatio: 1.0,
      title: 'Sanctum Warden Initiate'
    })
  }),

  magic_warden_trial: Object.freeze({
    id: 'magic_warden_trial',
    title: 'Trial of the Elemental Conduits',
    description:
      'Discover the Magic Training Shrine, attune Fire, Ice, and Lightning tombs, cast Arcane Shield, unleash a Charged Spell, and fell the Sentinel with magic.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'mobj_discover_magic_shrine',
        title: 'Discover the Magic Training Shrine',
        type: 'discover',
        targetId: 'loc_magic_shrine',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_unlock_fire',
        title: 'Unlock Fire (Pyreball Surge) at Training Shrine',
        type: 'magic_unlock',
        targetId: 'fire_pyre',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_unlock_ice',
        title: 'Attune Glacial Tome (Ice Lance)',
        type: 'magic_unlock',
        targetId: 'ice_lance',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_unlock_lightning',
        title: 'Attune Tempest Conduit (Tempest Arc)',
        type: 'magic_unlock',
        targetId: 'lightning_arc',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_cast_shield',
        title: 'Summon Arcane Shield (Right Mouse / V)',
        type: 'magic_ability',
        targetId: 'arcane_shield',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_charged_spell',
        title: 'Hit Sentinel with a Charged Spell',
        type: 'magic_charged_hit',
        targetId: 'construct_sentinel_01',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'mobj_defeat_magic',
        title: 'Defeat the Sentinel using Magic',
        type: 'magic_defeat',
        targetId: 'construct_sentinel_01',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([
        Object.freeze({ itemId: 'astral_shard', quantity: 2 }),
        Object.freeze({ itemId: 'warden_elixir', quantity: 1 })
      ]),
      healRatio: 1.0,
      title: 'Archon of the Sanctum Elements'
    })
  }),

  sanctum_gauntlet: Object.freeze({
    id: 'sanctum_gauntlet',
    title: 'Trials of the Astral Sanctum',
    description:
      'Subdue the Western Meadow Stalkers, break the High Ruins Vanguard, and vanquish The Ancient Astral Warden at the Summit Arena.',
    autoActivate: true,
    objectives: Object.freeze([
      Object.freeze({
        id: 'obj_clear_meadow_pack',
        title: 'Subdue the Western Meadow Stalkers',
        type: 'encounter',
        targetId: 'enc_meadow_stalkers',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_clear_ruins_mix',
        title: 'Break the High Ruins Vanguard',
        type: 'encounter',
        targetId: 'enc_ruins_mix',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'obj_conquer_astral_boss',
        title: 'Vanquish The Ancient Astral Warden',
        type: 'boss',
        targetId: 'ancient_astral_warden',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([
        Object.freeze({ itemId: 'astral_shard', quantity: 2 }),
        Object.freeze({ itemId: 'warden_elixir', quantity: 1 })
      ]),
      healRatio: 0.5,
      title: 'Astral Conqueror'
    })
  })
});

export function cloneQuestDefinition(questId) {
  const def = QUEST_DEFINITIONS[questId];
  if (!def) return null;
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    objectives: def.objectives.map((o) => ({ ...o })),
    rewards: {
      items: def.rewards.items.map((i) => ({ ...i })),
      healRatio: def.rewards.healRatio,
      title: def.rewards.title
    }
  };
}
