/*
 * The Christmas calendar (/xmas): a prize a day, drawn among that day's tickets.
 *
 * Settings and the prizes are in server/xmas-config.js. A day runs from
 * midnight to midnight CET (23:00 to 23:00 UTC in December), and tickets
 * start again each day:
 *
 *   wager  everyone who wagers on Razed under the code that day (every code in
 *          data.js) is in automatically, by their Razed username: nothing to
 *          link or join. 1 ticket per `perTicket` dollars, capped at dailyCap
 *   box    an optional free gift box a day: 1 to 5 extra tickets, rolled here
 *          and kept. It needs a Kick login, an approved Razed link (so the box
 *          lands on a real player under the code) and both follows clicked
 *          (Kick and X can't confirm a follow, so the click is what's recorded)
 *   bonus  tickets an admin adds or takes away, by Razed (or linked Kick) name
 *
 * Draws work like the wager raffles: each day's seed is made when the
 * calendar is first set up and only its SHA-256 hash is shown, so it's fixed
 * before anyone's tickets are. A closed day is drawn automatically a few
 * minutes after midnight CET (autoDraw: on the next calendar visit, with the
 * daily cron as a backstop); an admin can also draw it by hand. The draw
 * freezes that day's entries (sorted by Razed name), winner k is the ticket at
 * HMAC-SHA256(seed, "xmas-<day>:<k>:0") along the frozen list, and the seed
 * is shown so anyone can check it. A reroll (admins only) skips the old winner.
 *
 * Razed reports wagers by whole UTC day, which ends an hour after midnight
 * CET. So in the 15 minutes before midnight CET every visit to the calendar
 * saves everyone's total for that UTC day (xmasSplits). A day's wagers are
 * then its UTC day up to that save, plus whatever each player wagered on the
 * UTC day before after its save. If nobody had the page open at midnight and
 * no save was made, that day runs on to the end of its UTC day (01:00 CET)
 * and the next one starts from there: every wager still counts once.
 *
 * The whole calendar can be hidden from players (admin → Xmas): the XMAS
 * button goes from the nav and the page and its API answer only admins.
 *
 * Tables: xmas { days: { <day>: { seed, seedHash, entries, draws, paid, prize?, value? } } }
 *         xmasBoxes { <day>: { <userId>: { tickets, at } } }
 *         xmasBonus { <day>: { <razed name, lower case>: n } }      xmasFollows { <userId>: { kick, x } }
 *         xmasSplits { <UTC day>: { at, players: { <razed name, lower case>: wagered }, names: { <lower>: Name } } }
 *         settings { xmasVisible }
 */
const crypto = require("crypto");
const X = require("./xmas-config");
const store = require("./store");
const wager = require("./wager");
const { drawNext, mask } = require("./wagerraffles")._test;

const DAY = 86400000;
const CET = 3600000;       // CET is UTC+1 all December
const SETTLE_MS = 3 * 60 * 1000; // Razed's totals settle a little after a day ends
const SPLIT_FROM = 15 * 60 * 1000; // save the totals this long before midnight CET

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const round2 = (n) => Math.round(n * 100) / 100;
const utcStart = (day) => Date.parse(day + "T00:00:00Z");
const dayStart = (day) => utcStart(day) - CET;   // midnight CET
const dayEnd = (day) => dayStart(day) + DAY;     // the next midnight CET (23:00 UTC)
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const cfg = (day) => X.days.find((d) => d.day === day) || null;
const kept = (draws) => draws.filter((d) => !d.rerolledAt);
const drawId = (day) => "xmas-" + day;

/** The calendar day running at `now`, or null outside the event. */
function today(now = Date.now()) {
  const day = isoDay(now + CET);
  return cfg(day) ? day : null;
}

function requireDay(day) {
  if (!cfg(String(day))) fail(400, "That day isn't in the calendar.");
  return String(day);
}

