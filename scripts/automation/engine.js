import { MOD } from "../data.js";
import { esc } from "../actions.js";
import { specFor } from "./catalog.js";
import { rollKinds, ownRiders, defendRiders, applyOwn, applyDefend, endOfNextTurn, isExpired, withLevel } from "./logic.js";

/* Card automation: what happens when a Prosperity or Threat card is used. */

const SOCKET = `module.${MOD}`;
const levelOf = (actor) => Number(actor?.system?.details?.level ?? actor?.system?.details?.cr ?? 0) || 0;
const isPC = (actor) => actor?.type === "character" && actor.hasPlayerOwner;
const tokenOf = (actor) => actor?.getActiveTokens?.()?.[0] ?? null;
const distance = (a, b) => canvas.grid.measurePath([a.center, b.center]).distance;
const hpOf = (actor) => actor.system.attributes.hp;

/* ---------- Writes go to the active GM when the user doesn't own the document ---------- */

async function exec(msg) {
  const doc = msg.uuid ? await fromUuid(msg.uuid) : null;
  if (msg.uuid && !doc) return;
  switch (msg.op) {
    case "createEffects": return doc.createEmbeddedDocuments("ActiveEffect", msg.data);
    case "delete": return doc.delete();
    case "update": return doc.update(msg.data, msg.options ?? {});
    case "status": {
      // Other modules (DAS) may add or clear the same status on their own; never fail on a race.
      if (doc.statuses?.has(msg.id) === !!msg.active) return;
      try { return await doc.toggleStatusEffect(msg.id, { active: msg.active }); } catch (err) { console.warn("Card Binder | status", msg.id, err); return; }
    }
    case "shortRest": return doc.shortRest({ dialog: false, chat: true, autoHD: true });
  }
}

export async function write(msg) {
  const doc = msg.uuid ? fromUuidSync(msg.uuid) : null;
  if (game.user.isGM || doc?.isOwner) return exec(msg);
  if (!game.users.activeGM) { ui.notifications.warn("Card Binder: a GM must be logged in for this card to affect others."); return; }
  game.socket.emit(SOCKET, msg);
}

export function listenSocket() {
  game.socket.on(SOCKET, (msg) => { if (game.user === game.users.activeGM) exec(msg); });
}

/* ---------- Effects ---------- */

function expiryFor(actor) {
  const combat = game.combat?.started ? game.combat : null;
  const c = combat?.combatants.find((x) => x.actor === actor || x.actorId === actor.id);
  if (!c) return { endsAt: game.time.worldTime + 6 };
  return { combatId: combat.id, ...endOfNextTurn({ round: combat.round, turn: combat.turn }, combat.turns.indexOf(c)) };
}

function effectData(source, { rider = null, seconds = null, untilNextTurn = false, actor = null, statuses = [], changes = [], extra = {}, name = null }) {
  const flags = { card: source.name };
  if (rider) flags.rider = { ...rider, name: source.name };
  if (seconds) flags.endsAt = game.time.worldTime + seconds;
  if (untilNextTurn && actor) Object.assign(flags, expiryFor(actor));
  Object.assign(flags, extra);
  return {
    name: name ?? source.name, img: source.img, type: "base", showIcon: 2, statuses, changes,
    description: source.description ?? "",
    duration: seconds ? { value: seconds, units: "seconds" } : untilNextTurn ? { value: 1, units: "rounds" } : {},
    flags: { [MOD]: flags },
  };
}

const addEffects = (actor, data) => write({ op: "createEffects", uuid: actor.uuid, data: Array.isArray(data) ? data : [data] });
const removeDoc = (doc) => doc && write({ op: "delete", uuid: doc.uuid });
const cardEffects = (actor) => actor?.effects?.filter((e) => e.getFlag(MOD, "card") && !e.disabled) ?? [];

/* ---------- Riders on rolls ---------- */

function ridersOn(actor) {
  return cardEffects(actor).map((e) => ({ ...e.getFlag(MOD, "rider"), effect: e })).filter((r) => Array.isArray(r.on));
}

