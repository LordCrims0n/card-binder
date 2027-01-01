import { fitsSlot, joinedSpots, roundCheck, SLOT_NAMES_ALL as SLOT_NAMES, WHEEL } from "./rules.js";
import { automate, contextFor, hasAutomation } from "./automation/engine.js";
import { askGM } from "./remote.js";
import { MOD, cardData, locationOf, isCard, actorUsage, unlockedSlots, wheelCard, qtyOf, deckCount, deckCap, splitSlotted } from "./data.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function chat(actor, html) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="cb-chat">${html}</div>` });
}

/** A Persistent card's effects apply only while it's slotted; every other card's effects stay off. */
export async function syncPersistent(item) {
  const cd = cardData(item);
  const on = cd?.kind === "persistent" && locationOf(item)?.where === "slot";
  const updates = item.effects.filter((e) => e.disabled === on).map((e) => ({ _id: e.id, disabled: !on }));
  if (updates.length) await item.updateEmbeddedDocuments("ActiveEffect", updates);
  // dnd5e suppresses an unequipped item's effects, so a slotted Persistent card counts as equipped.
  if ("equipped" in (item.system ?? {}) && item.system.equipped !== on) await item.update({ "system.equipped": on });
}

export async function toPocket(actor, item) {
  if (!isCard(item)) return ui.notifications.warn(`${item.name} isn't a Prosperity Card.`);
  if (locationOf(item)?.where === "slot") return ui.notifications.warn("Removing a slotted card destroys it. Use Remove instead.");
  const inDeck = locationOf(item)?.where === "pocket";
  if (!inDeck && cardData(item).kind !== "voucher" && deckCount(actor) + qtyOf(item) > deckCap(actor)) return ui.notifications.warn(`${actor.name}'s Deck is full (${deckCap(actor)} cards).`);
  await item.setFlag(MOD, "loc", { where: "pocket" });
  await syncPersistent(item);
}

/** Move cards a character got before a player owned it into the Deck. Ones that don't fit stay in the inventory. */
export async function collectLoose(actor) {
  for (const item of actor.items.filter((i) => isCard(i) && !locationOf(i))) {
    if (cardData(item).kind !== "voucher" && deckCount(actor) + qtyOf(item) > deckCap(actor)) continue;
    await item.setFlag(MOD, "loc", { where: "pocket" });
    await syncPersistent(item);
  }
}

/** Pocket → slot. A slotted card is committed: it only leaves by being used or destroyed.
 *  spot is a slot number, or joined slots such as "0+1". A card too big for one slot joins its neighbours if it can. */
export async function slotCard(actor, item, spot) {
  const cd = cardData(item);
  if (!cd) { ui.notifications.warn(`${item.name} isn't a Prosperity Card.`); return false; }
  if (cd.kind === "voucher") { ui.notifications.info(`${item.name} isn't slotted: cash it in from your Deck.`); return false; }
  if (locationOf(item)?.where === "slot") { ui.notifications.warn("That card is already slotted. Moving it would destroy it."); return false; }
  const wheel = wheelCard(actor);
  const slotIndex = cd.tier === "special" ? WHEEL : Number(String(spot).split("+")[0]);
  const wantsJoin = cd.tier !== "special" && String(spot).includes("+");
  const usage = actorUsage(actor), unlocked = unlockedSlots(actor);
  let join = null;
  if (wantsJoin || !fitsSlot(cd.size, slotIndex, usage, unlocked, cd.tier, !!wheel)) {
    const joins = joinedSpots(cd.size, usage, unlocked, cd.tier, !!wheel);
    join = wantsJoin ? joins.find((j) => j.id === spot) : joins.find((j) => j.slots.includes(slotIndex));
  }
  if (!join && (wantsJoin || !fitsSlot(cd.size, slotIndex, usage, unlocked, cd.tier, !!wheel))) {
    ui.notifications.warn(wheel ? `${wheel.name} is in The Wheel: the rest of the binder is locked until it's used.`
      : `${item.name} (size ${cd.size}) doesn't fit in ${SLOT_NAMES[slotIndex] ?? `slot ${slotIndex + 1}`}, even joined with the slots next to it.`);
    return false;
  }
  await item.setFlag(MOD, "loc", { where: "slot", slot: join ? join.slots[0] : slotIndex, parts: join?.parts ?? null });
  await splitSlotted(item);
  await syncPersistent(item);
  await chat(actor, `<p><i class="fa-solid fa-layer-group"></i> <strong>${esc(actor.name)}</strong> slots <strong>${esc(item.name)}</strong> into their Prosperity Card Binder${join ? `, across <strong>${join.slots.map((i) => esc(SLOT_NAMES[i])).join(" + ")}</strong>` : ""}.</p>${
    cd.kind === "persistent" ? `<p class="cb-hint">Persistent: its buff is active while it stays slotted.</p>` : ""}${
    slotIndex === WHEEL ? `<p class="cb-hint">It turns The Wheel: the rest of the binder is locked until it's used.</p>` : ""}`);
  return true;
}

export async function removeCard(actor, item) {
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: `Remove ${item.name}?` },
    content: `<p>Taking a slotted card out <strong>destroys it</strong>${cardData(item)?.kind === "persistent" ? " and ends its buff" : ""}. This can't be undone.</p>`,
    rejectClose: false,
  });
  if (!ok) return false;
  await chat(actor, `<p><strong>${esc(actor.name)}</strong> tears <strong>${esc(item.name)}</strong> out of their Prosperity Card Binder. It's destroyed.</p>`);
  await item.delete();
  return true;
}

