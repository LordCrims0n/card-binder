import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

/* A tiny stand-in for Foundry, just enough to run the real hooks. */
const hooks = {};
const call = (h, ...a) => (hooks[h] ?? []).forEach((f) => f(...a));
const get = (o, p) => p.split(".").reduce((x, k) => x?.[k], o);
const put = (o, p, v) => { const ks = p.split("."); const l = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[l] = v; };
let nextId = 1, funds = {}, granted, warnings, pulls;
const wait = () => new Promise((r) => setTimeout(r, 20));

class Items extends Map {
  filter(f) { return [...this.values()].filter(f); }
  find(f) { return [...this.values()].find(f); }
}
class FakeItem {
  constructor(parent, d) { Object.assign(this, structuredClone(d), { parent, id: `i${nextId++}`, effects: [] }); this.system ??= {}; this.system.quantity ??= 1; }
  getFlag(m, k) { return this.flags?.[m]?.[k]; }
  setFlag(m, k, v) { return this.update({ [`flags.${m}.${k}`]: v }); }
  toObject() { return structuredClone({ _id: this.id, name: this.name, system: this.system, flags: this.flags }); }
  async update(c) {
    const changes = {}; for (const [k, v] of Object.entries(c)) put(changes, k, v);
    const options = {};
    call("preUpdateItem", this, changes, options);
    for (const [k, v] of Object.entries(c)) put(this, k, v);
    call("updateItem", this, changes, options, "gm");
  }
  async delete() { this.parent.items.delete(this.id); call("deleteItem", this); }
}
const makeActor = (unlocked = []) => ({
  id: "a", name: "Babs", documentName: "Actor", type: "character", hasPlayerOwner: true, items: new Items(), unlocked,
  getFlag(_m, k) { return k === "unlocked" ? this.unlocked : undefined; },
  async setFlag(_m, k, v) { this[k] = v; },
  async createEmbeddedDocuments(_t, list) {
    const made = list.map((d) => { const i = new FakeItem(this, d); this.items.set(i.id, i); return i; });
    for (const i of made) call("createItem", i, {}, "gm");
    return made;
  },
});
const card = (name, tier = "common", extra = {}) => ({ name, system: { quantity: 1 }, flags: { "card-binder": { card: { tier, kind: "oneshot" }, ...extra } } });
const pools = { p: { cost: { currencyId: "voucher-common" } } };
class GachaApp { static DEFAULT_OPTIONS = { actions: { "pull-1": () => { pulls++; }, "pull-multi": () => {} } }; async _prepareContext() { return {}; } }

const settings = {};
globalThis.Hooks = { on: (h, f) => (hooks[h] ??= []).push(f), once: (h, f) => (hooks[h] ??= []).push(f) };
globalThis.ui = { notifications: { warn: (m) => warnings.push(m), info() {}, error() {} } };
globalThis.ChatMessage = { create: async () => {}, getSpeaker: () => ({}) };
globalThis.foundry = { utils: { getProperty: get }, applications: { api: { ApplicationV2: class {} }, instances: new Map() } };
globalThis.canvas = {};
const currency = { getCurrency: () => ({}), getBalance: (_a, id) => funds[id] ?? 0, modifyBalance: async (_a, id, n) => { funds[id] = (funds[id] ?? 0) + n; granted[id] = (granted[id] ?? 0) + n; } };
globalThis.game = {
  user: { id: "gm", isGM: true, character: null }, users: { activeGM: null }, actors: Object.assign([], { getName: () => null }), combat: null,
  settings: { register: (_m, k, c) => { settings[k] = c.default; }, get: (m, k) => (k === "gacha-pools" ? pools : settings[k]) },
  modules: new Map([["glitchsmith-lib", { api: { currency } }], ["unboxing-mystery", { api: { GachaApp } }]]),
  socket: { on() {} },
};
await import("../scripts/main.js");
call("init"); call("ready"); await wait();
const { deckCount, deckCap } = await import("../scripts/data.js");
const { slotCard } = await import("../scripts/actions.js");
const DEFAULT_CAP = settings.deckCap;
settings.deckCap = 10; // the tests below fill a 10-card Deck
beforeEach(() => { funds = {}; granted = {}; warnings = []; pulls = 0; });
const fill = async (a, n) => { await a.createEmbeddedDocuments("Item", Array.from({ length: n }, (_, i) => card(`C${i}`))); await wait(); };

