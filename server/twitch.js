/*
 * Connect Twitch: lets a signed-in player add the points they earn watching
 * on Twitch. Kick stays the login; this only proves which Twitch account is
 * theirs. No scopes are asked for and no Twitch tokens are kept.
 *
 *   GET  /api/auth/twitch/login?return=/path   → redirect to Twitch
 *   GET  /api/auth/twitch/callback             → back from Twitch: save the link
 *   POST /api/me/twitch/disconnect             → forget it
 *
 * Links live in the twitchLinks table, by Kick user id:
 *   { "<kickUserId>": { id, login, name, linkedAt, checkedAt } }
 * A Twitch account can only be on one Kick account at a time.
 *
 * Register these redirect URLs on the Twitch app (dev.twitch.tv/console):
 *   https://www.rekoj.org/api/auth/twitch/callback (and http://localhost:5174/… for local)
 */
const crypto = require("crypto");
const { json, redirect, origin, safeReturn } = require("./http");
const { readSession, tempCookie, readTemp, clearTemp } = require("./session");
const store = require("./store");

// Overridable so tests never talk to the real Twitch
const ID_BASE = (process.env.TWITCH_ID_BASE || "https://id.twitch.tv").replace(/\/+$/, "");
const API_BASE = (process.env.TWITCH_API_BASE || "https://api.twitch.tv").replace(/\/+$/, "");
const STATE_COOKIE = "rekoj_twitch";
const STATE_MINUTES = 10;
const TIMEOUT = 10000;
const RECHECK_MS = 86400000;

// Vercel's variable names are case-sensitive, so accept the ways these get typed
function clientId() { return process.env.TWITCH_CLIENT_ID || process.env.twitch_client_id || ""; }
function clientSecret() {
  return process.env.TWITCH_CLIENT_SECRET || process.env.twitch_client_secret || process.env.TWITCH_SECRET || process.env.twitch_secret || "";
}
function configured() { return !!(clientId() && clientSecret()); }

/** Back to the page the player came from, with ?name=value added. */
function backWith(req, res, returnTo, name, value) {
  const url = new URL(returnTo, origin(req));
  url.searchParams.set(name, value);
  return redirect(res, url.pathname + url.search + url.hash, [clearTemp(req, STATE_COOKIE)]);
}

async function login(req, res, url) {
  const returnTo = safeReturn(url.searchParams.get("return"), "/profile");
  if (!configured()) return backWith(req, res, returnTo, "auth_error", "Connecting Twitch isn't set up yet.");
  const user = readSession(req);
  if (!user) return redirect(res, "/api/auth/kick/login?return=" + encodeURIComponent(returnTo));

  const state = crypto.randomBytes(16).toString("base64url");
  const authorize = new URL(ID_BASE + "/oauth2/authorize");
  authorize.searchParams.set("client_id", clientId());
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("redirect_uri", origin(req) + "/api/auth/twitch/callback");
  authorize.searchParams.set("scope", "");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("force_verify", "true"); // always show which account is being connected
  return redirect(res, authorize.toString(), [tempCookie(req, STATE_COOKIE, { state, userId: user.id, returnTo }, STATE_MINUTES)]);
}

async function token(params) {
  const res = await fetch(ID_BASE + "/oauth2/token", {
    method: "POST",
    body: new URLSearchParams(Object.assign({ client_id: clientId(), client_secret: clientSecret() }, params)),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || !body.access_token) throw new Error("token refused (" + res.status + ")");
  return body.access_token;
}

/** With a player's token and no id: who they are. With our own token and an id: that account, or null. */
async function getUser(accessToken, id) {
  const res = await fetch(API_BASE + "/helix/users" + (id ? "?id=" + encodeURIComponent(id) : ""), {
    headers: { Authorization: "Bearer " + accessToken, "Client-Id": clientId() },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || !Array.isArray(body.data)) throw new Error("users refused (" + res.status + ")");
  const u = body.data[0];
  return u && u.id && u.login ? { id: String(u.id), login: String(u.login).toLowerCase(), name: String(u.display_name || u.login) } : null;
}

/** Hand a token back to Twitch: it has done its job. Best effort. */
function revoke(accessToken) {
  return fetch(ID_BASE + "/oauth2/revoke", {
    method: "POST", body: new URLSearchParams({ client_id: clientId(), token: accessToken }), signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}

async function callback(req, res, url) {
  const saved = readTemp(req, STATE_COOKIE);
  const returnTo = safeReturn(saved && saved.returnTo, "/profile");
  const sorry = (message) => backWith(req, res, returnTo, "auth_error", message);
  if (!saved || saved.state !== url.searchParams.get("state")) return sorry("That Twitch link expired. Please try again.");
  if (url.searchParams.get("error")) return sorry("Connecting Twitch was cancelled.");
  // The same Kick account has to finish what it started
  const user = readSession(req);
  if (!user || user.id !== saved.userId) return sorry("Log in with Kick again, then connect Twitch.");
  const code = url.searchParams.get("code");
  if (!code) return sorry("Connecting Twitch failed. Please try again.");

  let account;
  try {
    const access = await token({ grant_type: "authorization_code", code, redirect_uri: origin(req) + "/api/auth/twitch/callback" });
    account = await getUser(access);
    await revoke(access);
  } catch (err) {
    console.error("[twitch] connect failed:", err.message);
    return sorry("Couldn't connect to Twitch. Please try again.");
  }
  if (!account) return sorry("Twitch wouldn't say who you are.");

  try {
    // Checked and saved in one go, so two Kick accounts can't both claim it
    const result = await store.update("twitchLinks", (links) => {
      if (Object.keys(links).some((k) => k !== user.id && links[k].id === account.id)) return { data: links, value: "taken" };
      const now = Date.now();
      links[user.id] = Object.assign({}, account, { linkedAt: now, checkedAt: now });
      return { data: links, value: "saved" };
    });
    if (result === "taken") return sorry(account.name + " is already connected to another Kick account.");
  } catch (err) {
    console.error("[twitch] couldn't save the link:", err.message);
    return sorry("Couldn't save your Twitch account. Please try again.");
  }
  return backWith(req, res, returnTo, "twitch", "connected");
}

async function disconnect(req, res) {
  const user = readSession(req);
  if (!user) return json(res, 401, { error: "Sign in with Kick first." });
  await store.update("twitchLinks", (links) => { delete links[user.id]; });
  return json(res, 200, { ok: true });
}

let recheckAfter = 0;
/**
 * A player's Twitch account, or null. Once a day it's looked up again by id,
 * because Twitch gives old usernames to new people: without that, someone who
 * renamed could end up spending a stranger's points.
 */
async function linkOf(userId) {
  const link = (await store.read("twitchLinks"))[userId];
  if (!link) return null;
  const now = Date.now();
  if (!configured() || now - (link.checkedAt || 0) < RECHECK_MS || now < recheckAfter) return link;
  try {
    const access = await token({ grant_type: "client_credentials" });
    const account = await getUser(access, link.id);
    await revoke(access);
    return await store.update("twitchLinks", (links) => {
      const l = links[userId];
      if (!l || l.id !== link.id) return { data: links, value: l || null };
      if (!account) { delete links[userId]; return { data: links, value: null }; } // the Twitch account is gone
      Object.assign(l, account, { checkedAt: now });
      return { data: links, value: Object.assign({}, l) };
    });
  } catch (err) {
    console.warn("[twitch] couldn't recheck a link:", err.message);
    recheckAfter = now + 5 * 60000;
    return link;
  }
}

module.exports = { login, callback, disconnect, linkOf, configured };
