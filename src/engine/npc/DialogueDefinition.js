/**
 * Original 5-Chapter Narrative, Lore Fragments, and Branching Dialogue Trees for all four M8 NPCs.
 * Supports conditional branches, quest/region state checks, one-time insights, and repeatable lore.
 */

export const LORE_FRAGMENTS = Object.freeze({
  lore_sanctum_origin: Object.freeze({
    id: 'lore_sanctum_origin',
    regionId: 'arcane_sanctum',
    chapter: 1,
    title: 'Chronicle I: The Sanctum of Seven Seals',
    summary:
      'Built atop a dormant astral ley-nexus, the Arcane Sanctum bound wild celestial currents into harmony long before the Cataclysm of Ash.'
  }),
  lore_warden_tragedy: Object.freeze({
    id: 'lore_warden_tragedy',
    regionId: 'arcane_sanctum',
    chapter: 1,
    title: 'Chronicle II: The Fallen Warden Oath',
    summary:
      'The Ancient Astral Warden never sought conquest; shattered convergence crystals warped its sentinel matrix into endless vigilance.'
  }),
  lore_sylvan_roots: Object.freeze({
    id: 'lore_sylvan_roots',
    regionId: 'whispering_forest',
    chapter: 2,
    title: 'Chronicle III: Roots of the Whispering Canopy',
    summary:
      'Three elemental conduits — Fire, Frost, and Storm — once regulated sap-flow through the elderheart groves until Astral Stalkers severed the circuit.'
  }),
  lore_hidden_grotto: Object.freeze({
    id: 'lore_hidden_grotto',
    regionId: 'whispering_forest',
    chapter: 2,
    title: 'Secret Note: Hollow beneath the Glow-Root',
    summary:
      'The forest path curls behind bioluminescent boulders where an untouched amber cache survived the first fracture.'
  }),
  lore_ember_forging: Object.freeze({
    id: 'lore_ember_forging',
    regionId: 'emberfall_highlands',
    chapter: 3,
    title: 'Chronicle IV: The Emberfall Pact',
    summary:
      'Highland artificers smelted starlit obsidian inside volcanic vents to temper keys capable of withstanding raw Astral vacuum.'
  }),
  lore_obsidian_bridge: Object.freeze({
    id: 'lore_obsidian_bridge',
    regionId: 'emberfall_highlands',
    chapter: 3,
    title: 'Chronicle V: Crossing the Cinder Gap',
    summary:
      'When the high arches cracked, only leaping Wardens or nimble dodges across cooled basalt piers could reach the Summit Forge.'
  }),
  lore_astral_fall: Object.freeze({
    id: 'lore_astral_fall',
    regionId: 'astral_ruins',
    chapter: 4,
    title: 'Chronicle VI: Why the Sky City Fell',
    summary:
      'Seeking eternal starlight, the High Archivists overdrew the Convergence Vault — turning sanctuaries into drifting monoliths and awakening corruption across the realm.'
  }),
  lore_broken_convergence: Object.freeze({
    id: 'lore_broken_convergence',
    regionId: 'astral_ruins',
    chapter: 5,
    title: 'Chronicle VII: The Broken Convergence & Next Horizon',
    summary:
      'With the Mirror Array restored and the Astral Resonance Key claimed, the central Conduit awaits Kaelen beyond the Shattered Horizon.'
  })
});

