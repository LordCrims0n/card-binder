import { naturalTwenties } from "./rules.js";
import { MOD, isPlayerCharacter } from "./data.js";
import { esc, chat } from "./actions.js";

const CURRENCY_URL = "/modules/unboxing-mystery/scripts/core/currency.js";
let currencyApi = null;

async function api() {
  if (!currencyApi) {
    try { currencyApi = await import(CURRENCY_URL); }
    catch (err) { console.error(`${MOD} | couldn't load Unboxing the Mystery's currency functions`, err); currencyApi = {}; }
  }
  return currencyApi;
}

function listCurrencies(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") return Object.entries(raw).map(([id, v]) => ({ id, ...(typeof v === "object" ? v : { name: String(v) }) }));
  return [];
}

/** The Unboxing special currency used as Prosperity Vouchers: the setting, or the one named "Prosperity Voucher". */
export async function voucherCurrencyId() {
  const set = game.settings.get(MOD, "voucherCurrency");
  if (set) return set;
  const { getSpecialCurrencies } = await api();
  const found = listCurrencies(getSpecialCurrencies?.()).find((c) => /prosperity\s*voucher/i.test(c.name ?? c.label ?? ""));
  return found?.id ?? null;
}

let warned = false;
export async function grantVouchers(actor, n, reason) {
  const id = await voucherCurrencyId();
  const { getSpecialCurrencyBalance, setSpecialCurrencyBalance } = await api();
  if (!id || !getSpecialCurrencyBalance || !setSpecialCurrencyBalance) {
    if (!warned && game.user.isGM) ui.notifications.warn("Card Binder: set up a special currency named \"Prosperity Voucher\" in Unboxing the Mystery so vouchers can be paid.");
    warned = true;
    return false;
  }
  const before = Number(await getSpecialCurrencyBalance(actor, id)) || 0;
  await setSpecialCurrencyBalance(actor, id, before + n);
  await chat(actor, `<p class="cb-voucher"><i class="fa-solid fa-ticket"></i> <strong>${esc(actor.name)}</strong> earns <strong>${n} Prosperity Voucher${n === 1 ? "" : "s"}</strong>${reason ? ` for ${esc(reason)}` : ""}! <span class="cb-hint">(now ${before + n})</span></p>`);
  return true;
}

/** Active GM only: pay a voucher for every natural 20 a player character rolls. */
export function onChatMessage(message) {
  if (game.user !== game.users.activeGM || !game.settings.get(MOD, "natVouchers")) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!isPlayerCharacter(actor)) return;
  const n = naturalTwenties(message.rolls);
  if (n > 0) grantVouchers(actor, n, "a natural 20");
}

export async function promptVouchers(actor) {
  const n = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Give Prosperity Vouchers: ${actor.name}` },
    content: `<div class="form-group"><label>How many?</label><input type="number" name="n" value="1" min="1" step="1" autofocus></div>`,
    ok: { label: "Give", callback: (_e, button) => Number(button.form.elements.n.value) },
    rejectClose: false,
  });
  if (n > 0) await grantVouchers(actor, Math.floor(n), "from the GM");
}
