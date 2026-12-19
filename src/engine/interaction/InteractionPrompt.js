/**
 * Builds structured, HUD-ready interaction prompt payloads from evaluated targets.
 */
export function buildInteractionPromptState(candidate = null, options = {}) {
  if (!candidate) {
    return {
      visible: false,
      targetId: null,
      label: '',
      actionText: '',
      keyHint: options.keyHint ?? 'E',
      gamepadHint: options.gamepadHint ?? 'D-Up',
      locked: false,
      lockReason: '',
      category: 'none',
      distance: 0
    };
  }

  const obj = candidate.interactable;
  const check = candidate.check;
  const locked = check !== undefined ? Boolean(check.locked) : Boolean(obj.locked);
  const lockReason = check?.reason || obj.lockReason || '';

  return {
    visible: true,
    targetId: obj.id,
    label: obj.label,
    actionText: locked
      ? lockReason || 'Locked'
      : obj.getActionText?.(candidate.context) || obj.actionLabel || 'Interact',
    keyHint: options.keyHint ?? 'E',
    gamepadHint: options.gamepadHint ?? 'D-Up',
    locked,
    lockReason,
    category: obj.category,
    distance: Number((candidate.distance ?? 0).toFixed(2))
  };
}
