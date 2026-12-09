/*
 * Profile: the signed-in viewer's Kick account, Rekoj points (BotRix, on Kick
 * and Twitch), linked casino usernames (for wager raffles), store orders and
 * raffle entries.
 */
(function () {
  "use strict";

  var R = window.Rekoj;
  var C = window.REKOJ_CONTENT;
  var root = document.getElementById("profile");

  var STATUS = {
    pending: { label: "Pending", cls: "pending", text: "Waiting for RekoJ to send it." },
    fulfilled: { label: "Sent", cls: "done", text: "Sent to you." },
    rejected: { label: "Refunded", cls: "refunded", text: "Cancelled; your points were returned." },
  };

  var CASINOS = [["razed", "Razed"], ["razedio", "Razed.IO"]];
  var CASINO_LOGO = { razed: "/assets/shared/razed-logo.webp", razedio: "/assets/shared/razedio-logo.webp" };
  var LINK = {
    pending: ["Waiting for approval", "pending"],
    approved: ["Linked", "done"],
    rejected: ["Not approved", "refunded"],
    unlinked: ["Removed", "muted"],
  };

  function svg(body) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + "</svg>"; }
  var LINE = ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  var ICON = {
    kick: svg('<path fill="currentColor" d="M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z"/>'),
    twitch: svg('<path fill="currentColor" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/>'),
    clock: svg("<circle cx=\"12\" cy=\"12\" r=\"9\"" + LINE + "/><path d=\"M12 7v5l3 2\"" + LINE + "/>"),
    bag: svg("<path d=\"M5 8h14l-1 12H6L5 8Z\"" + LINE + "/><path d=\"M9 8V7a3 3 0 0 1 6 0v1\"" + LINE + "/>"),
    ticket: svg("<path d=\"M3 9V6h18v3a3 3 0 0 0 0 6v3H3v-3a3 3 0 0 0 0-6Z\"" + LINE + "/><path d=\"M14 6v12\"" + LINE + " stroke-dasharray=\"2 3\"/>"),
  };
  var COIN = '<img src="/assets/store/coin.webp" alt="" width="22" height="22" />';

  function date(ts) {
    return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function hours(minutes) { return Math.round((minutes || 0) / 60); }
  function plural(n, one, many) { return R.money(n, 0) + " " + (n === 1 ? one : many); }

  function signedOut() {
    root.innerHTML =
      '<section class="profile-empty">' +
        '<img src="/assets/shared/rekoj-logo.webp" alt="" width="64" height="45" />' +
        '<h1 class="listing__title">Your RekoJ profile</h1>' +
        '<p class="listing__sub">Log in with Kick to see your Rekoj points, link your casino account for raffles, and track your orders.</p>' +
        '<a class="btn profile-empty__cta" href="' + R.loginUrl("/profile") + '">' + ICON.kick + "LOG IN WITH KICK</a>" +
      "</section>";
  }

  function stat(label, value, icon) {
    return '<div class="stat"><span class="stat__icon">' + icon + '</span><span class="stat__text">' +
      '<span class="stat__value">' + value + '</span><span class="stat__label">' + label + "</span></span></div>";
  }

  /** One connected (or connectable) account: logo, who, status, and what it gives. */
  function acct(o) {
    return '<li class="acct acct--' + o.kind + '">' +
      '<div class="acct__head">' +
        '<span class="acct__logo">' + o.logo + "</span>" +
        '<span class="acct__who">' + (o.title ? "<b>" + o.title + "</b>" : "") + (o.sub ? "<small>" + o.sub + "</small>" : "") + "</span>" +
        '<span class="pill pill--' + o.pill[1] + '">' + o.pill[0] + "</span>" +
      "</div>" +
      '<div class="acct__body">' + o.body + "</div>" +
    "</li>";
  }

  // One balance: how many points and hours it adds, or why it adds none yet
  function balance(v, failed, where, url) {
    if (v) return '<p class="acct__points">' + COIN + "<b>" + R.money(v.points, 0) + "</b> points<span>" +
      plural(hours(v.watchtime), "hour", "hours") + " watched</span></p>";
    if (failed) return "<p>Couldn't load these points just now. Try again in a minute.</p>";
    return '<p>No points yet. Watch <a class="accent" href="' + url + '" target="_blank" rel="noopener">RekoJ on ' + where +
      "</a> with chat open to start earning.</p>";
  }

  function pointsSection(me) {
    var t = me.twitch, b = me.balances || {};
    var canConnect = !!(me.site && me.site.twitch);
    var on = ["Connected", "done"];
    var kick = acct({
      kind: "kick", logo: ICON.kick, title: "Kick", sub: R.esc(me.user.username), pill: on,
      body: balance(b.kick, me.pointsError, "Kick", "https://kick.com/rekoj"),
    });
    var twitch = t ? acct({
      kind: "twitch", logo: ICON.twitch, title: "Twitch", sub: R.esc(t.name), pill: on,
      body: balance(b.twitch, me.pointsError, "Twitch", "https://www.twitch.tv/rekoj") +
        '<button class="link__cancel" type="button" data-twitch-disconnect>Disconnect</button>',
    }) : canConnect ? acct({
      kind: "twitch", logo: ICON.twitch, title: "Twitch", pill: ["Not connected", "muted"],
      body: "<p>Watch on Twitch too? Connect it and those points join your balance. Twitch only shares your username.</p>" +
        '<a class="btn btn--twitch link__btn" href="/api/auth/twitch/login?return=' + encodeURIComponent("/profile#twitch") + '">' +
          ICON.twitch + "Connect Twitch</a>",
    }) : "";
    return '<section class="profile-section" id="twitch">' +
      '<div class="profile-section__head"><h2>Your points</h2><a class="accent" href="/points-store#earn">How to earn →</a></div>' +
      '<ul class="accts">' + kick + twitch + "</ul></section>";
  }

  function casinoCard(c, link) {
    var id = c[0], name = c[1];
    var l = link && link.status ? link : null;
    var form = '<form class="link__form" data-link="' + id + '">' +
        '<input name="username" type="text" autocomplete="off" spellcheck="false" maxlength="32" placeholder="Your ' + name + ' username" ' +
          'aria-label="Your ' + name + ' username" required ' +
          'value="' + R.esc(l && l.status !== "approved" && l.status !== "pending" ? l.username : "") + '" />' +
        '<button class="btn btn--dark link__btn" type="submit">' + (l ? "Try again" : "Link") + "</button>" +
      "</form>";
    var body, title = "";
    if (!l) body = "<p>Enter your username exactly as it shows on " + name + ". An admin checks it's yours.</p>" + form;
    else if (l.status === "approved") {
      title = R.esc(l.username);
      body = "<p>Your " + name + " wagers under code <b class=\"accent\">" + R.esc(R.config.code) + "</b> earn raffle tickets. Ask an admin if it needs changing.</p>";
    } else if (l.status === "pending") {
      title = R.esc(l.username);
      body = "<p>Requested on " + date(l.requestedAt) + ". An admin will check it soon.</p>" +
        '<button class="link__cancel" type="button" data-cancel-link="' + id + '">Cancel request</button>';
    } else body = "<p>" + (l.status === "rejected" ? "<b>" + R.esc(l.username) + "</b> wasn't approved" : "An admin removed <b>" + R.esc(l.username) + "</b>") +
      (l.note ? ": " + R.esc(l.note) : ".") + "</p>" + form;
    return acct({
      kind: "casino acct--" + id, logo: '<img src="' + CASINO_LOGO[id] + '" alt="' + name + '" />',
      title: title, pill: l ? LINK[l.status] : ["Not linked", "muted"], body: body,
    });
  }

  function orderRow(o) {
    var s = STATUS[o.status] || STATUS.pending;
    var img = C.storeImages[o.itemImage] || o.itemImage;
    return (
      '<li class="order">' +
        '<span class="order__pic order__pic--' + R.esc(o.tier) + '"><img src="' + R.esc(img) + '" alt="" loading="lazy" /></span>' +
        '<span class="order__main"><b>' + R.esc(o.itemName) + '</b><small>' + date(o.at) + " · " + s.text +
          (o.note ? " " + R.esc(o.note) : "") + "</small></span>" +
        '<span class="order__cost"><img src="/assets/store/coin.webp" alt="" width="15" height="15" />' + R.money(o.cost, 0) + "</span>" +
        '<span class="pill pill--' + s.cls + '">' + s.label + "</span>" +
      "</li>"
    );
  }

  function raffleRow(r) {
    var thumb = C.raffleThumbs[r.thumb] || r.thumb;
    var label = r.state === "open" ? ["Entered", "pending"] : r.state === "drawn" ? (r.won ? ["Won!", "done"] : ["Not this time", "muted"]) : ["Drawing soon", "pending"];
    var t = r.mine && r.mine.tickets !== undefined ? " · " + plural(r.mine.tickets, "ticket", "tickets") + " ($" + R.money(r.mine.wagered || 0, 2) + " wagered)" : "";
    return (
      '<li class="order">' +
        '<span class="order__pic order__pic--raffle"><img src="' + R.esc(thumb) + '" alt="" loading="lazy" /></span>' +
        '<span class="order__main"><b>' + R.esc(R.raffleLabel(r)) + "</b><small>" +
          (r.state === "open" ? "Ends " + date(r.endsAt) : "Ended " + date(r.drawnAt || r.endsAt)) + " · " + plural(r.entries, "entry", "entries") + t + "</small></span>" +
        '<span class="pill pill--' + label[1] + '">' + label[0] + "</span>" +
      "</li>"
    );
  }

  /** A list section: its rows, or one quiet line with a way forward when there are none. */
  function listSection(title, rows, more, empty) {
    return '<section class="profile-section">' +
      '<div class="profile-section__head"><h2>' + title + "</h2>" + (rows.length ? '<a class="accent" href="' + more[1] + '">' + more[0] + " →</a>" : "") + "</div>" +
      (rows.length ? '<ul class="orders">' + rows.join("") + "</ul>"
        : '<div class="profile-none"><span class="stat__icon">' + empty.icon + "</span><p><b>" + empty.title + "</b>" + empty.text + "</p>" +
          '<a class="btn btn--dark profile-none__btn" href="' + more[1] + '">' + more[0] + "</a></div>") +
    "</section>";
  }

  function render(me, activity) {
    var u = me.user;
    var p = me.points;
    var orders = activity.orders || [];
    var raffles = activity.raffles || [];
    var links = activity.links || {};
    // BotRix not knowing someone yet means no points; only a failed read is unknown
    var known = function (v) { return p ? v : me.pointsError ? "—" : "0"; };
    root.innerHTML =
      '<section class="profile-card">' +
        '<img class="profile-card__avatar" src="' + R.esc(u.avatar || "/assets/shared/rekoj-logo.webp") + '" alt="" width="72" height="72" />' +
        '<div class="profile-card__who">' +
          '<h1 class="listing__title">' + R.esc(u.username) + "</h1>" +
          '<p class="profile-card__via">' + ICON.kick + "Signed in with Kick</p>" +
        "</div>" +
        '<div class="profile-card__actions">' +
          (me.admin ? '<a class="btn btn--dark profile-card__btn" href="/admin">Admin panel</a>' : "") +
          '<button class="btn btn--dark profile-card__btn" type="button" data-profile-logout>Log out</button>' +
        "</div>" +
        '<div class="profile-card__stats">' +
          stat("Rekoj points", known(p && R.money(p.points, 0)), COIN) +
          stat("Hours watched", known(p && R.money(hours(p.watchtime), 0)), ICON.clock) +
          stat(orders.length === 1 ? "Order" : "Orders", R.money(orders.length, 0), ICON.bag) +
        "</div>" +
      "</section>" +

      pointsSection(me) +

      '<section class="profile-section" id="earnings" hidden>' +
        '<div class="profile-section__head"><h2>Wager points</h2><a class="accent" href="/points-store#earn">How it works →</a></div>' +
        '<div class="earn-progress-list" data-earnings></div>' +
      "</section>" +

      '<section class="profile-section" id="links">' +
        '<div class="profile-section__head"><h2>Casino accounts</h2></div>' +
        '<p class="profile-section__intro">Link the username you play under with code <b class="accent">' + R.esc(R.config.code) +
          "</b> and your wagers earn raffle tickets.</p>" +
        '<ul class="accts">' + CASINOS.map(function (c) { return casinoCard(c, links[c[0]]); }).join("") + "</ul>" +
      "</section>" +

      listSection("Store orders", orders.map(orderRow), ["Points Store", "/points-store"], {
        icon: ICON.bag, title: "No orders yet",
        text: C.storeOpen ? "Spend your points on bonus buys, gear and more." : "The store opens soon. Your orders will show up here.",
      }) +
      listSection("Raffles", raffles.map(raffleRow), ["Raffles", "/raffles"], {
        icon: ICON.ticket, title: "No raffles entered yet", text: "See what's running and get your tickets in.",
      });

    var avatar = root.querySelector(".profile-card__avatar");
    avatar.onerror = function () { avatar.onerror = null; avatar.src = "/assets/shared/rekoj-logo.webp"; };
    root.querySelector("[data-profile-logout]").addEventListener("click", function () {
      R.forgetAccount();
      R.api("/api/auth/logout", {}).finally(function () { location.href = "/"; });
    });
    var off = root.querySelector("[data-twitch-disconnect]");
    if (off) off.addEventListener("click", function () {
      R.confirm({
        title: "Disconnect Twitch?",
        html: "<p>Your Twitch points stay on Twitch, but they won't count here until you connect it again.</p>",
        confirm: "Disconnect", cancel: "Keep it",
      }).then(function (ok) {
        if (!ok) return;
        return R.api("/api/me/twitch/disconnect", {}).then(function () {
          R.toast("Twitch disconnected.");
          return R.refreshPoints();
        }).then(function (fresh) { return load(fresh, "#twitch"); });
      }).catch(function (err) { R.toast(R.esc(err.message)); });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-link]"), function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var btn = f.querySelector("button");
        var errBox = f.parentNode.querySelector(".link__error");
        if (errBox) errBox.remove();
        btn.disabled = true;
        btn.textContent = "Checking…";
        R.api("/api/me/links", { casino: f.getAttribute("data-link"), username: f.username.value.trim() }).then(function () {
          R.toast("Found under code " + R.esc(R.config.code) + ". An admin will approve it soon.");
          load(me, "#links");
        }).catch(function (err) {
          btn.disabled = false;
          btn.textContent = "Link";
          // Shown under the field: these explain what to fix
          var p = document.createElement("p");
          p.className = "link__error";
          p.setAttribute("role", "alert");
          p.textContent = err.message;
          f.insertAdjacentElement("afterend", p);
          f.username.focus();
        });
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-cancel-link]"), function (b) {
      b.addEventListener("click", function () {
        R.api("/api/me/links/cancel", { casino: b.getAttribute("data-cancel-link") }).then(function () {
          R.toast("Request cancelled.");
          load(me, "#links");
        }).catch(function (err) { R.toast(R.esc(err.message)); });
      });
    });
  }

  function loadEarnings() {
    return R.api("/api/me/earnings").then(function (d) {
      var html = R.earnProgress(d);
      var sec = document.getElementById("earnings");
      if (!html || !sec) return;
      var r = d.rules && d.rules.razed;
      sec.querySelector("[data-earnings]").innerHTML = html +
        (r ? '<p class="profile-section__intro">Every $' + R.money(r.per, 0) + " you wager on Razed under code " + R.esc(R.config.code) +
          " pays " + R.money(r.points, 0) + " Rekoj points, added to your balance automatically.</p>" : "");
      sec.hidden = false;
      if (d.months.some(function (m) { return m.credited; })) R.refreshPoints && R.refreshPoints();
    }).catch(function () {});
  }

  function load(me, focus) {
    return R.api("/api/me/activity").then(function (activity) {
      render(me, activity);
      loadEarnings();
    }).catch(function (err) {
      if (err.status === 401) return signedOut();
      render(me, { orders: [], raffles: [], links: {} });
      R.toast(R.esc(err.message));
    }).then(function () {
      var target = focus && document.querySelector(focus);
      if (target) target.scrollIntoView({ block: "start" });
    });
  }

  R.me().then(function (me) {
    if (!me.user) return signedOut();
    var q = new URLSearchParams(location.search);
    if (q.get("twitch") === "connected") {
      if (me.twitch) R.toast("Twitch connected: <span class=\"accent\">" + R.esc(me.twitch.name) + "</span>");
      q.delete("twitch");
      history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    }
    return load(me, /^#(links|twitch)$/.test(location.hash) ? location.hash : null);
  });
})();
