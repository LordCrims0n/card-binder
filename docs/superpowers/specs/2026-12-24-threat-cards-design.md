# Threat Cards (GM) — short design

**Intent:** the GM gets the same kind of gacha the players have, for Threat Cards, earned from the table's luck: every natural 1 a player rolls and every natural 20 the GM rolls pays 1 Threat Voucher. Only the GM can see or use any of it.

**Approaches considered**
1. *Tiered pools like the players' (one voucher per tier).* Mirrors Prosperity, but 9 pools and 9 currencies for ~24 cards is overhead the GM doesn't want.
2. *One Threat pool with rarities inside, one voucher.* **Chosen by the GM.**
3. *A slotted GM binder.* Rejected: slots and a round cap slow the GM down mid-fight.

**Decisions**
- Currency `threat-voucher` (GlitchSmith), held by the **Threat Cards** NPC actor (found by flag, else by name, else created; GM-owned only).
- Pool `pool-threat`: 1 Threat Voucher per pull, single pulls only, `showInToolbar:false` (filtered out of the players' pool list by the module; Unboxing refuses pulls from unlisted pools). Opened by the GM pinned to the Threat Cards actor. Pulls refused for non-GMs.
- Rarities: Minor 60% (1d4/1d6 boosts), Moderate 30% (1d8/1d12 boosts and the tactical cards), Major 10% (Devastating Strike, Unerring Strike, Alter Reality, Crippling Setback, Dark Turn).
- Earning: active GM's client watches chat. Author is a GM → each kept natural 20 (one per roll) pays 1. Author is a player → each kept natural 1 pays 1. Setting "Threat Vouchers from natural 1s/20s" (on). The note is whispered to GMs.
- **Threat Hand** window: skull button in the token controls (GM only). Shows the voucher count, Open Threat Gacha, Add vouchers, and the held cards with **Play** (posts the card publicly, then removes one copy).
- Existing 31 cards: tagged with a rarity, 7 blank descriptions filled (GM to review), one missing Minor Offensive Boost added; duplicates are one pool entry each.

**Left to the builder:** window styling, chat card wording.
