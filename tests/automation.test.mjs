import { test } from "node:test";
import assert from "node:assert/strict";
import { PROSPERITY, THREAT, SPEC_TYPES, RIDER_KINDS, specFor } from "../scripts/automation/catalog.js";
import { rollKinds, ownRiders, defendRiders, applyOwn, applyDefend, endOfNextTurn, isExpired, withLevel } from "../scripts/automation/logic.js";

const ORIGINAL_24 = ["Minor Offensive Boost", "Minor Defensive Boost", "Minor Skill Boost", "Tactical Shift", "Moderate Offensive Boost", "Moderate Defensive Boost", "Moderate Skill Boost", "Destructive Precision", "Vitality Surge", "Opportune Deflection", "Arcane Surge", "Major Offensive Boost", "Major Defensive Boost", "Major Skill Boost", "Lucky Break", "Steadfast Resolve", "Potent Offensive Boost", "Potent Defensive Boost", "Potent Skill Boost", "Unerring Strike", "Devastating Strike", "Assured Success", "Divine Intercession", "Fortuitous Circumstance"];
const NEW_ONESHOTS = ["Helping Hand", "Second Look", "Pocket Light", "Steady Breath", "Smelling Salts", "Polyglot's Whisper", "Second Wind", "Shadowstep", "Tongue of Strangers", "Countermand", "Rally", "Thread of Fate", "Unbroken", "Arcane Reservoir", "Twin Strike", "Cleansing Light", "Silver Accord", "Borrowed Power", "Breather", "Phoenix Feather", "Rewind", "Common Ground", "Destiny's Edge", "Shared Fate", "Fate Rewritten", "Starfall Blessing", "Destined Moment"];
const THREAT_24 = ["Minor Offensive Boost", "Minor Defensive Boost", "Minor Skill Boost", "Moderate Offensive Boost", "Moderate Defensive Boost", "Moderate Skill Boost", "Major Offensive Boost", "Major Defensive Boost", "Major Skill Boost", "Potent Offensive Boost", "Potent Defensive Boost", "Potent Skill Boost", "Alter Reality", "Succeed on Skill Check", "Succeed on Hit", "Opportune Deflection", "Unerring Strike", "Tactical Shift", "Omen of Dread", "Crippling Setback", "Devastating Strike", "Lucky Break", "Destructive Precision", "Dark Turn"];

test("every one-shot card in both decks has a valid spec", () => {
  for (const n of [...ORIGINAL_24, ...NEW_ONESHOTS]) assert.ok(PROSPERITY[n], `Prosperity: ${n}`);
  for (const n of THREAT_24) assert.ok(THREAT[n], `Threat: ${n}`);
  for (const s of [...Object.values(PROSPERITY), ...Object.values(THREAT)]) {
    assert.ok(SPEC_TYPES.includes(s.do), s.do);
    if (s.do === "rider") for (const k of s.on) assert.ok(RIDER_KINDS.includes(k), k);
  }
  assert.equal(specFor("threat", "Opportune Deflection").penalty, "4");
  assert.equal(specFor("prosperity", "Trail Boots"), null);
});

test("roll kinds from dnd5e hook names", () => {
  assert.deepEqual(rollKinds(["attack", "d20Test", ""]), ["attack", "d20"]);
  assert.deepEqual(rollKinds(["SavingThrow", "d20Test", ""]), ["save", "d20"]);
  assert.deepEqual(rollKinds(["concentration", "SavingThrow", "d20Test", ""]), ["concentration", "save", "d20"]);
  assert.deepEqual(rollKinds(["skill", "abilityCheck", "d20Test", ""]), ["skill", "check", "d20"]);
  assert.deepEqual(rollKinds(["damage", ""]), ["damage"]);
});

test("own riders match by kind; defend riders by melee", () => {
  const r = (id, on, extra = {}) => ({ id, on, uses: 1, ...extra });
  const riders = [r("a", ["attack"]), r("s", ["save"]), r("h", ["attack", "check"]), r("d", ["defend"]), r("m", ["defend-melee"])];
  assert.deepEqual(ownRiders(riders, ["skill", "check", "d20"]).map((x) => x.id), ["h"]);
  assert.deepEqual(ownRiders(riders, ["attack", "d20"]).map((x) => x.id), ["a", "h"]);
  assert.deepEqual(defendRiders(riders, { melee: false }).map((x) => x.id), ["d"]);
  assert.deepEqual(defendRiders(riders, { melee: true }).map((x) => x.id), ["d", "m"]);
});

test("applying riders to a roll config", () => {
  const cfg = () => ({ rolls: [{ parts: ["@mod"], options: {} }] });
  let c = cfg();
  applyOwn(c, { name: "Major Offensive Boost", bonus: "1d8", adv: true }, 5);
  assert.deepEqual(c.rolls[0].parts, ["@mod", "1d8[Major Offensive Boost]"]);
  assert.equal(c.advantage, true);
  assert.equal(c.rolls[0].options.advantage, true);
  c = cfg(); applyOwn(c, { name: "Destined Moment", min20: true }, 5);
  assert.equal(c.rolls[0].options.minimum, 20);
  c = cfg(); applyOwn(c, { name: "Unerring Strike", autoHit: true }, 5);
  assert.deepEqual(c.rolls[0].parts, ["@mod", "99[Unerring Strike]"]);
  c = { rolls: [{ parts: ["2d6"], options: {} }] }; applyOwn(c, { name: "Devastating Strike", double: true }, 5);
  assert.equal(c.isCritical, true);
  assert.equal(c.critical.multiplyNumeric, true);
  assert.equal(c.rolls[0].options.isCritical, true);
  c = { rolls: [{ options: {} }] }; applyDefend(c, { name: "Opportune Deflection", penalty: "floor(@level / 2)" }, 7);
  assert.deepEqual(c.rolls[0].parts, ["-3[Opportune Deflection]"]);
  c = cfg(); applyDefend(c, { name: "Destiny's Edge", defendDisadv: true }, 7);
  assert.equal(c.disadvantage, true);
});

test("level substitution", () => {
  assert.equal(withLevel("1d6 + @level", 4), "1d6 + 4");
  assert.equal(withLevel("2 * @level", 6), "2 * 6");
});

test("until the end of a creature's next turn", () => {
  // turn order: 0, 1, 2. Current: round 3, turn 1.
  assert.deepEqual(endOfNextTurn({ round: 3, turn: 1 }, 2), { round: 3, turn: 2 }); // later this round
  assert.deepEqual(endOfNextTurn({ round: 3, turn: 1 }, 1), { round: 4, turn: 1 }); // its own turn now → next round
  assert.deepEqual(endOfNextTurn({ round: 3, turn: 1 }, 0), { round: 4, turn: 0 });
  const exp = { round: 4, turn: 1 };
  assert.equal(isExpired(exp, { round: 4, turn: 1 }), false);
  assert.equal(isExpired(exp, { round: 4, turn: 2 }), true);
  assert.equal(isExpired(exp, { round: 5, turn: 0 }), true);
  assert.equal(isExpired(exp, { round: 3, turn: 2 }), false);
});