test("the 11th card turns back into its voucher; an upgrade makes room", async () => {
  const a = makeActor(); await fill(a, 10);
  assert.equal(deckCount(a), 10);
  await a.createEmbeddedDocuments("Item", [card("Extra", "rare")]); await wait();
  assert.equal(deckCount(a), 10);
  assert.deepEqual(granted, { "voucher-rare": 1 });
  await a.createEmbeddedDocuments("Item", [{ name: "Arcana Page", flags: { "card-binder": { page: 5 } } }]); await wait();
  assert.equal(deckCap(a), 11);
  await a.createEmbeddedDocuments("Item", [card("Extra", "rare")]); await wait();
  assert.equal(deckCount(a), 11);
});

test("several cards at once: only the extras are refunded", async () => {
  const a = makeActor(); await fill(a, 12);
  assert.equal(deckCount(a), 10);
  assert.deepEqual(granted, { "voucher-common": 2 });
});

test("slotted cards don't count", async () => {
  const a = makeActor(); await fill(a, 10);
  await slotCard(a, a.items.find((i) => i.name === "C0"), 0); await wait();
  assert.equal(deckCount(a), 9);
  await a.createEmbeddedDocuments("Item", [card("New")]); await wait();
  assert.equal(deckCount(a), 10);
  assert.deepEqual(granted, {});
});

test("stacked duplicates count, and never pile up in a slot", async () => {
  const a = makeActor(); await fill(a, 9);
  const c = a.items.find((i) => i.name === "C0");
  await c.update({ "system.quantity": 2 }); await wait();
  assert.equal(deckCount(a), 10);
  await c.update({ "system.quantity": 3 }); await wait();
  assert.equal(c.system.quantity, 2);
  assert.deepEqual(granted, { "voucher-common": 1 });
  await slotCard(a, c, 0); await wait();
  assert.equal(c.system.quantity, 1);
  assert.equal(deckCount(a), 9);
  await c.update({ "system.quantity": 2 }); await wait(); // a duplicate stacked onto the slotted card
  assert.equal(c.system.quantity, 1);
  assert.equal(deckCount(a), 10);
});

test("voucher cards take no Deck space", async () => {
  const a = makeActor(); await fill(a, 10);
  const v = card("Common Voucher"); v.flags["card-binder"].card.kind = "voucher";
  await a.createEmbeddedDocuments("Item", [v]); await wait();
  assert.equal(a.items.size, 11);
});

test("the gacha doesn't charge for a pull while the Deck is full", async () => {
  const a = makeActor(); await fill(a, 10);
  game.user.character = a;
  const pull = GachaApp.DEFAULT_OPTIONS.actions["pull-1"];
  pull.call({ _selectedPoolId: "p" });
  assert.equal(pulls, 0); assert.match(warnings[0], /Deck is full/);
  await a.items.find((i) => i.name === "C0").delete();
  pull.call({ _selectedPoolId: "p" });
  assert.equal(pulls, 1);
});

