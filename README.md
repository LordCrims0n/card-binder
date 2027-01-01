# Card Binder (Ardynn)

> **AI-created.** This module was written by Claude (Anthropic) for LordCrims0n's Ardynn campaign.

> **Personal project.** This is LordCrims0n's own creation, made for personal use in his home D&D 5e game. It is **not monetized in any way**: it isn't sold, there are no paid tiers, donations or ads, and it's not part of any commercial product.

**Install in Foundry:** Setup → Add-on Modules → Install Module → paste this Manifest URL:
`https://raw.githubusercontent.com/LordCrims0n/card-binder/main/module.json`

Requires **D&D 5e** and **Unboxing the Mystery**.

A Card Binder for Prosperity Cards: one page of 10 fixed-size slots (26 space), a pocket for loose cards, free card use (3 per round in combat), one-shot cards that burn off, Persistent cards that buff while slotted, and Prosperity Vouchers earned on every natural 20 and spent in Unboxing the Mystery's gacha pools.

## Setup (already done in Ardynn)

- **Prosperity Voucher** is a special currency in Unboxing the Mystery (id `prosperity-voucher`).
- Card packs (Unboxing gacha pools), **Prosperity Card Pack - Common … Celestial**, each holding only its tier's cards, costing 1 / 3 / 5 / 10 / 15 / 25 / 35 / 45 / 55 vouchers per pack. Empty pools are hidden from the toolbar.
- A card is a Prosperity Card when it has `flags.card-binder.card = { tier, kind }` (kind `oneshot` or `persistent`). A Persistent card's buff goes on the card's Effects tab.

## Rules

- **Prosperity Card Binder:** every player character gets one. Only The Spark is open at first; The Coin and The Key pages come from the Common pack, The Thread and The Ember pages from the Uncommon pack, and the rest from the Arcana Pages pack. One page of 10 slots (26 space): The Spark, The Coin, The Key, The Thread, The Ember (size 1), The Lantern, The Mask (size 2), The Crown (size 3), The Tower (size 4), The Grand Arcanum (size 10). Smaller cards share a bigger slot.
- **Joined slots:** a card up to size 6 can lie across open slots that sit next to each other, from The Spark to The Tower, in that order. A locked or full slot breaks the join. The Grand Arcanum and The Wheel never join, so Celestials still need The Grand Arcanum. The card shows in each slot it covers with its share (such as 1/2), and using or removing it frees them all.
- **Deck:** new cards land here. It holds 6 cards (setting), plus 1 for every Arcana Page unlocked, up to 15. Slotted cards and voucher cards don't count. The gacha won't pull while it's full, and a card that arrives anyway turns back into its voucher. Slot them from the Deck; a slotted card that's removed or moved is destroyed. The trash icon on a Deck card destroys it (one copy at a time) with no voucher back.
- **Using cards:** free, up to 3 per combat round (setting). One-shots burn off; Persistent cards buff while slotted. Cards can't be used from the normal 5e sheet.
- **Vouchers:** every natural 20 a player character rolls (kept die only) pays 1; the GM can give more from the binder window or the character sheet header, or to several characters at once with **Give vouchers to players** in the token controls.
- **Exchange:** the binder's Exchange button trades vouchers for the next tier up, as far as Heroic: 2 Common → 1 Uncommon, 4 Uncommon → 1 Rare, 6 Rare → 1 Epic, 8 Epic → 1 Heroic (settings). Mythic and higher vouchers only come from lucky rolls or the GM. It also trades 1 Heroic Voucher for 1 Binder Shard (setting).
