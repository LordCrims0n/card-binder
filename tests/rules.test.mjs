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

import { BASE_SLOTS } from "../scripts/rules.js";

test("locked slots and Special cards", () => {
  const empty = slotUsage([]);
  const base = [0, 1, 2, 3, 4];
  assert.deepEqual(BASE_SLOTS, base);
  assert.equal(sizeOf("special"), 5);
  assert.deepEqual(fittingSlots(5, empty, base, "special"), [0]);
  assert.deepEqual(fittingSlots(5, slotUsage([{ slot: 2, size: 1 }]), base, "special"), []);
  assert.deepEqual(fittingSlots(5, empty, [0, 1, 2, 3], "special"), []);
  assert.deepEqual(fittingSlots(1, empty, base, "common"), [0, 1, 2, 3, 4]);
  assert.deepEqual(fittingSlots(2, empty, base, "rare"), []);
  assert.deepEqual(fittingSlots(2, empty, [...base, 6], "rare"), [6]);
  assert.equal(fitsSlot(1, 5, empty, base, "common"), false);
  assert.deepEqual(slotUsage([{ slot: 0, size: 5, span: 5 }]), [1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(fittingSlots(1, slotUsage([{ slot: 0, size: 5, span: 5 }]), base, "common"), []);
});
