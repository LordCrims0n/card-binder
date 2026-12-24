# Binder upgrades, Special cards, Details button — Design (approved 2026-12-24)

**Why:** give players a long-term goal between card pulls: the binder itself grows.

## Decided
- **Details tab button:** the "Prosperity Card Binder" button also appears on the character sheet's Details tab.
- **Base binder:** The Spark, The Coin, The Key, The Thread, The Ember (five size-1 slots). The Lantern, The Mask, The Crown, The Tower and The Grand Arcanum start **locked**, shown greyed with a lock and "Unlock with an Arcana Page".
- **Binder Shards** (new special currency, id `binder-shard`): only obtained by exchanging vouchers through an **Exchange** button in the binder: **5 vouchers per Shard** (world setting `shardRate`).
- **Arcana Pages gacha pool:** 1 Shard per pull, one page per pull. Odds: Lantern 30%, Mask 30%, Crown 20%, Tower 15%, Grand Arcanum 5%.
- **Arcana Page items** ("Arcana Page: The Lantern", …): when one lands on a player character it unlocks that slot and is consumed. A duplicate (slot already unlocked) is consumed and refunds 1 Shard.
- **Special tier:** size 5. A Special card fits only across the five base slots, and only when all five are empty; while slotted, those five draw as one long slot. Special cards are not in any gacha pool (GM hands them out). **Fortuitous Circumstance** becomes Special (the Celestial pool is empty again and hidden).

## Approaches
Builds inside the existing Card Binder module (same flags-on-items pattern). Alternatives (a separate upgrade module; upgrades as Active Effects) add moving parts for no gain.

## Calls made in the write-up
- Unlocked slots are stored on the actor (`flags.card-binder.unlocked`, slot indexes 5–9); base slots 0–4 are always open.
- Cards already slotted in slots that become locked move to the Deck (not destroyed), since the change is the GM's, not the player's.
- A Special card records `loc = { where: "slot", slot: 0, span: 5 }`.
