# Binder Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Locked Arcana slots unlocked by Arcana Pages from a Shard-priced gacha pool; voucher→Shard exchange; Special size-5 cards spanning the base slots; Details-tab button.
**Architecture:** extend `rules.js` (pure, tested) for locked slots and spans; Foundry glue in `data.js`, `actions.js`, `binder-window.js`, `main.js`, new `upgrades.js`.
**Spec:** `docs/superpowers/specs/2026-12-24-binder-upgrades-design.md`

## Global Constraints
- BASE_SLOTS = [0,1,2,3,4]; lockable slots 5–9. `SIZE.special = 5`; special spans slots 0–4 only.
- Currency `binder-shard` (virtual, integer); `shardRate` default 5 vouchers per Shard.
- Page odds 30/30/20/15/5 for slots 5/6/7/8/9. Duplicate page refunds 1 Shard.

## Review Focus
- A Special card offered while any base slot holds a card → not offered / refused. (Task 1 test)
- A size-2 card with only base slots unlocked → no slot offered ("No room"/"Locked"). (Task 1 test)
- Exchanging more Shards than the voucher balance covers → refused, nothing deducted. (Task 3 live)
- A duplicate Arcana Page → consumed and +1 Shard, slot list unchanged. (Task 3 live)
- Existing binders after update → base slots only; any card in a now-locked slot moved to the Deck. (Task 2 live)

### Task 1: Rules — locked slots and Special spans
Files: `scripts/rules.js`, `tests/rules.test.mjs`
Produces: `BASE_SLOTS`, `SIZE.special`, `slotUsage(cards)` accepting `{slot,size,span}` (span fills slots slot..slot+span-1 completely), `fittingSlots(size, usage, unlocked = all, tier)`, `fitsSlot(size, i, usage, unlocked = all, tier)`; for tier `special`: returns `[0]` only when slots 0–4 are all empty and unlocked; other tiers never use a locked slot.
- [ ] Tests: special size 5; special fits `[0]` on empty usage; not when slot 2 used; size-1 with unlocked=[0..4] → [0..4]; size-2 with unlocked=[0..4] → []; span usage `[{slot:0,size:5,span:5}]` → [1,1,1,1,1,0,0,0,0,0].
- [ ] Run (fail) → implement → run (pass) → commit.

### Task 2: Locks, Special slotting, Details button, migration
Files: `scripts/data.js` (`unlockedSlots(actor) -> number[]`), `scripts/actions.js` (slotCard uses unlocked + tier; special sets `span: 5`), `scripts/binder-window.js` (locked tiles; merged base tile when a special is slotted), `scripts/main.js` (button on Details tab too; ready: for each player character move cards in locked slots to the Deck).
- [ ] Live: fresh character shows 5 open + 5 locked; size-2 card shows "Locked"; Special card fills the base as one tile; button on Details tab.

### Task 3: Shards, exchange, Arcana Pages
Files: `scripts/upgrades.js` (`exchangeShards(actor, n)`, `handlePage(item)`), `scripts/main.js` (createItem: pages → handlePage; settings `shardRate`), window Exchange button.
- [ ] Setup in Ardynn: currency `binder-shard`; 5 page items in folder "Arcana Pages"; pool "Arcana Pages" (cost 1 Shard, 5 rarities with the odds); Fortuitous Circumstance → tier special, removed from Celestial pool (hidden).
- [ ] Live: exchange 2 Shards with 10 vouchers → vouchers 0, Shards 2; exchanging with too few vouchers refused; pull → page unlocks its slot; duplicate → +1 Shard.
- [ ] Bump version 1.1.0, merge to main after the GM's yes, update module through Setup.