/** A day's prize: the admin's edit if there is one, else xmas-config.js. */
function prizeOf(day, rec) {
  const c = cfg(day);
  return { prize: (rec && rec.prize) || c.prize, value: rec && rec.value != null ? rec.value : c.value, image: c.image || null };
}

function stateOf(day, rec, now) {
  if (now < dayStart(day)) return "upcoming";
  if (now < dayEnd(day)) return "live";
  return kept(rec.draws).length >= X.winners ? "drawn" : "closed";
}

/* ---------------------------------------------------------------- shown or hidden */

/** Whether players can see the calendar. */
async function isVisible() {
  return !!(await store.read("settings")).xmasVisible;
}

async function setVisible(visible) {
  await store.update("settings", (d) => { d.xmasVisible = !!visible; });
}

/* ---------------------------------------------------------------- tickets */

/** Everyone's Razed total for a whole UTC day, so far: Map of lower-case name to { name, wagered }. */
function utcDayTotals(day, opts) {
  const from = utcStart(day), now = Date.now();
  if (now <= from) return Promise.resolve(new Map());
  return wager.getWagers(X.casino, from, Math.min(from + DAY, now), opts);
}

/**
 * What each player wagered on a calendar day (see the top of the file):
 * { amounts: Map of lower-case Razed name to dollars, names: Map of lower-case name to the name as Razed spells it }
 */
async function wagersFor(day, opts) {
  const splits = await store.read("xmasSplits");
  const before = isoDay(utcStart(day) - DAY), amounts = new Map(), names = new Map();
  const add = (k, v, name) => {
    if (name) names.set(k, name);
    if (v > 0.0001) amounts.set(k, (amounts.get(k) || 0) + v);
  };
  // The hour before UTC midnight, after the day before's save
  const sb = splits[before];
  if (sb && Date.now() > dayStart(day)) {
    for (const [k, r] of await utcDayTotals(before, opts)) add(k, r.wagered - (sb.players[k] || 0), r.name);
  }
  // This UTC day, up to its save (or all of it, without one)
  const s = splits[day];
  if (s) Object.keys(s.players).forEach((k) => add(k, s.players[k], (s.names && s.names[k]) || names.get(k) || k));
  else for (const [k, r] of await utcDayTotals(day, opts)) add(k, r.wagered, r.name);
  return { amounts, names };
}

/** When a day can be drawn: a few minutes after midnight CET, or after 01:00 CET without a save. */
async function drawableAt(day) {
  const split = (await store.read("xmasSplits"))[day];
  return (split ? dayEnd(day) : utcStart(day) + DAY) + SETTLE_MS;
}

// Per warm instance: when the totals were last saved
let lastSplit = 0;

/** In the 15 minutes before midnight CET, save everyone's total for the UTC day (called on every calendar request). */
async function noteSplit(now = Date.now()) {
  const day = isoDay(now), cut = utcStart(day) + DAY - CET;
  if (now >= cut || cut - now > SPLIT_FROM || now - lastSplit < 20000) return false;
  // The save splits this calendar day from the next one
  if (!cfg(day) && !cfg(isoDay(utcStart(day) + DAY))) return false;
  lastSplit = now;
  const totals = await utcDayTotals(day, { fresh: true });
  const players = {}, names = {};
  for (const [k, r] of totals) { players[k] = r.wagered; names[k] = r.name; }
  await store.update("xmasSplits", (d) => {
    if (d[day] && d[day].at >= now) return;
    d[day] = { at: now, players, names };
  });
  return true;
}
const noteSplitQuietly = () => noteSplit().catch((err) => console.error("[xmas] couldn't save the midnight totals:", err.message));

/**
 * Everyone with tickets for a day, right now, sorted by Razed name:
 * [{ key, razed, kick, userId, wagered, wagerTickets, boxTickets, bonusTickets, tickets, name }].
 * Everyone who wagered under the code is in; kick and userId are set when
 * the player has linked their Razed username here (that's where a gift box
 * comes from).
 */