test("Steady Breath ends one chosen condition on the user only", async () => {
  const { automate } = await import("../scripts/automation/engine.js");
  globalThis.CONFIG = { DND5E: { conditionTypes: { poisoned: { name: "Poisoned" }, prone: { name: "Prone" }, exhaustion: { name: "Exhaustion" } } } };
  const who = (name, list) => ({ name, uuid: name, isOwner: true, statuses: new Set(list), system: { attributes: { exhaustion: list.includes("exhaustion") ? 2 : 0 } },
    async toggleStatusEffect(id) { this.statuses.delete(id); }, async update(d) { this.updated = d; } });
  const me = who("Babs", ["poisoned", "prone"]), foe = who("Goblin", ["poisoned"]);
  globalThis.fromUuid = async (u) => ({ Babs: me, Goblin: foe })[u];
  globalThis.fromUuidSync = (u) => ({ Babs: me, Goblin: foe })[u];
  let offered;
  foundry.applications.api.DialogV2 = { prompt: async (o) => { offered = o.content; return "prone"; } };
  const run = (actor) => automate({ deck: "prosperity", source: { name: "Steady Breath" }, actor, targets: [{ actor: foe }] });
  assert.equal((await run(me)).ok, true);
  assert.match(offered, /Poisoned/);
  assert.deepEqual([...me.statuses], ["poisoned"]);
  assert.deepEqual([...foe.statuses], ["poisoned"]);
  const tired = who("Babs", ["exhaustion"]); globalThis.fromUuid = async () => tired;
  assert.equal((await run(tired)).ok, true);
  assert.deepEqual(tired.updated, { "system.attributes.exhaustion": 0 });
  assert.equal((await run(who("Babs", []))).ok, false); // nothing to end: the card isn't spent
});

test("vouchers trade up one tier at a rising price, stopping at Heroic", async () => {
  const { exchangeVouchers, promptExchange } = await import("../scripts/upgrades.js");
  const a = makeActor();
  for (const [from, to, cost] of [["common", "uncommon", 2], ["uncommon", "rare", 4], ["rare", "epic", 6], ["epic", "heroic", 8]]) {
    funds = { [`voucher-${from}`]: cost * 2 - 1 };
    assert.equal(await exchangeVouchers(a, from, 2), false); // one short: nothing changes
    assert.deepEqual(funds, { [`voucher-${from}`]: cost * 2 - 1 });
    assert.equal(await exchangeVouchers(a, from, 1), true);
    assert.deepEqual(funds, { [`voucher-${from}`]: cost - 1, [`voucher-${to}`]: 1 });
  }
  for (const t of ["heroic", "mythic", "special", "celestial", "toString"]) { funds = { [`voucher-${t}`]: 99 }; assert.equal(await exchangeVouchers(a, t, 1), false); }
  for (const n of [0, -1, NaN]) { funds = { "voucher-common": 9 }; assert.equal(await exchangeVouchers(a, "common", n), false); }
  settings["exchange-common"] = 4; funds = { "voucher-common": 4 };
  assert.equal(await exchangeVouchers(a, "common", 1), true); // prices are settings
  settings["exchange-common"] = 2;

  let html; funds = { "voucher-common": 99 };
  foundry.applications.api.DialogV2 = { prompt: async (o) => { html = o.content; return { trade: "shard", n: 1 }; } };
  await promptExchange(a);
  assert.match(html, /value="shard" disabled>1 Heroic Voucher → 1 Binder Shard \(you have 0\)/);
  assert.deepEqual(funds, { "voucher-common": 99 }); // Common Vouchers no longer buy Shards
  funds = { "voucher-common": 3, "voucher-heroic": 1 };
  foundry.applications.api.DialogV2 = { prompt: async (o) => { html = o.content; return { trade: "shard", n: 1 }; } };
  await promptExchange(a);
  assert.match(html, /value="common">2 Common Vouchers → 1 Uncommon Voucher \(you have 3\)/);
  assert.match(html, /value="epic" disabled>8 Epic Vouchers → 1 Heroic Voucher/);
  assert.deepEqual(funds, { "voucher-common": 3, "voucher-heroic": 0, "binder-shard": 1 }); // 1 Heroic buys 1 Shard
});

