import { SLOT_NAMES } from "./rules.js";
import { MOD, unlockedSlots } from "./data.js";
import { esc, chat } from "./actions.js";
import { voucherCurrencyId } from "./vouchers.js";

export const SHARD = "binder-shard";
const lib = () => game.modules.get("glitchsmith-lib")?.api?.currency ?? null;
const balance = (actor, id) => Number(lib()?.getBalance(actor.id, id)) || 0;

export const pageSlot = (item) => {
  const s = item?.flags?.[MOD]?.page;
  return Number.isInteger(s) ? s : null;
};

export function balances(actor) {
  return { shards: balance(actor, SHARD) };
}

/** Swap vouchers for Binder Shards at the world's rate. Nothing changes if the vouchers don't cover it. */
export async function exchangeShards(actor, n) {
  const api = lib();
  const voucher = await voucherCurrencyId();
  const rate = Number(game.settings.get(MOD, "shardRate")) || 5;
  n = Math.floor(Number(n));
  if (!api || !voucher || !api.getCurrency?.(SHARD)) { ui.notifications.warn("Binder Shards aren't set up yet. Ask the GM."); return false; }
  if (!(n > 0)) return false;
  const cost = n * rate;
  const have = balance(actor, voucher);
  if (have < cost) { ui.notifications.warn(`${n} Shard${n === 1 ? "" : "s"} costs ${cost} vouchers; ${actor.name} has ${have}.`); return false; }
  await api.modifyBalance(actor.id, voucher, -cost, { source: MOD, reason: "Exchange for Binder Shards" });
  await api.modifyBalance(actor.id, SHARD, n, { source: MOD, reason: "Exchanged from vouchers" });
  await chat(actor, `<p><i class="fa-solid fa-gem"></i> <strong>${esc(actor.name)}</strong> trades ${cost} Prosperity Vouchers for <strong>${n} Binder Shard${n === 1 ? "" : "s"}</strong>.</p>`);
  return true;
}

export async function promptExchange(actor) {
  const voucher = await voucherCurrencyId();
  const rate = Number(game.settings.get(MOD, "shardRate")) || 5;
  const have = voucher ? balance(actor, voucher) : 0;
  const n = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Exchange for Binder Shards: ${actor.name}`, icon: "fa-solid fa-gem" },
    content: `<p>${rate} Prosperity Vouchers = 1 Binder Shard. You have <strong>${have}</strong> vouchers and <strong>${balance(actor, SHARD)}</strong> Shards. Shards buy pulls from the <strong>Arcana Pages</strong> gacha, which unlock binder slots.</p>
      <div class="form-group"><label>Shards to buy</label><input type="number" name="n" value="1" min="1" step="1" autofocus></div>`,
    ok: { label: "Exchange", callback: (_e, button) => Number(button.form.elements.n.value) },
    rejectClose: false,
  });
  if (n > 0) await exchangeShards(actor, n);
}

/** An Arcana Page on a character unlocks its slot (or refunds a Shard if already open), then it's used up. */
export async function handlePage(item) {
  const actor = item.parent;
  const slot = pageSlot(item);
  if (!actor || slot == null) return;
  const open = unlockedSlots(actor);
  if (open.includes(slot)) {
    await lib()?.modifyBalance(actor.id, SHARD, 1, { source: MOD, reason: "Duplicate Arcana Page" });
    await chat(actor, `<p><i class="fa-solid fa-book-open"></i> <strong>${esc(actor.name)}</strong> already has <strong>${esc(SLOT_NAMES[slot])}</strong>. The page dissolves back into <strong>1 Binder Shard</strong>.</p>`);
  } else {
    const extra = [...new Set([...(actor.getFlag(MOD, "unlocked") ?? []), slot])];
    await actor.setFlag(MOD, "unlocked", extra);
    await chat(actor, `<p><i class="fa-solid fa-unlock"></i> <strong>${esc(actor.name)}</strong> binds a new page into their Prosperity Card Binder: <strong>${esc(SLOT_NAMES[slot])}</strong> is unlocked!</p>`);
  }
  await item.delete();
}
