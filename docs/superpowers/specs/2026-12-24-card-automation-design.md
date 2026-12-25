# Card automation (Prosperity and Threat) — short design

**Intent:** using a card does what the card says, so nobody tracks "+1d8 on my next save" or applies healing by hand. "As much as we can", inside a DAS (full automation) dnd5e 6.1.2 world without Midi-QOL.

**Approaches considered**
1. *DAS content recipes.* Deepest hooks (on-hit, teleport, expiry), but DAS is at 0.294 and changes often; card behavior would break on DAS updates.
2. *Card Binder's own engine on dnd5e's roll pipeline.* `dnd5e.preRollV2` fires for every roll with `hookNames` (attack, damage, savingThrow, concentration, skill, abilityCheck, d20Test). Bonuses, advantage, `min20` and critical-style doubling were verified live; DAS judges hits from those rolls. **Chosen** (the GM handed over the how).
3. *Install Midi-QOL.* Ruled out: incompatible with DAS.

**Decisions**
- Cards that act on a roll that already happened stay **GM-ruled chat cards** (GM's choice): Second Look, Lucky Break, Thread of Fate, Countermand, Succeed on Hit, Shared Fate, Rewind. Also manual: Twin Strike, Borrowed Power, Fate Rewritten, Fortuitous Circumstance, Alter Reality, Dark Turn, Destructive Precision ("reroll your damage die" has no clean dice rule).
- **Riders:** pending "next roll" buffs are ActiveEffects on the creature (card image as icon) flagged `card-binder.rider`: `on` (attack / damage / save / skill / check / concentration / d20 / defend / defend-melee), `bonus`, `adv`, `disadv`, `min20`, `double`, `autoHit` (+99 labelled with the card), `penalty` (for defend), `uses` (1 = consumed on the first matching roll; none = lasts until it expires).
- **Instant effects:** heal, temp HP (no stacking: keeps the higher), Hit Dice, short rest for the party, full restore, regain a spell slot, stabilise/revive a target, end conditions (choice or all), Unbroken ward (drop to 1 instead of 0), Pocket Light (token light for 1 hour), move-to-a-clicked-spot (teleport, so no opportunity attacks).
- **Targets:** "one creature/ally" cards use the user's Foundry targets (self if none, where the card allows). Area cards measure from the user's token (Rally: friendly tokens within 30 ft; Omen of Dread: hostile tokens within 30 ft roll the save, made by the GM's client, and get frightened).
- **Durations:** "until the end of its next turn" is tracked against the combat turn order; minute/hour/day effects use world time. The active GM's client removes expired card effects.
- **Threat cards** are played on the GM's selected token; if none is selected, a picker lists the scene's tokens.
- **Permissions:** writes to documents the user doesn't own go to the active GM over the module socket.
- Rolls made by card automation are flagged so they don't pay Threat Vouchers.

**Left to the builder:** chat wording, icons, exact picker layout.