test("trashing a Deck card destroys one copy, gives nothing back, and asks first", async () => {
  const { trashCard } = await import("../scripts/actions.js");
  let answer = false, asked = 0, during = null;
  foundry.applications.api.DialogV2 = { confirm: async () => { asked++; await during?.(); return answer; } };
  const a = makeActor([1]); await fill(a, 3);
  const [c0, c1, c2] = a.items.filter(() => true);
  assert.equal(await trashCard(a, c0), false); // "No": nothing happens
  assert.equal(deckCount(a), 3);
  answer = true;
  await c0.update({ "system.quantity": 2 }); await wait();
  assert.equal(await trashCard(a, c0), true); await wait();
  assert.equal(c0.system.quantity, 1);
  assert.equal(await trashCard(a, c0), true); await wait();
  assert.equal(a.items.has(c0.id), false);
  assert.equal(deckCount(a), 2);
  assert.deepEqual(granted, {}); // no voucher back
  await slotCard(a, c1, 0); await wait();
  asked = 0;
  assert.equal(await trashCard(a, c1), false); // slotted cards use Remove
  assert.equal(asked, 0);
  during = () => slotCard(a, c2, 1); // slotted while the question was open
  assert.equal(await trashCard(a, c2), false);
  assert.equal(a.items.has(c2.id), true);
});

test("Trail Boots, Pocket Light, Helping Hand and Second Look do what their art says", async () => {
  const { automate } = await import("../scripts/automation/engine.js");
  const { hasAutomation } = await import("../scripts/automation/engine.js");
  game.time = { worldTime: 100 };
  const run = async (name, light) => {
    const effects = [], updates = [];
    const actor = { name: "Babs", uuid: "Babs", isOwner: true, system: {}, async createEmbeddedDocuments(_t, d) { effects.push(...d); } };
    const document = { uuid: "Token", isOwner: true, toObject: () => ({ light }), async update(d) { updates.push(d); } };
    globalThis.fromUuid = async (u) => (u === "Token" ? document : actor);
    globalThis.fromUuidSync = (u) => (u === "Token" ? document : actor);
    assert.equal((await automate({ deck: "prosperity", source: { name }, actor, token: { document }, targets: [] })).ok, true);
    return { effects, updates };
  };
  const boots = await run("Trail Boots");
  assert.deepEqual(boots.effects[0].changes.map((c) => [c.key, c.type, c.value]), [["system.attributes.movement.ignoredDifficultTerrain", "add", "all"]]);
  assert.equal(boots.effects[0].flags["card-binder"].endsAt, 3700);
  const dark = await run("Pocket Light", { bright: 0, dim: 0 });
  assert.deepEqual(dark.updates, [{ "light.bright": 0, "light.dim": 20 }]);
  assert.deepEqual(dark.effects[0].flags["card-binder"].light.previous, { bright: 0, dim: 0 });
  const torch = await run("Pocket Light", { bright: 20, dim: 40 });
  assert.deepEqual(torch.updates, [{ "light.bright": 20, "light.dim": 40 }]); // doesn't dim a torch
  for (const n of ["Helping Hand", "Second Look"]) assert.equal(hasAutomation("prosperity", n), false);
});

test("the token controls' binder button opens the selected character's binder, else the player's own", async () => {
  const { BinderWindow } = await import("../scripts/binder-window.js");
  const controls = { tokens: { tools: {} } };
  call("getSceneControlButtons", controls);
  const { cbBinder, cbGacha } = controls.tokens.tools;
  assert.ok(cbBinder.order < cbGacha.order); // sits above the gacha
  const opened = [], open = BinderWindow.open;
  BinderWindow.open = (a) => opened.push(a);
  const pc = (o = {}) => Object.assign(makeActor(), { isOwner: true }, o);
  const mine = pc(), picked = pc(), notMine = pc({ isOwner: false }), goblin = pc({ type: "npc" });
  const click = (selected, character) => { canvas.tokens = { controlled: selected.map((actor) => ({ actor })) }; game.user.character = character; cbBinder.onChange(); };
  click([picked], mine); click([], mine); click([goblin, notMine], mine);
  assert.deepEqual(opened, [picked, mine, mine]);
  click([goblin], null);
  assert.equal(opened.length, 3); assert.match(warnings.at(-1), /Select a player character/);
  BinderWindow.open = open; canvas.tokens = undefined;
});

