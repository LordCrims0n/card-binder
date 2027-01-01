import { WHEEL, EXCHANGE_COST, DECK_BASE, nextTier } from "./rules.js";
import { MOD, ensureBinder, isPlayerCharacter, isCard, locationOf, unlockedSlots, slottedCards, isSlotted, qtyOf, splitSlotted, guardFromImport, guardHeldCards } from "./data.js";
import { syncPersistent, collectLoose, useAllowed, slotCard, removeCard, trashCard, useCard, toPocket, cashIn } from "./actions.js";
import { BinderWindow, rerenderBinder, addBinderButton } from "./binder-window.js";
import { onChatMessage, grantVouchers, promptVouchers, promptMassVouchers, grantMany, addMassVoucherButton, showVouchers, wallet } from "./vouchers.js";
import { onGM, listenRemote } from "./remote.js";
import { exchangeShards, exchangeVouchers, promptExchange, handlePage, pageSlot } from "./upgrades.js";
import { enforceLimit, enforceDeck, patchGachaWhenReady, decorateGacha, decorateReveal, addGachaButton, renameGachaText } from "./gacha.js";
import { registerAutomationHooks, listenSocket } from "./automation/engine.js";
import { ThreatHand, threatActor, ensureThreatActor, onThreatChat, grantThreat, promptThreat, openThreatGacha, playThreat, addThreatButton } from "./threat.js";

const iAmGM = () => game.user === game.users.activeGM;