async function standings(day, opts) {
  if (Date.now() < dayStart(day)) return [];
  const [links, boxes, bonus, w] = await Promise.all([
    store.read("links"), store.read("xmasBoxes"), store.read("xmasBonus"),
    wagersFor(day, opts),
  ]);
  const box = boxes[day] || {}, extra = bonus[day] || {}, rows = new Map();
  const row = (key, name) => {
    if (!rows.has(key)) rows.set(key, { key, razed: name, kick: null, userId: null, wagered: 0, boxTickets: 0, bonusTickets: 0 });
    return rows.get(key);
  };
  for (const [k, v] of w.amounts) row(k, w.names.get(k) || k).wagered = v;
  // Linked players: who they are on Kick, and their gift box (even on a day they didn't wager)
  for (const l of links) {
    if (l.casino !== X.casino || l.status !== "approved") continue;
    const k = l.username.toLowerCase(), b = box[l.userId];
    if (!rows.has(k) && !b) continue;
    const r = row(k, l.username);
    r.kick = l.kickName;
    r.userId = l.userId;
    if (b) r.boxTickets = b.tickets;
  }
  for (const k of Object.keys(extra)) row(k, k).bonusTickets = extra[k];
  return [...rows.values()]
    .map((r) => {
      const wagerTickets = Math.min(X.dailyCap, Math.floor(r.wagered / X.perTicket + 1e-9));
      return Object.assign(r, {
        name: r.razed, wagered: round2(r.wagered), wagerTickets,
        tickets: Math.max(0, wagerTickets + r.boxTickets + r.bonusTickets),
      });
    })
    .filter((e) => e.tickets > 0)
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** standings(), or what's known without Razed if it can't be reached: { entries, error } */
async function liveStandings(day) {
  try {
    return { entries: await standings(day), error: null };
  } catch (err) {
    return { entries: [], error: err.message };
  }
}

const total = (entries) => entries.reduce((s, e) => s + e.tickets, 0);

/* ---------------------------------------------------------------- public */

function winnersOf(rec, full) {
  return kept(rec.draws).map((d) => Object.assign(
    { name: full ? d.razed : mask(d.razed), ticket: d.ticket, pool: d.pool, at: d.at },
    full ? { n: d.n, razed: d.razed, userId: d.userId, by: d.by } : {}
  ));
}

/** The whole calendar for the page: every day, and today's live numbers. */
async function publicView(now = Date.now()) {
  await noteSplitQuietly();
  await autoDrawQuietly(now);
  const table = await store.read("xmas");
  const todayId = today(now);
  let live = null;
  if (todayId) {
    const { entries, error } = await liveStandings(todayId);
    live = {
      day: todayId, endsAt: dayEnd(todayId), entrants: entries.length, tickets: total(entries), error,
      top: entries.slice().sort((a, b) => b.tickets - a.tickets).slice(0, 10).map((e) => ({ name: mask(e.razed), tickets: e.tickets })),
    };
  }
  const days = X.days.map((d) => {
    const rec = table.days[d.day], state = stateOf(d.day, rec, now);
    // A day's prize is a surprise until the day starts
    const prize = state === "upcoming" ? { prize: null, value: null, image: null } : prizeOf(d.day, rec);
    return Object.assign({ day: d.day, state, seedHash: rec.seedHash }, prize, {
      winners: winnersOf(rec, false),
      entrants: rec.entries ? rec.entries.length : null,
      tickets: rec.entries ? total(rec.entries) : null,
    });
  });
  return {
    title: X.title, perTicket: X.perTicket, dailyCap: X.dailyCap, boxOdds: X.boxOdds, winners: X.winners, follow: X.follow,
    first: X.days[0].day, last: X.days[X.days.length - 1].day, days, live,
  };
}

/** One drawn day in full, for checking the draw: frozen entries (masked), draws, seed. */
async function dayView(day, now = Date.now()) {
  day = requireDay(day);
  if (now < dayStart(day)) fail(404, "That day hasn't started yet.");
  await autoDrawQuietly(now);
  const rec = (await store.read("xmas")).days[day];
  const state = stateOf(day, rec, now);
  // The day's numbers: its frozen tickets once drawn, live ones before that
  const all = rec.entries || (await liveStandings(day)).entries;
  return Object.assign({ day, state, id: drawId(day), seedHash: rec.seedHash, seed: state === "drawn" ? rec.seed : null }, prizeOf(day, rec), {
    entrants: all.length, tickets: total(all),
    top: all.slice().sort((a, b) => b.tickets - a.tickets).slice(0, 10).map((e) => ({ name: mask(e.razed), tickets: e.tickets })),
    winners: winnersOf(rec, false),
    entries: rec.entries ? rec.entries.map((e) => ({ name: mask(e.razed), tickets: e.tickets })) : null,
    draws: rec.draws.map((d) => ({ n: d.n, index: d.index, ticket: d.ticket, pool: d.pool, rerolled: !!d.rerolledAt })),
  });
}

/** What the signed-in player sees: their link, follows, today's tickets and box, and any wins. */
async function meView(user, now = Date.now()) {
  await noteSplitQuietly();
  const [links, follows, boxes, table] = await Promise.all([
    store.read("links"), store.read("xmasFollows"), store.read("xmasBoxes"), store.read("xmas"),
  ]);
  const link = links.find((l) => l.userId === user.id && l.casino === X.casino) || null;
  const f = follows[user.id] || {};
  const todayId = today(now);
  let mine = null;
  if (todayId) {
    const { entries, error } = await liveStandings(todayId);
    const e = link && link.status === "approved" ? entries.find((x) => x.key === link.username.toLowerCase()) : null;
    const box = (boxes[todayId] || {})[user.id] || null;
    mine = {
      day: todayId, error,
      wagered: e ? e.wagered : 0, wagerTickets: e ? e.wagerTickets : 0, bonusTickets: e ? e.bonusTickets : 0,
      boxTickets: box ? box.tickets : null, // null: today's box is still closed
      tickets: e ? e.tickets : 0, allTickets: total(entries),
    };
  }
  const mineName = link && link.status === "approved" ? link.username.toLowerCase() : null;
  const wins = X.days
    .filter((d) => kept(table.days[d.day].draws).some((w) => w.userId === user.id || (mineName && String(w.razed).toLowerCase() === mineName)))
    .map((d) => Object.assign({ day: d.day }, prizeOf(d.day, table.days[d.day])));
  return {
    link: link ? { status: link.status, username: link.username } : null,
    follow: { kick: !!f.kick, x: !!f.x },
    today: mine, wins,
  };
}

/* ---------------------------------------------------------------- follows and the box */

async function follow(user, which) {
  if (which !== "kick" && which !== "x") fail(400, "Unknown follow.");
  return store.update("xmasFollows", (d) => {
    d[user.id] = d[user.id] || {};
    if (!d[user.id][which]) d[user.id][which] = Date.now();
    return { data: d, value: { kick: !!d[user.id].kick, x: !!d[user.id].x } };
  });
}

// 1 to 5 tickets, weighted by boxOdds
function roll() {
  const sum = X.boxOdds.reduce((a, b) => a + b, 0);
  let at = crypto.randomInt(0, sum);
  for (let i = 0; i < X.boxOdds.length; i++) {
    if (at < X.boxOdds[i]) return i + 1;
    at -= X.boxOdds[i];
  }
  return 1;
}

/** Open today's gift box: once a day, for a linked player who has clicked both follows. */
async function openBox(user, now = Date.now()) {
  const day = today(now);
  if (!day) fail(400, now < dayStart(X.days[0].day) ? "The calendar hasn't started yet." : "The calendar is over. Merry Christmas!");
  const [links, follows] = await Promise.all([store.read("links"), store.read("xmasFollows")]);
  const link = links.find((l) => l.userId === user.id && l.casino === X.casino);
  if (!link) fail(403, "Link your Razed username first.");
  if (link.status !== "approved") fail(403, "Your Razed username is still waiting for approval.");
  const f = follows[user.id] || {};
  if (!f.kick || !f.x) fail(403, "Follow RekoJ on Kick and X to unlock the gift box.");
  const tickets = roll();
  return store.update("xmasBoxes", (d) => {
    d[day] = d[day] || {};
    if (d[day][user.id]) fail(409, "You've already opened today's gift box. A new one arrives tomorrow.");
    d[day][user.id] = { tickets, at: now };
    return { data: d, value: { day, tickets } };
  });
}

/* ---------------------------------------------------------------- admin */

/** Every day with its numbers, and one day's entries in full (default: the day that needs drawing, else today). */
async function adminView(day, now = Date.now()) {
  await autoDrawQuietly(now);
  const table = await store.read("xmas");
  const states = X.days.map((d) => ({ day: d.day, state: stateOf(d.day, table.days[d.day], now) }));
  const waiting = states.filter((s) => s.state === "closed").map((s) => s.day);
  day = day ? requireDay(day) : waiting[0] || today(now) || (now < dayStart(X.days[0].day) ? X.days[0].day : X.days[X.days.length - 1].day);

  const rec = table.days[day];
  let entries = rec.entries, error = null;
  const frozen = !!rec.entries;
  if (!entries) ({ entries, error } = await liveStandings(day));
  const [follows, splits] = await Promise.all([store.read("xmasFollows"), store.read("xmasSplits")]);
  const drawFrom = await drawableAt(day);
  return {
    visible: await isVisible(),
    settings: { perTicket: X.perTicket, dailyCap: X.dailyCap, boxOdds: X.boxOdds, winners: X.winners },
    waiting,
    days: X.days.map((d, i) => {
      const r = table.days[d.day];
      return Object.assign({ day: d.day, state: states[i].state, paid: !!r.paid, winners: winnersOf(r, true) }, prizeOf(d.day, r));
    }),
    detail: Object.assign({ day, state: stateOf(day, rec, now), frozen, error, endsAt: dayEnd(day), canDraw: now >= drawFrom, drawFrom, split: splits[day] ? { at: splits[day].at } : null, seedHash: rec.seedHash }, prizeOf(day, rec), {
      entries: entries.slice().sort((a, b) => b.tickets - a.tickets),
      tickets: total(entries),
      draws: rec.draws.map((d) => ({ n: d.n, kick: d.kick, razed: d.razed, ticket: d.ticket, pool: d.pool, at: d.at, by: d.by, rerolled: !!d.rerolledAt })),
    }),
    followers: Object.values(follows).filter((f) => f.kick && f.x).length,
  };
}

// The next winner for a day whose entries are frozen (inside a store.update)
function drawInto(rec, day, by) {
  const d = drawNext({ id: drawId(day), entries: rec.entries, maxWins: 1 }, rec.seed, rec.draws);
  if (!d) fail(409, "Nobody else has tickets for this day.");
  const e = rec.entries[d.index];
  rec.draws.push({ n: rec.draws.length, index: d.index, userId: e.userId, kick: e.kick, razed: e.razed, ticket: d.ticket, pool: d.pool, at: Date.now(), by });
}

/** Draw a closed day's winner (freezing its entries first). */
async function draw(day, by, now = Date.now()) {
  day = requireDay(day);
  if (now < dayEnd(day)) fail(400, "That day hasn't closed yet. It can be drawn a few minutes after midnight CET.");
  if (now < (await drawableAt(day))) fail(400, "That day's totals aren't final yet: nobody had the calendar open at midnight, so it counts until 01:00 CET. Draw it a few minutes after that.");
  let frozen = (await store.read("xmas")).days[day].entries;
  // The draw never runs on old numbers
  if (!frozen) frozen = await standings(day, { fresh: true });
  if (!frozen.length) fail(409, "Nobody had tickets that day.");
  await store.update("xmas", (t) => {
    const rec = t.days[day];
    if (!rec.entries) rec.entries = frozen;
    if (kept(rec.draws).length >= X.winners) fail(409, "That day is already drawn.");
    drawInto(rec, day, by);
  });
}

// Per warm instance: when a due day was last tried, so a failing one (Razed down, nobody had tickets) isn't retried on every visit
let lastAuto = 0;
const AUTO_EVERY = 60 * 1000;

/**
 * Draw every day that has closed, has its final totals and has never been
 * drawn: a few minutes after midnight CET (01:03 CET without a midnight save).
 * Runs on calendar visits and from the daily cron, so no admin is needed.
 * Days that already have a winner are left alone; rerolls stay with admins.
 * Returns the days it drew.
 */
async function autoDraw(now = Date.now()) {
  const table = await store.read("xmas");
  const due = [];
  for (const d of X.days) {
    const rec = table.days[d.day];
    if (stateOf(d.day, rec, now) === "closed" && !rec.draws.length && now >= (await drawableAt(d.day))) due.push(d.day);
  }
  if (!due.length || now - lastAuto < AUTO_EVERY) return [];
  lastAuto = now;
  const drawn = [];
  for (const day of due) {
    try {
      await draw(day, "auto", now);
      drawn.push(day);
    } catch (err) {
      // 409: another visit drew it first, or nobody had tickets that day
      if (err.status !== 409) console.error("[xmas] couldn't draw " + day + " automatically:", err.message);
    }
  }
  return drawn;
}
const autoDrawQuietly = (now) => autoDraw(now).catch((err) => console.error("[xmas] automatic draw failed:", err.message));

/** Take a winner back (they can't win that day again) and draw another. */
async function reroll(day, n, by) {
  day = requireDay(day);
  await store.update("xmas", (t) => {
    const rec = t.days[day];
    const d = rec.draws.find((x) => x.n === Number(n) && !x.rerolledAt);
    if (!d) fail(404, "That draw isn't there any more.");
    d.rerolledAt = Date.now();
    d.rerolledBy = by;
    rec.paid = false;
    drawInto(rec, day, by);
  });
}

async function setPaid(day, paid) {
  day = requireDay(day);
  await store.update("xmas", (t) => { t.days[day].paid = !!paid; });
}

/** Change a day's prize, until it's drawn. */
async function setPrize(day, prize, value) {
  day = requireDay(day);
  prize = String(prize || "").replace(/\s+/g, " ").trim().slice(0, 80);
  value = Math.round(Number(value) * 100) / 100;
  if (!prize) fail(400, "Give the prize a name.");
  if (!(value >= 0 && value <= 100000)) fail(400, "The value has to be $0 or more.");
  await store.update("xmas", (t) => {
    const rec = t.days[day];
    if (rec.draws.length) fail(409, "That day is already drawn.");
    rec.prize = prize;
    rec.value = value;
  });
}

/** Set a player's bonus tickets for a day (can be negative), before its tickets are frozen: by Razed name, or a linked player's Kick name. */
async function setBonus(day, name, tickets) {
  day = requireDay(day);
  tickets = Math.round(Number(tickets));
  if (!(tickets >= -1000 && tickets <= 1000)) fail(400, "Bonus tickets have to be between -1000 and 1000.");
  const want = String(name || "").trim().toLowerCase();
  if (!want) fail(400, "Give a Razed or Kick username.");
  const link = (await store.read("links")).find((l) => l.casino === X.casino && l.status === "approved" && String(l.kickName).toLowerCase() === want);
  const key = link ? link.username.toLowerCase() : want;
  if ((await store.read("xmas")).days[day].entries) fail(409, "That day's tickets are already frozen.");
  await store.update("xmasBonus", (d) => {
    d[day] = d[day] || {};
    if (tickets) d[day][key] = tickets; else delete d[day][key];
  });
}

module.exports = { isVisible, setVisible, publicView, dayView, meView, follow, openBox, adminView, draw, autoDraw, reroll, setPaid, setPrize, setBonus, today, standings, _test: { roll, stateOf, dayStart, dayEnd, noteSplit, wagersFor } };
