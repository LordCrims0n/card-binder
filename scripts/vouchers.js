import { naturalTwenties, rollVoucherTier, VOUCHER_TIERS } from "./rules.js";
import { MOD, isPlayerCharacter } from "./data.js";
import { esc, chat } from "./actions.js";

/** Vouchers live in GlitchSmith Library's currencies (what Unboxing the Mystery's gacha charges). One currency per tier. */
const lib = () => game.modules.get("glitchsmith-lib")?.api?.currency ?? null;
export const voucherId = (tier) => `voucher-${tier}`;
export const tierLabel = (tier) => `${tier.charAt(0).toUpperCase()}${tier.slice(1)} Voucher`;
const TIER_COLORS = { common: "#9aa0a6", uncommon: "#4caf50", rare: "#2196f3", epic: "#9c27b0", heroic: "#ff9800", mythic: "#e91e63", relic: "#00bcd4", legendary: "#ffc107", celestial: "#f06292", special: "#d4af37" };

export function voucherBalance(actor, tier) {
  return Number(lib()?.getBalance(actor.id, voucherId(tier))) || 0;
}

/** { tier: count } for every voucher tier. */
export function wallet(actor) {
  return Object.fromEntries(VOUCHER_TIERS.map((t) => [t, voucherBalance(actor, t)]));
}

let warned = false;
export async function grantVouchers(actor, n, reason, tier = "common") {
  const api = lib();
  if (!api?.getCurrency?.(voucherId(tier))) {
    if (!warned && game.user.isGM) ui.notifications.warn(`Card Binder: the "${tierLabel(tier)}" currency isn't set up in Unboxing the Mystery.`);
    warned = true;
    return false;
  }
  await api.modifyBalance(actor.id, voucherId(tier), n, { source: MOD, reason: reason ?? tierLabel(tier) });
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
