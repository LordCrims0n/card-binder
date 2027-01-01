/* Pure Card Binder rules: no Foundry globals, so they can be unit-tested in Node. */

export const TIERS = ["common", "uncommon", "rare", "epic", "heroic", "mythic", "relic", "legendary", "celestial"];
export const SIZE = { common: 1, uncommon: 1, rare: 2, epic: 2, heroic: 3, mythic: 3, relic: 4, legendary: 6, celestial: 10, special: 5 };
export const PRICE = { common: 1, uncommon: 3, rare: 5, epic: 10, heroic: 15, mythic: 25, relic: 35, legendary: 45, celestial: 55 };
/** One binder page: 10 slots, 26 space. A slot's size is a space budget shared by the cards in it. */
export const SLOT_SIZES = [1, 1, 1, 1, 1, 2, 2, 3, 4, 10];
/** Display name of each slot, in the same order as SLOT_SIZES. */
/** Every binder starts with The Spark; the rest are unlocked with Arcana Pages. */
export const BASE_SLOTS = [0];
/** Where each slot's Arcana Page is pulled: the Common and Uncommon card gachas, then the Arcana Pages gacha. */
export const pageSource = (slot) => (slot <= 2 ? "Common pack" : slot <= 4 ? "Uncommon pack" : "Arcana Pages pack");
/** What a duplicate page turns back into: a voucher for the pack it came from, or a Binder Shard (null) for the Arcana Pages pack. */
export const pageRefund = (slot) => (slot <= 2 ? "common" : slot <= 4 ? "uncommon" : null);
const ALL_SLOTS = SLOT_SIZES.map((_, i) => i);
export const SLOT_NAMES = ["The Spark", "The Coin", "The Key", "The Thread", "The Ember", "The Lantern", "The Mask", "The Crown", "The Tower", "The Grand Arcanum"];
/** The Wheel: an extra slot only Special cards fit. While it holds a card, every other slot is locked. */
export const WHEEL = SLOT_SIZES.length;
export const SLOT_NAMES_ALL = [...SLOT_NAMES, "The Wheel"];

export function sizeOf(tier) {
  return SIZE[String(tier ?? "").toLowerCase()] ?? 1;
}

/** Space used in each slot, from the slotted cards' { slot, size, span?, parts? }. A spanning card fills every slot it covers;
 * a joined card takes its share of each slot in parts: [{ slot, n }]. */
export function slotUsage(cards = []) {
  const used = SLOT_SIZES.map(() => 0);
  for (const c of cards) {
    if (c?.parts?.length) { for (const { slot, n } of c.parts) if (slot in used) used[slot] += Number(n) || 0; continue; }
    if (!Number.isInteger(c?.slot) || c.slot < 0 || c.slot >= used.length) continue;
    if (Number(c.span) > 1) { for (let i = c.slot; i < Math.min(used.length, c.slot + c.span); i++) used[i] = SLOT_SIZES[i]; }
    else used[c.slot] += Number(c.size) || 0;
  }
  return used;
}

/** Special cards fit only The Wheel (when it's empty). Other cards fit one unlocked slot with room, unless The Wheel is filled. */
export function fitsSlot(size, slotIndex, usage, unlocked = ALL_SLOTS, tier = "", wheelFull = false) {
  if (tier === "special") return slotIndex === WHEEL && !wheelFull;
  if (wheelFull || slotIndex === WHEEL) return false;
  const cap = SLOT_SIZES[slotIndex];
  if (cap == null || !unlocked.includes(slotIndex)) return false;
  return size <= cap && (usage?.[slotIndex] ?? 0) + size <= cap;
}

export function fittingSlots(size, usage, unlocked = ALL_SLOTS, tier = "", wheelFull = false) {
  return [...ALL_SLOTS, WHEEL].filter((i) => fitsSlot(size, i, usage, unlocked, tier, wheelFull));
}

/** Joined slots hold cards up to this size. Celestials (10) still need The Grand Arcanum. */
export const JOIN_MAX = 6;
/** The slots that can join their neighbours, in page order: The Spark to The Tower. The Grand Arcanum stands alone. */
const JOINABLE = ALL_SLOTS.slice(0, 9);

