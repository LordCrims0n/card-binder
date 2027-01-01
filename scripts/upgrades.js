import { SLOT_NAMES, EXCHANGE_COST, canExchange, nextTier, pageRefund } from "./rules.js";
import { MOD, unlockedSlots, deckCap } from "./data.js";
import { esc, chat } from "./actions.js";
import { voucherId, voucherBalance, tierLabel, changeBalance, swapBalance } from "./vouchers.js";
import { askGM } from "./remote.js";

export const SHARD = "binder-shard";
const lib = () => game.modules.get("glitchsmith-lib")?.api?.currency ?? null;
const balance = (actor, id) => Number(lib()?.getBalance(actor.id, id)) || 0;

export const pageSlot = (item) => {
  const s = item?.flags?.[MOD]?.page;
  return Number.isInteger(s) ? s : null;
};

const failed = () => { ui.notifications.error("The trade didn't go through. No vouchers were spent."); return false; };

export function balances(actor) {
  return { shards: balance(actor, SHARD) };
}

/** Binder Shards are bought with Heroic Vouchers, the top of the exchange ladder. */
const SHARD_TIER = "heroic";
const shardCost = () => Math.max(1, Math.floor(Number(game.settings.get(MOD, "shardCost"))) || 1);

/** Swap Heroic Vouchers for Binder Shards at the world's rate. Nothing changes if the vouchers don't cover it. */
export async function exchangeShards(actor, n) {
  const api = lib();
  const rate = shardCost();
  n = Math.floor(Number(n));
  if (!api?.getCurrency?.(SHARD) || !api.getCurrency(voucherId(SHARD_TIER))) { ui.notifications.warn("Binder Shards aren't set up yet. Ask the GM."); return false; }
  if (!(n > 0)) return false;
  const cost = n * rate;
  const have = voucherBalance(actor, SHARD_TIER);
  if (have < cost) { ui.notifications.warn(`${n} Shard${n === 1 ? "" : "s"} cost${n === 1 ? "s" : ""} ${cost} ${tierLabel(SHARD_TIER)}${cost === 1 ? "" : "s"}; ${actor.name} has ${have}.`); return false; }
  if (!game.user.isGM) return askGM("shards", actor, { n });
  if (!await swapBalance(actor, voucherId(SHARD_TIER), cost, SHARD, n, "Exchange for Binder Shards")) return failed();
  await chat(actor, `<p><i class="fa-solid fa-gem"></i> <strong>${esc(actor.name)}</strong> trades ${cost} ${tierLabel(SHARD_TIER)}${cost === 1 ? "" : "s"} for <strong>${n} Binder Shard${n === 1 ? "" : "s"}</strong>.</p>`);
  return true;
}

/** What 1 voucher of the next tier up costs in vouchers of `tier` (world setting). */
export const exchangeCost = (tier) => Math.max(1, Math.floor(Number(game.settings.get(MOD, `exchange-${tier}`))) || EXCHANGE_COST[tier]);

/** Trade vouchers for `n` of the next tier up, as far as Heroic. Nothing changes if the vouchers don't cover it. */
export async function exchangeVouchers(actor, tier, n) {
  const api = lib();
  n = Math.floor(Number(n));
  if (!canExchange(tier) || !(n > 0)) return false;
  const to = nextTier(tier);
  if (!api?.getCurrency?.(voucherId(tier)) || !api.getCurrency(voucherId(to))) { ui.notifications.warn("Those vouchers aren't set up yet. Ask the GM."); return false; }
  const cost = n * exchangeCost(tier);
  const have = voucherBalance(actor, tier);
  const many = (count, t) => `${count} ${tierLabel(t)}${count === 1 ? "" : "s"}`;
  if (have < cost) { ui.notifications.warn(`${many(n, to)} cost${n === 1 ? "s" : ""} ${many(cost, tier)}; ${actor.name} has ${have}.`); return false; }
  if (!game.user.isGM) return askGM("exchange", actor, { tier, n });
  if (!await swapBalance(actor, voucherId(tier), cost, voucherId(to), n, `Exchange for ${tierLabel(to)}`)) return failed();
  await chat(actor, `<p><i class="fa-solid fa-right-left"></i> <strong>${esc(actor.name)}</strong> trades ${many(cost, tier)} for <strong>${many(n, to)}</strong>.</p>`);
  return true;
}

export async function promptExchange(actor) {
  const rate = shardCost();
  const row = (value, cost, from, to) => {
    const have = voucherBalance(actor, from);
    return `<option value="${value}"${have < cost ? " disabled" : ""}>${cost} ${tierLabel(from)}${cost === 1 ? "" : "s"} → 1 ${to} (you have ${have})</option>`;
  };
  const options = Object.keys(EXCHANGE_COST).map((t) => row(t, exchangeCost(t), t, tierLabel(nextTier(t)))).join("") + row("shard", rate, SHARD_TIER, "Binder Shard");
  const res = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Exchange vouchers: ${actor.name}`, icon: "fa-solid fa-right-left" },
    content: `<p>Trade vouchers up a tier, as far as Heroic, or for Binder Shards. Shards open <strong>Arcana Pages</strong> packs, which unlock binder slots and add 1 card of Deck space each. You have <strong>${balance(actor, SHARD)}</strong> Shards.</p>
      <div class="form-group"><label>Trade</label><select name="trade">${options}</select></div>
      <div class="form-group"><label>How many to buy</label><input type="number" name="n" value="1" min="1" step="1" autofocus></div>`,
    ok: { label: "Exchange", callback: (_e, button) => ({ trade: button.form.elements.trade.value, n: Number(button.form.elements.n.value) }) },
    rejectClose: false,
  });
  if (!(res?.n > 0) || !res.trade) return;
  if (res.trade === "shard") await exchangeShards(actor, res.n);
  else await exchangeVouchers(actor, res.trade, res.n);
}

/** An Arcana Page on a character unlocks its slot (or refunds what its pack costs if already open), then it's used up. */
export async function handlePage(item) {
  const actor = item.parent;
  const slot = pageSlot(item);
  if (!actor || slot == null) return;
  const open = unlockedSlots(actor);
  if (open.includes(slot)) {
    if (!game.user.isGM) return askGM("page", actor, { itemId: item.id });
    const tier = pageRefund(slot);
    if (!await changeBalance(actor, tier ? voucherId(tier) : SHARD, 1, "Duplicate Arcana Page")) return false;
    await chat(actor, `<p><i class="fa-solid fa-book-open"></i> <strong>${esc(actor.name)}</strong> already has <strong>${esc(SLOT_NAMES[slot])}</strong>. The page dissolves back into <strong>1 ${tier ? tierLabel(tier) : "Binder Shard"}</strong>.</p>`);
  } else {
    const extra = [...new Set([...(actor.getFlag(MOD, "unlocked") ?? []), slot])];
    await actor.setFlag(MOD, "unlocked", extra);
    await chat(actor, `<p><i class="fa-solid fa-unlock"></i> <strong>${esc(actor.name)}</strong> binds a new page into their Prosperity Card Binder: <strong>${esc(SLOT_NAMES[slot])}</strong> is unlocked! Their Deck now holds <strong>${deckCap(actor)}</strong> cards.</p>`);
  }
  await item.delete();
  return true;
}
