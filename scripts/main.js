const MOD = "card-binder";

function init() {}
async function ready() {}

if (globalThis.game?.ready) { init(); ready(); }
else { Hooks.once("init", init); Hooks.once("ready", ready); }
