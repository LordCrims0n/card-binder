# Card Binder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Foundry VTT module for D&D 5e (Ardynn) that gives every player character a Card Binder: Prosperity Cards slot into 10 fixed-size slots, are used for free (max 3/round), one-shots burn off, Persistent cards buff while slotted, and natural 20s pay Prosperity Vouchers spent in Unboxing the Mystery gacha pools.

**Architecture:** Pure rule functions (slot fitting, round cap, natural-20 detection) live in one dependency-free file with Node unit tests. Thin Foundry layers sit on top: data accessors (flags on items), actions (slot/use/remove), a binder window (ApplicationV2), voucher payouts (chat-message hook + Unboxing currency functions), and hook wiring in `main.js`. Integration behaviour is verified live in the Ardynn world from the GM's browser.

**Tech Stack:** Foundry VTT v14 (min 13) ES modules, D&D 5e 6.1.2 (activities, `dnd5e.preUseActivity`), Unboxing the Mystery 1.5.0 (special currency, gacha pools), Node 22 `node --test` for unit tests, GitHub (LordCrims0n) for hosting.

**Spec:** `docs/superpowers/specs/2026-12-24-card-binder-design.md`

## Global Constraints

- Module id `card-binder`, title "Card Binder (Ardynn)", system `dnd5e` only; `compatibility.minimum` "13", `verified` "14"; requires module `unboxing-mystery`.
- Flag scope is the module id: card data at `flags.card-binder.card = { tier, kind }`, location at `flags.card-binder.loc = { where: "pocket" | "slot", slot?: number }`, binder marker at `flags.card-binder.binder = true`.
- Tiers and sizes (exact): common 1, uncommon 1, rare 2, epic 2, heroic 3, mythic 3, relic 4, legendary 6, celestial 10.
- Slot layout (exact, in this order): sizes `[1,1,1,1,1,2,2,3,4,10]` → 10 slots, 26 space.
- Voucher prices (exact): common 1, uncommon 3, rare 5, epic 10, heroic 15, mythic 25, relic 35, legendary 45, celestial 55.
- Card kinds: `"oneshot"` and `"persistent"` (UI label "Persistent", never "permanent").
- Round cap default 3 (world setting `roundCap`); no cap outside combat.
- Removing or moving a slotted card destroys it (confirm first). Pocket cards move freely.
- A natural 20 pays 1 voucher per Roll to a player-owned `character` actor; only the kept d20 counts; private/blind rolls count; NPC/monster rolls never pay.
- Repo `LordCrims0n/card-binder` (public); README opens with the "AI-created (Claude)" note and "personal use, not monetized" note; `manifest` = raw main `module.json`, `download` = `archive/refs/heads/main.zip`. Bump `version` on every release.
- Never permanently edit actor base stats.

## Review Focus

- A card dropped from a gacha pull while the binder's pocket is the only valid place → must land in the pocket, never a slot. (Task 4 test)
- Advantage roll `2d20kh` showing a 20 on the dropped die → no voucher; on the kept die → 1 voucher. (Task 2 test)
- A one-shot whose 5e Use dialog is cancelled → card is not spent and does not count toward the round cap. (Task 6 live check)
- Using a card directly from the 5e sheet or hotbar → refused with the binder message. (Task 6 live check)
- The 4th card in one combat round → refused; the first card of the next round → allowed. (Task 2 test)

---

### Task 1: Repo and module skeleton on GitHub

