import { sizeOf, slotUsage, BASE_SLOTS, SLOT_SIZES, WHEEL, DECK_BASE, deckLimit } from "./rules.js";

export const MOD = "card-binder";
export const BINDER_NAME = "Prosperity Card Binder";
export const BINDER_IMG = "icons/sundries/books/book-worn-brown.webp";

export const isBinder = (item) => !!item?.getFlag?.(MOD, "binder");
export const isCard = (item) => !!item?.flags?.[MOD]?.card;

/**
 * DDB Importer deletes everything on a character that isn't in D&D Beyond, unless the item carries this flag.
 * (Its "Ignore non-DDB items" option does the same, but it's off by default and set per user.)
 */
const importGuard = { flags: { ddbimporter: { ignoreItemImport: true } } };
export const needsImportGuard = (item) => (isCard(item) || isBinder(item)) && item.flags?.ddbimporter?.ignoreItemImport !== true;
/** Mark a card or binder as it's being added to a character (preCreateItem). */
export function guardFromImport(item) {
  if (item.parent && needsImportGuard(item)) item.updateSource(structuredClone(importGuard));
}
/** Mark the ones a character already holds. */
export async function guardHeldCards(actor) {
  const list = actor.items.filter(needsImportGuard).map((i) => ({ _id: i.id, ...structuredClone(importGuard) }));
  if (list.length) await actor.updateEmbeddedDocuments("Item", list);
}

/** { tier, kind, size } for a Prosperity Card, or null. kind is "oneshot", "persistent" or "voucher". */
export function cardData(item) {
  const c = item?.flags?.[MOD]?.card;
  if (!c) return null;
  const tier = String(c.tier ?? "common").toLowerCase();
  const kind = ["persistent", "voucher"].includes(c.kind) ? c.kind : "oneshot";
  return { tier, kind, size: sizeOf(tier) };
}

/** { where: "pocket" } or { where: "slot", slot, parts } for a card in the binder; null when it's loose.
 *  parts is [{ slot, n }] for a card joined across slots, otherwise null. */
export function locationOf(item) {
  return item?.flags?.[MOD]?.loc ?? null;
}

export const isSlotted = (item) => locationOf(item)?.where === "slot";

export function binderOf(actor) {
  return actor?.items?.find(isBinder) ?? null;
}

export function isPlayerCharacter(actor) {
  return actor?.documentName === "Actor" && actor.type === "character" && !!actor.hasPlayerOwner;
}

export function slottedCards(actor) {
  return actor?.items?.filter((i) => isCard(i) && isSlotted(i)) ?? [];
}

export function pocketCards(actor) {
  return actor?.items?.filter((i) => isCard(i) && locationOf(i)?.where === "pocket") ?? [];
}

/** Every slot a slotted card sits in. */
export const slotsOf = (item) => { const loc = locationOf(item); return loc?.parts?.length ? loc.parts.map((p) => p.slot) : [loc?.slot]; };

/** Space used in each of the 10 slots. */
export function actorUsage(actor) {
  return slotUsage(slottedCards(actor).map((i) => ({ slot: locationOf(i).slot, size: cardData(i).size, span: locationOf(i).span, parts: locationOf(i).parts })));
}

/** Slots this actor can use: The Spark plus any unlocked with Arcana Pages. */
export function unlockedSlots(actor) {
  const extra = (actor?.getFlag?.(MOD, "unlocked") ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < SLOT_SIZES.length);
  return [...new Set([...BASE_SLOTS, ...extra])].sort((a, b) => a - b);
}

export const qtyOf = (item) => Number(item?.system?.quantity) || 1;

/** Cards in the Deck, counting copies in a stack. Slotted cards and voucher cards don't take up Deck space. */
export function deckCount(actor, excludeId = null) {
  return pocketCards(actor).filter((i) => i.id !== excludeId && cardData(i).kind !== "voucher").reduce((n, i) => n + qtyOf(i), 0);
}

export function deckCap(actor) {
  return deckLimit(unlockedSlots(actor), Number(game.settings.get(MOD, "deckCap")) || DECK_BASE);
}

export const deckFull = (actor) => deckCount(actor) >= deckCap(actor);

/** A slot holds one copy: the rest of a stack goes to the Deck as its own card. */
export async function splitSlotted(item) {
  const extra = qtyOf(item) - 1;
  if (!isSlotted(item) || extra < 1) return;
  const data = item.toObject();
  delete data._id;
  data.system.quantity = extra;
  data.flags[MOD].loc = { where: "pocket" };
  await item.update({ "system.quantity": 1 });
  await item.parent.createEmbeddedDocuments("Item", [data]);
}

/** Give the actor a Card Binder if it has none. */
export async function ensureBinder(actor) {
  const have = binderOf(actor);
  if (have) return have;
  const [made] = await actor.createEmbeddedDocuments("Item", [{
    name: BINDER_NAME,
    type: "loot",
    img: BINDER_IMG,
    system: { description: { value: "<p>Your Prosperity Card Binder. Open it from the button on your inventory to slot and use Prosperity Cards.</p>" } },
    flags: { [MOD]: { binder: true } },
  }]);
  return made;
}

/** The Special card sitting in The Wheel, if any. While there is one, every other slot is locked. */
export function wheelCard(actor) {
  return slottedCards(actor).find((i) => locationOf(i).slot === WHEEL) ?? null;
}
