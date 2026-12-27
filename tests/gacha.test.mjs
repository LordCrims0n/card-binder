import test from "node:test";
import assert from "node:assert/strict";

const unboxing = {};
globalThis.foundry ??= { applications: { api: { ApplicationV2: class {}, DialogV2: class {}, HandlebarsApplicationMixin: (c) => c } }, utils: {} };
globalThis.game = { user: { isGM: false }, modules: new Map([["unboxing-mystery", unboxing]]), settings: { get: () => ({}) } };
const { patchGachaWhenReady, addGachaButton } = await import("../scripts/gacha.js");

const makeApp = () => {
  class GachaApp {
    static DEFAULT_OPTIONS = { actions: { "pull-1": () => "pulled", "pull-multi": () => "pulled" } };
    async _prepareContext() { return { pools: [{ id: "pool-prosperity-common" }, { id: "pool-threat" }] }; }
  }
  return GachaApp;
};

test("the gacha is patched even when Unboxing loads after the binder", async () => {
  delete unboxing.api;
  const GachaApp = makeApp();
  const done = patchGachaWhenReady({ tries: 50, delay: 2 });
  setTimeout(() => { unboxing.api = { GachaApp }; }, 15);
  assert.equal(await done, true);
  assert.ok(GachaApp.DEFAULT_OPTIONS.actions["pull-1"].cbPatched);
  const ctx = await new GachaApp()._prepareContext();
  assert.deepEqual(ctx.pools.map((p) => p.id), ["pool-prosperity-common"]);
});

test("it gives up quietly if Unboxing never loads", async () => {
  delete unboxing.api;
  assert.equal(await patchGachaWhenReady({ tries: 2, delay: 1 }), false);
});

test("the token controls get a gacha button even when they're built before Unboxing loads", () => {
  let opened = 0;
  delete unboxing.api;
  const controls = { tokens: { tools: {} } };
  addGachaButton(controls);
  unboxing.api = { openGacha: () => opened++ };
  controls.tokens.tools.cbGacha.onChange();
  assert.equal(opened, 1);
});