function registerSettings() {
  game.settings.register(MOD, "roundCap", {
    name: "Cards per round", hint: "How many cards a character may use in one combat round. No limit outside combat.",
    scope: "world", config: true, type: Number, default: 3,
  });
  game.settings.register(MOD, "natVouchers", {
    name: "Natural 20s pay a voucher", hint: "Every natural 20 a player character rolls (kept die only) pays 1 voucher of a random tier (Common 50%, Uncommon 20%, Rare 10%, Special 10%, Epic 5%, Heroic 2.5%, Mythic 1.2%, Relic 0.7%, Legendary 0.4%, Celestial 0.2%).",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MOD, "massSkip", { scope: "world", config: false, type: Array, default: [] });
  game.settings.register(MOD, "shardCost", {
    name: "Heroic Vouchers per Binder Shard", hint: "How many Heroic Vouchers one Binder Shard costs in the binder's Exchange.",
    scope: "world", config: true, type: Number, default: 1,
  });
  const named = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  for (const [tier, cost] of Object.entries(EXCHANGE_COST)) {
    game.settings.register(MOD, `exchange-${tier}`, {
      name: `${named(tier)} Vouchers per ${named(nextTier(tier))} Voucher`, hint: `How many ${named(tier)} Vouchers buy 1 ${named(nextTier(tier))} Voucher in the binder's Exchange.`,
      scope: "world", config: true, type: Number, default: cost,
    });
  }
  game.settings.register(MOD, "limitCap", {
    name: "Cards per rare tier", hint: "How many cards each of Special, Mythic, Relic, Legendary and Celestial a character may hold at once (Deck and slots). Extras turn back into their voucher.",
    scope: "world", config: true, type: Number, default: 1,
  });
  game.settings.register(MOD, "deckCap", {
    name: "Deck size", hint: "How many unslotted Prosperity Cards a character can hold before any upgrades. Each unlocked Arcana Page adds 1. Slotted cards and voucher cards don't count. Extras turn back into their voucher.",
    scope: "world", config: true, type: Number, default: DECK_BASE,
    onChange: () => game.actors.forEach(rerenderBinder),
  });
  game.settings.register(MOD, "threatVouchers", {
    name: "Threat Vouchers from natural 1s and 20s", hint: "Every natural 1 a player rolls and every natural 20 a GM rolls (kept die only) gives the GM 1 Threat Voucher for the Threat gacha.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MOD, "hideCards", {
    name: "Hide binder cards from the inventory list", hint: "Cards in the Prosperity Card Binder (Deck or slots) only show in the binder window.",
    scope: "world", config: true, type: Boolean, default: true,
    onChange: () => game.actors.forEach((a) => a.sheet?.rendered && a.sheet.render()),
  });
}

async function provisionBinders() {
  if (!iAmGM()) return;
  for (const actor of game.actors) {
    if (!isPlayerCharacter(actor)) continue;
    await ensureBinder(actor);
    await guardHeldCards(actor);
    await collectLoose(actor);
    // Special cards placed across the base slots (v1.1) move into The Wheel; cards in locked slots go back to the Deck.
    const open = [...unlockedSlots(actor), WHEEL];
    const fix = slottedCards(actor).flatMap((c) => {
      const loc = locationOf(c);
      if (loc.span > 1) return [{ _id: c.id, [`flags.${MOD}.loc`]: { where: "slot", slot: WHEEL } }];
      return (loc.parts?.length ? loc.parts.every((p) => open.includes(p.slot)) : open.includes(loc.slot)) ? [] : [{ _id: c.id, [`flags.${MOD}.loc`]: { where: "pocket" } }];
    });
    if (fix.length) {
      await actor.updateEmbeddedDocuments("Item", fix);
      for (const f of fix) await syncPersistent(actor.items.get(f._id)); // a buff ends when its card goes back to the Deck
    }
  }
}

/** Binder button beside the rest buttons, and hidden card rows, on a character sheet. */
function decorateSheet(app, element) {
  const actor = app.document;
  if (actor?.documentName !== "Actor" || actor.type !== "character") return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  // A small book button next to Short Rest / Long Rest in the sheet header (visible on every tab).
  const rests = root?.querySelector(".sheet-header-buttons");
  if (rests && !rests.querySelector(".cb-open")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cb-open gold-button";
    btn.dataset.tooltip = "Prosperity Card Binder";
    btn.setAttribute("aria-label", "Prosperity Card Binder");
    btn.innerHTML = `<i class="fa-solid fa-book-open" inert></i>`;
    btn.addEventListener("click", (e) => { e.preventDefault(); BinderWindow.open(actor); });
    rests.appendChild(btn);
  }
  const inv = root?.querySelector(".tab[data-tab='inventory'], section[data-tab='inventory']");
  if (inv && game.settings.get(MOD, "hideCards")) {
    inv.querySelectorAll("[data-item-id]").forEach((row) => {
      const it = actor.items.get(row.dataset.itemId);
      if (it && isCard(it) && locationOf(it)) row.classList.add("cb-hidden");
    });
  }
}

/** Arriving cards are settled one at a time, so several at once are each checked against the Deck as it then stands. */
let settling = Promise.resolve();
function settle(fn) {
  settling = settling.then(fn).catch((err) => console.error("Card Binder |", err));
  return settling;
}

async function settleArrival(actor, item) {
  if (!actor.items.has(item.id)) return;
  if (await enforceLimit(actor, item) || await enforceDeck(actor, item)) return;
  // Every arriving card starts in the Deck, even a copy of a card that was slotted somewhere else.
  if (locationOf(item)?.where !== "pocket") {
    await item.setFlag(MOD, "loc", { where: "pocket" });
    ui.notifications.info(`${item.name} went into ${actor.name}'s Deck.`);
  }
  await syncPersistent(item);
}

/** The gacha stacks a duplicate onto the card already held: keep slots to one copy and the Deck to its limit. */
async function settleStack(actor, item) {
  if (!actor.items.has(item.id)) return;
  if (isSlotted(item)) await splitSlotted(item);
  else await enforceDeck(actor, item);
}

function registerHooks() {
  Hooks.on("createActor", (actor) => { if (iAmGM() && isPlayerCharacter(actor)) ensureBinder(actor); });
  Hooks.on("updateActor", (actor, changes) => {
    if (iAmGM() && "ownership" in changes && isPlayerCharacter(actor)) settle(async () => { await ensureBinder(actor); await collectLoose(actor); });
    rerenderBinder(actor);
  });

  Hooks.on("preCreateItem", guardFromImport);

  // New cards on a player character go into the binder's pocket.
  Hooks.on("createItem", (item, options, userId) => {
    const actor = item.parent;
    if (actor) rerenderBinder(actor);
    if (userId !== game.user.id || !isPlayerCharacter(actor)) return;
    if (pageSlot(item) != null) return handlePage(item);
    if (!isCard(item)) return;
    settle(() => settleArrival(actor, item));
  });
  Hooks.on("preUpdateItem", (item, changes, options) => {
    const qty = foundry.utils.getProperty(changes, "system.quantity");
    if (isCard(item) && qty > qtyOf(item)) options.cbStacked = true;
  });
  Hooks.on("updateItem", (item, changes, options, userId) => {
    const actor = item.parent;
    if (!actor) return;
    rerenderBinder(actor);
    if (options.cbStacked && userId === game.user.id && isPlayerCharacter(actor)) settle(() => settleStack(actor, item));
  });
  Hooks.on("deleteItem", (item) => item.parent && rerenderBinder(item.parent));
  for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, (item) => { if (item.parent && item.parent === threatActor()) ThreatHand.rerender(); });
  Hooks.on("getSceneControlButtons", addMassVoucherButton);
  Hooks.on("getSceneControlButtons", addThreatButton);
  Hooks.on("getSceneControlButtons", addBinderButton);
  Hooks.on("getSceneControlButtons", addGachaButton);
  Hooks.on("updateCombat", (combat, changes) => {
    if ("round" in changes) combat.combatants.forEach((c) => c.actor && rerenderBinder(c.actor));
  });

  // Cards are only used from the binder.
  Hooks.on("dnd5e.preUseActivity", (activity) => {
    const item = activity?.item;
    if (!isCard(item) || useAllowed(item)) return;
    ui.notifications.warn(`${item.name}: slot it in your Card Binder and use it from there.`);
    return false;
  });

  Hooks.on("renderActorSheetV2", decorateSheet);
  Hooks.on("renderApplicationV2", decorateGacha);
  Hooks.on("renderApplicationV2", decorateReveal);
  for (const h of ["createSetting", "updateSetting"]) Hooks.on(h, refreshBinders); // open binders show new balances at once
  Hooks.on("getHeaderControlsDocumentSheetV2", (app, controls) => {
    const actor = app.document;
    if (!game.user.isGM || actor?.documentName !== "Actor" || actor.type !== "character") return;
    controls.push({ icon: "fa-solid fa-book-open", label: "Give Prosperity Card Binder", action: "cbGiveBinder", onClick: () => ensureBinder(actor) });
    controls.push({ icon: "fa-solid fa-ticket", label: "Give vouchers", action: "cbGiveVouchers", onClick: () => promptVouchers(actor) });
  });

  Hooks.on("createChatMessage", onChatMessage);
  Hooks.on("createChatMessage", onThreatChat);
  registerAutomationHooks();
}