function onPreRoll(config) {
  if (config[MOD]) return;
  config[MOD] = true;
  const subject = config.subject;
  const actor = subject instanceof Actor ? subject : subject?.actor;
  if (!actor) return;
  const kinds = rollKinds(config.hookNames);
  if (!kinds.length) return;
  const used = [];
  const fired = [];
  for (const r of ownRiders(ridersOn(actor), kinds)) {
    if (kinds.includes("damage") && r.double && subject?.type !== "attack") continue;
    applyOwn(config, r, levelOf(actor));
    fired.push(r.name);
    if (r.uses === 1) used.push(r.effect);
  }
  if (kinds.includes("attack")) {
    const melee = subject?.attack?.type?.value === "melee" || String(config.attackMode ?? "").includes("melee");
    for (const t of game.user.targets) {
      for (const r of defendRiders(ridersOn(t.actor), { melee })) {
        applyDefend(config, r, levelOf(t.actor));
        fired.push(`${r.name} (${t.name})`);
        if (r.uses === 1) used.push(r.effect);
      }
    }
  }
  if (fired.length) ui.notifications.info(`Card: ${fired.join(", ")}`);
  for (const e of new Set(used)) removeDoc(e);
}

/** Unbroken: damage that would drop the creature to 0 leaves it at 1, once. */
function onPreUpdateActor(actor, changes) {
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if (hp == null || hp > 0 || hpOf(actor).value <= 0) return;
  const ward = cardEffects(actor).find((e) => e.getFlag(MOD, "ward0"));
  if (!ward) return;
  foundry.utils.setProperty(changes, "system.attributes.hp.value", 1);
  removeDoc(ward);
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="cb-chat"><p><i class="fa-solid fa-heart-pulse"></i> <strong>${esc(ward.name)}</strong>: ${esc(actor.name)} drops to 1 HP instead of 0.</p></div>` });
}

/* ---------- Expiry (active GM) ---------- */

function allActors() {
  const set = new Set(game.actors);
  for (const t of canvas?.tokens?.placeables ?? []) if (t.actor) set.add(t.actor);
  return [...set];
}

async function sweep() {
  if (game.user !== game.users.activeGM) return;
  const combat = game.combat;
  const now = game.time.worldTime;
  for (const actor of allActors()) {
    for (const e of actor.effects.filter((x) => x.getFlag(MOD, "card"))) {
      const f = e.flags[MOD];
      const timeUp = f.endsAt != null && now >= f.endsAt;
      const turnUp = f.combatId && (!game.combats.get(f.combatId) || (combat?.id === f.combatId && isExpired(f, { round: combat.round, turn: combat.turn })));
      if (timeUp || turnUp) await e.delete().catch(() => {});
    }
  }
}

async function onDeleteEffect(effect) {
  const light = effect.getFlag(MOD, "light");
  if (!light || game.user !== game.users.activeGM) return;
  const token = await fromUuid(light.token);
  if (token) await token.update({ light: light.previous });
}

export function registerAutomationHooks() {
  Hooks.on("dnd5e.preRollV2", onPreRoll);
  Hooks.on("preUpdateActor", onPreUpdateActor);
  Hooks.on("updateCombat", sweep);
  Hooks.on("deleteCombat", sweep);
  Hooks.on("updateWorldTime", sweep);
  Hooks.on("deleteActiveEffect", onDeleteEffect);
}

/* ---------- Helpers for the card effects ---------- */

async function rollAmount(formula, actor) {
  const r = await new Roll(withLevel(formula, levelOf(actor))).evaluate();
  return { total: Math.max(0, r.total), formula: r.formula, roll: r };
}

async function heal(actor, amount) {
  const hp = hpOf(actor);
  const data = { "system.attributes.hp.value": Math.min(hp.max, hp.value + amount) };
  if (hp.value <= 0 && amount > 0) Object.assign(data, { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 });
  await write({ op: "update", uuid: actor.uuid, data });
  if (hp.value <= 0 && amount > 0) {
    await new Promise((r) => setTimeout(r, 250)); // let DAS react to the HP change first
    for (const s of ["unconscious", "dead"]) if (actor.statuses.has(s)) await write({ op: "status", uuid: actor.uuid, id: s, active: false });
  }
}

async function giveTemp(actor, amount) {
  const cur = Number(hpOf(actor).temp) || 0;
  if (amount > cur) await write({ op: "update", uuid: actor.uuid, data: { "system.attributes.hp.temp": amount } });
}

function party() { return game.actors.filter(isPC); }

function alliesNear(token, feet) {
  if (!token) return [];
  return canvas.tokens.placeables.filter((t) => t.actor && t.document.disposition === token.document.disposition && distance(token, t) <= feet);
}

function hostilesNear(token, feet) {
  const d = token.document.disposition;
  return canvas.tokens.placeables.filter((t) => t.actor && t !== token && Math.sign(t.document.disposition) === -Math.sign(d) && d !== 0 && distance(token, t) <= feet);
}

function pickPoint(prompt) {
  return new Promise((resolve) => {
    ui.notifications.info(prompt);
    const done = (p) => { canvas.stage.off("pointerdown", onDown); document.removeEventListener("keydown", onKey); resolve(p); };
    const onDown = (ev) => done(ev.button === 2 ? null : ev.getLocalPosition(canvas.stage));
    const onKey = (ev) => { if (ev.key === "Escape") done(null); };
    canvas.stage.on("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
  });
}

async function chooseOne(title, options) {
  if (options.length === 1) return options[0].value;
  return foundry.applications.api.DialogV2.prompt({
    window: { title },
    content: `<div class="form-group"><select name="v">${options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select></div>`,
    ok: { label: "Choose", callback: (_e, b) => b.form.elements.v.value },
    rejectClose: false,
  });
}

/* ---------- Running a card ---------- */

/**
 * Do what a card says. ctx: { deck, source:{name,img,description}, actor, token, targets:[Token] }.
 * Returns { ok, note }: ok=false means nothing happened (the card isn't spent).
 */
export async function automate(ctx) {
  const spec = specFor(ctx.deck, ctx.source.name);
  if (!spec) return { ok: true, note: "" };
  const { actor, token, source } = ctx;
  const target = ctx.targets?.[0] ?? null;
  const lvl = levelOf(actor);
  switch (spec.do) {
    case "manual":
      return { ok: true, note: "The GM rules this card." };

    case "rider": {
      const rider = { on: spec.on, uses: spec.uses ?? 1 };
      for (const k of ["bonus", "adv", "disadv", "min20", "double", "autoHit", "penalty", "defendDisadv"]) if (spec[k] != null) rider[k] = spec[k];
      await addEffects(actor, effectData(source, { rider, untilNextTurn: spec.until === "endNextTurn", actor }));
      return { ok: true, note: spec.until ? `${actor.name} is empowered until the end of their next turn.` : `Ready on ${actor.name}'s next roll.` };
    }

    case "heal": {
      const who = spec.who === "target" && target ? target.actor : actor;
      const { total } = await rollAmount(spec.formula, actor);
      await heal(who, total);
      return { ok: true, note: `${who.name} regains <strong>${total}</strong> HP.` };
    }

    case "temp": {
      const { total } = await rollAmount(spec.formula, actor);
      const list = spec.who === "allies30" ? alliesNear(token, 30).map((t) => t.actor) : [actor];
      if (!list.includes(actor)) list.unshift(actor);
      for (const a of list) await giveTemp(a, total);
      return { ok: true, note: `<strong>${total}</strong> temporary HP for ${list.map((a) => esc(a.name)).join(", ")}.` };
    }

    case "hitDice": {
      let spent = 0;
      for (let i = 0; i < spec.n; i++) {
        if (hpOf(actor).value >= hpOf(actor).max) break;
        const r = await actor.rollHitDie({}, { configure: false }).catch(() => null);
        if (!r) break;
        spent++;
      }
      return spent ? { ok: true, note: `${actor.name} spends ${spent} Hit ${spent === 1 ? "Die" : "Dice"}.` } : { ok: false, note: `${actor.name} has no Hit Dice to spend, or is at full HP.` };
    }

    case "shortRest": {
      for (const a of party()) await write({ op: "shortRest", uuid: a.uuid });
      return { ok: true, note: "The whole party takes a short rest." };
    }

    case "restoreAll": {
      for (const a of party()) {
        const data = { "system.attributes.hp.value": hpOf(a).max };
        for (const [k, s] of Object.entries(a.system.spells ?? {})) if (s?.max) data[`system.spells.${k}.value`] = s.max;
        const temp = Number(withLevel(spec.temp, levelOf(a)).split("*").reduce((x, y) => x * Number(y), 1)) || 0;
        if (temp > (Number(hpOf(a).temp) || 0)) data["system.attributes.hp.temp"] = temp;
        await write({ op: "update", uuid: a.uuid, data });
      }
      return { ok: true, note: "The party regains all hit points and spell slots, and gains temporary hit points." };
    }

    case "slot": {
      const spent = Object.entries(actor.system.spells ?? {})
        .map(([k, s]) => ({ k, s, lvl: k === "pact" ? Number(s.level) : Number(k.replace("spell", "")) }))
        .filter(({ s, lvl }) => s?.max && s.value < s.max && lvl >= 1 && lvl <= spec.maxLevel)
        .sort((a, b) => (spec.pick === "lowest" ? a.lvl - b.lvl : b.lvl - a.lvl));
      if (!spent.length) return { ok: true, note: `${actor.name} has no spent spell slot to regain: the GM restores one use of a class feature instead.` };
      const { k, s, lvl } = spent[0];
      await write({ op: "update", uuid: actor.uuid, data: { [`system.spells.${k}.value`]: s.value + 1 } });
      return { ok: true, note: `${actor.name} regains a level ${lvl} spell slot.` };
    }

    case "stabilize": {
      const who = target?.actor ?? actor;
      if (hpOf(who).value > 0) { ui.notifications.warn(`${who.name} isn't at 0 HP. Target a creature at 0 HP.`); return { ok: false }; }
      await heal(who, 1);
      return { ok: true, note: `${who.name} is stable and back up with 1 HP.` };
    }

    case "revive": {
      const who = target?.actor;
      if (!who || hpOf(who).value > 0) { ui.notifications.warn("Target a creature that has died (0 HP)."); return { ok: false }; }
      await heal(who, 1);
      return { ok: true, note: `${who.name} returns to life with 1 HP.` };
    }

    case "ward0": {
      if (hpOf(actor).value <= 0) { await heal(actor, 1); return { ok: true, note: `${actor.name} is back up with 1 HP.` }; }
      await addEffects(actor, effectData(source, { extra: { ward0: true } }));
      return { ok: true, note: `The next time ${actor.name} would drop to 0 HP, they drop to 1 instead.` };
    }

    case "cleanse": {
      const who = spec.which === "all" || spec.who === "self" ? actor : (target?.actor ?? actor);
      const conditions = spec.which === "all" || spec.list === "any" ? Object.keys(CONFIG.DND5E.conditionTypes) : spec.list;
      const active = conditions.filter((s) => who.statuses.has(s));
      let removed = [];
      if (spec.which === "all") removed = active;
      else if (active.length) {
        const pick = await chooseOne(`${source.name}: end which condition?`, active.map((s) => ({ value: s, label: CONFIG.DND5E.conditionTypes[s]?.name ?? s })));
        if (!pick) return { ok: false };
        removed = [pick];
      }
      for (const s of removed) {
        // Exhaustion is a level on the actor, not a plain status.
        if (s === "exhaustion") await write({ op: "update", uuid: who.uuid, data: { "system.attributes.exhaustion": 0 } });
        else await write({ op: "status", uuid: who.uuid, id: s, active: false });
      }
      if (spec.which === "all" && Number(who.system.attributes.exhaustion) > 0) { await write({ op: "update", uuid: who.uuid, data: { "system.attributes.exhaustion": 0 } }); removed.push("exhaustion"); }
      let note = removed.length ? `${who.name}: ${removed.map((s) => CONFIG.DND5E.conditionTypes[s]?.name ?? s).join(", ")} ended.` : `${who.name} has no condition this card can end.`;
      if (spec.heal) { const { total } = await rollAmount(spec.heal, actor); await heal(who, total); note += ` Regains <strong>${total}</strong> HP.`; }
      if (spec.which !== "all" && !active.length) ui.notifications.warn(note);
      if (spec.which !== "all" && !active.length) return { ok: false, note };
      return { ok: true, note };
    }

    case "move": {
      if (!token) { ui.notifications.warn(`${actor.name} has no token on this scene.`); return { ok: false }; }
      const feet = spec.feet === "speed" ? Number(actor.system.attributes.movement?.walk ?? actor.system.attributes.movement?.speeds?.walk ?? 30) || 30 : spec.feet;
      for (let tries = 0; tries < 3; tries++) {
        const p = await pickPoint(`${source.name}: click where ${actor.name} goes (up to ${feet} ft). Esc or right-click cancels.`);
        if (!p) return { ok: false };
        const d = canvas.grid.measurePath([token.center, p]).distance;
        if (d > feet) { ui.notifications.warn(`That's ${Math.round(d)} ft away: ${source.name} reaches ${feet} ft.`); continue; }
        const tl = canvas.grid.getTopLeftPoint(p);
        await write({ op: "update", uuid: token.document.uuid, data: { x: tl.x, y: tl.y }, options: { teleport: true, animate: false } });
        return { ok: true, note: `${actor.name} moves ${Math.round(d)} ft without provoking opportunity attacks.` };
      }
      return { ok: false };
    }

    case "light": {
      if (!token) { ui.notifications.warn(`${actor.name} has no token on this scene.`); return { ok: false }; }
      const previous = token.document.toObject().light;
      await write({ op: "update", uuid: token.document.uuid, data: { "light.bright": Math.max(spec.bright, previous.bright ?? 0), "light.dim": Math.max(spec.dim, previous.dim ?? 0) } });
      await addEffects(actor, effectData(source, { seconds: spec.seconds, extra: { light: { token: token.document.uuid, previous } } }));
      return { ok: true, note: `${spec.bright ? "Light" : "Dim light"} shines from ${actor.name}'s hand for 1 hour.` };
    }

    case "timed": {
      const list = spec.who === "party" ? party() : spec.who === "selfTarget" && target?.actor ? [actor, target.actor] : [actor];
      for (const a of list) await addEffects(a, effectData({ ...source, description: spec.label }, { seconds: spec.seconds, changes: spec.changes ?? [] }));
      return { ok: true, note: `${spec.label}: ${list.map((a) => esc(a.name)).join(", ")}.` };
    }

    case "help": {
      const who = target?.actor;
      if (!who || who === actor) { ui.notifications.warn("Target the ally you're helping."); return { ok: false }; }
      await addEffects(who, effectData(source, { rider: { on: ["attack", "check"], adv: true, uses: 1 } }));
      return { ok: true, note: `${who.name} has advantage on their next attack roll or ability check.` };
    }

    case "omen": {
      if (!token) { ui.notifications.warn(`${actor.name} has no token on this scene.`); return { ok: false }; }
      const foes = hostilesNear(token, spec.feet);
      const lines = [];
      for (const t of foes) {
        const rolls = await t.actor.rollSavingThrow({ ability: spec.ability, target: spec.dc }, { configure: false }, { data: { flags: { [MOD]: { auto: true } } } });
        const total = (Array.isArray(rolls) ? rolls[0] : rolls)?.total ?? 0;
        if (total >= spec.dc) { lines.push(`${esc(t.name)} resists`); continue; }
        await addEffects(t.actor, effectData(source, { name: `${CONFIG.DND5E.conditionTypes[spec.status]?.name ?? spec.status} (${source.name})`, statuses: [spec.status], untilNextTurn: true, actor: t.actor }));
        lines.push(`${esc(t.name)} is <strong>${spec.status}</strong>`);
      }
      return { ok: true, note: foes.length ? lines.join("; ") + "." : "No enemies within range." };
    }

    case "cripple": {
      const who = target?.actor;
      if (!who || who === actor) { ui.notifications.warn("Target the creature to cripple."); return { ok: false }; }
      if (token && distance(token, target) > spec.feet) { ui.notifications.warn(`${target.name} is more than ${spec.feet} ft away.`); return { ok: false }; }
      await addEffects(who, effectData(source, {
        rider: { on: ["attack", "check"], disadv: true, uses: 0 }, untilNextTurn: true, actor: who,
        changes: [{ key: "system.attributes.movement.speeds.walk", type: "override", value: "0", phase: "final" }],
      }));
      return { ok: true, note: `${who.name}: speed 0 and disadvantage on attacks and ability checks until the end of its next turn.` };
    }
  }
  return { ok: true, note: "" };
}

export function hasAutomation(deck, name) {
  const s = specFor(deck, name);
  return !!s && s.do !== "manual";
}

/** Context for a card used by an actor (Prosperity) or played on a creature (Threat). */
export function contextFor(deck, item, actor, token = null) {
  return {
    deck, actor, token: token ?? tokenOf(actor),
    source: { name: item.name, img: item.img, description: item.system?.description?.value ?? "" },
    targets: [...game.user.targets],
  };
}
