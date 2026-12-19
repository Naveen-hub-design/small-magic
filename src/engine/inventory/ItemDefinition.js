/**
 * Immutable item definition builder & validator for fantasy inventory items.
 */

export const ITEM_CATEGORIES = Object.freeze({
  CONSUMABLE: 'consumable',
  MATERIAL: 'material',
  KEY: 'key',
  RELIC: 'relic'
});

export function createItemDefinition(spec) {
  if (!spec || typeof spec.id !== 'string' || !spec.id.trim()) {
    throw new Error('Item definition requires a non-empty string id.');
  }
  const stackable = spec.stackable !== false;
  const maxStack = stackable ? Math.max(1, Math.floor(spec.maxStack ?? 99)) : 1;

  return Object.freeze({
    id: spec.id.trim(),
    name: spec.name ?? spec.id,
    description: spec.description ?? '',
    category: spec.category ?? ITEM_CATEGORIES.MATERIAL,
    stackable,
    maxStack,
    usable: Boolean(spec.usable),
    badgeColor: spec.badgeColor ?? '#4be4ff',
    effect: spec.effect ? Object.freeze({ ...spec.effect }) : null
  });
}
