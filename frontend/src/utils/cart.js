export const NOTE_LIMIT = 140;
export const cartKey =(itemId, modifiers = []) => JSON.stringify([itemId, ...[...new Set(modifiers)].sort()]);

// Browser storage may contain old versions, partial writes or invalid values.
export function normalizeCart(items) {
  if (!Array.isArray(items)) return [];
  const lines = new Map();
  for (const item of items.slice(0, 100)) {
    if (!item || !Number.isInteger(item.itemId) || item.itemId < 1 || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 1000) continue;
    const choices = item.modifiers ?? [];
    if (!Array.isArray(choices) || choices.length > 30 || choices.some(choice => typeof choice !== 'string' || choice.length > 80)) continue;
    const modifiers = [...new Set(choices.map(choice => choice.trim()).filter(Boolean))];
    const key = cartKey(item.itemId, modifiers);
    const previous = lines.get(key);
    // Optional free-text request for the kitchen; anything that is not a short string is dropped.
    const note = typeof item.note === 'string' ? item.note.slice(0, NOTE_LIMIT) : '';
    lines.set(key, { key, itemId: item.itemId, qty: Math.min(1000, (previous?.qty || 0) + item.qty), modifiers, note: previous?.note || note });
  }
  return [...lines.values()];
}

export function restoreCart(saved, now = Date.now()) {
  if (!saved || !Number.isFinite(saved.at) || saved.at > now || now - saved.at >= 14_400_000) return [];
  return normalizeCart(saved.items);
}