test("cards and binders are marked so a D&D Beyond import leaves them alone", async () => {
  const { guardHeldCards } = await import("../scripts/data.js");
  const marked = (i) => i.flags?.ddbimporter?.ignoreItemImport === true;
  const incoming = (d, parent) => { const i = Object.assign(new FakeItem(parent, d), { updateSource(c) { this.flags.ddbimporter = { ...this.flags.ddbimporter, ...c.flags.ddbimporter }; } }); call("preCreateItem", i); return i; };
  const a = makeActor();
  assert.ok(marked(incoming(card("Keen Edge"), a)));
  assert.ok(marked(incoming({ name: "Prosperity Card Binder", flags: { "card-binder": { binder: true } } }, a)));
  assert.ok(!marked(incoming({ name: "Rope", flags: {} }, a))); // ordinary gear still follows D&D Beyond
  assert.ok(!marked(incoming(card("Keen Edge"), null))); // the originals in the Items list stay as they are

  await a.createEmbeddedDocuments("Item", [card("Bulwark"), { name: "Rope", flags: {} }, { ...card("Rally"), flags: { ...card("Rally").flags, ddbimporter: { ignoreItemImport: true } } }]); await wait();
  let sent; a.updateEmbeddedDocuments = async (_t, l) => { sent = l; };
  await guardHeldCards(a);
  assert.deepEqual(sent, [{ _id: a.items.find((i) => i.name === "Bulwark").id, flags: { ddbimporter: { ignoreItemImport: true } } }]);
});

test("cards pulled before a player owned the character move into the Deck once one does", async () => {
  const a = Object.assign(makeActor(), { hasPlayerOwner: false });
  await a.createEmbeddedDocuments("Item", [card("Pocket Light"), card("Minor Defensive Boost")]); await wait();
  assert.equal(deckCount(a), 0);
  game.users.activeGM = game.user;
  call("updateActor", a, { name: "Test2" }); await wait();
  assert.equal(deckCount(a), 0); // still no owner
  a.hasPlayerOwner = true;
  call("updateActor", a, { ownership: {} }); await wait();
  assert.equal(deckCount(a), 2);
  assert.ok(a.items.find((i) => i.flags["card-binder"].binder));

  const full = Object.assign(makeActor(), { hasPlayerOwner: false });
  await full.createEmbeddedDocuments("Item", Array.from({ length: 12 }, (_, i) => card(`L${i}`))); await wait();
  full.hasPlayerOwner = true;
  call("updateActor", full, { ownership: {} }); await wait();
  game.users.activeGM = null;
  assert.equal(deckCount(full), 10);
  assert.equal(full.items.filter((i) => i.flags["card-binder"].card).length, 12); // the extras aren't lost
  assert.deepEqual(granted, {});
});

test("a new character has only The Spark; The Coin's page opens The Coin", async () => {
  const { pageSource } = await import("../scripts/rules.js");
  const a = makeActor(); await fill(a, 2);
  const [c0, c1] = a.items.filter(() => true);
  assert.equal(await slotCard(a, c0, 0), true);
  assert.equal(await slotCard(a, c1, 1), false);
  await a.createEmbeddedDocuments("Item", [{ name: "Arcana Page: The Coin", flags: { "card-binder": { page: 1 } } }]); await wait();
  assert.deepEqual(a.unlocked, [1]);
  assert.equal(await slotCard(a, c1, 1), true);
  await a.createEmbeddedDocuments("Item", [{ name: "Arcana Page: The Coin", flags: { "card-binder": { page: 1 } } }]); await wait();
  assert.deepEqual(funds, { "voucher-common": 1 }); // a second copy gives back what its pack costs
  for (const [page, back] of [[3, "voucher-uncommon"], [5, "binder-shard"]]) {
    funds = {}; const b = makeActor([page]);
    await b.createEmbeddedDocuments("Item", [{ name: "Arcana Page", flags: { "card-binder": { page } } }]); await wait();
    assert.deepEqual(funds, { [back]: 1 });
  }
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(pageSource), ["Common pack", "Common pack", "Uncommon pack", "Uncommon pack", "Arcana Pages pack", "Arcana Pages pack"]);
});

