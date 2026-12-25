import { WHEEL } from "./rules.js";
import { MOD, ensureBinder, isPlayerCharacter, isCard, locationOf, unlockedSlots, slottedCards } from "./data.js";
import { syncPersistent, useAllowed, slotCard, removeCard, useCard, toPocket, cashIn } from "./actions.js";
import { BinderWindow, rerenderBinder } from "./binder-window.js";
import { onChatMessage, grantVouchers, promptVouchers, voucherCurrencyId } from "./vouchers.js";
import { exchangeShards, promptExchange, handlePage, pageSlot } from "./upgrades.js";

const iAmGM = () => game.user === game.users.activeGM;

function registerSettings() {
  game.settings.register(MOD, "roundCap", {
    name: "Cards per round", hint: "How many cards a character may use in one combat round. No limit outside combat.",
    scope: "world", config: true, type: Number, default: 3,
  });
  game.settings.register(MOD, "natVouchers", {
    name: "Natural 20s pay a Prosperity Voucher", hint: "Every natural 20 a player character rolls (kept die only) pays 1 voucher.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MOD, "voucherCurrency", {
    name: "Voucher currency id", hint: "Unboxing the Mystery special currency used for vouchers. Leave blank to use the one named \"Prosperity Voucher\".",
    scope: "world", config: true, type: String, default: "",
  });
  game.settings.register(MOD, "shardRate", {
    name: "Vouchers per Binder Shard", hint: "How many Prosperity Vouchers one Binder Shard costs in the binder's Exchange.",
    scope: "world", config: true, type: Number, default: 5,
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
    // Special cards placed across the base slots (v1.1) move into The Wheel; cards in locked slots go back to the Deck.
    const open = [...unlockedSlots(actor), WHEEL];
    const fix = slottedCards(actor).flatMap((c) => {
      const loc = locationOf(c);
      if (loc.span > 1) return [{ _id: c.id, [`flags.${MOD}.loc`]: { where: "slot", slot: WHEEL } }];
      return open.includes(loc.slot) ? [] : [{ _id: c.id, [`flags.${MOD}.loc`]: { where: "pocket" } }];
    });
    if (fix.length) await actor.updateEmbeddedDocuments("Item", fix);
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

function registerHooks() {
  Hooks.on("createActor", (actor) => { if (iAmGM() && isPlayerCharacter(actor)) ensureBinder(actor); });
  Hooks.on("updateActor", (actor, changes) => {
    if (iAmGM() && "ownership" in changes && isPlayerCharacter(actor)) ensureBinder(actor);
    rerenderBinder(actor);
  });

  // New cards on a player character go into the binder's pocket.
  Hooks.on("createItem", async (item, options, userId) => {
    const actor = item.parent;
    if (actor) rerenderBinder(actor);
    if (userId !== game.user.id || !isPlayerCharacter(actor)) return;
    if (pageSlot(item) != null) return handlePage(item);
    if (!isCard(item)) return;
    // Every arriving card starts in the Deck, even a copy of a card that was slotted somewhere else.
    if (locationOf(item)?.where !== "pocket") {
      await item.setFlag(MOD, "loc", { where: "pocket" });
      ui.notifications.info(`${item.name} went into ${actor.name}'s Deck.`);
    }
    await syncPersistent(item);
  });
  Hooks.on("updateItem", (item) => item.parent && rerenderBinder(item.parent));
  Hooks.on("deleteItem", (item) => item.parent && rerenderBinder(item.parent));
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
  Hooks.on("getHeaderControlsDocumentSheetV2", (app, controls) => {
    const actor = app.document;
    if (!game.user.isGM || actor?.documentName !== "Actor" || actor.type !== "character") return;
    controls.push({ icon: "fa-solid fa-book-open", label: "Give Prosperity Card Binder", action: "cbGiveBinder", onClick: () => ensureBinder(actor) });
    controls.push({ icon: "fa-solid fa-ticket", label: "Give Prosperity Vouchers", action: "cbGiveVouchers", onClick: () => promptVouchers(actor) });
  });

  Hooks.on("createChatMessage", onChatMessage);
}

function init() {
  registerSettings();
  registerHooks();
  const api = { MOD, BinderWindow, open: (a) => BinderWindow.open(a), ensureBinder, slotCard, removeCard, useCard, toPocket, grantVouchers, promptVouchers, voucherCurrencyId, exchangeShards, promptExchange, cashIn };
  const mod = game.modules.get(MOD);
  if (mod) mod.api = api;
  globalThis.CardBinder = api;
}

async function ready() {
  await provisionBinders();
}

if (globalThis.game?.ready) { init(); ready(); }
else { Hooks.once("init", init); Hooks.once("ready", ready); }
