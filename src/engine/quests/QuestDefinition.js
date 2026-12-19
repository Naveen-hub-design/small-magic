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
