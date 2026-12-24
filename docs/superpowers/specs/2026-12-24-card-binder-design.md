# Card Binder (Ardynn) — Design

*Status: draft for the GM's approval. Nothing built yet. World: Ardynn (Foundry 14.371, D&D 5e 6.1.2). Sister system to the Cloak of Prosperity in Dungeon Crawler Crimson.*

## 1. Intent

Give Ardynn's players the same collect-it, slot-it, spend-it loop that Crimson's crawlers have with Prosperity Patches, rebuilt for D&D 5e. Prosperity Cards are earned as vouchers, pulled from gacha pools in Unboxing the Mystery, kept in a **Card Binder**, and used for a free burst of luck or power. The table: 6 players, level 6, low-to-medium magic, no common language.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every player character has a Card Binder: one page, 10 fixed slots, a pocket.
- Players earn vouchers on any natural 20, or from the GM, and spend them on per-tier gacha pulls.
- Cards are used for free (max 3 per round in combat); one-shot cards burn off, Persistent cards buff while slotted.
- Works from the character sheet without the GM doing bookkeeping.

**Non-goals**
- No loot-box tiers (Bronze–Celestial). Each card tier has its own gacha pool.
- No Kiosk; Unboxing the Mystery's gacha is the shop.
- No changes to the Cloak of Prosperity module or the Crimson world.

**Anti-goals (failure even if it "works")**
- Players able to dodge the binder rules (slotting, 3-per-round, destroy-on-removal) through the normal 5e sheet.
- Vouchers paid for monster/NPC rolls, or twice for one roll.
- Anything that permanently edits a character's base stats.

## 3. The rules (as decided with the GM)

