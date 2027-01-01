import { test } from "node:test";
import assert from "node:assert/strict";
import { TIERS, SIZE, PRICE, SLOT_SIZES, SLOT_NAMES, sizeOf, slotUsage, fitsSlot, fittingSlots, roundCheck, naturalTwenties } from "../scripts/rules.js";

test("tiers, sizes, prices and layout match the design", () => {
  assert.deepEqual(TIERS, ["common", "uncommon", "rare", "epic", "heroic", "mythic", "relic", "legendary", "celestial"]);
  assert.deepEqual(SIZE, { common: 1, uncommon: 1, rare: 2, epic: 2, heroic: 3, mythic: 3, relic: 4, legendary: 6, celestial: 10, special: 5 });
  assert.deepEqual(PRICE, { common: 1, uncommon: 3, rare: 5, epic: 10, heroic: 15, mythic: 25, relic: 35, legendary: 45, celestial: 55 });
  assert.deepEqual(SLOT_SIZES, [1, 1, 1, 1, 1, 2, 2, 3, 4, 10]);
  assert.equal(SLOT_SIZES.reduce((a, b) => a + b), 26);
  assert.equal(sizeOf("celestial"), 10);
  assert.equal(sizeOf("legendary"), 6);
  assert.equal(sizeOf("rare"), 2);
  assert.equal(sizeOf("nonsense"), 1);
});

