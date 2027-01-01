import { SLOT_SIZES, SLOT_NAMES_ALL as SLOT_NAMES, WHEEL, fittingSlots, joinedSpots, pageSource } from "./rules.js";
import { MOD, cardData, locationOf, slotsOf, isPlayerCharacter, slottedCards, pocketCards, actorUsage, binderOf, isCard, unlockedSlots, wheelCard, deckCount, deckCap, deckFull, qtyOf } from "./data.js";
import { esc, slotCard, removeCard, trashCard, useCard, toPocket, cashIn } from "./actions.js";

export const TIER_COLORS = {
  special: "#d4af37", common: "#9aa0a6", uncommon: "#4caf50", rare: "#2196f3", epic: "#9c27b0", heroic: "#ff9800",
  mythic: "#e91e63", relic: "#00bcd4", legendary: "#ffc107", celestial: "#f06292",
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const firstLine = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);

async function droppedItem(event) {
  const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return data?.type === "Item" && data.uuid ? fromUuid(data.uuid) : null;
}

/** A card dropped from elsewhere (sidebar, another sheet) is copied onto this actor first. */
async function owned(actor, item) {
  if (item.parent === actor) return item;
  if (cardData(item)?.kind !== "voucher" && deckFull(actor)) { ui.notifications.warn(`${actor.name}'s Deck is full (${deckCap(actor)} cards).`); return null; }
  const data = item.toObject();
  delete data._id;
  foundry.utils.setProperty(data, `flags.${MOD}.loc`, { where: "pocket" });
  const [made] = await actor.createEmbeddedDocuments("Item", [data]);
  return made;
}