/**
 * Ways to lay a card across open slots that sit next to each other, shortest first:
 * [{ id: "0+1", slots: [0, 1], parts: [{ slot, n }] }]. A locked or full slot breaks the join,
 * and a join never includes a slot it doesn't need.
 */
export function joinedSpots(size, usage, unlocked = ALL_SLOTS, tier = "", wheelFull = false) {
  if (tier === "special" || wheelFull || size > JOIN_MAX) return [];
  const free = (i) => (unlocked.includes(i) ? Math.max(0, SLOT_SIZES[i] - (usage?.[i] ?? 0)) : 0);
  const out = [];
  for (let len = 2; len <= JOINABLE.length; len++) {
    for (let at = 0; at + len <= JOINABLE.length; at++) {
      const slots = JOINABLE.slice(at, at + len);
      const room = slots.map(free);
      const total = room.reduce((a, b) => a + b, 0);
      if (room.includes(0) || total < size || total - room[0] >= size || total - room.at(-1) >= size) continue;
      let left = size;
      const parts = slots.map((slot, i) => { const n = Math.min(room[i], left); left -= n; return { slot, n }; });
      out.push({ id: slots.join("+"), slots, parts });
    }
  }
  return out;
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

/** Every pool costs 1 voucher of its own tier. These are the voucher kinds (currency id: `voucher-<tier>`). */
export const VOUCHER_TIERS = [...TIERS, "special"];

/** Chance (%) of each voucher tier when a natural 20 pays out. Special is as common as Rare; higher tiers are very rare. */
export const VOUCHER_ODDS = { common: 50, uncommon: 20, rare: 10, special: 10, epic: 5, heroic: 2.5, mythic: 1.2, relic: 0.7, legendary: 0.4, celestial: 0.2 };

/** Pick a voucher tier from a roll in [0, 1). */
export function rollVoucherTier(r) {
  let acc = 0;
  const total = Object.values(VOUCHER_ODDS).reduce((a, b) => a + b, 0);
  for (const [tier, pct] of Object.entries(VOUCHER_ODDS)) {
    acc += pct / total;
    if (r < acc) return tier;
  }
  return "celestial";
}

/** The next tier up the ladder (Common → Uncommon … → Celestial), or null at the top. */
export function nextTier(tier) {
  const i = TIERS.indexOf(tier);
  return i >= 0 && i < TIERS.length - 1 ? TIERS[i + 1] : null;
}

/** Vouchers of a tier it takes to buy 1 of the next tier up. The price climbs each step, and the ladder stops at Heroic. */
export const EXCHANGE_COST = { common: 2, uncommon: 4, rare: 6, epic: 8 };
export const canExchange = (tier) => Object.hasOwn(EXCHANGE_COST, tier);

/** Tiers a player may only hold a limited number of cards of at once (Deck + slots). */
export const LIMITED_TIERS = ["special", "mythic", "relic", "legendary", "celestial"];

/** Would one more card of `tier` go over the limit, given the tiers of the cards already held? */
export function overLimit(heldTiers, tier, cap = 1) {
  if (!LIMITED_TIERS.includes(tier)) return false;
  return heldTiers.filter((t) => t === tier).length >= cap;
}

/** Cards the Deck holds: `base`, plus 1 for every slot unlocked beyond the starting ones. Slotted cards don't count. */
export const DECK_BASE = 6;
export function deckLimit(unlocked = BASE_SLOTS, base = DECK_BASE) {
  return base + unlocked.filter((i) => !BASE_SLOTS.includes(i)).length;
}

/** How many of `qty` arriving cards don't fit in a Deck that already holds `held`. */
export function deckOverflow(held, qty, limit) {
  return Math.min(qty, Math.max(0, held + qty - limit));
}

/** Rolls with a kept d20 showing `face` (one per roll). */
export function naturalFaces(rolls, face) {
  if (!Array.isArray(rolls)) return 0;
  return rolls.filter((roll) => (roll?.dice ?? []).some((d) => Number(d?.faces) === 20 && (d.results ?? []).some((r) => kept(r) && Number(r.result) === face))).length;
}

/** Threat Vouchers a chat message pays the GM: a GM's natural 20s, or a player's natural 1s. */
export function threatVouchersFor({ isGM, rolls }) {
  return naturalFaces(rolls, isGM ? 20 : 1);
}