/** Throw away one copy of an unslotted card. No voucher comes back. */
export async function trashCard(actor, item) {
  const inDeck = () => actor.items.has(item.id) && isCard(item) && cardData(item).kind !== "voucher" && locationOf(item)?.where === "pocket";
  if (!inDeck()) { ui.notifications.warn("Only unslotted cards in the Deck can be trashed."); return false; }
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: `Trash ${item.name}?` },
    content: `<p>This <strong>destroys ${qtyOf(item) > 1 ? "one copy of " : ""}${esc(item.name)}</strong> and doesn't give a voucher back. This can't be undone.</p>`,
    rejectClose: false,
  });
  if (!ok || !inDeck()) return false; // it may have been slotted or used while the question was open
  const qty = qtyOf(item);
  if (qty > 1) await item.update({ "system.quantity": qty - 1 });
  else await item.delete();
  await chat(actor, `<p><i class="fa-solid fa-trash"></i> <strong>${esc(actor.name)}</strong> trashes <strong>${esc(item.name)}</strong> from their Deck.</p>`);
  return true;
}

/* ---------- using cards ---------- */

let allowUse = null;
/** True while the binder itself is running this card's 5e Use. */
export const useAllowed = (item) => allowUse === item?.id;

export async function useCard(actor, item) {
  const cd = cardData(item);
  if (!cd || locationOf(item)?.where !== "slot") { ui.notifications.warn("Only slotted cards can be used."); return false; }
  const wheel = wheelCard(actor);
  if (wheel && wheel.id !== item.id) { ui.notifications.warn(`${wheel.name} is in The Wheel: no other card can be used until it is.`); return false; }
  if (cd.kind === "persistent") { ui.notifications.info(`${item.name} is Persistent: its buff is already active while it's slotted.`); return false; }
  const combat = game.combat?.started ? game.combat : null;
  const cap = Number(game.settings.get(MOD, "roundCap")) || 3;
  const check = roundCheck(actor.getFlag(MOD, "round") ?? null, combat?.id ?? null, combat?.round ?? 0, cap);
  if (!check.ok) { ui.notifications.warn(`${actor.name} has already used ${cap} cards this round.`); return false; }

  const activity = item.system?.activities?.contents?.[0] ?? null;
  let result = true;
  let note = "";
  if (hasAutomation("prosperity", item.name)) {
    const res = await automate(contextFor("prosperity", item, actor));
    if (!res.ok) return false; // cancelled or no valid target: nothing spent
    note = res.note;
    await chat(actor, `<div class="cb-threat-play" style="--cb-color:#d4af37"><img src="${esc(item.img)}" width="48" height="48"><div><strong>${esc(item.name)}</strong><div>${item.system?.description?.value ?? ""}</div></div></div>`);
  } else if (activity) {
    allowUse = item.id;
    try { result = await activity.use({}, {}, {}); }
    finally { allowUse = null; }
    if (!result) return false; // cancelled: nothing spent
  } else {
    await chat(actor, `<h3>${esc(item.name)}</h3>${item.system?.description?.value ?? ""}`);
  }
  if (check.next) await actor.setFlag(MOD, "round", check.next);
  await chat(actor, `<p><i class="fa-solid fa-bolt"></i> <strong>${esc(actor.name)}</strong> plays <strong>${esc(item.name)}</strong>. The card crumbles to glittering dust.</p>${note ? `<p class="cb-auto"><i class="fa-solid fa-wand-magic-sparkles"></i> ${note}</p>` : ""}`);
  const qty = Number(item.system?.quantity) || 1;
  if (qty > 1) await item.update({ "system.quantity": qty - 1 });
  else await item.delete();
  return true;
}

/** Voucher cards are cashed in straight from the Deck for 1 voucher of their tier. No slot, no round cap. */
export async function cashIn(actor, item) {
  const cd = cardData(item);
  if (cd?.kind !== "voucher") return false;
  if (!game.user.isGM) return askGM("cashIn", actor, { itemId: item.id });
  const paid = await globalThis.CardBinder?.grantVouchers?.(actor, 1, `cashing in ${item.name}`, cd.tier);
  if (!paid) return false;
  const qty = Number(item.system?.quantity) || 1;
  if (qty > 1) await item.update({ "system.quantity": qty - 1 });
  else await item.delete();
  return true;
}
