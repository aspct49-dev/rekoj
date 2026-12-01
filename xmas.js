/*
 * The Christmas calendar page (/xmas): today's prize and countdown, the daily
 * gift box, my tickets, the 24 days, and checking a finished day's draw.
 * Numbers come from /api/xmas (everyone) and /api/xmas/me (signed in); the
 * rules are in server/xmas.js.
 */
(function () {
  "use strict";

  var R = window.Rekoj;
  var esc = R.esc, pad = R.pad;
  var $ = function (id) { return document.getElementById(id); };
  var num = function (n) { return R.money(n, 0); };

  // view: the finished day being looked at ("2026-12-01"), or null for today
  var state = { cal: null, me: null, opening: false, failed: false, view: null, dayData: null };
  // The gift box picture: stands in for the 3D box until it loads, and for prizes without a picture yet
  var GIFT = "/assets/xmas/giftbox-closed.webp", GIFT_OPEN = "/assets/xmas/giftbox-open.webp";
  var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  function dayNum(day) { return Number(day.slice(8, 10)); }
  function dayLabel(day) { return dayNum(day) + " " + MONTHS[Number(day.slice(5, 7)) - 1]; }
  function dollars(v) { return "$" + R.money(v, v % 1 ? 2 : 0); }
  function clock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
    return (d ? d + "D " : "") + pad(h) + "H " + pad(Math.floor((s % 3600) / 60)) + "M " + pad(s % 60) + "S";
  }
  function dayOf(day) { return state.cal.days.filter(function (d) { return d.day === day; })[0]; }
  // Midnight CET (UTC+1 all December)
  function startOf(day) { return Date.parse(day + "T00:00:00Z") - 3600000; }

  /* ---------------- today's prize ---------------- */

  function renderPrize() {
    var c = state.cal, live = c.live, now = Date.now();
    var label = $("prizeLabel"), name = $("prizeName"), value = $("prizeValue"), tl = $("prizeTimerLabel");
    var thirdLabel = $("statChance").previousElementSibling;
    if (state.view) { renderPastPrize(); return; }
    thirdLabel.textContent = "Your chance";
    $("statTickets").previousElementSibling.textContent = "Tickets today";
    if (live) {
      var d = dayOf(live.day);
      label.textContent = "TODAY’S PRIZE · " + dayLabel(live.day);
      name.textContent = d.prize;
      value.textContent = dollars(d.value) + " value";
      tl.textContent = "DAY CLOSES IN";
      $("statEntrants").textContent = num(live.entrants);
      $("statTickets").textContent = num(live.tickets);
    } else if (now < startOf(c.first)) {
      label.textContent = "FIRST PRIZE · " + dayLabel(c.first);
      name.textContent = "A mystery prize";
      value.textContent = "Revealed at midnight CET on " + dayLabel(c.first) + ".";
      tl.textContent = "THE CALENDAR OPENS IN";
    } else {
      label.textContent = "THE CALENDAR IS OVER";
      name.textContent = "Merry Christmas!";
      value.textContent = "Thanks for playing. Every winner is in the calendar below.";
      tl.textContent = "";
      $("prizeTimer").textContent = "";
    }
    // The latest winner, as a line under the prize
    var last = drawnDays()[0], lastEl = $("prizeLast");
    lastEl.hidden = !last;
    if (last) {
      lastEl.setAttribute("data-day", last.day);
      lastEl.innerHTML = (live && Number(live.day.slice(8)) - Number(last.day.slice(8)) === 1 ? "Yesterday" : dayLabel(last.day)) + ": <b>" +
        last.winners.map(function (w) { return esc(w.name); }).join(", ") + "</b> won " + esc(last.prize) + " \u203a";
    }
    var shown = live ? dayOf(live.day) : now < startOf(c.first) ? dayOf(c.first) : null;
    var img = $("prizeImg"), src = (shown && shown.image) || GIFT;
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
    var t = state.me && state.me.today;
    $("statChance").textContent = t && t.tickets && t.allTickets
      ? (Math.min(100, t.tickets / t.allTickets * 100)).toFixed(t.tickets / t.allTickets >= 0.1 ? 0 : 1) + "%"
      : "–";
    tick();
  }

  /* ---------------- a finished day, chosen in the calendar ---------------- */

  // The prize card for the day being looked at: its prize, numbers and winner
  function renderPastPrize() {
    var d = dayOf(state.view), v = state.dayData && state.dayData.day === state.view ? state.dayData : null;
    var kept = v ? v.draws.filter(function (x) { return !x.rerolled; }) : [];
    $("prizeLabel").textContent = dayLabel(d.day) + " · " + (d.state === "drawn" ? "DRAWN" : "CLOSED");
    $("prizeName").textContent = d.prize;
    $("prizeValue").textContent = dollars(d.value) + " value";
    $("prizeTimerLabel").textContent = "WINNER";
    $("prizeTimer").textContent = d.winners.length ? d.winners.map(function (w) { return w.name; }).join(", ") : "Drawing soon";
    $("statEntrants").textContent = v ? num(v.entrants) : "…";
    $("statTickets").textContent = v ? num(v.tickets) : "…";
    $("statChance").previousElementSibling.textContent = "Winning ticket";
    $("statTickets").previousElementSibling.textContent = "Tickets";
    $("statChance").textContent = kept.length ? "#" + num(kept[0].ticket + 1) + " of " + num(kept[0].pool) : "–";
    $("prizeLast").hidden = true;
    var img = $("prizeImg"), src = d.image || GIFT;
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
  }

  // The second card for that day: its top tickets, checking the draw, and the way back
  function renderPastMine() {
    var el = $("xmasMine"), d = dayOf(state.view), v = state.dayData && state.dayData.day === state.view ? state.dayData : null;
    el.hidden = false;
    var list = !v ? '<li class="xmas-top__empty">Loading…</li>'
      : v.top.length ? v.top.map(function (e, i) {
        return '<li><span class="xmas-top__place">' + (i + 1) + '</span><span class="xmas-top__name">' + esc(e.name) + '</span><span class="xmas-top__tickets"><b>' + num(e.tickets) + "</b> ticket" + (e.tickets === 1 ? "" : "s") + "</span></li>";
      }).join("") : '<li class="xmas-top__empty">Nobody had tickets that day.</li>';
    el.innerHTML = '<h2 class="xmas-card__title">Top tickets on ' + dayLabel(d.day) + "</h2>" +
      '<ol class="xmas-top">' + list + "</ol>" +
      '<div class="xmas-past__actions">' +
        (d.state === "drawn" ? '<button class="btn xmas-btn xmas-btn--inline" type="button" data-day-details="' + d.day + '">CHECK THE DRAW</button>' : "") +
        '<button class="btn btn--dark xmas-back" type="button" data-back>‹ BACK TO TODAY</button>' +
      "</div>";
  }

  // Look at a day that has started (null, or today: back to today)
  function selectDay(day, opts) {
    opts = opts || {};
    var d = day && state.cal && dayOf(day);
    if (!d || d.state === "upcoming" || d.state === "live") day = null;
    state.view = day;
    if (!opts.fromUrl && window.history && history.pushState) {
      var url = new URL(location.href);
      if (day) url.searchParams.set("day", day); else url.searchParams.delete("day");
      history.pushState(null, "", url);
    }
    render();
    if (opts.scroll !== false) $("xmasPrize").scrollIntoView({ behavior: "smooth", block: "center" });
    if (day) loadDay(day);
  }

  function loadDay(day) {
    return R.api("/api/xmas/day?day=" + day).then(function (v) {
      if (state.view !== day) return;
      state.dayData = v;
      render();
    }, function (err) { if (state.view === day) R.toast(esc(err.message)); });
  }

  // Every second: the countdowns, and reload when the day turns over
  var turning = 0;
  function tick() {
    var c = state.cal;
    if (!c) return;
    var now = Date.now(), timer = $("prizeTimer");
    if (c.live) {
      if (now >= c.live.endsAt) { turnOver(now); return; }
      if (!state.view) timer.textContent = clock(c.live.endsAt - now);
      var next = document.querySelector("[data-next-box]");
      if (next) next.textContent = clock(c.live.endsAt - now);
    } else if (now < startOf(c.first)) {
      timer.textContent = clock(startOf(c.first) - now);
    } else if (now < startOf(c.last) + 86400000) {
      turnOver(now); // a day is running but the page hasn't got it yet
    }
  }
  // A day has just started or ended: ask again, but not more than every 5 seconds
  function turnOver(now) {
    if (now - turning < 5000) return;
    turning = now;
    loadAll();
  }

  /* ---------------- the gift box ---------------- */

  var CHECK = '<svg class="xstep__tick" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5 5.6 10.5 11.5 3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function step(done, text, action) {
    return '<li class="xstep' + (done ? " is-done" : "") + '"><span class="xstep__mark">' + (done ? CHECK : "") + "</span>" +
      '<span class="xstep__text">' + text + "</span>" + (action || "") + "</li>";
  }
  function tickets(n) { return "<b>+" + n + "</b> ticket" + (n === 1 ? "" : "s"); }

  function renderBox() {
    var c = state.cal, me = state.me, box = $("giftbox"), steps = $("boxSteps");
    var live = c.live;
    if (state.opening) return;
    if (!live) {
      box.setAttribute("data-state", "closed");
      steps.innerHTML = '<p class="xmas-box__note">' + (Date.now() < startOf(c.first) ? "The first gift box arrives on " + dayLabel(c.first) + "." : "The gift boxes are all opened. See you next year!") + "</p>";
      return;
    }
    if (!me || !me.user) {
      box.setAttribute("data-state", "closed");
      steps.innerHTML = '<a class="btn xmas-btn" href="' + esc(R.loginUrl("/xmas")) + '">LOG IN WITH KICK</a>';
      return;
    }
    var linked = !!me.link && me.link.status === "approved";
    var pending = !!me.link && me.link.status === "pending";
    if (me.today && me.today.boxTickets != null) {
      box.setAttribute("data-state", "open");
      $("giftboxPrize").innerHTML = tickets(me.today.boxTickets);
      steps.innerHTML = '<p class="xmas-box__note">Today’s box is open: ' + tickets(me.today.boxTickets) +
        '.<br />Your next box arrives in <b data-next-box>' + clock(live.endsAt - Date.now()) + "</b></p>";
      return;
    }
    box.setAttribute("data-state", "closed");
    var ready = linked && me.follow.kick && me.follow.x;
    steps.innerHTML = '<ol class="xsteps">' +
      step(linked, linked ? "Razed linked: <b>" + esc(me.link.username) + "</b>" : pending ? "Your Razed username is waiting for approval" : "Link your Razed username",
        linked || pending ? "" : '<a class="xstep__btn" href="/profile#links">LINK</a>') +
      step(me.follow.kick, "Follow RekoJ on Kick", me.follow.kick ? "" : '<a class="xstep__btn" href="' + esc(c.follow.kick) + '" target="_blank" rel="noopener" data-follow="kick">FOLLOW</a>') +
      step(me.follow.x, "Follow RekoJ on X", me.follow.x ? "" : '<a class="xstep__btn" href="' + esc(c.follow.x) + '" target="_blank" rel="noopener" data-follow="x">FOLLOW</a>') +
      "</ol>" +
      '<button class="btn xmas-btn" type="button" id="openBox"' + (ready ? "" : " disabled") + ">OPEN TODAY’S BOX</button>";
  }

  function openBox() {
    if (state.opening) return;
    state.opening = true;
    var box = $("giftbox"), started = Date.now();
    $("openBox").disabled = true;
    box.setAttribute("data-state", "shaking");
    R.api("/api/xmas/box", {}).then(function (res) {
      // Let the shake play out before the lid comes off
      setTimeout(function () {
        $("giftboxPrize").innerHTML = tickets(res.tickets);
        box.setAttribute("data-state", "open");
        box.classList.add("is-fresh");
        // Nothing else redraws while the lid is in the air, so the animation stays smooth
        setTimeout(function () { state.opening = false; loadAll(); }, 1500);
      }, Math.max(0, 900 - (Date.now() - started)));
    }, function (err) {
      state.opening = false;
      box.setAttribute("data-state", "closed");
      R.toast(esc(err.message));
      loadAll();
    });
  }

  /* ---------------- my tickets ---------------- */

  function renderMine() {
    var c = state.cal, me = state.me, el = $("xmasMine");
    var cap = c.dailyCap;
    if (state.view) { renderPastMine(); return; }
    if (!c.live) { el.hidden = true; return; }
    el.hidden = false;
    var head = '<h2 class="xmas-card__title">Your tickets today</h2>';
    var auto = 'Everyone who wagers on Razed under code <span class="accent">' + esc(R.config.code) + "</span> is in automatically: 1 ticket for every " + dollars(c.perTicket) +
      " wagered today, up to " + num(cap) + ". Nothing to sign up for.";
    if (!me || !me.user) {
      el.innerHTML = head + '<p class="xmas-mine__note">' + auto + " Log in and link your Razed username to see your tickets here and open the free daily gift box.</p>" +
        '<a class="btn xmas-btn xmas-btn--inline" href="' + esc(R.loginUrl("/xmas")) + '">LOG IN WITH KICK</a>';
      return;
    }
    var wins = (me.wins || []).map(function (w) {
      return '<p class="xmas-win">You won <b>' + esc(w.prize) + "</b> on " + dayLabel(w.day) + "! We’ll be in touch about your prize.</p>";
    }).join("");
    if (!me.link || me.link.status !== "approved") {
      var pending = me.link && me.link.status === "pending";
      el.innerHTML = head + wins + '<p class="xmas-mine__note">' + auto + " " + (pending
        ? "Your Razed username <b>" + esc(me.link.username) + "</b> is waiting for approval; once it’s approved you’ll see your tickets here and can open the gift box."
        : "Link your Razed username to see your tickets here and open the free daily gift box.") + "</p>" +
        (pending ? "" : '<a class="btn xmas-btn xmas-btn--inline" href="/profile#links">LINK YOUR RAZED USERNAME</a>');
      return;
    }
    var t = me.today;
    var pct = Math.min(100, t.wagerTickets / cap * 100);
    el.innerHTML = head + wins +
      '<div class="xmas-mine__row">' +
        '<div class="xmas-mine__total"><b>' + num(t.tickets) + "</b><span>ticket" + (t.tickets === 1 ? "" : "s") + " for " + dayLabel(t.day) + "</span></div>" +
        '<div class="xmas-mine__bars">' +
          '<div class="xbar"><div class="xbar__head"><span>Wager tickets</span><b>' + num(t.wagerTickets) + " / " + num(cap) + "</b></div>" +
            '<div class="xbar__track" role="progressbar" aria-valuemin="0" aria-valuemax="' + cap + '" aria-valuenow="' + t.wagerTickets + '" aria-label="Wager tickets today"><span style="width:' + pct + '%"></span></div>' +
            '<p class="xbar__note">' + (t.error ? "Razed’s numbers are unavailable right now; your wagers still count."
              : t.wagerTickets >= cap ? "You’ve hit today’s cap. Come back tomorrow for more."
              : dollars(t.wagered) + " wagered on Razed today as <b>" + esc(me.link.username) + "</b>. It can take a few minutes to update.") + "</p></div>" +
          '<ul class="xmas-mine__chips">' +
            "<li>Gift box <b>" + (t.boxTickets == null ? "not opened" : "+" + t.boxTickets) + "</b></li>" +
            (t.bonusTickets ? "<li>Bonus <b>" + (t.bonusTickets > 0 ? "+" : "") + t.bonusTickets + "</b></li>" : "") +
          "</ul>" +
        "</div>" +
      "</div>";
  }

  /* ---------------- the 24 days ---------------- */

  function renderGrid() {
    var c = state.cal;
    $("xmasGrid").innerHTML = c.days.map(function (d) {
      var foot = d.state === "upcoming" ? '<span class="xday__state">Opens ' + dayLabel(d.day) + "</span>"
        : d.state === "live" ? '<span class="xday__state xday__state--live">TODAY</span>'
        : d.state === "closed" ? '<span class="xday__state">Drawing soon</span>'
        : '<span class="xday__state">Won by <b>' + d.winners.map(function (w) { return esc(w.name); }).join(", ") + "</b></span>";
      // Every day that has started opens: today goes back to today, a past day shows its numbers and winner
      var open = d.state !== "upcoming";
      // The days to come are a surprise: the server doesn't send their prize
      if (d.prize == null) {
        return '<li class="xday xday--' + d.state + ' xday--mystery"><div class="xday__open" aria-label="' + esc(dayLabel(d.day)) + ': a mystery prize, revealed on the day">' +
          '<span class="xday__num">' + dayNum(d.day) + '</span><span class="xday__month">DEC</span>' +
          '<img class="xday__img" src="' + GIFT + '" alt="" width="76" height="76" loading="lazy" decoding="async" />' +
          '<span class="xday__prize">Mystery prize</span><span class="xday__value">?</span>' + foot + "</div></li>";
      }
      var on = state.view ? state.view === d.day : d.state === "live";
      return '<li class="xday xday--' + d.state + (on ? " xday--selected" : "") + '">' +
        (open ? '<button class="xday__open" type="button" data-day="' + d.day + '" aria-pressed="' + on + '" aria-label="' + esc(dayLabel(d.day) + ": " + d.prize) + (d.state === "live" ? ", today" : ", see that day") + '">' : '<div class="xday__open">') +
          '<span class="xday__num">' + dayNum(d.day) + '</span><span class="xday__month">DEC</span>' +
          '<img class="xday__img" src="' + esc(d.image || GIFT) + '" alt="" width="76" height="76" loading="lazy" decoding="async" />' +
          '<span class="xday__prize">' + esc(d.prize) + "</span>" +
          '<span class="xday__value">' + dollars(d.value) + "</span>" + foot +
        (open ? "</button>" : "</div>") + "</li>";
    }).join("");
  }

  // Drawn days, newest first
  function drawnDays() {
    return state.cal.days.filter(function (d) { return d.state === "drawn"; }).reverse();
  }

  function renderWinners() {
    var list = drawnDays(), el = $("xmasWinners");
    el.innerHTML = list.length ? list.map(function (d) {
      return '<li><button type="button" class="xmas-winners__row" data-day="' + d.day + '">' +
        '<img src="' + esc(d.image || GIFT) + '" alt="" width="48" height="48" loading="lazy" />' +
        '<span class="xmas-winners__text"><span class="xmas-winners__day">' + dayLabel(d.day) + " \u00b7 " + dollars(d.value) + "</span>" +
          '<span class="xmas-winners__prize">' + esc(d.prize) + "</span></span>" +
        '<span class="xmas-winners__name">' + d.winners.map(function (w) { return esc(w.name); }).join(", ") + "</span></button></li>";
    }).join("") : '<li class="xmas-top__empty">No winners yet. Each day is drawn after it closes at midnight CET, and the winner shows here.</li>';
  }

  function renderTop() {
    var live = state.cal.live, el = $("xmasTop");
    if (!live) { el.innerHTML = '<li class="xmas-top__empty">The live standings show here while a day is running.</li>'; return; }
    if (live.error) { el.innerHTML = '<li class="xmas-top__empty">Razed’s numbers are unavailable right now. Tickets still count.</li>'; return; }
    el.innerHTML = live.top.length ? live.top.map(function (e, i) {
      return '<li><span class="xmas-top__place">' + (i + 1) + '</span><span class="xmas-top__name">' + esc(e.name) + '</span><span class="xmas-top__tickets"><b>' + num(e.tickets) + "</b> ticket" + (e.tickets === 1 ? "" : "s") + "</span></li>";
    }).join("") : '<li class="xmas-top__empty">No tickets yet today. Be the first in.</li>';
  }

  /* ---------------- a finished day, and checking its draw ---------------- */

  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join(""); }
  function sha256(text) { return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(hex); }
  function fairFloat(seed, msg) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(seed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      .then(function (key) { return crypto.subtle.sign("HMAC", key, enc.encode(msg)); })
      .then(function (buf) { var b = new Uint8Array(buf); return b[0] / 256 + b[1] / 65536 + b[2] / 16777216 + b[3] / 4294967296; });
  }

  // The same maths as the server: winner k is the ticket at float k along the
  // frozen list, skipping anyone drawn before.
  function verify(d) {
    return sha256(d.seed).then(function (h) {
      if (h !== d.seedHash) return "✗ The seed doesn’t match the hash that was published.";
      var gone = {}, chain = Promise.resolve(null);
      d.draws.forEach(function (draw, k) {
        chain = chain.then(function (bad) {
          if (bad) return bad;
          return fairFloat(d.seed, d.id + ":" + k + ":0").then(function (f) {
            var pool = [], total = 0;
            d.entries.forEach(function (e, i) { if (!gone[i]) { pool.push(i); total += e.tickets; } });
            var ticket = Math.min(total - 1, Math.floor(f * total)), at = 0, index = -1;
            for (var j = 0; j < pool.length; j++) { at += d.entries[pool[j]].tickets; if (ticket < at) { index = pool[j]; break; } }
            gone[draw.index] = true;
            return index === draw.index && ticket === draw.ticket ? null : "✗ Draw " + (k + 1) + " doesn’t match.";
          });
        });
      });
      return chain.then(function (bad) {
        return bad || "✓ Checked in your browser: the seed matches its hash and " + (d.draws.length === 1 ? "the draw picks" : "every draw picks") + " the published winner.";
      });
    });
  }

  function showDay(day) {
    var d = dayOf(day);
    var dialog = document.createElement("dialog");
    dialog.className = "dialog dialog--xmas";
    dialog.innerHTML = '<div class="dialog__box"><h2 class="dialog__title">' + dayLabel(day) + " · " + esc(d.prize) + '</h2><div class="dialog__body" data-body><p>Loading…</p></div>' +
      '<div class="dialog__actions"><button class="dialog__btn dialog__btn--primary" type="button" data-close>Close</button></div></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener("close", function () { dialog.remove(); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog || e.target.closest("[data-close]")) dialog.close(); });
    dialog.showModal();
    var body = dialog.querySelector("[data-body]");
    R.api("/api/xmas/day?day=" + day).then(function (v) {
      var winner = v.draws.filter(function (x) { return !x.rerolled; })[0];
      body.innerHTML =
        '<p class="xmas-day__line">' + dollars(v.value) + " value" + (v.entries ? " · " + num(v.entries.length) + " player" + (v.entries.length === 1 ? "" : "s") + " · " +
          num(v.entries.reduce(function (s, e) { return s + e.tickets; }, 0)) + " tickets" : "") + "</p>" +
        (winner ? '<p class="xmas-day__winner">Winner: <b>' + esc(v.entries[winner.index].name) + "</b> with ticket " + num(winner.ticket + 1) + " of " + num(winner.pool) + "</p>"
          : '<p class="xmas-day__winner">This day has closed. Its winner is drawn soon.</p>') +
        '<p class="xmas-hash"><span>Seed hash (published before the day)</span><code>' + esc(v.seedHash) + "</code></p>" +
        (v.seed ? '<p class="xmas-hash"><span>Seed</span><code>' + esc(v.seed) + '</code></p><button class="btn btn--dark xmas-verify" type="button" data-verify>Verify the draw</button><p class="xmas-verify__out" data-out role="status"></p>'
          : '<p class="xmas-small">The seed is shown once the day is drawn, so anyone can check the result.</p>') +
        (v.entries && v.entries.length ? '<details class="xmas-day__entries"><summary>Everyone’s tickets (' + num(v.entries.length) + ")</summary><ol>" + v.entries.map(function (e) {
          return "<li><span>" + esc(e.name) + "</span><b>" + num(e.tickets) + "</b></li>";
        }).join("") + "</ol></details>" : "");
      var btn = body.querySelector("[data-verify]");
      if (btn) btn.addEventListener("click", function () {
        var out = body.querySelector("[data-out]");
        out.textContent = "Checking…";
        verify(v).then(function (msg) { out.textContent = msg; out.className = "xmas-verify__out " + (msg.charAt(0) === "✓" ? "is-ok" : "is-bad"); });
      });
    }, function (err) { body.innerHTML = "<p>" + esc(err.message) + "</p>"; });
  }

  /* ---------------- snow ---------------- */

  function snow() {
    var canvas = $("xmasSnow");
    if (!canvas || !canvas.getContext || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var ctx = canvas.getContext("2d"), flakes = [], w = 0, h = 0, raf = 0, last = 0;
    function flake(anywhere) {
      var r = .8 + Math.random() * 2.2;
      return { x: Math.random() * w, y: anywhere ? Math.random() * h : -6, r: r, v: 14 + r * 14 + Math.random() * 10, sway: Math.random() * 6.28, a: .25 + Math.random() * .5 };
    }
    function size() {
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var want = Math.round(Math.min(110, w / 13));
      while (flakes.length < want) flakes.push(flake(true));
      flakes.length = want;
    }
    function frame(now) {
      var dt = Math.min(.05, (now - last) / 1000 || 0);
      last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.v * dt;
        f.sway += dt;
        f.x += Math.sin(f.sway) * 12 * dt;
        if (f.y > h + 6) flakes[i] = f = flake(false);
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.2832);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    function run() { cancelAnimationFrame(raf); if (!document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
    size();
    window.addEventListener("resize", size);
    document.addEventListener("visibilitychange", run);
    run();
  }

  /* ---------------- loading ---------------- */

  function render() {
    if (!state.cal) return;
    renderPrize(); renderBox(); renderMine(); renderGrid(); renderTop(); renderWinners();
  }

  function loadAll() {
    return Promise.all([
      R.api("/api/xmas"),
      R.api("/api/xmas/me").catch(function () { return state.me; }),
    ]).then(function (both) {
      // Hidden from players: there's nothing here for them yet
      if (both[0].hidden && !both[0].days) { location.replace("/"); return; }
      document.documentElement.classList.remove("xmas-wait");
      var first = !state.cal;
      state.cal = both[0];
      state.me = both[1];
      state.failed = false;
      // A link straight to a day (?day=2026-12-01)
      var wanted = first && new URLSearchParams(location.search).get("day");
      if (wanted) { selectDay(wanted, { fromUrl: true, scroll: false }); return; }
      render();
      // The day being looked at may have been drawn since
      if (state.view) loadDay(state.view);
    }, function () {
      document.documentElement.classList.remove("xmas-wait");
      if (state.cal) return;
      state.failed = true;
      $("prizeName").textContent = "Couldn’t load the calendar";
      $("prizeValue").textContent = "Please refresh in a moment.";
    });
  }

  function init() {
    snow();
    // The rules and top-tickets dialogs close on their button or a click outside
    ["xmasRules", "xmasTopDialog", "xmasWinnersDialog"].forEach(function (id) {
      var d = $(id);
      d.addEventListener("click", function (e) { if (e.target === d || e.target.closest("[data-close]")) d.close(); });
    });
    // Without the 3D box, the picture follows the box's state
    new MutationObserver(function () {
      $("giftboxPoster").setAttribute("src", $("giftbox").getAttribute("data-state") === "open" ? GIFT_OPEN : GIFT);
    }).observe($("giftbox"), { attributes: true, attributeFilter: ["data-state"] });
    loadAll();
    setInterval(tick, 1000);
    setInterval(function () { if (!document.hidden && !state.opening) loadAll(); }, 60000);

    document.addEventListener("click", function (e) {
      var f = e.target.closest("[data-follow]");
      if (f) {
        // The link opens RekoJ's profile in a new tab; the click is what's recorded
        R.api("/api/xmas/follow", { which: f.getAttribute("data-follow") }).then(function (res) {
          if (state.me) { state.me.follow = res.follow; renderBox(); }
        }, function (err) { R.toast(esc(err.message)); });
        return;
      }
      if (e.target.closest("#openBox")) { openBox(); return; }
      var pill = e.target.closest("[data-xmas-dialog]");
      if (pill) { $({ rules: "xmasRules", top: "xmasTopDialog", winners: "xmasWinnersDialog" }[pill.getAttribute("data-xmas-dialog")]).showModal(); return; }
      var details = e.target.closest("[data-day-details]");
      if (details) { showDay(details.getAttribute("data-day-details")); return; }
      if (e.target.closest("[data-back]")) { selectDay(null); return; }
      var day = e.target.closest("[data-day]");
      if (day) {
        // From the winners list too: close it and go to that day
        var open = document.querySelector("#xmasWinnersDialog[open]");
        if (open) open.close();
        selectDay(day.getAttribute("data-day"));
      }
    });
    window.addEventListener("popstate", function () {
      selectDay(new URLSearchParams(location.search).get("day"), { fromUrl: true, scroll: false });
    });
  }

  init();
})();
