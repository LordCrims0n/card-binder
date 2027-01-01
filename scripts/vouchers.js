import { naturalTwenties, rollVoucherTier, VOUCHER_TIERS } from "./rules.js";
import { MOD, isPlayerCharacter } from "./data.js";
import { esc, chat } from "./actions.js";

/** Vouchers live in GlitchSmith Library's currencies (what Unboxing the Mystery's gacha charges). One currency per tier. */
const lib = () => game.modules.get("glitchsmith-lib")?.api?.currency ?? null;
export const voucherId = (tier) => `voucher-${tier}`;
export const tierLabel = (tier) => `${tier.charAt(0).toUpperCase()}${tier.slice(1)} Voucher`;
const TIER_COLORS = { common: "#9aa0a6", uncommon: "#4caf50", rare: "#2196f3", epic: "#9c27b0", heroic: "#ff9800", mythic: "#e91e63", relic: "#00bcd4", legendary: "#ffc107", celestial: "#f06292", special: "#d4af37" };

/** Change a balance. False if the library refused (it answers { success: false } instead of throwing). */
export async function changeBalance(actor, id, delta, reason) {
  const res = await lib()?.modifyBalance(actor.id, id, delta, { source: MOD, reason });
  return !!lib() && res?.success !== false && res !== false;
}

/** Swap `cost` of one currency for `n` of another; if the second half fails, the first is put back. */
export async function swapBalance(actor, from, cost, to, n, reason) {
  if (!await changeBalance(actor, from, -cost, reason)) return false;
  if (await changeBalance(actor, to, n, reason)) return true;
  await changeBalance(actor, from, cost, "Trade undone");
  return false;
}

export function voucherBalance(actor, tier) {
  return Number(lib()?.getBalance(actor.id, voucherId(tier))) || 0;
}

/** { tier: count } for every voucher tier. */
export function wallet(actor) {
  return Object.fromEntries(VOUCHER_TIERS.map((t) => [t, voucherBalance(actor, t)]));
}

let warned = false;
export async function grantVouchers(actor, n, reason, tier = "common", { quiet = false } = {}) {
  const api = lib();
  if (!api?.getCurrency?.(voucherId(tier))) {
    if (!warned && game.user.isGM) ui.notifications.warn(`Card Binder: the "${tierLabel(tier)}" currency isn't set up in Unboxing the Mystery.`);
    warned = true;
    return false;
  }
  if (!await changeBalance(actor, voucherId(tier), n, reason ?? tierLabel(tier))) return false;
  if (quiet) return true;
  const after = voucherBalance(actor, tier);
  await chat(actor, `<p class="cb-voucher"><i class="fa-solid fa-ticket" style="color:${TIER_COLORS[tier]}"></i> <strong>${esc(actor.name)}</strong> earns <strong style="color:${TIER_COLORS[tier]}">${n} ${esc(tierLabel(tier))}${n === 1 ? "" : "s"}</strong>${reason ? ` for ${esc(reason)}` : ""}! <span class="cb-hint">(now ${after})</span></p>`);
  return true;
}

/** Active GM only: every natural 20 a player character rolls pays 1 voucher of a random tier. */
export function onChatMessage(message) {
  if (game.user !== game.users.activeGM || !game.settings.get(MOD, "natVouchers")) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!isPlayerCharacter(actor)) return;
  const n = naturalTwenties(message.rolls);
  for (let i = 0; i < n; i++) grantVouchers(actor, 1, "a natural 20", rollVoucherTier(Math.random()));
}

