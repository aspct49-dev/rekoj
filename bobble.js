/* Santa RekoJ bobblehead (Christmas page).
   Two flat pictures: the body, and the head on a springy neck. Tap or click him for a wobble,
   drag his head sideways and let go, or brush the mouse past him. Nothing is saved or sent. */
(function () {
  "use strict";
  var root = document.getElementById("bobble");
  if (!root) return;
  var head = root.querySelector(".bobble__head");
  var body = root.querySelector(".bobble__body");
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

  // The neck is a damped spring: stiff enough to snap back, loose enough to keep nodding.
  var K = 150, DAMP = 2.1;        // swing: stiffness, damping (per second)
  var KY = 420, DAMPY = 9;        // bounce along the neck
  var MAX = 42;                   // degrees the head may lean either way
  var a = 0, va = 0, y = 0, vy = 0;
  var drag = null, dragged = false, raf = 0, last = 0, idle = 0, lastBrush = 0;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function draw() {
    head.style.transform = "translate3d(0," + y.toFixed(2) + "px,0) rotate(" + a.toFixed(2) + "deg)";
    body.style.transform = "rotate(" + (-a * 0.09).toFixed(2) + "deg)";
  }

  function step(t) {
    var dt = Math.min(0.033, (t - last) / 1000 || 0.016);
    last = t;
    for (var i = 0; i < 3; i++) {
      var h = dt / 3;
      if (drag) {
        // Held: the head leans towards the pointer, a little behind it.
        va += ((drag.target - a) * 900 - va * 38) * h;
      } else {
        va += (-K * a - DAMP * va) * h;
      }
      a = clamp(a + va * h, -MAX, MAX);
      if (Math.abs(a) === MAX) va *= -0.4;          // bump off the stop
      vy += (-KY * y - DAMPY * vy) * h;
      y += vy * h;
    }
    draw();
    if (drag || Math.abs(a) > 0.04 || Math.abs(va) > 0.4 || Math.abs(y) > 0.04 || Math.abs(vy) > 0.4) {
      raf = requestAnimationFrame(step);
    } else {
      a = va = y = vy = 0; draw(); raf = 0;
    }
  }

  function wake() {
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  }

  // A flick: spin (degrees per second) and a bounce down the neck (pixels per second).
  function flick(spin, bounce) {
    va += spin; vy += bounce || 0;
    wake();
  }

  function pivotX() {
    var r = head.getBoundingClientRect();
    return r.left + r.width * 0.61;
  }

  root.addEventListener("pointerdown", function (e) {
    if (e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, target: a, w: root.getBoundingClientRect().width };
    dragged = false;
    try { root.setPointerCapture(e.pointerId); } catch (err) {}
    wake();
  });
  root.addEventListener("pointermove", function (e) {
    if (drag && e.pointerId === drag.id) {
      var dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) dragged = true;
      drag.target = clamp((dx / drag.w) * 95, -MAX, MAX);
      return;
    }
    // A mouse brushing past knocks the head a little.
    if (e.pointerType === "mouse" && !drag) {
      var now = performance.now();
      if (now - lastBrush < 16) return;
      lastBrush = now;
      var mx = e.movementX || 0;
      if (Math.abs(mx) > 1) flick(clamp(mx * 9, -160, 160));
    }
  });
  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (dragged) vy += 60; // let go: it springs back on its own
    wake();
  }
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  root.addEventListener("lostpointercapture", release);

  // Tap, click, Enter or Space: a good knock, away from where he was hit.
  root.addEventListener("click", function (e) {
    if (dragged) { dragged = false; return; }
    var side = e.detail && e.clientX ? (e.clientX < pivotX() ? 1 : -1) : (Math.random() < 0.5 ? -1 : 1);
    flick(side * (380 + Math.random() * 160), 140);
  });

  // Now and then, when nobody is playing with him, he nods by himself.
  function nod() {
    clearTimeout(idle);
    idle = setTimeout(function () {
      if (!document.hidden && !drag && !raf && !(calm && calm.matches)) {
        var r = root.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) flick((Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 80), 40);
      }
      nod();
    }, 5000 + Math.random() * 5000);
  }
  nod();
  draw();
})();