test("by default the Deck holds 6 with only The Spark, 7 after a page", async () => {
  settings.deckCap = DEFAULT_CAP;
  const a = makeActor(); await fill(a, 7);
  assert.equal(deckCount(a), 6);
  assert.deepEqual(granted, { "voucher-common": 1 });
  assert.equal(deckCap(makeActor([1])), 7);
  settings.deckCap = 10;
});

test("a big card joins open neighbours, and frees them all when it goes", async () => {
  const a = makeActor([1, 2]);
  await a.createEmbeddedDocuments("Item", [card("Big", "rare"), card("Small"), card("Second", "rare"), card("Top", "celestial")]); await wait();
  const [big, small, second, top] = ["Big", "Small", "Second", "Top"].map((n) => a.items.find((i) => i.name === n));
  const loc = (i) => i.flags["card-binder"].loc;
  assert.equal(await slotCard(a, big, "0+1"), true);
  assert.deepEqual(loc(big).parts, [{ slot: 0, n: 1 }, { slot: 1, n: 1 }]);
  assert.equal(await slotCard(a, small, 1), false); // full
  assert.equal(await slotCard(a, second, "1+2"), false); // a stale menu choice can't overfill
  assert.equal(await slotCard(a, top, 2), false);
  await big.delete();
  assert.equal(await slotCard(a, second, 2), true); // dropped on a slot that's too small alone
  assert.deepEqual(loc(second).parts.map((p) => p.slot), [1, 2]);
  assert.equal(await slotCard(a, small, 0), true);
  assert.equal(loc(small).parts, null);
});

test("the GM gives vouchers to everyone ticked, with one message", async () => {
  const { promptMassVouchers, grantMany } = await import("../scripts/vouchers.js");
  const who = ["Babs", "Benny", "Tester"].map((name, i) => Object.assign(makeActor(), { id: `m${i}`, name }));
  const old = { actors: game.actors, set: game.settings.set, create: ChatMessage.create, mod: currency.modifyBalance };
  const paid = [], chats = []; let html, answer;
  game.actors = [...who, { name: "Goblin", documentName: "Actor", type: "npc" }];
  game.settings.set = async (_m, k, v) => { settings[k] = v; };
  ChatMessage.create = async (m) => { chats.push(m.content); };
  currency.modifyBalance = async (id, cur, n) => { if (id === "m9") return { success: false }; paid.push([id, cur, n]); };
  foundry.applications.api.DialogV2 = { prompt: async (o) => { html = o.content; return answer; } };
  answer = { tier: "rare", n: 2, reason: "the <dragon>", who: ["m0", "m1"] };
  await promptMassVouchers();
  assert.equal((html.match(/ checked/g) ?? []).length, 3); assert.doesNotMatch(html, /Goblin/);
  assert.deepEqual(paid, [["m0", "voucher-rare", 2], ["m1", "voucher-rare", 2]]);
  assert.equal(chats.length, 1); assert.match(chats[0], /2 Rare Vouchers.*the &lt;dragon&gt;/); assert.match(chats[0], /Babs, Benny/);
  answer = null; await promptMassVouchers(); // closed: nothing given, and Tester stays unticked
  assert.equal((html.match(/ checked/g) ?? []).length, 2); assert.equal(paid.length, 2);
  answer = { tier: "rare", n: 1, reason: "", who: [] }; await promptMassVouchers(); assert.equal(paid.length, 2);
  assert.deepEqual(await grantMany([who[0], Object.assign(makeActor(), { id: "m9", name: "Broken" })], 1, "common"), ["Babs"]);
  game.user.isGM = false; assert.deepEqual(await grantMany(who, 1, "common"), []); game.user.isGM = true;
  game.actors = old.actors; game.settings.set = old.set; ChatMessage.create = old.create; currency.modifyBalance = old.mod;
});
