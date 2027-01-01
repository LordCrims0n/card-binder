import { threatVouchersFor } from "./rules.js";
import { MOD } from "./data.js";
import { esc } from "./actions.js";
import { specFor } from "./automation/catalog.js";
import { automate, contextFor } from "./automation/engine.js";

/** Threat Cards: the GM's own gacha. One currency, one pool, one GM-owned actor holding the hand. */
export const THREAT_VOUCHER = "threat-voucher";
export const THREAT_POOL = "pool-threat";
export const THREAT_ACTOR = "Threat Cards";
export const RARITY_COLORS = { minor: "#9aa0a6", moderate: "#e67e22", major: "#c0392b" };

const lib = () => game.modules.get("glitchsmith-lib")?.api?.currency ?? null;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const gmIds = () => game.users.filter((u) => u.isGM).map((u) => u.id);

export const isThreatPool = (pool) => pool?.id === THREAT_POOL || pool?.cost?.currencyId === THREAT_VOUCHER;
export const threatRarity = (item) => item?.getFlag?.(MOD, "threat")?.rarity ?? null;

/** The GM's Threat Cards actor: by flag, else by name, else a new GM-only NPC. */
export function threatActor() {
  return game.actors.find((a) => a.getFlag(MOD, "threatActor")) ?? game.actors.getName(THREAT_ACTOR) ?? null;
}

export async function ensureThreatActor() {
  let actor = threatActor();
  if (!actor) {
    actor = await Actor.create({ name: THREAT_ACTOR, type: "npc", img: "icons/svg/skull.svg", ownership: { default: 0 } });
  }
  if (!actor.getFlag(MOD, "threatActor")) await actor.setFlag(MOD, "threatActor", true);
  return actor;
}

export function threatBalance() {
  const actor = threatActor();
  return actor ? Number(lib()?.getBalance(actor.id, THREAT_VOUCHER)) || 0 : 0;
}

export async function grantThreat(n, reason) {
  const actor = threatActor();
  const api = lib();
  if (!actor || !api?.getCurrency?.(THREAT_VOUCHER)) {
    ui.notifications.warn("Card Binder: the Threat Voucher currency or the Threat Cards actor isn't set up.");
    return false;
  }
  await api.modifyBalance(actor.id, THREAT_VOUCHER, n, { source: MOD, reason: reason ?? "Threat Voucher" });
  await ChatMessage.create({
    whisper: gmIds(), speaker: { alias: "Threat" },
    content: `<div class="cb-chat"><p><i class="fa-solid fa-skull" style="color:#c0392b"></i> <strong>+${n} Threat Voucher${n === 1 ? "" : "s"}</strong>${reason ? ` for ${esc(reason)}` : ""}. <span class="cb-hint">(now ${threatBalance()})</span></p></div>`,
  });
  ThreatHand.rerender();
  return true;
}

/** Active GM only: a GM's natural 20s and a player's natural 1s pay Threat Vouchers. */
export function onThreatChat(message) {
  if (game.user !== game.users.activeGM || !game.settings.get(MOD, "threatVouchers")) return;
  if (!message.rolls?.length) return;
  if (message.getFlag?.(MOD, "auto")) return; // saves forced by a card don't pay
  const isGM = !!message.author?.isGM;
  const n = threatVouchersFor({ isGM, rolls: message.rolls });
  if (!n) return;
  const who = isGM ? "a GM natural 20" : `${message.author?.name ?? "a player"}'s natural 1`;
  grantThreat(n, who);
}

export async function promptThreat() {
  const n = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Add Threat Vouchers", icon: "fa-solid fa-skull" },
    content: `<div class="form-group"><label>How many?</label><input type="number" name="n" value="1" step="1"></div><p class="hint">A negative number takes vouchers away.</p>`,
    ok: { label: "Add", callback: (_e, button) => Number(button.form.elements.n.value) },
    rejectClose: false,
  });
  if (n) await grantThreat(Math.trunc(n), "from the GM");
}

export function openThreatGacha() {
  const GachaApp = game.modules.get("unboxing-mystery")?.api?.GachaApp;
  const actor = threatActor();
  if (!GachaApp || !actor) return ui.notifications.warn("Card Binder: Unboxing the Mystery or the Threat Cards actor is missing.");
  if (!game.settings.get("unboxing-mystery", "gacha-pools")?.[THREAT_POOL]) return ui.notifications.warn("Card Binder: there's no Threat gacha pool yet.");
  return new GachaApp({ poolId: THREAT_POOL, actorId: actor.id }).render({ force: true });
}

