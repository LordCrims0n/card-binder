import { overLimit, deckOverflow, LIMITED_TIERS } from "./rules.js";
import { MOD, isCard, cardData, qtyOf, deckCount, deckCap, deckFull } from "./data.js";
import { esc, chat } from "./actions.js";
import { grantVouchers, tierLabel } from "./vouchers.js";
import { askGM } from "./remote.js";
import { isThreatPool, ThreatHand, THREAT_POOL } from "./threat.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const limitCap = () => Number(game.settings.get(MOD, "limitCap")) || 1;

/** Tiers of the Prosperity Cards an actor holds (Deck and slots; voucher cards don't count). */
export function heldTiers(actor, excludeId = null) {
  return actor.items.filter((i) => i.id !== excludeId && isCard(i) && cardData(i).kind !== "voucher").map((i) => cardData(i).tier);
}

/** A card that would go over a tier's limit is turned back into its voucher. Returns true if it was refunded. */
export async function enforceLimit(actor, item) {
  const cd = cardData(item);
  if (!cd || cd.kind === "voucher" || !overLimit(heldTiers(actor, item.id), cd.tier, limitCap())) return false;
  if (!game.user.isGM) return askGM("limit", actor, { itemId: item.id });
  if (!await grantVouchers(actor, 1, `returning ${item.name}`, cd.tier)) return false; // no voucher to give back: keep the card
  await item.delete();
  await chat(actor, `<p><i class="fa-solid fa-hand"></i> <strong>${esc(actor.name)}</strong> can only hold ${limitCap()} ${cap(cd.tier)} card${limitCap() === 1 ? "" : "s"} at a time. <strong>${esc(item.name)}</strong> fades back into a ${esc(tierLabel(cd.tier))}.</p>`);
  return true;
}

/** Copies that don't fit in the Deck turn back into vouchers of their tier. Returns true if the whole card was refunded. */
export async function enforceDeck(actor, item) {
  const cd = cardData(item);
  if (!cd || cd.kind === "voucher") return false;
  const qty = qtyOf(item);
  const limit = deckCap(actor);
  const over = deckOverflow(deckCount(actor, item.id), qty, limit);
  if (!over) return false;
  if (!game.user.isGM) return askGM("deck", actor, { itemId: item.id });
  if (!await grantVouchers(actor, over, `returning ${item.name}`, cd.tier)) return false; // no voucher to give back: keep the card
  if (over < qty) await item.update({ "system.quantity": qty - over });
  else await item.delete();
  await chat(actor, `<p><i class="fa-solid fa-layer-group"></i> <strong>${esc(actor.name)}</strong>'s Deck is full (${limit} cards). <strong>${esc(item.name)}</strong>${over > 1 ? ` ×${over}` : ""} fades back into ${over} ${esc(tierLabel(cd.tier))}${over === 1 ? "" : "s"}.</p>`);
  return over === qty;
}

/* ---------- Unboxing the Mystery's Gacha window ---------- */

/** What players read in Unboxing's window and chat messages: card packs to open, not a gacha to pull. */
export const PACK_TEXT = {
  "Gacha.AppTitle": "Card Packs",
  "Gacha.RevealTitle": "Card Pack",
  "Gacha.Pull1": "Open Card Pack",
  "Gacha.CostPerPull": "Cost per pack",
  "Gacha.NoActorWarn": "Select a token or assign a character to open a card pack.",
  "Gacha.PullFailed": "The card pack didn't open. Please try again.",
  "Gacha.NoPoolsAvailable": "No card packs are available.",
  "Gacha.HistoryTitle": "Card Pack History",
  "Gacha.HistoryEmpty": "No card packs opened yet.",
  "Gacha.HistoryClearConfirm": "Delete all card pack history? This cannot be undone.",
  "Gacha.ChatPulled": "opened a pack: {pool}!",
  "Spectator.WatchingPull": "{name}'s Card Pack",
};

/** Swap in that text once translations have loaded. Keys a later Unboxing version drops are left alone. */
export function renameGachaText(translations = game.i18n?.translations) {
  for (const [key, text] of Object.entries(PACK_TEXT)) {
    const [group, name] = key.split(".");
    const at = translations?.UNBOXING?.[group];
    if (typeof at?.[name] === "string") at[name] = text;
  }
}

const poolOf = (app) => game.settings.get("unboxing-mystery", "gacha-pools")?.[app?._selectedPoolId] ?? null;
const voucherTierOf = (pool) => /^voucher-(.+)$/.exec(pool?.cost?.currencyId ?? "")?.[1] ?? null;
const pullingActor = () => canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character ?? null;