export const DIALOGUE_TREES = Object.freeze({
  npc_elira_keeper: Object.freeze({
    npcId: 'npc_elira_keeper',
    entryNodeId: 'root',
    nodes: Object.freeze({
      root: Object.freeze({
        id: 'root',
        speaker: 'Elira, Sanctum Keeper',
        text: 'Welcome back to the terrace, Kaelen. The Sanctum ley-lines tremble—Astral corruption has bled outward into the Whispering Forest and Emberfall beyond.',
        choices: Object.freeze([
          Object.freeze({
            id: 'c_sanctum_status',
            label: 'Why was the Sanctum built, and what happened to the Warden?',
            once: true,
            nextNodeId: 'lore_explain',
            effects: Object.freeze([
              { type: 'grantLore', loreId: 'lore_sanctum_origin' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_elira_keeper', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_unlock_forest_ready',
            label: 'I have harmonized the Sanctum seal. Open the path to Whispering Forest.',
            condition: Object.freeze({
              anyFlags: Object.freeze(['sanctum_seal_harmonized', 'warden_defeated'])
            }),
            nextNodeId: 'forest_granted',
            effects: Object.freeze([
              { type: 'unlockRegion', regionId: 'whispering_forest' },
              { type: 'advanceChapter', chapter: 2 },
              { type: 'activateQuest', questId: 'story_whispering_roots' },
              { type: 'grantLore', loreId: 'lore_warden_tragedy' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_elira_keeper', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_need_seal_hint',
            label: 'How do I earn passage into the Whispering Forest?',
            condition: Object.freeze({
              notAllFlags: Object.freeze(['sanctum_seal_harmonized'])
            }),
            nextNodeId: 'seal_hint',
            effects: Object.freeze([
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_elira_keeper', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_repeat_guidance',
            label: 'Summarize the realm threat and regional seals.',
            condition: Object.freeze({ regionUnlocked: 'whispering_forest' }),
            nextNodeId: 'realm_overview'
          }),
          Object.freeze({
            id: 'c_farewell',
            label: 'I will return shortly.',
            nextNodeId: null
          })
        ])
      }),
      lore_explain: Object.freeze({
        id: 'lore_explain',
        speaker: 'Elira, Sanctum Keeper',
        text: 'Generations ago, the Archivists anchored four regional conduits—Sanctum, Forest, Highlands, and the Floating Observatory. When the Convergence fractured, the Astral Warden fell into madness guarding the keystone.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_back', label: 'Ask about the Whispering Forest pass.', nextNodeId: 'root' }),
          Object.freeze({ id: 'c_end', label: 'Thank you, Elira.', nextNodeId: null })
        ])
      }),
      seal_hint: Object.freeze({
        id: 'seal_hint',
        speaker: 'Elira, Sanctum Keeper',
        text: 'Look west across this terrace to the three Sanctum Rune Pillars. Align them to Tide, Ember, and Astral—matching the gem sequence on the central pedestal—or best the Ancient Astral Warden in the northern arena.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_back', label: 'Understood. Let us speak of other matters.', nextNodeId: 'root' }),
          Object.freeze({ id: 'c_end', label: 'I will align the Sanctum runes.', nextNodeId: null })
        ])
      }),
      forest_granted: Object.freeze({
        id: 'forest_granted',
        speaker: 'Elira, Sanctum Keeper',
        text: 'The Sanctum barrier yields! Step through the Emerald Waygate on the eastern ridge, or open your World Map (U). Seek Kaelith in the Whispering Forest—the elder roots are choking on wild magic.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'I head to the Whispering Forest now.', nextNodeId: null })
        ])
      }),
      realm_overview: Object.freeze({
        id: 'realm_overview',
        speaker: 'Elira, Sanctum Keeper',
        text: 'Three outer regions hold pieces of the Convergence: re-energize the Sylvan Conduits in the Whispering Forest, recover the Ember Core beneath Emberfall Highlands, and re-align the Sky Mirrors inside the Astral Ruins.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'Farewell, Keeper.', nextNodeId: null })
        ])
      })
    })
  }),

  npc_kaelith_wanderer: Object.freeze({
    npcId: 'npc_kaelith_wanderer',
    entryNodeId: 'root',
    nodes: Object.freeze({
      root: Object.freeze({
        id: 'root',
        speaker: 'Kaelith, Forest Wanderer',
        text: 'Hush, Warden—the glow-roots hum off-key tonight. The elder shrine lost its Fire, Frost, and Storm conduits when beasts surged out of the hollow.',
        choices: Object.freeze([
          Object.freeze({
            id: 'c_conduit_guide',
            label: 'How do I restore the Sylvan Elemental Conduits?',
            nextNodeId: 'conduit_explain',
            effects: Object.freeze([
              { type: 'grantLore', loreId: 'lore_sylvan_roots' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_kaelith_wanderer', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_hidden_grove',
            label: 'Are there forgotten paths in these woods?',
            once: true,
            nextNodeId: 'grotto_clue',
            effects: Object.freeze([
              { type: 'grantLore', loreId: 'lore_hidden_grotto' },
              { type: 'activateQuest', questId: 'side_forest_botany' }
            ])
          }),
          Object.freeze({
            id: 'c_emberfall_pass',
            label: 'I restored the conduits and recovered the Sylvan Amber Relic.',
            condition: Object.freeze({
              flag: 'forest_conduits_solved',
              hasItem: 'sylvan_amber_relic'
            }),
            nextNodeId: 'unlock_emberfall',
            effects: Object.freeze([
              { type: 'unlockRegion', regionId: 'emberfall_highlands' },
              { type: 'setFlag', flag: 'sylvan_oath_completed', value: true },
              { type: 'advanceChapter', chapter: 3 },
              { type: 'activateQuest', questId: 'story_emberfall_oath' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_kaelith_wanderer', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_leave',
            label: 'Stay vigilant, Kaelith.',
            nextNodeId: null
          })
        ])
      }),
      conduit_explain: Object.freeze({
        id: 'conduit_explain',
        speaker: 'Kaelith, Forest Wanderer',
        text: 'Select Ember Orb (1), Frost Lance (2), and Storm Bolt (3) and strike each matching Pyre, Rime, and Tempest conduit around the clearing. Once all three harmonize, the eastern Shrine Vault opens its Sylvan Amber Relic.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_back', label: 'Tell me more about the forest.', nextNodeId: 'root' }),
          Object.freeze({ id: 'c_end', label: 'I will awaken the conduits.', nextNodeId: null })
        ])
      }),
      grotto_clue: Object.freeze({
        id: 'grotto_clue',
        speaker: 'Kaelith, Forest Wanderer',
        text: 'West of the glowing brook lies the Whispering Cavern hidden behind mossy crags. Seek out the Moonpetal Spore Cluster inside—and mind the Arcane Stalkers prowling the shade.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'I will explore the western cavern.', nextNodeId: null })
        ])
      }),
      unlock_emberfall: Object.freeze({
        id: 'unlock_emberfall',
        speaker: 'Kaelith, Forest Wanderer',
        text: 'Feel that warmth rising through the roots! The Amber Relic resonates with the Emberfall ridge path. Travel onward to Emberfall Highlands and seek Torin at the Basalt Gate.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'Onward to Emberfall Highlands.', nextNodeId: null })
        ])
      })
    })
  }),

  npc_torin_guardian: Object.freeze({
    npcId: 'npc_torin_guardian',
    entryNodeId: 'root',
    nodes: Object.freeze({
      root: Object.freeze({
        id: 'root',
        speaker: 'Torin, Emberfall Guardian',
        text: 'Keep your cloak cinched tight, Warden! Magma fissures have split the high ridge, and Rogue Constructs guard the Summit Forge.',
        choices: Object.freeze([
          Object.freeze({
            id: 'c_highland_oath',
            label: 'Why does volcanic magic surge through these ridges?',
            once: true,
            nextNodeId: 'ember_history',
            effects: Object.freeze([
              { type: 'grantLore', loreId: 'lore_ember_forging' },
              { type: 'grantLore', loreId: 'lore_obsidian_bridge' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_torin_guardian', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_unlock_astral',
            label: 'I crossed the ridge and forged the Ember Core Gem.',
            condition: Object.freeze({
              hasItem: 'ember_core_gem'
            }),
            nextNodeId: 'astral_open',
            effects: Object.freeze([
              { type: 'unlockRegion', regionId: 'astral_ruins' },
              { type: 'setFlag', flag: 'emberfall_oath_forged', value: true },
              { type: 'advanceChapter', chapter: 4 },
              { type: 'activateQuest', questId: 'story_forgotten_civilization' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_torin_guardian', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_crossing_tip',
            label: 'How do I survive the broken bridge and magma vents?',
            nextNodeId: 'bridge_tips',
            effects: Object.freeze([
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_torin_guardian', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_close',
            label: 'Hold the ridge, Torin.',
            nextNodeId: null
          })
        ])
      }),
      ember_history: Object.freeze({
        id: 'ember_history',
        speaker: 'Torin, Emberfall Guardian',
        text: 'Before the Astral Ruins sheared away from the earth, forge-wardens bound geothermal fire into Starlight Ore. Retrieve the Ember Core Gem atop the Summit Bastion to pierce the Astral Gate.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_back', label: 'Ask about the highlands.', nextNodeId: 'root' }),
          Object.freeze({ id: 'c_end', label: 'I will recover the Ember Core.', nextNodeId: null })
        ])
      }),
      bridge_tips: Object.freeze({
        id: 'bridge_tips',
        speaker: 'Torin, Emberfall Guardian',
        text: 'Watch the orange thermal vents—dodge (Ctrl) or sprint-jump across the fractured basalt spans onto the Summit Platform. An Elemental Caster and Heavy Guardian hold the upper anvil.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'Understood.', nextNodeId: null })
        ])
      }),
      astral_open: Object.freeze({
        id: 'astral_open',
        speaker: 'Torin, Emberfall Guardian',
        text: 'By the old anvil—that Ember Core burns clean and true! The Astral Waygate now answers your Resonance. Ascend into the Astral Ruins and seek Archivist Seraphina.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'To the Astral Ruins.', nextNodeId: null })
        ])
      })
    })
  }),

  npc_seraphina_archivist: Object.freeze({
    npcId: 'npc_seraphina_archivist',
    entryNodeId: 'root',
    nodes: Object.freeze({
      root: Object.freeze({
        id: 'root',
        speaker: 'Seraphina, Astral Archivist',
        text: 'You ascended through ember and root, Kaelen. Here drift the shattered libraries of our forebears—frozen between starlight and dust.',
        choices: Object.freeze([
          Object.freeze({
            id: 'c_civilization_truth',
            label: 'Tell me the truth behind the Forgotten Astral Civilization.',
            once: true,
            nextNodeId: 'truth_reveal',
            effects: Object.freeze([
              { type: 'grantLore', loreId: 'lore_astral_fall' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_seraphina_archivist', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_convergence_ready',
            label: 'The Starlight Mirrors are aligned and I hold the Convergence Codex.',
            condition: Object.freeze({
              flag: 'astral_mirrors_solved',
              hasItem: 'convergence_codex'
            }),
            nextNodeId: 'convergence_finale',
            effects: Object.freeze([
              { type: 'setFlag', flag: 'broken_convergence_unveiled', value: true },
              { type: 'advanceChapter', chapter: 5 },
              { type: 'activateQuest', questId: 'story_broken_convergence' },
              { type: 'grantItem', itemId: 'astral_resonance_key', quantity: 1 },
              { type: 'grantLore', loreId: 'lore_broken_convergence' },
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_seraphina_archivist', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_mirror_hint',
            label: 'How does the Astral Light Reflection array operate?',
            nextNodeId: 'mirror_explain',
            effects: Object.freeze([
              { type: 'notifyObjective', eventType: 'talk', targetId: 'npc_seraphina_archivist', amount: 1 }
            ])
          }),
          Object.freeze({
            id: 'c_leave',
            label: 'I will explore the Astral Ruins.',
            nextNodeId: null
          })
        ])
      }),
      truth_reveal: Object.freeze({
        id: 'truth_reveal',
        speaker: 'Seraphina, Astral Archivist',
        text: 'Our ancestors did not suffer an outer invasion—they tapped the Convergence Nexus until gravity splintered, ripping this observatory skyward and poisoning the Sanctum Warden below.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_back', label: 'Ask about restoring the Convergence.', nextNodeId: 'root' }),
          Object.freeze({ id: 'c_end', label: 'A somber truth.', nextNodeId: null })
        ])
      }),
      mirror_explain: Object.freeze({
        id: 'mirror_explain',
        speaker: 'Seraphina, Astral Archivist',
        text: 'Rotate the three Astral Mirror Prisms in the northern court so the cyan Starlight beam travels uninterrupted from the Emitter through all three lenses into the Vault Receptor. Then claim the Convergence Codex in the Forgotten Chamber.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'I will align the prisms.', nextNodeId: null })
        ])
      }),
      convergence_finale: Object.freeze({
        id: 'convergence_finale',
        speaker: 'Seraphina, Astral Archivist',
        text: 'Receive the Astral Resonance Key, Kaelen. Chapter V begins at the threshold of the Broken Convergence: the realms stand linked once more, awaiting the Sovereign Nexus beyond the horizon.',
        choices: Object.freeze([
          Object.freeze({ id: 'c_end', label: 'The Convergence endures.', nextNodeId: null })
        ])
      })
    })
  })
});
