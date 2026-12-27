/**
 * What each card does when used. Pure data, keyed by deck then card name.
 *
 * Spec shapes (`do`):
 *  rider      — a pending buff on the creature: { on:[kinds], uses, until }
 *               on its own rolls: bonus, adv, disadv, min20, double, autoHit; on attacks against it: penalty, defendDisadv
 *               kinds: attack, damage, save, skill, check, concentration, d20, defend, defend-melee
 *               uses: 1 = gone after the first matching roll; 0 = lasts until `until` ("endNextTurn" or seconds)
 *  heal       — { formula, who:"self"|"target" }            ("@level" = the user's level)
 *  temp       — { formula, who:"self"|"allies30" }
 *  hitDice    — { n }
 *  shortRest  — { who:"party" }
 *  restoreAll — { who:"party", temp:"2*@level" }
 *  slot       — { pick:"lowest"|"highest", maxLevel }
 *  stabilize  — target at 0 HP → 1 HP
 *  revive     — target that died → 1 HP
 *  ward0      — drop to 1 instead of 0, once
 *  cleanse    — { which:"choose"|"all", list:[conditions]|"any", who:"self" (else the target), heal }
 *  move       — { feet | "speed" } to a clicked spot, no opportunity attacks
 *  light      — { bright, dim, seconds }; never shrinks a brighter light already carried
 *  timed      — { seconds, who:"self"|"selfTarget"|"party", label, changes (optional effect changes) }
 *  help       — target ally gets advantage on its next attack or ability check
 *  omen       — { ability, dc, status, feet }: hostile creatures nearby save or gain the condition until the end of their next turn
 *  cripple    — target: speed 0, disadvantage on attacks and checks until the end of its next turn
 *  manual     — the GM rules it (cards that act on a roll already made, or pure story)
 */

const boost = (kind, die) => ({ do: "rider", on: [kind], bonus: die, uses: 1 });
const BOOSTS = {};
for (const [size, die] of [["Minor", "1d4"], ["Moderate", "1d6"], ["Major", "1d8"], ["Potent", "1d12"]]) {
  BOOSTS[`${size} Offensive Boost`] = boost("attack", die);
  BOOSTS[`${size} Defensive Boost`] = boost("save", die);
  BOOSTS[`${size} Skill Boost`] = boost("skill", die);
}
const manual = { do: "manual" };
const NEXT_TURN = "endNextTurn";

export const PROSPERITY = {
  ...BOOSTS,
  // The original 24
  "Tactical Shift": { do: "move", feet: 15 },
  "Destructive Precision": manual,
  "Vitality Surge": { do: "heal", formula: "1d6 + @level", who: "self" },
  "Opportune Deflection": { do: "rider", on: ["defend-melee"], penalty: "floor(@level / 2)", uses: 1 },
  "Arcane Surge": { do: "slot", pick: "lowest", maxLevel: 9 },
  "Lucky Break": manual,
  "Steadfast Resolve": { do: "temp", formula: "1d10 + @level", who: "self" },
  "Unerring Strike": { do: "rider", on: ["attack"], autoHit: true, uses: 1 },
  "Devastating Strike": { do: "rider", on: ["damage"], double: true, uses: 1 },
  "Assured Success": { do: "rider", on: ["skill"], autoHit: true, uses: 1 },
  "Divine Intercession": { do: "cleanse", which: "all", heal: "2d8 + @level" },
  "Fortuitous Circumstance": manual,
  // The 5e set
  "Helping Hand": manual, // acts on a check that already failed
  "Second Look": manual,
  "Pocket Light": { do: "light", bright: 0, dim: 20, seconds: 3600 },
  "Trail Boots": { do: "timed", seconds: 3600, who: "self", label: "Ignores difficult terrain", changes: [{ key: "system.attributes.movement.ignoredDifficultTerrain", type: "add", value: "all", phase: "initial" }] },
  "Steady Breath": { do: "cleanse", which: "choose", list: "any", who: "self" },
  "Smelling Salts": { do: "stabilize" },
  "Polyglot's Whisper": { do: "timed", seconds: 60, who: "self", label: "Understands every spoken language (can't speak them)" },
  "Second Wind": { do: "hitDice", n: 2 },
  "Shadowstep": { do: "move", feet: 30 },
  "Tongue of Strangers": { do: "timed", seconds: 600, who: "selfTarget", label: "Understands one chosen creature's speech, and it understands theirs" },
  "Countermand": manual,
  "Rally": { do: "temp", formula: "@level", who: "allies30" },
  "Thread of Fate": manual,
  "Unbroken": { do: "ward0" },
  "Arcane Reservoir": { do: "slot", pick: "highest", maxLevel: 3 },
  "Twin Strike": manual,
  "Cleansing Light": { do: "cleanse", which: "choose", list: ["blinded", "deafened", "diseased", "paralyzed", "poisoned", "stunned"] },
  "Silver Accord": { do: "timed", seconds: 3600, who: "self", label: "Understands every creature that speaks, and is understood by them" },
  "Borrowed Power": manual,
  "Breather": { do: "shortRest", who: "party" },
  "Phoenix Feather": { do: "revive" },
  "Rewind": manual,
  "Common Ground": { do: "timed", seconds: 86400, who: "party", label: "Party telepathy: speak mind to mind over any distance on this plane" },
  "Destiny's Edge": { do: "rider", on: ["d20", "defend"], adv: true, defendDisadv: true, uses: 0, until: NEXT_TURN },
  "Shared Fate": manual,
  "Fate Rewritten": manual,
  "Starfall Blessing": { do: "restoreAll", who: "party", temp: "2 * @level" },
  "Destined Moment": { do: "rider", on: ["d20"], min20: true, uses: 1 },
};

export const THREAT = {
  ...BOOSTS,
  "Alter Reality": manual,
  "Succeed on Skill Check": { do: "rider", on: ["skill"], autoHit: true, uses: 1 },
  "Succeed on Hit": manual,
  "Opportune Deflection": { do: "rider", on: ["defend"], penalty: "4", uses: 1 },
  "Unerring Strike": { do: "rider", on: ["attack"], autoHit: true, uses: 1 },
  "Tactical Shift": { do: "move", feet: "speed" },
  "Omen of Dread": { do: "omen", ability: "wis", dc: 13, status: "frightened", feet: 30 },
  "Crippling Setback": { do: "cripple", feet: 60 },
  "Devastating Strike": { do: "rider", on: ["damage"], double: true, uses: 1 },
  "Lucky Break": manual,
  "Destructive Precision": manual,
  "Dark Turn": manual,
};

export const SPEC_TYPES = ["rider", "heal", "temp", "hitDice", "shortRest", "restoreAll", "slot", "stabilize", "revive", "ward0", "cleanse", "move", "light", "timed", "help", "omen", "cripple", "manual"];
export const RIDER_KINDS = ["attack", "damage", "save", "skill", "check", "concentration", "d20", "defend", "defend-melee"];

/** The spec for a card, or null (Persistent cards, vouchers and unknown names have none). */
export function specFor(deck, name) {
  const table = deck === "threat" ? THREAT : PROSPERITY;
  return table[name] ?? null;
}
