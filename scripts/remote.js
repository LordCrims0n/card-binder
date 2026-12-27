import { MOD } from "./data.js";

/* Only a GM may change voucher balances (GlitchSmith Library refuses players), so players' requests are carried out by the active GM. */

const CHANNEL = `module.${MOD}`;
const TIMEOUT = 10000;
const jobs = new Map();
const waiting = new Map();
let queue = Promise.resolve();

/** Register what the GM does for a request: fn(actor, data) → true if it happened. */
export const onGM = (name, fn) => jobs.set(name, fn);

/** Ask the active GM to do a registered job for an actor this player owns. Resolves true only if it really happened. */
export async function askGM(name, actor, data = {}) {
  if (!game.users.activeGM) { ui.notifications.warn("Card Binder: a GM must be logged in to change vouchers."); return false; }
  const id = `${game.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const answer = new Promise((resolve) => {
    const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, TIMEOUT);
    waiting.set(id, (ok) => { clearTimeout(timer); waiting.delete(id); resolve(ok); });
  });
  game.socket.emit(CHANNEL, { cbAsk: name, id, actorId: actor.id, data });
  const ok = await answer;
  if (ok === null) ui.notifications.warn("Card Binder: the GM's game didn't answer. Check your vouchers before trying again.");
  return ok === true;
}

async function runJob(msg, userId) {
  const user = game.users.get(userId);
  const actor = game.actors.get(msg.actorId);
  const job = jobs.get(msg.cbAsk);
  if (!user || !job || !actor?.testUserPermission(user, "OWNER")) return false;
  try { return (await job(actor, msg.data ?? {})) === true; } catch (err) { console.error("Card Binder |", err); return false; }
}

export function listenRemote() {
  game.socket.on(CHANNEL, (msg, sender) => {
    if (msg?.cbReply) { if (msg.to === game.user.id) waiting.get(msg.cbReply)?.(msg.ok); return; }
    if (!msg?.cbAsk || game.user !== game.users.activeGM) return;
    if (typeof sender !== "string") return; // Foundry names the real sender; never trust the message for it
    const from = sender;
    // One at a time, so each request sees the balance the last one left.
    queue = queue.then(() => runJob(msg, from)).then((ok) => game.socket.emit(CHANNEL, { cbReply: msg.id, to: from, ok }));
  });
}