/** The creature a threat card is played on: the selected token, else a picker of the scene's tokens. */
async function recipient() {
  const sel = canvas?.tokens?.controlled?.[0];
  if (sel?.actor) return sel;
  const tokens = (canvas?.tokens?.placeables ?? []).filter((t) => t.actor);
  if (!tokens.length) { ui.notifications.warn("There are no tokens on this scene to play the card on."); return null; }
  const opts = tokens.sort((a, b) => a.document.disposition - b.document.disposition || a.name.localeCompare(b.name))
    .map((t) => `<option value="${t.id}">${esc(t.name)}${t.document.disposition < 0 ? "" : t.document.disposition > 0 ? " (friendly)" : " (neutral)"}</option>`).join("");
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Play on which creature?", icon: "fa-solid fa-skull" },
    content: `<div class="form-group"><select name="t">${opts}</select></div><p class="hint">Tip: select a token first to skip this.</p>`,
    ok: { label: "Play", callback: (_e, b) => b.form.elements.t.value },
    rejectClose: false,
  });
  return id ? canvas.tokens.get(id) : null;
}

/** Play a threat card on a creature: do what it says, show it to the table, then spend one copy. */
export async function playThreat(item) {
  const color = RARITY_COLORS[threatRarity(item)] ?? "#c0392b";
  let note = "";
  let on = null;
  if (specFor("threat", item.name)) {
    on = await recipient();
    if (!on) return;
    const res = await automate(contextFor("threat", item, on.actor, on));
    if (!res.ok) return;
    note = res.note;
  }
  await ChatMessage.create({
    speaker: { alias: "Threat" },
    content: `<div class="cb-chat"><div class="cb-threat-play" style="--cb-color:${color}"><img src="${esc(item.img)}" width="48" height="48"><div><strong>${esc(item.name)}</strong>${on ? ` <span class="cb-hint">on ${esc(on.name)}</span>` : ""}<div>${item.system?.description?.value ?? ""}</div></div></div>${note ? `<p class="cb-auto"><i class="fa-solid fa-wand-magic-sparkles"></i> ${note}</p>` : ""}</div>`,
  });
  const qty = Number(item.system?.quantity) || 1;
  if (qty > 1) await item.update({ "system.quantity": qty - 1 });
  else await item.delete();
}

export class ThreatHand extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "card-binder-threat-hand",
    classes: ["cb-window", "cb-threat"],
    window: { title: "Threat Hand", icon: "fa-solid fa-skull", resizable: true },
    position: { width: 520, height: "auto" },
  };

  static open() {
    if (!game.user.isGM) return;
    const existing = foundry.applications.instances.get("card-binder-threat-hand");
    return (existing ?? new ThreatHand()).render({ force: true });
  }

  static rerender() {
    const app = foundry.applications.instances.get("card-binder-threat-hand");
    if (app?.rendered) app.render();
  }

  async _renderHTML() {
    const actor = threatActor();
    if (!actor) return `<p class="cb-hint">No Threat Cards actor yet.</p>`;
    const order = { major: 0, moderate: 1, minor: 2 };
    const cards = actor.items.contents.sort((a, b) => (order[threatRarity(a)] ?? 3) - (order[threatRarity(b)] ?? 3) || a.name.localeCompare(b.name));
    const rows = cards.map((it) => {
      const r = threatRarity(it);
      const qty = Number(it.system?.quantity) || 1;
      return `<div class="cb-threat-card" data-id="${it.id}" style="--cb-color:${RARITY_COLORS[r] ?? "#888"}">
        <img src="${esc(it.img)}"><div class="cb-threat-text"><strong>${esc(it.name)}</strong>${qty > 1 ? ` ×${qty}` : ""}${r ? ` <span class="cb-hint">${cap(r)}</span>` : ""}
        <div class="cb-hint">${esc(plain(it.system?.description?.value).slice(0, 160))}</div></div>
        <button type="button" data-act="play"><i class="fa-solid fa-bolt"></i> Play</button></div>`;
    }).join("");
    return `<div class="cb-wallet"><span class="cb-wallet-chip" style="--cb-color:#c0392b"><i class="fa-solid fa-skull"></i> ${threatBalance()} Threat Voucher${threatBalance() === 1 ? "" : "s"}</span>
        <button type="button" data-act="gacha"><i class="fa-solid fa-dice"></i> Threat Card Pack</button>
        <button type="button" data-act="add"><i class="fa-solid fa-plus"></i> Add vouchers</button></div>
      <div class="cb-threat-list">${rows || `<p class="cb-hint">No threat cards in hand. Players' natural 1s and your natural 20s earn Threat Vouchers.</p>`}</div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.querySelector("[data-act='gacha']")?.addEventListener("click", () => openThreatGacha());
    content.querySelector("[data-act='add']")?.addEventListener("click", () => promptThreat());
    content.querySelectorAll("[data-act='play']").forEach((b) => b.addEventListener("click", async () => {
      const item = threatActor()?.items.get(b.closest("[data-id]").dataset.id);
      if (item) await playThreat(item);
    }));
  }
}

/** GM-only skull button in the token controls. */
export function addThreatButton(controls) {
  if (!game.user.isGM) return;
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.cbThreatHand = {
    name: "cbThreatHand", title: "Threat Hand", icon: "fa-solid fa-skull", order: 99,
    button: true, visible: true, onChange: () => ThreatHand.open(),
  };
}
