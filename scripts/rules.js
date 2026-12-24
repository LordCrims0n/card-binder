/* Pure Card Binder rules: no Foundry globals, so they can be unit-tested in Node. */

export const TIERS = ["common", "uncommon", "rare", "epic", "heroic", "mythic", "relic", "legendary", "celestial"];
export const SIZE = { common: 1, uncommon: 1, rare: 2, epic: 2, heroic: 3, mythic: 3, relic: 4, legendary: 6, celestial: 10 };
export const PRICE = { common: 1, uncommon: 3, rare: 5, epic: 10, heroic: 15, mythic: 25, relic: 35, legendary: 45, celestial: 55 };
/** One binder page: 10 slots, 26 space. A slot's size is a space budget shared by the cards in it. */
export const SLOT_SIZES = [1, 1, 1, 1, 1, 2, 2, 3, 4, 10];
/** Display name of each slot, in the same order as SLOT_SIZES. */
export const SLOT_NAMES = ["The Spark", "The Coin", "The Key", "The Thread", "The Ember", "The Lantern", "The Mask", "The Crown", "The Tower", "The Grand Arcanum"];

export function sizeOf(tier) {
  return SIZE[String(tier ?? "").toLowerCase()] ?? 1;
}

/** Space used in each slot, from the slotted cards' { slot, size }. */
export function slotUsage(cards = []) {
  const used = SLOT_SIZES.map(() => 0);
  for (const c of cards) if (Number.isInteger(c?.slot) && c.slot >= 0 && c.slot < used.length) used[c.slot] += Number(c.size) || 0;
  return used;
}

export function fitsSlot(size, slotIndex, usage) {
  const cap = SLOT_SIZES[slotIndex];
  if (cap == null) return false;
  return size <= cap && (usage?.[slotIndex] ?? 0) + size <= cap;
}

export function fittingSlots(size, usage) {
  return SLOT_SIZES.map((_, i) => i).filter((i) => fitsSlot(size, i, usage));
}

/**
 * Cards used this round. Outside combat (combatId null) there is no cap.
 * Returns whether one more use is allowed and the state to save if it happens.
 */
export function roundCheck(state, combatId, round, cap) {
  if (!combatId) return { ok: true, next: null };
  const same = state && state.combatId === combatId && state.round === round;
  const count = same ? Number(state.count) || 0 : 0;
  if (count >= cap) return { ok: false, next: state };
  return { ok: true, next: { combatId, round, count: count + 1 } };
}

const kept = (r) => r && r.active !== false && !r.discarded;

/** How many of these rolls show a natural 20 on a kept d20 (one per roll at most). */
export function naturalTwenties(rolls) {
  if (!Array.isArray(rolls)) return 0;
  let n = 0;
  for (const roll of rolls) {
    const d20s = (roll?.dice ?? []).filter((d) => Number(d?.faces) === 20);
    if (d20s.some((d) => (d.results ?? []).some((r) => kept(r) && Number(r.result) === 20))) n++;
  }
  return n;
}
