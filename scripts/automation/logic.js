/** Pure helpers for card automation (no Foundry calls). */

const KIND_OF = { attack: "attack", damage: "damage", savingthrow: "save", concentration: "concentration", skill: "skill", abilitycheck: "check", d20test: "d20" };

/** Card rider kinds a dnd5e roll counts as, from its `config.hookNames`. */
export function rollKinds(hookNames = []) {
  const out = [];
  for (const h of hookNames) {
    const k = KIND_OF[String(h).toLowerCase()];
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Riders that apply to the creature's own roll of these kinds. */
export function ownRiders(riders, kinds) {
  return riders.filter((r) => r.on.some((k) => kinds.includes(k)));
}

/** Riders on a creature being attacked. */
export function defendRiders(riders, { melee }) {
  return riders.filter((r) => r.on.includes("defend") || (melee && r.on.includes("defend-melee")));
}

export const withLevel = (formula, level) => String(formula).replaceAll("@level", String(Number(level) || 0));

/** Evaluate a fixed expression like "floor(7 / 2)". Returns null for anything with dice or unknown words. */
export function evalFixed(expr) {
  const s = String(expr).replace(/floor\(/g, "Math.floor(");
  if (!/^[\d\s+\-*/().]*$/.test(s.replace(/Math\.floor/g, ""))) return null;
  try { const v = Function(`"use strict"; return (${s});`)(); return Number.isFinite(v) ? v : null; } catch { return null; }
}

const pushPart = (roll, part) => { roll.parts = [...(roll.parts ?? []), part]; };
const label = (name) => `[${String(name).replace(/[[\]]/g, "")}]`;

/** Apply a rider to the creature's own roll config. */
export function applyOwn(config, rider, level) {
  const roll = config.rolls?.[0];
  if (!roll) return;
  roll.options ??= {};
  if (rider.bonus) pushPart(roll, `${withLevel(rider.bonus, level)}${label(rider.name)}`);
  if (rider.autoHit) pushPart(roll, `99${label(rider.name)}`);
  if (rider.adv) { config.advantage = true; roll.options.advantage = true; }
  if (rider.disadv) { config.disadvantage = true; roll.options.disadvantage = true; }
  if (rider.min20) roll.options.minimum = 20;
  if (rider.double) {
    config.isCritical = true;
    config.critical = { ...(config.critical ?? {}), multiplier: 2, multiplyNumeric: true, bonusDice: 0, bonusDamage: "" };
    for (const r of config.rolls) { r.options ??= {}; r.options.isCritical = true; }
  }
}

/** Apply a defender's rider to an attack roll against it. */
export function applyDefend(config, rider, defenderLevel) {
  const roll = config.rolls?.[0];
  if (!roll) return;
  roll.options ??= {};
  if (rider.penalty) {
    const n = evalFixed(withLevel(rider.penalty, defenderLevel));
    if (n) pushPart(roll, `-${n}${label(rider.name)}`);
  }
  if (rider.defendDisadv) { config.disadvantage = true; roll.options.disadvantage = true; }
}

/** When "until the end of its next turn" runs out, given the combat now and the creature's turn index. */
export function endOfNextTurn(now, turnIndex) {
  return turnIndex > now.turn ? { round: now.round, turn: turnIndex } : { round: now.round + 1, turn: turnIndex };
}

export function isExpired(exp, now) {
  return now.round > exp.round || (now.round === exp.round && now.turn > exp.turn);
}
