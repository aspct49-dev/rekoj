/*
 * The Christmas gift box, in 3D (three.js). xmas.js owns the state: it sets
 * data-state on #giftbox to "closed", "shaking" or "open" (adding the class
 * is-fresh when the box has just been opened), and this draws it:
 *
 *   closed   the present turns gently
 *   shaking  it rattles
 *   open     the lid, bow and all, pops off and tumbles away; already-open
 *            boxes just show without it
 *
 * The present (assets/xmas/giftbox.glb) was made in Scenario with Meshy from
 * a picture, then split in Blender into two parts with cardboard walls: "box"
 * and "lid", whose origin sits at the middle of the cut so it turns about it.
 * Until this has loaded, or without WebGL, the picture in #giftboxPoster
 * stays in its place.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const host = document.getElementById("giftbox");
const canvas = document.getElementById("giftboxCanvas");
if (host && canvas) start().catch(function (err) { console.warn("[rekoj] 3D gift box unavailable, showing the picture.", err); });

// How the wrapping catches the light (these scale the model's own metal and roughness maps)
const METAL = 0.35, ROUGH = 0.8, SHINE = 1.1;
const OPEN_MS = 1400, WINDUP = 0.1;

async function start() {
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  // Soft studio light all round (it's what the wrapping reflects), plus one key light for shape
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  renderer.setClearColor(0x000000, 0); // building the reflections leaves the canvas opaque: make it see-through again
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.4);
  sun.position.set(-2.2, 4.6, 3.6);
  scene.add(sun);

  const model = (await new GLTFLoader().loadAsync("/assets/xmas/giftbox.glb")).scene;
  const lid = model.getObjectByName("lid");
  if (!model.getObjectByName("box") || !lid) throw new Error("the model has no box and lid");
  model.traverse(function (o) {
    if (!o.isMesh) return;
    // The cardboard inside: matte, catching little of the room's light
    if (o.material.name === "inside") { o.material.envMapIntensity = 0.25; return; }
    // Glossy wrapping rather than a mirror: mostly its printed colour, with soft highlights
    o.material.metalness = METAL;
    o.material.roughness = ROUGH;
    o.material.envMapIntensity = SHINE;
    if (o.material.normalScale) o.material.normalScale.setScalar(0.6);
  });
  const lidHome = lid.position.clone();

  const pivot = new THREE.Group();
  pivot.add(model);
  scene.add(pivot);

  // A flat cartoon shadow on the floor
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.86, 48),
    new THREE.MeshBasicMaterial({ color: 0x05080f, transparent: true, opacity: 0.3 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  let state = null, since = 0, openedAt = -1, raf = 0, onScreen = true;

  function draw(now) {
    const t = now / 1000;
    let ry = -0.55, y = 0, rz = 0, sy = 1, sxz = 1;
    if (!reduce) { ry += Math.sin(t * 0.7) * 0.22; y = Math.sin(t * 1.7) * 0.02; }

    if (state === "shaking") {
      // Builds up, so it reads as "something's coming"
      const k = (now - since) / 1000, grow = Math.min(1, k * 1.6);
      rz = Math.sin(k * 40) * 0.065 * grow;
      y = Math.abs(Math.sin(k * 10)) * 0.07 * grow;
      sy = 1 - 0.035 * grow * Math.abs(Math.sin(k * 20));
    }

    lid.position.copy(lidHome);
    lid.rotation.set(0, 0, 0);
    lid.scale.setScalar(1);
    lid.visible = true;
    if (state === "open" && openedAt >= 0 && !reduce) {
      const k = Math.min(1, (now - openedAt) / OPEN_MS);
      if (k < WINDUP) {
        // Wind-up: the box squashes down
        const a = k / WINDUP, e = a * a * (3 - 2 * a);
        sy = 1 - 0.14 * e;
        sxz = 1 + 0.07 * e;
      } else {
        // Release: the lid is thrown up and tumbles off; the box springs back and settles
        const u = (k - WINDUP) / (1 - WINDUP), damp = Math.exp(-6 * u);
        sy = 1 - 0.14 * damp * Math.cos(u * 17);
        sxz = 1 + 0.07 * damp * Math.cos(u * 17);
        lid.position.set(lidHome.x + 0.95 * u, lidHome.y + 2.25 * u - 1.15 * u * u, lidHome.z - 0.5 * u);
        lid.rotation.set(-2.2 * u, 1.0 * u, -1.4 * u);
        const fade = u < 0.62 ? 1 : 1 - (u - 0.62) / 0.38;
        lid.scale.setScalar(Math.max(0.0001, fade * fade * (3 - 2 * fade)));
      }
      if (k >= 1) { openedAt = -1; lid.visible = false; }
    } else if (state === "open") {
      openedAt = -1;
      lid.visible = false;
    }

    pivot.rotation.set(0, ry, rz);
    pivot.position.y = y;
    pivot.scale.set(sxz, sy, sxz);
    shadow.scale.setScalar(sxz * (1 - y * 1.4));
    renderer.render(scene, camera);
  }

  function fit() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Close enough that the present fills the stage, with room above it for the
    // tickets; further back when the stage is taller than it is wide
    const d = 4.1 * Math.max(1, 1.02 / camera.aspect);
    camera.position.set(0, d * 0.4, d * 0.92);
    camera.lookAt(0, 0.56, 0);
    camera.updateProjectionMatrix();
    draw(performance.now());
  }

  function loop(now) {
    raf = 0;
    draw(now);
    // With reduced motion only a change of state redraws
    if (onScreen && !document.hidden && !reduce) raf = requestAnimationFrame(loop);
  }
  function wake() { if (!raf) raf = requestAnimationFrame(loop); }

  function read() {
    const next = host.getAttribute("data-state") || "closed";
    if (next === state) return;
    if (next === "open") openedAt = host.classList.contains("is-fresh") ? performance.now() : -1;
    state = next;
    since = performance.now();
    wake();
  }

  new MutationObserver(read).observe(host, { attributes: true, attributeFilter: ["data-state", "class"] });
  if (window.ResizeObserver) new ResizeObserver(fit).observe(canvas);
  window.addEventListener("resize", fit);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; if (onScreen) wake(); }).observe(canvas);
  }
  document.addEventListener("visibilitychange", wake);

  read();
  fit();
  // Compile the shaders and upload the textures now, so the first frame of the opening isn't a slow one
  renderer.compile(scene, camera);
  host.classList.add("is-3d"); // the canvas takes over from the picture
  wake();
}
