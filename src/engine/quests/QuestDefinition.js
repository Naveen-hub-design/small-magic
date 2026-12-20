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
  }),

  story_whispering_roots: Object.freeze({
    id: 'story_whispering_roots',
    title: 'Ch. II — Roots of the Whispering Forest',
    description:
      'Enter the Whispering Forest, speak with Kaelith, energize all 3 Sylvan Elemental Conduits (Fire, Ice, Lightning), and recover the Sylvan Amber Relic.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'wobj_enter_forest',
        title: 'Enter the Whispering Forest',
        type: 'discover',
        targetId: 'region_whispering_forest',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'wobj_talk_kaelith',
        title: 'Speak with Kaelith, Forest Wanderer',
        type: 'talk',
        targetId: 'npc_kaelith_wanderer',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'wobj_solve_conduits',
        title: 'Harmonize the 3 Forest Elemental Conduits',
        type: 'puzzle',
        targetId: 'puzzle_forest_conduits',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'wobj_collect_amber',
        title: 'Collect the Sylvan Amber Relic',
        type: 'collect',
        targetId: 'sylvan_amber_relic',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([Object.freeze({ itemId: 'sunpetal_potion', quantity: 1 })]),
      healRatio: 0.5,
      title: 'Sylvan Steward'
    })
  }),

  side_forest_botany: Object.freeze({
    id: 'side_forest_botany',
    title: 'Echoes Beneath the Glow-Root',
    description:
      'Locate the hidden Whispering Cavern west of the glowing brook, claim the Moonpetal Spore Cluster, and drive off the Root-Shadow Prowlers.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'bobj_find_cavern',
        title: 'Discover the Secret Whispering Cavern',
        type: 'discover',
        targetId: 'loc_forest_cavern',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'bobj_collect_spores',
        title: 'Harvest the Moonpetal Spore Cluster',
        type: 'collect',
        targetId: 'item_forest_moonpetal_spore',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'bobj_clear_prowlers',
        title: 'Optional: Defeat the Root-Shadow Prowlers',
        type: 'encounter',
        targetId: 'enc_forest_stalkers',
        targetCount: 1,
        optional: true
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([Object.freeze({ itemId: 'ironwood_charm', quantity: 1 })]),
      healRatio: 0.4,
      title: 'Grove Explorer'
    })
  }),

  story_emberfall_oath: Object.freeze({
    id: 'story_emberfall_oath',
    title: 'Ch. III — The Emberfall Oath',
    description:
      'Cross into Emberfall Highlands, consult Guardian Torin, traverse the fractured magma piers to Summit Forge, and claim the Ember Core Gem.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'eobj_enter_emberfall',
        title: 'Arrive in Emberfall Highlands',
        type: 'discover',
        targetId: 'region_emberfall_highlands',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'eobj_talk_torin',
        title: 'Speak with Torin, Emberfall Guardian',
        type: 'talk',
        targetId: 'npc_torin_guardian',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'eobj_reach_forge',
        title: 'Reach Summit Caldera Forge',
        type: 'discover',
        targetId: 'loc_emberfall_forge',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'eobj_collect_ember_core',
        title: 'Recover the Ember Core Gem',
        type: 'collect',
        targetId: 'ember_core_gem',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([Object.freeze({ itemId: 'warden_elixir', quantity: 1 })]),
      healRatio: 0.6,
      title: 'Forgeborne Warden'
    })
  }),

  story_forgotten_civilization: Object.freeze({
    id: 'story_forgotten_civilization',
    title: 'Ch. IV — The Forgotten Astral Civilization',
    description:
      'Ascend to the Astral Ruins, speak with Archivist Seraphina, align the three Starlight Reflection Mirrors, and retrieve the Convergence Codex.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'aobj_enter_astral',
        title: 'Ascend to the Astral Ruins',
        type: 'discover',
        targetId: 'region_astral_ruins',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'aobj_talk_seraphina',
        title: 'Speak with Seraphina, Astral Archivist',
        type: 'talk',
        targetId: 'npc_seraphina_archivist',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'aobj_solve_mirrors',
        title: 'Align the Astral Light Reflection Prisms',
        type: 'puzzle',
        targetId: 'puzzle_astral_mirrors',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'aobj_collect_codex',
        title: 'Retrieve the Convergence Codex',
        type: 'collect',
        targetId: 'convergence_codex',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([Object.freeze({ itemId: 'astral_shard', quantity: 2 })]),
      healRatio: 1.0,
      title: 'Astral Truthseeker'
    })
  }),

  story_broken_convergence: Object.freeze({
    id: 'story_broken_convergence',
    title: 'Ch. V — The Broken Convergence',
    description:
      'Holding the Convergence Codex and Astral Resonance Key, explore the Forgotten Archive Chamber and cleanse the Observatory Sentinels.',
    autoActivate: false,
    objectives: Object.freeze([
      Object.freeze({
        id: 'cobj_forgotten_chamber',
        title: 'Explore the Forgotten Archive Chamber',
        type: 'discover',
        targetId: 'loc_forgotten_chamber',
        targetCount: 1,
        optional: false
      }),
      Object.freeze({
        id: 'cobj_clear_observatory',
        title: 'Subdue the Celestial Observatory Sentinels',
        type: 'encounter',
        targetId: 'enc_astral_observatory',
        targetCount: 1,
        optional: false
      })
    ]),
    rewards: Object.freeze({
      items: Object.freeze([Object.freeze({ itemId: 'warden_elixir', quantity: 1 })]),
      healRatio: 1.0,
      title: 'Herald of the Convergence'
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
