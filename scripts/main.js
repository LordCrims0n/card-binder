import { MOD, ensureBinder, isPlayerCharacter } from "./data.js";

const activeGM = () => game.users.activeGM ?? null;
const iAmGM = () => game.user === activeGM();

async function provisionBinders() {
  if (!iAmGM()) return;
  for (const actor of game.actors) if (isPlayerCharacter(actor)) await ensureBinder(actor);
}

function registerHooks() {
  Hooks.on("createActor", (actor) => { if (iAmGM() && isPlayerCharacter(actor)) ensureBinder(actor); });
  // A character gets a player owner later than it's created: catch that too.
  Hooks.on("updateActor", (actor, changes) => {
    if (iAmGM() && "ownership" in changes && isPlayerCharacter(actor)) ensureBinder(actor);
  });
}

function init() {
  registerHooks();
  globalThis.CardBinder = { MOD };
}

async function ready() {
  await provisionBinders();
}

if (globalThis.game?.ready) { init(); ready(); }
else { Hooks.once("init", init); Hooks.once("ready", ready); }
