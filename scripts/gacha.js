import { overLimit, LIMITED_TIERS } from "./rules.js";
import { MOD, isCard, cardData } from "./data.js";
import { esc, chat } from "./actions.js";
import { grantVouchers, tierLabel } from "./vouchers.js";
import { isThreatPool, ThreatHand, THREAT_POOL } from "./threat.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const limitCap = () => Number(game.settings.get(MOD, "limitCap")) || 1;

/** Tiers of the Prosperity Cards an actor holds (Deck and slots; voucher cards don't count). */
export function heldTiers(actor, excludeId = null) {
  return actor.items.filter((i) => i.id !== excludeId && isCard(i) && cardData(i).kind !== "voucher").map((i) => cardData(i).tier);
}

/** A card that would go over a tier's limit is turned back into its voucher. Returns true if it was refunded. */
export async function enforceLimit(actor, item) {
  const cd = cardData(item);
  if (!cd || cd.kind === "voucher" || !overLimit(heldTiers(actor, item.id), cd.tier, limitCap())) return false;
  await item.delete();
  await chat(actor, `<p><i class="fa-solid fa-hand"></i> <strong>${esc(actor.name)}</strong> can only hold ${limitCap()} ${cap(cd.tier)} card${limitCap() === 1 ? "" : "s"} at a time. <strong>${esc(item.name)}</strong> fades back into a ${esc(tierLabel(cd.tier))}.</p>`);
  await grantVouchers(actor, 1, `returning ${item.name}`, cd.tier);
  return true;
}

/* ---------- Unboxing the Mystery's Gacha window ---------- */

const poolOf = (app) => game.settings.get("unboxing-mystery", "gacha-pools")?.[app?._selectedPoolId] ?? null;
const voucherTierOf = (pool) => /^voucher-(.+)$/.exec(pool?.cost?.currencyId ?? "")?.[1] ?? null;
const pullingActor = () => canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character ?? null;

/** Voucher pools pull one at a time, and a limited tier can't be pulled while the player already holds one. */
export function patchGacha() {
  const GachaApp = game.modules.get("unboxing-mystery")?.api?.GachaApp;
  const actions = GachaApp?.DEFAULT_OPTIONS?.actions;
  if (!actions || actions["pull-1"]?.cbPatched) return;
  const single = actions["pull-1"];
  const multi = actions["pull-multi"];
  const guardedSingle = function (...args) {
    const pool = poolOf(this);
    if (isThreatPool(pool) && !game.user.isGM) { ui.notifications.warn("That gacha is for the GM only."); return; }
    const tier = voucherTierOf(pool);
    const actor = pullingActor();
    if (tier && actor && LIMITED_TIERS.includes(tier) && overLimit(heldTiers(actor), tier, limitCap())) {
      ui.notifications.warn(`${actor.name} already holds a ${cap(tier)} card. Use it first, then pull again.`);
      return;
    }
    const result = single.apply(this, args);
    if (isThreatPool(pool)) Promise.resolve(result).then(() => ThreatHand.rerender());
    return result;
  };
  const guardedMulti = function (...args) {
    if (voucherTierOf(poolOf(this)) || isThreatPool(poolOf(this))) { ui.notifications.warn("Vouchers pull one card at a time."); return; }
    return multi.apply(this, args);
  };
  // Players never see the GM's Threat pool. (Unboxing refuses pulls from pools hidden from its list, so the pool stays listed and is filtered here.)
  const prepare = GachaApp.prototype._prepareContext;
  GachaApp.prototype._prepareContext = async function (...args) {
    if (!game.user.isGM && this._selectedPoolId === THREAT_POOL) { this._selectedPoolId = null; this._view = "poolList"; }
    const ctx = await prepare.apply(this, args);
    if (!game.user.isGM && Array.isArray(ctx?.pools)) {
      ctx.pools = ctx.pools.filter((p) => p.id !== THREAT_POOL);
      ctx.hasPools = ctx.pools.length > 0;
    }
    return ctx;
  };
  guardedSingle.cbPatched = true;
  actions["pull-1"] = guardedSingle;
  actions["pull-multi"] = guardedMulti;
}

/** Hide the multi-pull button on voucher pools. */
export function decorateGacha(app, element) {
  const pool = poolOf(app);
  if (app?.constructor?.name !== "GachaApp" || !(voucherTierOf(pool) || isThreatPool(pool))) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  root?.querySelectorAll("[data-action='pull-multi']").forEach((b) => b.remove());
}