**Files:**
- Create: `module.json`, `README.md`, `scripts/main.js` (empty `init`/`ready` hooks), `styles/binder.css` (empty), `package.json` (`{"type":"module","scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces: installable module at manifest URL `https://raw.githubusercontent.com/LordCrims0n/card-binder/main/module.json`.

- [ ] **Step 1:** In the GM's browser (github.com/new), create public repo `card-binder` under LordCrims0n, description starting "AI-created (by Claude)… personal use, not monetized". The GM then adds `card-binder` to the Claude GitHub App's selected repositories (their click).
- [ ] **Step 2:** Call `add_repo` (push access); confirm `push_check` is not refused.
- [ ] **Step 3:** Write the files above with the Global Constraints values; README opens with the two notices and the manifest URL.
- [ ] **Step 4:** `git init -b main`, commit, push. Verify: `WebFetch` the raw manifest returns version `0.1.0`.
- [ ] **Step 5:** GM enables **Unboxing the Mystery** and installs/enables **Card Binder** in Ardynn. Verify in browser: `game.modules.get('card-binder').active === true`.

### Task 2: Pure rules + unit tests

**Files:**
- Create: `scripts/rules.js`, `tests/rules.test.mjs`

**Interfaces:**
- Produces (all pure, no Foundry globals):
  - `TIERS: string[]` (9, ordered), `SIZE: Record<tier, number>`, `PRICE: Record<tier, number>`, `SLOT_SIZES: number[]`
  - `sizeOf(tier: string) -> number` (unknown tier → 1)
  - `slotUsage(cards: {slot:number,size:number}[]) -> number[]` (length = SLOT_SIZES.length)
  - `fitsSlot(size: number, slotIndex: number, usage: number[]) -> boolean`
  - `fittingSlots(size: number, usage: number[]) -> number[]`
  - `roundCheck(state: {combatId,round,count}|null, combatId: string|null, round: number, cap: number) -> {ok: boolean, next: {combatId,round,count}|null}` (no combat → always ok, next null)
  - `naturalTwenties(rolls: RollLike[]) -> number` where RollLike = `{dice:[{faces:number, results:[{result:number, active?:boolean, discarded?:boolean}]}]}`; counts rolls (not dice) whose kept d20 shows 20.

- [ ] **Step 1: Write failing tests** in `tests/rules.test.mjs`:

```js
assert.deepEqual(SLOT_SIZES, [1,1,1,1,1,2,2,3,4,10]);
assert.equal(SLOT_SIZES.reduce((a,b)=>a+b), 26);
assert.equal(sizeOf("celestial"), 10); assert.equal(sizeOf("legendary"), 6); assert.equal(sizeOf("rare"), 2);
assert.equal(PRICE.celestial, 55); assert.equal(PRICE.uncommon, 3);
// fitting
const empty = slotUsage([]);
assert.deepEqual(fittingSlots(6, empty), [9]);            // legendary only fits the size-10 slot
assert.deepEqual(fittingSlots(2, empty), [5,6,7,8,9]);
assert.equal(fitsSlot(1, 9, slotUsage([{slot:9,size:6},{slot:9,size:2},{slot:9,size:2}])), false); // 10/10 used
assert.equal(fitsSlot(1, 9, slotUsage([{slot:9,size:6},{slot:9,size:2}])), true);
assert.equal(fitsSlot(4, 7, empty), false);                // size-3 slot
// round cap
let s = null, r;
for (let i=0;i<3;i++){ r = roundCheck(s,"c1",1,3); assert.ok(r.ok); s = r.next; }
assert.equal(roundCheck(s,"c1",1,3).ok, false);           // 4th in round 1
assert.ok(roundCheck(s,"c1",2,3).ok);                     // next round resets
assert.ok(roundCheck(s,null,0,3).ok);                     // out of combat
// natural 20s
const d = (results) => ({ dice:[{ faces:20, results }] });
assert.equal(naturalTwenties([d([{result:20,active:true}])]), 1);
assert.equal(naturalTwenties([d([{result:20,active:false,discarded:true},{result:7,active:true}])]), 0); // dropped die
assert.equal(naturalTwenties([d([{result:20,active:true},{result:20,active:false,discarded:true}])]), 1); // both 20 → 1
assert.equal(naturalTwenties([{dice:[{faces:6,results:[{result:6,active:true}]}]}]), 0);
assert.equal(naturalTwenties([d([{result:20,active:true}]), d([{result:20,active:true}])]), 2);
```

- [ ] **Step 2:** `npm test` → FAIL (module not found).
- [ ] **Step 3:** Implement `scripts/rules.js` with the signatures above. A die result is "kept" when `active !== false && !discarded`.
- [ ] **Step 4:** `npm test` → all PASS.
- [ ] **Step 5:** Commit "rules: slot fitting, round cap, natural 20 detection".

### Task 3: Data layer and binder auto-provisioning

**Files:**
- Create: `scripts/data.js`
- Modify: `scripts/main.js`

**Interfaces:**
- Consumes: `sizeOf`, `slotUsage` (Task 2).
- Produces:
  - `MOD = "card-binder"`
  - `isBinder(item) -> boolean`, `isCard(item) -> boolean`
  - `cardData(item) -> {tier, kind, size} | null`
  - `locationOf(item) -> {where, slot?} | null`
  - `binderOf(actor) -> Item | null`
  - `isPlayerCharacter(actor) -> boolean` (type `character` and `actor.hasPlayerOwner`)
  - `actorUsage(actor) -> number[]` (via `slotUsage` over slotted cards)
  - `ensureBinder(actor) -> Promise<Item>` (creates a `loot`-type item named "Card Binder", img `icons/sundries/books/book-worn-brown.webp`, `flags.card-binder.binder = true`, if none)

- [ ] **Step 1:** Implement `scripts/data.js` with the signatures above.
- [ ] **Step 2:** In `main.js` `ready` (active GM only): `ensureBinder` for every `isPlayerCharacter` actor; hook `createActor` (active GM) to do the same for new characters.
- [ ] **Step 3: Live check** (browser, Ardynn): reload; each of the 9 player characters has exactly one "Card Binder"; reload again → still exactly one.
- [ ] **Step 4:** Commit, push, bump version 0.2.0.

### Task 4: Card actions — pocket, slot, remove, auto-pocket, Persistent effects

**Files:**
- Create: `scripts/actions.js`
- Modify: `scripts/main.js`

**Interfaces:**
- Consumes: Task 2 `fitsSlot`, Task 3 accessors.
- Produces:
  - `toPocket(actor, item) -> Promise<void>` (refuses slotted cards: "Removing a slotted card destroys it.")
  - `slotCard(actor, item, slotIndex) -> Promise<boolean>` (pocket → slot only; checks `fitsSlot`; sets `loc`; enables the card's transfer effects when kind is persistent; posts chat "X slots Y" and, for Persistent, "Its buff is now active")
  - `removeCard(actor, item) -> Promise<boolean>` (confirm dialog; deletes item; chat "ripped out, destroyed")
  - `syncPersistent(item) -> Promise<void>` (transfer effects `disabled = !(persistent && slotted)`)

- [ ] **Step 1:** Implement the functions. Every effect on a card is kept `disabled: true` unless it's a slotted Persistent card.
- [ ] **Step 2:** `main.js`: `createItem` hook (only the creating user): new `isCard` item on a player character with no `loc` → `loc = {where:"pocket"}`, `syncPersistent`, notify "went into your Card Binder's pocket".
- [ ] **Step 3: Live check** on a throwaway character (delete after): add a card → `loc.where === "pocket"`, its effects disabled; slot a Persistent card with an AC +1 effect → `actor.system.attributes.ac.value` rises by 1; slot a size-6 card in slot 0 → refused; remove the Persistent card → item gone, AC back.
- [ ] **Step 4:** Commit, push, version 0.3.0.

### Task 5: Binder window and sheet button

**Files:**
- Create: `scripts/binder-window.js`, `styles/binder.css`
- Modify: `scripts/main.js`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces: `class BinderWindow extends ApplicationV2` with `static open(actor)`, id `card-binder-<actorId>`; re-renders on the actor's item create/update/delete.

- [ ] **Step 1:** Window layout: header (binder name, "X / 26 space", "Cards used this round: n / cap" in combat); a grid of the 10 slots in `SLOT_SIZES` order, tile width proportional to size, each showing used/size and its cards (img, name, tier colour, Use for one-shots, Remove); a Pocket list where each card has a select listing only `fittingSlots(size, usage)` (labels "Slot 3 (size 2)") or a disabled "No room"/"Too big", plus drag-and-drop onto slots. Hover tooltip: tier · size · One-shot/Persistent · first line of the description.
- [ ] **Step 2:** Tier colours (reuse Crimson): common #9aa0a6, uncommon #4caf50, rare #2196f3, epic #9c27b0, heroic #ff9800, mythic #e91e63, relic #00bcd4, legendary #ffc107, celestial #f06292.
- [ ] **Step 3:** `main.js`: on `renderActorSheetV2` for player characters, add a "Card Binder" button in the inventory header that opens the window; hide inventory rows for cards with a `loc` (world setting `hideCards`, default true).
- [ ] **Step 4: Live check:** open the window for a test character; a size-2 card's select lists slots 6–10 only; drag a Common onto slot 1 works; the size-10 slot shows "6/10" after a Legendary.
- [ ] **Step 5:** Commit, push, version 0.4.0.

### Task 6: Using cards — free use, 3-per-round cap, burn-off, blocking the sheet

**Files:**
- Modify: `scripts/actions.js`, `scripts/main.js`

**Interfaces:**
- Consumes: Task 2 `roundCheck`; Task 3 accessors.
- Produces: `useCard(actor, item) -> Promise<boolean>`.

- [ ] **Step 1:** `useCard`: only slotted one-shots; `roundCheck(actor.getFlag(MOD,"round"), game.combat?.started ? game.combat.id : null, game.combat?.round ?? 0, setting roundCap)`; if not ok → warn "You've used N cards this round." and stop. Set a module-level `allowUse = item.id`, call `item.system.activities.contents[0]?.use()` (or post the card's description if it has no activity), clear `allowUse`. If the result is falsy (cancelled) → stop with nothing spent. Otherwise save `next` to the actor flag `round`, post chat "X uses Y", and burn off (quantity −1 or delete).
- [ ] **Step 2:** `main.js`: `Hooks.on("dnd5e.preUseActivity", (activity) => …)` returns `false` with warning "Slot it in your Card Binder and use it from there." when `isCard(activity.item)` and `allowUse !== activity.item.id`.
- [ ] **Step 3: Live check:** using a card from the 5e sheet → refused; from the binder → its activity runs and the card is deleted; cancelling the activity dialog → card kept, round count unchanged; in a test combat, 4th use in a round refused, next round allowed.
- [ ] **Step 4:** Commit, push, version 0.5.0.

### Task 7: Prosperity Vouchers — natural 20 payouts and GM grants

**Files:**
- Create: `scripts/vouchers.js`
- Modify: `scripts/main.js`

**Interfaces:**
- Consumes: Task 2 `naturalTwenties`; Task 3 `isPlayerCharacter`; Unboxing `getSpecialCurrencies()`, `getSpecialCurrencyBalance(actor,id)`, `setSpecialCurrencyBalance(actor,id,amount)` from `/modules/unboxing-mystery/scripts/core/currency.js` (dynamic import; prefer the module's API object if it exposes one).
- Produces: `voucherCurrencyId() -> string|null` (world setting `voucherCurrency`, default: the special currency named "Prosperity Voucher"), `grantVouchers(actor, n, reason) -> Promise<void>`.

- [ ] **Step 1:** `grantVouchers`: add `n` to the balance, post a chat card "🎟️ {actor} earns {n} Prosperity Voucher(s) — {reason}". If no currency is set up, warn the GM once.
- [ ] **Step 2:** `main.js`: `createChatMessage` hook, active GM only: actor from `message.speaker`; if `isPlayerCharacter`, `n = naturalTwenties(message.rolls)`; if `n` → `grantVouchers(actor, n, "natural 20")`. Each message is handled once (the hook fires once per client; only the active GM acts).
- [ ] **Step 3:** GM tools: binder window header button "Give vouchers" (number prompt); character-sheet header control "Give Card Binder" (calls `ensureBinder`); world setting `natVouchers` (default true) that switches natural-20 payouts off. Cards are given by dragging them onto the sheet (auto-pocket handles the rest).
- [ ] **Step 4: Live check:** in Unboxing, create the special currency "Prosperity Voucher"; on a test character `/r 1d20` until a 20 (or post a roll with a forced 20 via `new Roll("20").toMessage` built as a d20 result) → balance +1 and chat card; an NPC's natural 20 → nothing; an advantage roll with 20 only on the dropped die → nothing.
- [ ] **Step 5:** Commit, push, version 0.6.0.

### Task 8: Cards, tiers and gacha pools

**Files:**
- Create: `docs/card-tiers.md` (the proposal list)

**Interfaces:**
- Consumes: Tasks 3–7.

- [ ] **Step 1:** Read the 24 Ardynn Prosperity Cards; propose tier (9-tier ladder) and kind (one-shot/Persistent) for each in `docs/card-tiers.md`; the GM approves or edits it.
- [ ] **Step 2:** Apply approved `flags.card-binder.card` to the 24 world items; Persistent cards get their buff as an Active Effect (`transfer: true`, starts disabled).
- [ ] **Step 3:** In Unboxing the Mystery, create 9 gacha pools ("Prosperity Cards — Common" … "— Celestial"), each holding only its tier's cards and costing `PRICE[tier]` Prosperity Vouchers per pull.
- [ ] **Step 4: Live check:** give a test character 5 vouchers; pull once from the Rare pool → 5 vouchers spent, a Rare card lands in the binder's pocket.
- [ ] **Step 5:** Commit docs, push, version 1.0.0. Add a "Card Binder" doc to the claude.ai Project describing rules and setup.
