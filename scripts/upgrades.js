import { SLOT_NAMES } from "./rules.js";
import { MOD, unlockedSlots, deckCap } from "./data.js";
import { esc, chat } from "./actions.js";
import { voucherId, voucherBalance } from "./vouchers.js";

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

/** Swap Common Vouchers for Binder Shards at the world's rate. Nothing changes if the vouchers don't cover it. */
export async function exchangeShards(actor, n) {
  const api = lib();
  const rate = Number(game.settings.get(MOD, "shardRate")) || 3;
  n = Math.floor(Number(n));
  if (!api?.getCurrency?.(SHARD) || !api.getCurrency(voucherId("common"))) { ui.notifications.warn("Binder Shards aren't set up yet. Ask the GM."); return false; }
  if (!(n > 0)) return false;
  const cost = n * rate;
  const have = voucherBalance(actor, "common");
  if (have < cost) { ui.notifications.warn(`${n} Shard${n === 1 ? "" : "s"} costs ${cost} Common Vouchers; ${actor.name} has ${have}.`); return false; }
  await api.modifyBalance(actor.id, voucherId("common"), -cost, { source: MOD, reason: "Exchange for Binder Shards" });
  await api.modifyBalance(actor.id, SHARD, n, { source: MOD, reason: "Exchanged from Common Vouchers" });
  await chat(actor, `<p><i class="fa-solid fa-gem"></i> <strong>${esc(actor.name)}</strong> trades ${cost} Common Vouchers for <strong>${n} Binder Shard${n === 1 ? "" : "s"}</strong>.</p>`);
  return true;
}

export async function promptExchange(actor) {
  const rate = Number(game.settings.get(MOD, "shardRate")) || 3;
  const n = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Exchange for Binder Shards: ${actor.name}`, icon: "fa-solid fa-gem" },
    content: `<p>${rate} Common Vouchers = 1 Binder Shard. You have <strong>${voucherBalance(actor, "common")}</strong> Common Vouchers and <strong>${balance(actor, SHARD)}</strong> Shards. Shards buy pulls from the <strong>Arcana Pages</strong> gacha, which unlock binder slots and add 1 card of Deck space each.</p>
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
    await chat(actor, `<p><i class="fa-solid fa-unlock"></i> <strong>${esc(actor.name)}</strong> binds a new page into their Prosperity Card Binder: <strong>${esc(SLOT_NAMES[slot])}</strong> is unlocked! Their Deck now holds <strong>${deckCap(actor)}</strong> cards.</p>`);
  }
  await item.delete();
}