test("slot fitting", () => {
  const empty = slotUsage([]);
  assert.deepEqual(empty, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(fittingSlots(6, empty), [9]);
  assert.deepEqual(fittingSlots(2, empty), [5, 6, 7, 8, 9]);
  assert.deepEqual(fittingSlots(1, empty), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(fitsSlot(1, 9, slotUsage([{ slot: 9, size: 6 }, { slot: 9, size: 2 }, { slot: 9, size: 2 }])), false);
  assert.equal(fitsSlot(1, 9, slotUsage([{ slot: 9, size: 6 }, { slot: 9, size: 2 }])), true);
  assert.equal(fitsSlot(4, 7, empty), false);
  assert.equal(fitsSlot(1, 99, empty), false);
  assert.deepEqual(fittingSlots(10, slotUsage([{ slot: 9, size: 1 }])), []);
});

test("round cap", () => {
  let s = null, r;
  for (let i = 0; i < 3; i++) { r = roundCheck(s, "c1", 1, 3); assert.ok(r.ok); s = r.next; }
  assert.equal(roundCheck(s, "c1", 1, 3).ok, false);
  assert.ok(roundCheck(s, "c1", 2, 3).ok);
  assert.ok(roundCheck(s, "c2", 1, 3).ok);
  const out = roundCheck(s, null, 0, 3);
  assert.ok(out.ok);
  assert.equal(out.next, null);
});

test("natural 20 detection", () => {
  const d = (results) => ({ dice: [{ faces: 20, results }] });
  assert.equal(naturalTwenties([d([{ result: 20, active: true }])]), 1);
  assert.equal(naturalTwenties([d([{ result: 20, active: false, discarded: true }, { result: 7, active: true }])]), 0);
  assert.equal(naturalTwenties([d([{ result: 20, active: true }, { result: 20, active: false, discarded: true }])]), 1);
  assert.equal(naturalTwenties([{ dice: [{ faces: 6, results: [{ result: 6, active: true }] }] }]), 0);
  assert.equal(naturalTwenties([d([{ result: 20, active: true }]), d([{ result: 20, active: true }])]), 2);
  assert.equal(naturalTwenties([d([{ result: 19, active: true }])]), 0);
  assert.equal(naturalTwenties([]), 0);
  assert.equal(naturalTwenties(undefined), 0);
});

test("slot names (Arcana)", () => {
  assert.deepEqual(SLOT_NAMES, ["The Spark", "The Coin", "The Key", "The Thread", "The Ember", "The Lantern", "The Mask", "The Crown", "The Tower", "The Grand Arcanum"]);
  assert.equal(new Set(SLOT_NAMES).size, SLOT_SIZES.length);
});

import { BASE_SLOTS, WHEEL, SLOT_NAMES_ALL } from "../scripts/rules.js";

test("locked slots", () => {
  const empty = slotUsage([]);
  const base = [0];
  assert.deepEqual(BASE_SLOTS, base); // only The Spark
  assert.deepEqual(fittingSlots(1, empty, base, "common"), [0]);
  assert.deepEqual(fittingSlots(1, empty, [...base, 1, 4], "common"), [0, 1, 4]);
  assert.deepEqual(fittingSlots(2, empty, base, "rare"), []);
  assert.deepEqual(fittingSlots(2, empty, [...base, 6], "rare"), [6]);
  assert.equal(fitsSlot(1, 5, empty, base, "common"), false);
});

test("The Wheel: Special cards only, and it locks everything else", () => {
  const empty = slotUsage([]);
  const base = [0, 1, 2, 3, 4];
  assert.equal(WHEEL, 10);
  assert.equal(SLOT_NAMES_ALL[WHEEL], "The Wheel");
  assert.equal(sizeOf("special"), 5);
  assert.deepEqual(fittingSlots(5, empty, base, "special"), [WHEEL]);
  assert.deepEqual(fittingSlots(5, empty, base, "special", true), []);      // Wheel already filled
  assert.deepEqual(fittingSlots(1, empty, base, "common", true), []);       // everything else locked
  assert.equal(fitsSlot(1, WHEEL, empty, base, "common"), false);           // only Special cards go in
  assert.equal(fitsSlot(5, 0, empty, base, "special"), false);              // Special never goes in a normal slot
});

import { VOUCHER_TIERS, VOUCHER_ODDS, rollVoucherTier, nextTier } from "../scripts/rules.js";

test("tier vouchers: odds, rolling and the ladder", () => {
  assert.deepEqual(VOUCHER_TIERS, ["common", "uncommon", "rare", "epic", "heroic", "mythic", "relic", "legendary", "celestial", "special"]);
  assert.deepEqual(VOUCHER_ODDS, { common: 50, uncommon: 20, rare: 10, special: 10, epic: 5, heroic: 2.5, mythic: 1.2, relic: 0.7, legendary: 0.4, celestial: 0.2 });
  assert.equal(Math.round(Object.values(VOUCHER_ODDS).reduce((a, b) => a + b) * 10) / 10, 100);
  assert.equal(VOUCHER_ODDS.special, VOUCHER_ODDS.rare);
  assert.equal(rollVoucherTier(0), "common");
  assert.equal(rollVoucherTier(0.4999), "common");
  assert.equal(rollVoucherTier(0.5), "uncommon");
  assert.equal(rollVoucherTier(0.75), "rare");
  assert.equal(rollVoucherTier(0.85), "special");
  assert.equal(rollVoucherTier(0.9999), "celestial");
  assert.equal(nextTier("common"), "uncommon");
  assert.equal(nextTier("legendary"), "celestial");
  assert.equal(nextTier("celestial"), null);
});

import { LIMITED_TIERS, overLimit } from "../scripts/rules.js";

test("limited tiers: one card each of Special and Mythic–Celestial", () => {
  assert.deepEqual(LIMITED_TIERS, ["special", "mythic", "relic", "legendary", "celestial"]);
  assert.equal(overLimit([], "mythic"), false);
  assert.equal(overLimit(["mythic"], "mythic"), true);
  assert.equal(overLimit(["mythic"], "relic"), false);
  assert.equal(overLimit(["rare", "rare", "rare"], "rare"), false);       // unlimited tiers
  assert.equal(overLimit(["special"], "special"), true);
  assert.equal(overLimit(["celestial"], "celestial", 2), false);         // cap is a setting
});

import { deckLimit, deckOverflow } from "../scripts/rules.js";

test("Deck holds 6 cards, plus 1 per unlocked page", () => {
  assert.equal(deckLimit(), 6);
  assert.equal(deckLimit([0, 1]), 7);
  assert.equal(deckLimit([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 15);
  assert.equal(deckLimit([0, 7], 12), 13);
  assert.equal(deckOverflow(9, 1, 10), 0);
  assert.equal(deckOverflow(10, 1, 10), 1);
  assert.equal(deckOverflow(9, 3, 10), 2);
  assert.equal(deckOverflow(12, 1, 10), 1); // already over: only the new card is turned away
});

import { joinedSpots, JOIN_MAX } from "../scripts/rules.js";

test("joined slots", () => {
  const ids = (size, open, usage = [], ...r) => joinedSpots(size, usage, open, ...r).map((j) => j.id);
  assert.equal(JOIN_MAX, 6);
  assert.deepEqual(joinedSpots(2, [], [0, 1]), [{ id: "0+1", slots: [0, 1], parts: [{ slot: 0, n: 1 }, { slot: 1, n: 1 }] }]);
  assert.deepEqual(ids(2, [0, 2]), []); // The Coin is locked
  assert.deepEqual(ids(2, [0, 1, 2], [0, 1]), []); // The Coin is full
  assert.deepEqual(ids(4, [0, 1, 2, 3, 4]), ["0+1+2+3", "1+2+3+4"]);
  assert.deepEqual(ids(6, [7, 8]), ["7+8"]);
  assert.deepEqual(ids(6, [8, 9]), []); // The Grand Arcanum never joins
  assert.deepEqual(ids(10, undefined), []);
  assert.deepEqual(ids(5, undefined, [], "special"), []);
  assert.deepEqual(ids(2, undefined, [], "rare", true), []);
  for (const size of [1, 2, 3, 4, 6]) for (const j of joinedSpots(size, [0, 1, 0, 0, 0, 1, 0, 2, 0])) {
    assert.equal(j.parts.reduce((a, p) => a + p.n, 0), size);
    assert.ok(j.parts.every((p) => p.n > 0));
  }
  assert.deepEqual(slotUsage([{ slot: 0, size: 2, parts: [{ slot: 0, n: 1 }, { slot: 1, n: 1 }] }]).slice(0, 3), [1, 1, 0]);
});
