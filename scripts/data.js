import { sizeOf, slotUsage, BASE_SLOTS, SLOT_SIZES, WHEEL } from "./rules.js";

export const MOD = "card-binder";
export const BINDER_NAME = "Prosperity Card Binder";
export const BINDER_IMG = "icons/sundries/books/book-worn-brown.webp";

export const isBinder = (item) => !!item?.getFlag?.(MOD, "binder");
export const isCard = (item) => !!item?.flags?.[MOD]?.card;

/** { tier, kind, size } for a Prosperity Card, or null. kind is "oneshot", "persistent" or "voucher". */
export function cardData(item) {
  const c = item?.flags?.[MOD]?.card;
  if (!c) return null;
  const tier = String(c.tier ?? "common").toLowerCase();
  const kind = ["persistent", "voucher"].includes(c.kind) ? c.kind : "oneshot";
  return { tier, kind, size: sizeOf(tier) };
}

/** { where: "pocket" } or { where: "slot", slot } for a card in the binder; null when it's loose. */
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

/** Space used in each of the 10 slots. */
export function actorUsage(actor) {
  return slotUsage(slottedCards(actor).map((i) => ({ slot: locationOf(i).slot, size: cardData(i).size, span: locationOf(i).span })));
}

/** Slots this actor can use: the five base slots plus any unlocked with Arcana Pages. */
export function unlockedSlots(actor) {
  const extra = (actor?.getFlag?.(MOD, "unlocked") ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < SLOT_SIZES.length);
  return [...new Set([...BASE_SLOTS, ...extra])].sort((a, b) => a - b);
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