### Cards
- The 24 existing Ardynn Prosperity Cards plus a **new set written for 5e** (written later, separately; tone: fits a low-to-medium magic world; language/understanding cards are a strong hook since there's no common language).
- Crimson's **9 tiers** and sizes: Common 1, Uncommon 1, Rare 2, Epic 2, Heroic 3, Mythic 3, Relic 4, Legendary 6, Celestial 10.
- Two kinds:
  - **One-shot:** used from its slot, takes effect, burns off and frees its space.
  - **Persistent:** never used up. Its buff is on the character the whole time it's slotted (switches on the moment it's slotted, announced in chat). (Crimson's "permanent" is renamed "Persistent".)

### The Binder
- Every player character gets one. No attunement, no equipment slot.
- One page, **10 slots, 26 space**:

| Slot size | Count | Space |
|---|---|---|
| 1 | 5 | 5 |
| 2 | 2 | 4 |
| 3 | 1 | 3 |
| 4 | 1 | 4 |
| 10 | 1 | 10 |

- A slot's size is a space budget. Any cards whose sizes add up to the slot size or less can share it (e.g. the size-10 slot can hold a Legendary, or five Rares, or ten Commons). A card can't go in a slot smaller than itself. Legendary and Celestial cards therefore compete for the single size-10 slot.
- **Pocket:** unlimited holding area for unslotted cards. Cards in the pocket can be moved freely (into slots, out of the binder).
- **Slotting is committing:** removing a slotted card before it's used **destroys it** (Persistent cards included; their buff ends).

### Using cards
- Using a card costs **no action**. In combat, max **3 cards per round** per character. Outside combat, no limit.

### Vouchers
- Prosperity Vouchers are an **Unboxing the Mystery special currency**.
- Earned:
  - **Any natural 20** on any d20 rolled for a player character: attacks, ability checks, saves, death saves, initiative, tool checks, raw `/r 1d20` in chat. With advantage/disadvantage only the kept die counts. One voucher per roll.
  - Given by the GM (Unboxing's currency manager, or a module button).
- Each voucher earned posts a chat card naming the character and the roll.
- Spent: one gacha pool per tier, priced like Crimson's ladder: Common 1, Uncommon 3, Rare 5, Epic 10, Heroic 15, Mythic 25, Relic 35, Legendary 45, Celestial 55 vouchers.

## 4. Approaches considered

1. **New Card Binder module modelled on the Cloak (chosen).** Binder is a normal 5e item; cards are normal items flagged with their location (pocket / slot). Own binder window. One-shot cards run through 5e's own Use (activities). Persistent buffs are item effects that only apply while slotted. Separate module and GitHub repo. Chosen because it reuses a pattern proven at the table, keeps Crimson untouched, and can enforce the rules exactly.
2. **Binder as a 5e container (backpack-style).** Free "cards inside the binder" display on the sheet, but 5e lets players use and move contained items directly, bypassing slotting, the 3-per-round cap and destroy-on-removal unless many paths are blocked. More work, weaker rules.
3. **Extend the Cloak of Prosperity module for both systems.** Shared fixes, but the Cloak is tied to CrawlSpace's sheet and paper doll and the rules differ (fixed slots, Persistent, nat 20s); every change would risk Crimson mid-campaign.

## 5. How it's built (decided)

- A Foundry module, **D&D 5e only**, v13–v14, hosted in its own public GitHub repo under LordCrims0n with an "AI-created" and "personal use, not monetized" notice (same as the Cloak repo), installed via manifest URL so updates come through Foundry's Update button.
- Depends on **Unboxing the Mystery** (required, must be enabled in Ardynn) for gacha pools and the voucher currency.
- **Binder:** a 5e item (equipment/trinket type) marked as a Card Binder. Auto-created on every player character when the module first loads and when a new player character is made; GM button to give one manually.
- **Cards:** 5e items marked as Prosperity Cards with tier, size, kind (one-shot / Persistent). Location stored on the card (pocket, or slot index). Cards in the binder are hidden from the normal inventory list (setting, on by default).
- **Auto-pocket:** any new Prosperity Card arriving on a player character (gacha pull, trade, drag-drop) goes straight to the pocket.
- **Binder window:** opened from a button on the character sheet's inventory. Shows the 10 slots as a grid (bigger tiles for bigger slots) with space used per slot, and the pocket. Pocket cards have a slot menu listing **only slots the card fits right now** (big enough, with room) and can be dragged onto a slot. Slotted cards have Use (one-shots) and Remove (destroys, with confirm). Hover shows tier, size, kind and effect.
- **Using a one-shot:** runs the card's own 5e Use (its activity: damage, healing, saves, effects), then posts a card chat message and burns the card off (quantity −1 or delete). If the 5e Use is cancelled, the card is not spent.
- **Persistent:** the card's effects only apply while it's slotted; they switch off in the pocket and vanish when the card is destroyed.
- **3-per-round cap:** tracked per character per combat round; the 4th use in a round is refused with a message. No limit out of combat.
- **Blocking bypasses:** a Prosperity Card's normal 5e Use from the sheet/hotbar is refused with "Slot it in your Card Binder and use it from there" unless it's being used from the binder.
- **Natural 20s:** detected from 5e's roll results (and plain chat rolls) for actors owned by a player; pays 1 voucher to that character via Unboxing's currency functions; posts a chat card. Rolls in GM-only/blind modes still count if the actor is a player character (the GM's own NPC rolls never do).
- **GM tools:** give vouchers / give a card / give a binder; a setting for the per-round cap and to switch nat-20 vouchers off.

## 6. Calls made in the write-up (GM to check)

- **Voucher prices** copy Crimson's Kiosk ladder (1/3/5/10/15/25/35/45/55).
- **Moving a slotted card to another slot counts as removing it** (destroyed). Only pocket cards move freely.
- **Slotting a Persistent card doesn't count** toward the 3-per-round cap; only using a one-shot does.
- **Player-character rolls in private/blind modes still pay out**, since the GM said any d20 counts.
- **Tiers for the 24 existing cards:** the builder proposes a tier (and one-shot/Persistent) for each from its text; the GM approves the list before it's applied.
- **Unboxing the Mystery must be switched on in Ardynn** (it's installed but currently off).

## 7. Left to the builder

- Exact 5e item type for the binder and how to hide it from attunement/equipment UI.
- How to read the kept d20 from 5e 6.x roll objects (and `/r` chat rolls) reliably, and de-duplicating so one roll pays once.
- How to call Unboxing the Mystery's currency functions (they're exported from its `scripts/core/currency.js`; check whether the module exposes an API first).
- How to set up the 9 gacha pools and the voucher currency in Unboxing (configuration, not code), and tagging the 24 cards with tier/size/kind.
- Binder window styling (should feel like a card binder page; reuse the Cloak window's layout ideas).
- The new 5e card set: a separate writing task after the module works.
