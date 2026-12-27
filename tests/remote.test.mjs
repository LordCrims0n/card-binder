import { test } from "node:test";
import assert from "node:assert/strict";

/* A player and a GM on one fake socket. As in the real library, only a GM may change balances. */
const player = { id: "p", isGM: false }, gm = { id: "g", isGM: true };
let funds = {}, chats = [], warnings = [], online = true, breakCredit = false;
const listeners = [];
globalThis.foundry = { applications: { api: { ApplicationV2: class {} }, instances: new Map() }, utils: {} };
globalThis.ui = { notifications: { warn: (m) => warnings.push(m), info() {}, error: (m) => warnings.push(m) } };
globalThis.ChatMessage = { create: async (m) => chats.push(m.content), getSpeaker: () => ({}) };
const currency = {
  getCurrency: () => ({}), getBalance: (_a, id) => funds[id] ?? 0,
  modifyBalance: async (_a, id, n) => {
    if (!game.user.isGM) return { success: false, error: "GM only" };
    if (breakCredit && n > 0 && id === "voucher-uncommon") return { success: false };
    funds[id] = (funds[id] ?? 0) + n; return { success: true };
  },
};
const actor = { id: "a", name: "Player Character", items: new Map(), testUserPermission: (u) => u.id === "p" };
actor.items.find = () => undefined; actor.items.filter = () => [];
globalThis.game = {
  user: player, users: { get: (id) => ({ p: player, g: gm, x: { id: "x" } })[id], get activeGM() { return online ? gm : null; } },
  actors: { get: () => actor }, settings: { get: () => undefined },
  modules: new Map([["glitchsmith-lib", { api: { currency } }]]),
  socket: {
    on: (_c, f) => listeners.push(f),
    // The message lands on the other person's computer.
    emit: (_c, msg) => setTimeout(() => { const from = game.user.id; game.user = msg.cbAsk ? gm : player; listeners.forEach((f) => f(msg, msg.cbAsk ? (msg.fake ?? "p") : from)); }, 1),
  },
};
const { listenRemote, onGM } = await import("../scripts/remote.js");
const { exchangeVouchers } = await import("../scripts/upgrades.js");
const { cashIn } = await import("../scripts/actions.js");
const { grantVouchers, voucherTable } = await import("../scripts/vouchers.js");
globalThis.CardBinder = { grantVouchers };
onGM("exchange", (a, d) => exchangeVouchers(a, d.tier, d.n));
onGM("cashIn", (a, d) => cashIn(a, a.items.get(d.itemId)));
listenRemote();
const reset = (f) => { funds = f; chats = []; warnings = []; game.user = player; };

test("a player's trades really move the vouchers", async () => {
  reset({ "voucher-common": 21 });
  for (let i = 0; i < 5; i++) assert.equal(await exchangeVouchers(actor, "common", 1), true);
  assert.equal(await exchangeVouchers(actor, "common", 4), true);
  assert.deepEqual(funds, { "voucher-common": 3, "voucher-uncommon": 9 });
  assert.equal(chats.length, 6);
  assert.match(voucherTable(actor), /Uncommon Voucher<\/span><strong>9<\/strong>/);
  assert.match(voucherTable(actor), /cb-none"[^>]*><i[^>]*><\/i><span>Epic Voucher<\/span><strong>0</);
});

test("two trades at once can't spend the same vouchers", async () => {
  reset({ "voucher-common": 3 });
  const done = await Promise.all([exchangeVouchers(actor, "common", 1), exchangeVouchers(actor, "common", 1)]);
  assert.deepEqual(done.filter(Boolean).length, 1);
  assert.deepEqual(funds, { "voucher-common": 1, "voucher-uncommon": 1 });
});

test("with no GM online nothing changes and nothing is announced", async () => {
  reset({ "voucher-common": 4 }); online = false;
  assert.equal(await exchangeVouchers(actor, "common", 1), false);
  online = true;
  assert.deepEqual(funds, { "voucher-common": 4 }); assert.equal(chats.length, 0); assert.match(warnings[0], /GM must be logged in/);
});

test("if the new voucher can't be added, the spent ones come back", async () => {
  reset({ "voucher-common": 4 }); breakCredit = true;
  assert.equal(await exchangeVouchers(actor, "common", 1), false);
  breakCredit = false;
  assert.equal(funds["voucher-common"], 4); assert.equal(chats.length, 0);
});

test("cashing in pays the voucher before the card is used up", async () => {
  reset({});
  const item = { id: "v", name: "Rare Voucher", system: {}, flags: { "card-binder": { card: { tier: "rare", kind: "voucher" } } }, async delete() { actor.items.delete("v"); } };
  actor.items.set("v", item);
  assert.equal(await cashIn(actor, item), true);
  assert.deepEqual(funds, { "voucher-rare": 1 }); assert.equal(actor.items.has("v"), false);
});

test("players can't spend from someone else's character", async () => {
  reset({ "voucher-common": 4 });
  game.socket.emit("", { cbAsk: "exchange", id: "1", user: "x", fake: "x", actorId: "a", data: { tier: "common", n: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(funds, { "voucher-common": 4 });
});
