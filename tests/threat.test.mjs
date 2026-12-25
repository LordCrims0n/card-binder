import { test } from "node:test";
import assert from "node:assert/strict";
import { threatVouchersFor } from "../scripts/rules.js";

const d20 = (...results) => ({ faces: 20, results: results.map((r) => (typeof r === "number" ? { result: r, active: true } : r)) });
const roll = (...dice) => ({ dice });

test("GM natural 20s pay, one per roll", () => {
  assert.equal(threatVouchersFor({ isGM: true, rolls: [roll(d20(20)), roll(d20(20, 20))] }), 2);
  assert.equal(threatVouchersFor({ isGM: true, rolls: [roll(d20(1))] }), 0);
});

test("player natural 1s pay, player 20s don't", () => {
  assert.equal(threatVouchersFor({ isGM: false, rolls: [roll(d20(1)), roll(d20(20))] }), 1);
});

test("a discarded die doesn't count", () => {
  assert.equal(threatVouchersFor({ isGM: false, rolls: [roll(d20({ result: 1, active: false, discarded: true }, 14))] }), 0);
  assert.equal(threatVouchersFor({ isGM: true, rolls: [roll({ faces: 6, results: [{ result: 20, active: true }] })] }), 0);
});