export class BinderWindow extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["cb-window"],
    window: { title: "Prosperity Card Binder", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 760, height: "auto" },
  };

  constructor(actor, options = {}) {
    super({ id: `card-binder-${actor.id}`, ...options });
    this.actor = actor;
  }

  static open(actor) {
    const existing = foundry.applications.instances.get(`card-binder-${actor.id}`);
    if (existing) return existing.render({ force: true });
    return new BinderWindow(actor).render({ force: true });
  }

  walletHTML() {
    const w = globalThis.CardBinder?.wallet?.(this.actor) ?? {};
    const chips = Object.entries(w).filter(([, n]) => n > 0)
      .map(([t, n]) => `<span class="cb-wallet-chip" style="--cb-color:${TIER_COLORS[t] ?? "#d4af37"}" data-tooltip="${cap(t)} Vouchers: 1 pull each from the ${cap(t)} gacha"><i class="fa-solid fa-ticket"></i> ${n} ${cap(t)}</span>`).join("");
    return `<div class="cb-wallet">${chips || `<span class="cb-hint">No vouchers yet: roll a natural 20!</span>`}</div>`;
  }

  get title() { return `Prosperity Card Binder: ${this.actor.name}`; }

  cardChip(item, { slotted, usage, unlocked, wheel, slot = null }) {
    const cd = cardData(item);
    // A joined card shows in every slot it covers, with its share of the size.
    const parts = slotted ? locationOf(item)?.parts ?? [] : [];
    const part = parts.length > 1 ? parts.find((p) => p.slot === slot) : null;
    const color = TIER_COLORS[cd.tier] ?? "#d4af37";
    const tip = cd.kind === "voucher"
      ? `${cap(cd.tier)} Voucher card · cash it in for 1 ${cap(cd.tier)} Voucher`
      : `${cap(cd.tier)} · size ${cd.size} · ${cd.kind === "persistent" ? "Persistent" : "One-shot"}<br>${part ? `Joined: ${parts.map((p) => esc(SLOT_NAMES[p.slot])).join(" + ")}<br>` : ""}${esc(firstLine(item.system?.description?.value))}`;
    let controls;
    if (cd.kind === "voucher") {
      controls = `<button type="button" class="cb-cash" data-cb-action="cash" data-tooltip="Add 1 ${cap(cd.tier)} Voucher to your wallet"><i class="fa-solid fa-ticket"></i> Cash in</button>`;
    } else if (slotted) {
      controls = `${cd.kind === "oneshot" ? `<a data-cb-action="use" data-tooltip="Use (free)"><i class="fa-solid fa-bolt"></i></a>` : `<span class="cb-persist" data-tooltip="Persistent: active while slotted"><i class="fa-solid fa-infinity"></i></span>`}
        <a data-cb-action="remove" data-tooltip="Remove (destroys it)"><i class="fa-solid fa-trash"></i></a>`;
    } else {
      const fits = fittingSlots(cd.size, usage, unlocked, cd.tier, !!wheel);
      const joins = joinedSpots(cd.size, usage, unlocked, cd.tier, !!wheel);
      const special = cd.tier === "special";
      const anyOpenBigEnough = unlocked.some((i) => SLOT_SIZES[i] >= cd.size) || joinedSpots(cd.size, [], unlocked, cd.tier).length > 0;
      const [label, why] = wheel ? ["Wheel turning", `${wheel.name} is in The Wheel: the binder is locked until it's used`]
        : anyOpenBigEnough ? ["No room", "No open slot, or open slots side by side, have room for it right now"]
        : ["Locked", cd.size > 6 ? "Only The Grand Arcanum holds a card this big" : "Unlock more slots with Arcana Pages"];
      controls = fits.length || joins.length
        ? `<select data-cb-action="slot" data-tooltip="Slot it"><option value="">Slot…</option>${fits.map((i) => `<option value="${i}">${esc(SLOT_NAMES[i])}${special ? "" : ` (size ${SLOT_SIZES[i]})`}</option>`).join("")}${joins.map((j) => `<option value="${j.id}">${j.slots.map((i) => esc(SLOT_NAMES[i])).join(" + ")}</option>`).join("")}</select>`
        : `<select disabled data-tooltip="${why}"><option>${label}</option></select>`;
      controls += `<a data-cb-action="trash" data-tooltip="Trash (destroys it)"><i class="fa-solid fa-trash"></i></a>`;
    }
    return `<div class="cb-card${part ? " cb-joined" : ""}" draggable="${!slotted}" data-item-id="${item.id}" style="--cb-color:${color}" data-tooltip="${tip}">
      <img src="${esc(item.img)}" alt=""><span class="cb-name">${esc(item.name)}${qtyOf(item) > 1 ? ` ×${qtyOf(item)}` : ""}</span><span class="cb-size">${cd.kind === "voucher" ? `<i class="fa-solid fa-ticket"></i>` : part ? `<i class="fa-solid fa-link"></i> ${part.n}/${cd.size}` : cd.size}</span>
      <span class="cb-controls"><a data-cb-action="show" data-tooltip="Show"><i class="fa-solid fa-eye"></i></a>${controls}</span>
    </div>`;
  }

  async _renderHTML() {
    const actor = this.actor;
    const usage = actorUsage(actor);
    const unlocked = unlockedSlots(actor);
    const wheel = wheelCard(actor);
    const slotted = slottedCards(actor);
    const used = usage.reduce((a, b) => a + b, 0);
    const combat = game.combat?.started ? game.combat : null;
    const capN = Number(game.settings.get(MOD, "roundCap")) || 3;
    const st = actor.getFlag(MOD, "round");
    const usedThisRound = combat && st?.combatId === combat.id && st?.round === combat.round ? st.count : 0;
    const width = (size) => ({ 1: 130, 2: 190, 3: 230, 4: 250, 10: 640 })[size] ?? 130;
    const tile = (i, size, name, cards) => `<div class="cb-slot${wheel ? " cb-wheel-locked" : ""}" data-slot="${i}" style="--cb-w:${width(size)}px"${wheel ? ` data-tooltip="Locked while The Wheel turns"` : ""}>
        <div class="cb-slot-head"><span>${esc(name)}</span><span>${usage[i]} / ${size}</span></div>
        <div class="cb-slot-body">${cards.map((c) => this.cardChip(c, { slotted: true, usage, unlocked, wheel, slot: i })).join("") || `<em>${wheel ? `<i class="fa-solid fa-lock"></i> Locked while The Wheel turns` : i < 9 ? `Drop a card (size ${size}, or bigger if joined)` : `Drop a card (size ${size} or less)`}</em>`}</div>
      </div>`;
    const wheelTile = `<div class="cb-slot cb-wheel${wheel ? " cb-wheel-on" : ""}" data-slot="${WHEEL}" style="--cb-w:690px">
        <div class="cb-slot-head"><span><i class="fa-solid fa-dharmachakra"></i> The Wheel</span><span>Special cards only</span></div>
        <div class="cb-slot-body">${wheel ? this.cardChip(wheel, { slotted: true, usage, unlocked, wheel }) : `<em>Only a Special card fits here. While one turns The Wheel, the rest of the binder is locked.</em>`}</div>
      </div>`;
    const slots = wheelTile + SLOT_SIZES.map((size, i) => {
      if (!unlocked.includes(i)) return `<div class="cb-slot cb-locked" style="--cb-w:${width(size)}px" data-tooltip="Unlock with this slot's Arcana Page, from the ${pageSource(i)}">
        <div class="cb-slot-head"><span>${esc(SLOT_NAMES[i])}</span><span>size ${size}</span></div>
        <div class="cb-slot-body"><em><i class="fa-solid fa-lock"></i> Page: ${pageSource(i)}</em></div></div>`;
      return tile(i, size, SLOT_NAMES[i], slotted.filter((c) => slotsOf(c).includes(i)));
    }).join("");
    const pocket = pocketCards(actor).map((c) => this.cardChip(c, { slotted: false, usage, unlocked, wheel })).join("");
    const loose = actor.items.filter((i) => isCard(i) && !locationOf(i)).map((c) => `<a class="cb-loose" data-item-id="${c.id}" data-cb-action="pocket">${esc(c.name)}</a>`).join("");
    return `<section class="cb-binder">
      <header class="cb-header">
        <img src="${esc(binderOf(actor)?.img ?? "icons/sundries/books/book-worn-brown.webp")}" alt="">
        <div><h2>Prosperity Card Binder</h2>${this.walletHTML()}<p>${used} / ${unlocked.reduce((a, i) => a + SLOT_SIZES[i], 0)} space used${combat ? ` · Cards used this round: ${usedThisRound} / ${capN}` : ""}</p></div>
        <button type="button" data-cb-action="counts" data-tooltip="How many of each voucher this character has"><i class="fa-solid fa-ticket"></i> Vouchers</button>
        <button type="button" data-cb-action="exchange" data-tooltip="Trade vouchers up a tier (to Heroic), or for Binder Shards"><i class="fa-solid fa-right-left"></i> Exchange</button>
        ${game.user.isGM ? `<button type="button" data-cb-action="vouchers"><i class="fa-solid fa-gift"></i> Give vouchers</button>` : ""}
      </header>
      <div class="cb-page">${slots}</div>
      <div class="cb-pocket" data-pocket>
        <h3><i class="fa-solid fa-layer-group"></i> Deck <span class="cb-deck-count${deckFull(actor) ? " cb-deck-full" : ""}" data-tooltip="Slotted cards don't count. Each Arcana Page adds 1.">${deckCount(actor)} / ${deckCap(actor)}</span> <small>Unslotted cards. Drag one onto a slot, or pick a slot from its menu. Slotting is permanent until it's used.</small></h3>
        <div class="cb-pocket-body">${pocket || "<em>Empty. New cards land in your Deck.</em>"}</div>
        ${loose ? `<p class="cb-hint">In your inventory, not the binder: ${loose}</p>` : ""}
      </div>
    </section>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender() {
    const root = this.element;
    const actor = this.actor;
    const itemOf = (el) => actor.items.get(el.closest("[data-item-id]")?.dataset.itemId);
    root.querySelectorAll("[data-cb-action]").forEach((el) => {
      const action = el.dataset.cbAction;
      if (action === "slot") {
        el.addEventListener("change", async () => { const it = itemOf(el); if (it && el.value !== "") await slotCard(actor, it, el.value); });
        return;
      }
      el.addEventListener("click", async (e) => {
        e.preventDefault();
        const it = itemOf(el);
        if (action === "show") return it?.sheet.render(true);
        if (action === "use") return it && useCard(actor, it);
        if (action === "cash") return it && cashIn(actor, it);
        if (action === "remove") return it && removeCard(actor, it);
        if (action === "trash") return it && trashCard(actor, it);
        if (action === "pocket") return it && toPocket(actor, it);
        if (action === "counts") return globalThis.CardBinder?.showVouchers?.(actor);
        if (action === "vouchers") return globalThis.CardBinder?.promptVouchers?.(actor);
        if (action === "exchange") return globalThis.CardBinder?.promptExchange?.(actor);
      });
    });
    root.querySelectorAll(".cb-card[draggable='true']").forEach((chip) => chip.addEventListener("dragstart", (e) => {
      const it = itemOf(chip);
      if (it) e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: it.uuid }));
    }));
    const dropOn = (el, fn) => {
      el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("cb-over"); });
      el.addEventListener("dragleave", () => el.classList.remove("cb-over"));
      el.addEventListener("drop", async (e) => {
        e.preventDefault(); e.stopPropagation(); el.classList.remove("cb-over");
        const it = await droppedItem(e);
        if (!it || !isCard(it)) return ui.notifications.warn("Only Prosperity Cards go in the Card Binder.");
        const mine = await owned(actor, it);
        if (mine) await fn(mine);
      });
    };
    root.querySelectorAll(".cb-slot:not(.cb-locked)").forEach((el) => dropOn(el, (it) => slotCard(actor, it, Number(el.dataset.slot))));
    const pocketEl = root.querySelector("[data-pocket]");
    if (pocketEl) dropOn(pocketEl, (it) => toPocket(actor, it));
  }
}

export function rerenderBinder(actor) {
  if (actor) foundry.applications.instances.get(`card-binder-${actor.id}`)?.render();
}

/** Binder button in the token controls, above the gacha: opens the selected character's binder, or the player's own. */
export function addBinderButton(controls) {
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.cbBinder = {
    name: "cbBinder", title: "Prosperity Card Binder", icon: "fa-solid fa-book-open", order: 97,
    button: true, visible: true,
    onChange: () => {
      const selected = (canvas?.tokens?.controlled ?? []).map((t) => t.actor);
      const actor = [...selected, game.user.character].find((a) => isPlayerCharacter(a) && a.isOwner);
      if (actor) return BinderWindow.open(actor);
      ui.notifications.warn("Select a player character's token to open its Card Binder.");
    },
  };
}
