/*
 * A player's Rekoj points across Kick and (if connected) Twitch. BotRix keeps
 * a separate balance on each; the site shows them as one and can spend both.
 *
 *   balances(user)            both balances and the total
 *   spend(user, cost, …)      take points, Kick first, then Twitch → what came from where
 *   refundOrder(order, …)     give an order's points back where they came from, once
 */
const store = require("./store");
const botrix = require("./botrix");
const twitch = require("./twitch");

const NAMES = { kick: "Kick", twitch: "Twitch" };
const RETRY_MS = 2 * 60 * 1000;
const oops = (status, message) => Object.assign(new Error(message), { status });
const fmt = (n) => n.toLocaleString("en-US");

async function log(entry) {
  try {
    await store.update("pointsLog", (list) => {
      list.unshift(Object.assign({ at: Date.now() }, entry));
      if (list.length > 1000) list.length = 1000;
    });
  } catch (err) {
    console.warn("[points] couldn't log:", err.message);
  }
}

/**
 * { points, error, kick, twitch, link }
 *   points: the total, { name, points, watchtime, level }; null when BotRix
 *           knows neither account, or when either can't be read (a part isn't
 *           passed off as the whole: `error` says why)
 *   kick, twitch: each balance on its own, null if unknown
 */
async function balances(user, opts) {
  let link = null, linkError = null;
  try { link = await twitch.linkOf(user.id); } catch (err) { linkError = err; }
  const read = (name, platform) => botrix.getViewer(name, platform, opts).then((viewer) => ({ viewer }), (error) => ({ error }));
  const [k, t] = await Promise.all([
    read(user.username, "kick"),
    link ? read(link.login, "twitch") : { viewer: null },
  ]);
  const error = k.error || t.error || linkError || null;
  const kick = k.viewer || null, tw = t.viewer || null;
  let points = null;
  if (!error && (kick || tw)) {
    points = {
      name: user.username,
      points: (kick ? kick.points : 0) + (tw ? tw.points : 0),
      watchtime: (kick ? kick.watchtime : 0) + (tw ? tw.watchtime : 0),
      level: Math.max(kick ? kick.level : 0, tw ? tw.level : 0),
    };
  }
  return { points, error, kick, twitch: tw, link };
}

/** How a price is split, given both balances: Kick first, Twitch for the rest. Throws if it's too much. */
function plan(b, cost) {
  const kickHas = b.kick ? Math.max(0, b.kick.points) : 0;
  const twitchHas = b.twitch ? Math.max(0, b.twitch.points) : 0;
  // Nothing known about them: let BotRix say so in its own words
  if (!b.kick && !b.twitch) return { kick: cost, twitch: 0 };
  if (kickHas + twitchHas < cost) throw oops(400, "Not enough points: you have " + fmt(kickHas + twitchHas) + ".");
  const kick = Math.min(kickHas, cost);
  return { kick, twitch: cost - kick };
}

/** Take `cost` points. → { kick, twitch, twitchLogin }. If any part fails, nothing is left taken. */
async function spend(user, cost, reason) {
  const b = await balances(user, { fresh: true });
  if (b.error) throw b.error;
  const split = Object.assign(plan(b, cost), { twitchLogin: b.link ? b.link.login : null });
  if (split.kick) await botrix.adjustPoints(user.username, -split.kick, "kick");
  if (split.twitch) {
    try {
      await botrix.adjustPoints(split.twitchLogin, -split.twitch, "twitch");
    } catch (err) {
      if (split.kick) await putBack(user.username, split.kick, "kick", reason);
      throw err;
    }
  }
  return split;
}

/** Return points after a purchase fell through. If even that fails, leave a trace for an admin. */
async function putBack(name, points, platform, reason) {
  try {
    await botrix.adjustPoints(name, points, platform);
  } catch (err) {
    console.error("[points] couldn't return", points, "points on", platform, "to", name + ":", err.message);
    await log({ by: "site", name, platform, delta: -points, reason: "TAKEN BUT NOT RETURNED, give back by hand: " + reason });
  }
}

/** Undo a whole spend(). */
async function undo(user, split, reason) {
  if (split.kick) await putBack(user.username, split.kick, "kick", reason);
  if (split.twitch) await putBack(split.twitchLogin, split.twitch, "twitch", reason);
}

async function logSpend(user, split, reason) {
  if (split.kick) await log({ by: user.username, name: user.username, platform: "kick", delta: -split.kick, reason });
  if (split.twitch) await log({ by: user.username, name: split.twitchLogin, platform: "twitch", delta: -split.twitch, reason });
}

/** Where an order's points came from. Orders from before Twitch were all Kick. */
function partsOf(order) {
  const s = order.split || { kick: order.cost, twitch: 0 };
  return [
    { platform: "kick", name: order.username, points: s.kick },
    { platform: "twitch", name: s.twitchLogin, points: s.twitch },
  ].filter((p) => p.points > 0);
}

/**
 * Give an order's points back. Each part is marked on the order before it's
 * paid, so two admins can't both refund it, and a retry after one part failed
 * only pays what's still owed.
 */
async function refundOrder(order, by) {
  for (const part of partsOf(order)) {
    const claim = Date.now();
    const go = await store.update("redemptions", (list) => {
      const o = list.find((x) => x.id === order.id);
      if (!o || o.status !== "pending") throw oops(409, "That order was already handled.");
      const done = o.refund && o.refund[part.platform];
      if (done && done.paid) return { data: list, value: false };
      if (done && claim - done.at < RETRY_MS) throw oops(409, "This order is already being refunded. Check again in a couple of minutes.");
      o.refund = Object.assign({}, o.refund, { [part.platform]: { at: claim, paid: false } });
      return { data: list, value: true };
    });
    if (!go) continue;
    try {
      await botrix.adjustPoints(part.name, part.points, part.platform);
    } catch (err) {
      await mark(order.id, part.platform, null).catch(() => {});
      throw Object.assign(err, { message: "Couldn't return " + fmt(part.points) + " points on " + NAMES[part.platform] + " to " + part.name + ": " + err.message });
    }
    await mark(order.id, part.platform, { at: claim, paid: true });
    await log({ by, name: part.name, platform: part.platform, delta: part.points, reason: "Refund: " + order.itemName });
  }
}

function mark(id, platform, value) {
  return store.update("redemptions", (list) => {
    const o = list.find((x) => x.id === id);
    if (!o) return;
    o.refund = Object.assign({}, o.refund);
    if (value) o.refund[platform] = value; else delete o.refund[platform];
  });
}

/** Has any of this order's refund started or gone through? */
function refundStarted(order) { return !!(order.refund && Object.keys(order.refund).length); }

module.exports = { balances, plan, spend, undo, logSpend, refundOrder, refundStarted };