/** Voucher pools pull one at a time, and neither a full Deck nor a held card of a limited tier lets another in. */
export function patchGacha() {
  const GachaApp = game.modules.get("unboxing-mystery")?.api?.GachaApp;
  const actions = GachaApp?.DEFAULT_OPTIONS?.actions;
  if (!actions || actions["pull-1"]?.cbPatched) return;
  const single = actions["pull-1"];
  const multi = actions["pull-multi"];
  const guardedSingle = function (...args) {
    const pool = poolOf(this);
    if (isThreatPool(pool) && !game.user.isGM) { ui.notifications.warn("That card pack is for the GM only."); return; }
    const tier = voucherTierOf(pool);
    const actor = pullingActor();
    if (tier && actor && LIMITED_TIERS.includes(tier) && overLimit(heldTiers(actor), tier, limitCap())) {
      ui.notifications.warn(`${actor.name} already holds a ${cap(tier)} card. Use it first, then open another pack.`);
      return;
    }
    if (tier && actor && deckFull(actor)) {
      ui.notifications.warn(`${actor.name}'s Deck is full (${deckCap(actor)} cards). Slot or use a card first, then open another pack.`);
      return;
    }
    const result = single.apply(this, args);
    if (isThreatPool(pool)) Promise.resolve(result).then(() => ThreatHand.rerender());
    return result;
  };
  const guardedMulti = function (...args) {
    if (voucherTierOf(poolOf(this)) || isThreatPool(poolOf(this))) { ui.notifications.warn("Vouchers open one card pack at a time."); return; }
    return multi.apply(this, args);
  };
  // Players never see the GM's Threat pool. (Unboxing refuses pulls from pools hidden from its list, so the pool stays listed and is filtered here.)
  const prepare = GachaApp.prototype._prepareContext;
  GachaApp.prototype._prepareContext = async function (...args) {
    if (!game.user.isGM && this._selectedPoolId === THREAT_POOL) { this._selectedPoolId = null; this._view = "poolList"; }
    const ctx = await prepare.apply(this, args);
    if (!game.user.isGM && Array.isArray(ctx?.pools)) {
      ctx.pools = ctx.pools.filter((p) => p.id !== THREAT_POOL);
      ctx.hasPools = ctx.pools.length > 0;
    }
    return ctx;
  };
  guardedSingle.cbPatched = true;
  actions["pull-1"] = guardedSingle;
  actions["pull-multi"] = guardedMulti;
}

/** Unboxing the Mystery publishes its API partway through its own "ready", after ours has run: keep looking until it's there. */
export async function patchGachaWhenReady({ tries = 240, delay = 250 } = {}) {
  for (let i = 0; i < tries; i++) {
    if (game.modules.get("unboxing-mystery")?.api?.GachaApp) { patchGacha(); return true; }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  console.warn("Card Binder | Unboxing the Mystery's gacha never loaded, so its pull limits are off.");
  return false;
}

/** Hide the multi-pull button on voucher pools. */
export function decorateGacha(app, element) {
  const pool = poolOf(app);
  if (app?.constructor?.name !== "GachaApp" || !(voucherTierOf(pool) || isThreatPool(pool))) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  root?.querySelectorAll("[data-action='pull-multi']").forEach((b) => b.remove());
}

/** The size label for a card's inspect window, or null for anything that isn't slotted (vouchers, other items). */
export function sizeLabel(item) {
  const cd = cardData(item);
  if (!cd || cd.kind === "voucher") return null;
  return cd.tier === "special" ? "The Wheel only" : `Size ${cd.size}`;
}

/** Add the card's size beside the type and rarity when a card is inspected in Unboxing the Mystery. */
export function decorateReveal(app, element) {
  if (app?.constructor?.name !== "ItemRevealApp") return;
  const label = sizeLabel(app._itemData?.itemObject);
  const root = element instanceof HTMLElement ? element : element?.[0];
  const name = root?.querySelector(".reveal-name");
  if (!label || !name || root.querySelector(".cb-size-chip")) return;
  let chips = root.querySelector(".reveal-chips");
  if (!chips) { chips = document.createElement("div"); chips.className = "reveal-chips"; name.after(chips); }
  const chip = document.createElement("span");
  chip.className = "reveal-chip cb-size-chip";
  chip.innerHTML = `<i class="fa-solid fa-layer-group" aria-hidden="true"></i><span>${label}</span>`;
  chips.append(chip);
}

/** Gacha button in the token controls, for everyone: a copy of the one Unboxing the Mystery puts in the journal notes controls. */
export function addGachaButton(controls) {
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.cbGacha = {
    name: "cbGacha", title: "UNBOXING.Gacha.AppTitle", icon: "fa-solid fa-dice", order: 98,
    button: true, visible: true,
    // Looked up on click: the controls are first built before Unboxing publishes its API.
    onChange: () => {
      const openGacha = game.modules.get("unboxing-mystery")?.api?.openGacha;
      if (openGacha) openGacha();
      else ui.notifications.warn("Card Binder: the card packs aren't ready yet. Try again in a moment.");
    },
  };
}