/** What the GM's game does when a player asks. Each one checks the balance or card again before changing anything. */
function registerJobs() {
  const withItem = (fn) => (actor, { itemId }) => { const item = actor.items.get(itemId); return item ? fn(actor, item) : false; };
  onGM("exchange", (actor, { tier, n }) => exchangeVouchers(actor, tier, n));
  onGM("shards", (actor, { n }) => exchangeShards(actor, n));
  onGM("cashIn", withItem(cashIn));
  onGM("limit", withItem(enforceLimit));
  onGM("deck", withItem(enforceDeck));
  onGM("page", withItem((actor, item) => (pageSlot(item) == null ? false : handlePage(item))));
}

const isWallet = (setting) => setting?.key === "glitchsmith-lib.currency.wallets";
const refreshBinders = (setting) => { if (isWallet(setting)) game.actors.forEach(rerenderBinder); };

function init() {
  registerSettings();
  registerHooks();
  registerJobs();
  const api = { MOD, BinderWindow, open: (a) => BinderWindow.open(a), ensureBinder, slotCard, removeCard, trashCard, useCard, toPocket, grantVouchers, promptVouchers, promptMassVouchers, grantMany, showVouchers, wallet, exchangeShards, exchangeVouchers, promptExchange, cashIn,
    threat: { open: () => ThreatHand.open(), gacha: openThreatGacha, grant: grantThreat, prompt: promptThreat, play: playThreat, actor: threatActor } };
  const mod = game.modules.get(MOD);
  if (mod) mod.api = api;
  globalThis.CardBinder = api;
}

async function ready() {
  patchGachaWhenReady();
  listenSocket();
  listenRemote();
  await provisionBinders();
  if (iAmGM()) await ensureThreatActor();
}

if (globalThis.game?.ready) { init(); ready(); }
else {
  Hooks.once("init", init);
  Hooks.once("i18nInit", () => renameGachaText());
  Hooks.once("ready", ready);
}