export async function promptVouchers(actor) {
  const options = VOUCHER_TIERS.map((t) => `<option value="${t}">${tierLabel(t)}</option>`).join("");
  const res = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Give vouchers: ${actor.name}`, icon: "fa-solid fa-ticket" },
    content: `<div class="form-group"><label>Voucher</label><select name="tier">${options}</select></div>
      <div class="form-group"><label>How many?</label><input type="number" name="n" value="1" min="1" step="1"></div>`,
    ok: { label: "Give", callback: (_e, button) => ({ tier: button.form.elements.tier.value, n: Number(button.form.elements.n.value) }) },
    rejectClose: false,
  });
  if (res?.n > 0) await grantVouchers(actor, Math.floor(res.n), "from the GM", res.tier);
}

/** GM: give `n` vouchers to each of these characters, with one chat message for all of them. Returns the names that got them. */
export async function grantMany(actors, n, tier, reason = "") {
  n = Math.floor(Number(n));
  if (!game.user.isGM || !(n > 0) || !VOUCHER_TIERS.includes(tier)) return [];
  const got = [], missed = [];
  for (const actor of actors) (await grantVouchers(actor, n, reason || "from the GM", tier, { quiet: true }) ? got : missed).push(actor.name);
  if (missed.length) ui.notifications.error(`No vouchers given to ${missed.join(", ")}. Try those characters again.`);
  if (got.length) {
    await ChatMessage.create({ content: `<div class="cb-chat"><p class="cb-voucher"><i class="fa-solid fa-ticket" style="color:${TIER_COLORS[tier]}"></i> Everyone below earns <strong style="color:${TIER_COLORS[tier]}">${n} ${esc(tierLabel(tier))}${n === 1 ? "" : "s"}</strong>${reason ? ` for ${esc(reason)}` : ""}!</p><p class="cb-hint">${got.map(esc).join(", ")}</p></div>` });
  }
  return got;
}

/** GM: pick a voucher, an amount and the characters. Everyone is ticked, except those left out last time. */
export async function promptMassVouchers() {
  if (!game.user.isGM) return;
  const all = game.actors.filter(isPlayerCharacter).sort((a, b) => a.name.localeCompare(b.name));
  if (!all.length) { ui.notifications.warn("There are no player characters to give vouchers to."); return; }
  const skip = new Set(game.settings.get(MOD, "massSkip") ?? []);
  const options = VOUCHER_TIERS.map((t) => `<option value="${t}">${tierLabel(t)}</option>`).join("");
  const res = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Give vouchers to players", icon: "fa-solid fa-gifts" },
    position: { width: 420 },
    content: `<div class="form-group"><label>Voucher</label><select name="tier">${options}</select></div>
      <div class="form-group"><label>How many each?</label><input type="number" name="n" value="1" min="1" step="1"></div>
      <div class="form-group"><label>Reason (optional)</label><input type="text" name="reason" placeholder="defeating the dragon"></div>
      <fieldset class="cb-who"><legend>Who gets them</legend>${all.map((a) => `<label><input type="checkbox" name="who" value="${a.id}"${skip.has(a.id) ? "" : " checked"}> ${esc(a.name)}</label>`).join("")}</fieldset>`,
    ok: { label: "Give", callback: (_e, button) => { const f = button.form; return { tier: f.elements.tier.value, n: Number(f.elements.n.value), reason: f.elements.reason.value.trim(), who: [...f.querySelectorAll("input[name='who']:checked")].map((i) => i.value) }; } },
    rejectClose: false,
  });
  if (!(res?.n >= 1)) return;
  if (!res.who.length) { ui.notifications.warn("Nobody was ticked, so no vouchers were given."); return; }
  await game.settings.set(MOD, "massSkip", all.filter((a) => !res.who.includes(a.id)).map((a) => a.id));
  return grantMany(all.filter((a) => res.who.includes(a.id)), res.n, res.tier, res.reason);
}

/** GM button in the token controls, above the binder. */
export function addMassVoucherButton(controls) {
  const tokens = controls.tokens ?? controls.token;
  if (!game.user.isGM || !tokens?.tools) return;
  tokens.tools.cbMassVouchers = {
    name: "cbMassVouchers", title: "Give vouchers to players", icon: "fa-solid fa-gifts", order: 96,
    button: true, visible: true, onChange: () => promptMassVouchers(),
  };
}

/** Every voucher tier and how many the character has, zeros included. */
export function voucherTable(actor) {
  const shards = Number(lib()?.getBalance(actor.id, "binder-shard")) || 0;
  const row = (icon, color, label, n) => `<li class="cb-count${n ? "" : " cb-none"}" style="--cb-color:${color}"><i class="fa-solid ${icon}"></i><span>${label}</span><strong>${n}</strong></li>`;
  return `<ul class="cb-counts">${VOUCHER_TIERS.map((t) => row("fa-ticket", TIER_COLORS[t], tierLabel(t), voucherBalance(actor, t))).join("")}${row("fa-gem", "#b08d57", "Binder Shard", shards)}</ul>`;
}

export function showVouchers(actor) {
  return foundry.applications.api.DialogV2.prompt({
    window: { title: `Vouchers: ${actor.name}`, icon: "fa-solid fa-ticket" },
    position: { width: 320 },
    content: voucherTable(actor),
    ok: { label: "Close" },
    rejectClose: false,
  });
}
