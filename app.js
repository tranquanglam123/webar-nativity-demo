import * as THREE from "three";
import { MindARThree } from "mindar-image-three";

// Marker space: the poster is 1 unit wide, origin at its centre, +y up, +z out of the poster.
const PAINTED_STAR = new THREE.Vector3(0.19, 0.25, 0.0); // where the star is printed
const HOVER = new THREE.Vector3(0.17, 0.3, 0.22); // where the 3D star floats
const STABLE = new THREE.Vector3(0.15, -0.25, 0.02); // the lit stable doorway
const INTRO_SECONDS = 1.6;
const HOLD_SECONDS = 6; // keep the star in place (gyro) after the poster leaves the view
const HOLD_SECONDS_NO_GYRO = 2; // without a gyro we can only freeze it, so hold briefly
const FADE_SECONDS = 0.8;
const REPLAY_AFTER_LOST_SECONDS = HOLD_SECONDS + FADE_SECONDS; // replay the rise only after a real absence

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------- textures (generated, no image downloads) ----------
function radialTexture(stops, size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function streakTexture() {
  const w = 512, h = 32;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const gx = g.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, "rgba(255,220,140,0)");
  gx.addColorStop(0.5, "rgba(255,245,220,1)");
  gx.addColorStop(1, "rgba(255,220,140,0)");
  g.fillStyle = gx;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "destination-in";
  const gy = g.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, "rgba(0,0,0,0)");
  gy.addColorStop(0.5, "rgba(0,0,0,1)");
  gy.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gy;
  g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const additive = (map, opacity = 1) =>
  new THREE.MeshBasicMaterial({
    map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
  });

// ---------- the star ----------
function makeStarMesh() {
  // Eight points: four long (cardinal), four short (diagonal) - the classic Bethlehem star.
  const shape = new THREE.Shape();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / n;
    const r = i % 4 === 0 ? 0.17 : i % 2 === 0 ? 0.085 : 0.032;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.01, bevelSegments: 2,
  });
  geo.center();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffe2a0, emissive: 0xffb43a, emissiveIntensity: 0.9, metalness: 0.55, roughness: 0.28,
    transparent: true, // so it can fade out after the poster is lost
  });
  return new THREE.Mesh(geo, mat);
}

function buildStarGroup() {
  const group = new THREE.Group();

  const star = makeStarMesh();
  group.add(star);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    additive(radialTexture([[0, "rgba(255,240,200,0.95)"], [0.18, "rgba(255,200,90,0.55)"], [0.5, "rgba(255,150,40,0.12)"], [1, "rgba(255,120,20,0)"]]), 0.9),
  );
  glow.scale.setScalar(0.85);
  group.add(glow);

  // lens-flare cross that slowly turns
  const rays = new THREE.Group();
  const streak = streakTexture();
  for (const [len, rot, op] of [[0.95, 0, 0.9], [0.95, Math.PI / 2, 0.9], [0.5, Math.PI / 4, 0.5], [0.5, -Math.PI / 4, 0.5]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.035), additive(streak, op));
    m.rotation.z = rot;
    rays.add(m);
  }
  group.add(rays);

  // little sparkles orbiting the star
  const orbitCount = 40;
  const orbitGeo = new THREE.BufferGeometry();
  orbitGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(orbitCount * 3), 3));
  const orbitSeed = Array.from({ length: orbitCount }, () => ({
    r: 0.12 + Math.random() * 0.16, s: 0.4 + Math.random() * 0.9, p: Math.random() * Math.PI * 2, z: (Math.random() - 0.5) * 0.12,
  }));
  const sparkTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,230,160,0.8)"], [1, "rgba(255,200,80,0)"]], 64);
  const orbit = new THREE.Points(orbitGeo, new THREE.PointsMaterial({
    map: sparkTex, size: 0.03, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff0c0,
  }));
  group.add(orbit);

  const light = new THREE.PointLight(0xffd27a, 2.2, 2.5, 1.5);
  group.add(light);

  return { group, star, glow, rays, orbit, orbitSeed };
}

// Glitter falling from the star down to the stable, along the beam printed on the poster.
function buildBeam(count = 320) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const seeds = Array.from({ length: count }, () => ({
    t: Math.random(), v: 0.12 + Math.random() * 0.18, j: Math.random() * Math.PI * 2, w: 0.01 + Math.random() * 0.035,
  }));
  const mat = new THREE.PointsMaterial({
    map: radialTexture([[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,220,140,0.7)"], [1, "rgba(255,200,80,0)"]], 64),
    size: 0.04, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return { points: new THREE.Points(geo, mat), seeds };
}

// ---------- gyro: phone orientation as a three.js camera quaternion ----------
// Same maths as three.js's old DeviceOrientationControls.
const gyro = { q: new THREE.Quaternion(), ok: false };
{
  const euler = new THREE.Euler(), q0 = new THREE.Quaternion(), zee = new THREE.Vector3(0, 0, 1);
  const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // camera looks out the back, not the top
  window.addEventListener("deviceorientation", (e) => {
    if (e.alpha == null || params.get("gyro") === "0") return; // ?gyro=0 turns the hold-in-place off, for A/B tests
    const d = THREE.MathUtils.DEG2RAD;
    const orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * d;
    euler.set(e.beta * d, e.alpha * d, -e.gamma * d, "YXZ");
    gyro.q.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -orient));
    gyro.ok = true;
  });
}

async function askGyroPermission() {
  // iOS 13+ needs an explicit permission prompt, from inside a tap handler.
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    try { await DOE.requestPermission(); } catch { /* denied: we fall back to freezing */ }
  }
}

// ---------- AR ----------
async function start() {
  $("start").disabled = true;
  $("start").textContent = "Starting camera…";
  await askGyroPermission();

  const mindar = new MindARThree({
    container: $("ar"),
    imageTargetSrc: params.get("target") || "./targets/star.mind", // ?target= is for testing other markers
    uiScanning: "no",
    uiLoading: "yes",
    uiError: "yes",
    filterMinCF: 0.0001, // less jitter
    filterBeta: 0.01, // still responsive when the phone moves
    warmupTolerance: 2, // show after 2 good frames (default 5)
    missTolerance: 12, // ride out ~0.4 s of shaky frames before calling it lost (default 5)
  });
  const { renderer, scene, camera } = mindar;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x202040, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(0.5, 1, 1);
  scene.add(key);

  const anchor = mindar.addAnchor(0);
  const S = buildStarGroup();
  const beam = buildBeam();
  // The content does not live under MindAR's anchor (which is hidden the instant tracking
  // drops). It follows the anchor while tracked, and is held in place by the gyro after.
  const content = new THREE.Group();
  content.matrixAutoUpdate = false;
  content.visible = false;
  content.add(S.group, beam.points);
  scene.add(content);

  // pose of the content in camera space (MindAR's camera sits at the origin)
  const pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) };
  const target = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
  const held = { p: new THREE.Vector3(), q: new THREE.Quaternion(), gyro: new THREE.Quaternion() };
  const delta = new THREE.Quaternion();

  // state
  let tracking = false, hasPose = false, lostAt = -Infinity, introStart = -1;
  const clock = new THREE.Clock();
  const holdFor = () => (gyro.ok ? HOLD_SECONDS : HOLD_SECONDS_NO_GYRO);

  anchor.onTargetFound = () => {
    const now = clock.elapsedTime;
    const away = now - lostAt;
    if (introStart < 0 || away > REPLAY_AFTER_LOST_SECONDS) introStart = now;
    if (!hasPose || away > holdFor() + FADE_SECONDS) hasPose = false; // snap, don't glide in from a stale spot
    tracking = true;
    $("hint").hidden = true;
  };
  anchor.onTargetLost = () => {
    lostAt = clock.elapsedTime;
    tracking = false;
    held.p.copy(pose.p);
    held.q.copy(pose.q);
    held.gyro.copy(gyro.q);
  };

  const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
  const easeOut = (x) => 1 - (1 - x) ** 3;
  const tmp = new THREE.Vector3();

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const k = introStart < 0 ? 0 : Math.min((t - introStart) / INTRO_SECONDS, 1);

    // ---- where the content is, and how visible ----
    let vis = 0;
    if (tracking) {
      anchor.group.matrix.decompose(target.p, target.q, target.s);
      if (!hasPose) { pose.p.copy(target.p); pose.q.copy(target.q); pose.s.copy(target.s); hasPose = true; }
      const a = 1 - Math.exp(-dt * 18); // smoothing, frame-rate independent
      pose.p.lerp(target.p, a);
      pose.q.slerp(target.q, a);
      pose.s.lerp(target.s, a);
      vis = 1;
    } else if (hasPose) {
      const away = t - lostAt;
      vis = THREE.MathUtils.clamp(1 - (away - holdFor()) / FADE_SECONDS, 0, 1);
      if (gyro.ok) {
        // Phone turned by R since the loss; a world-fixed object turns by R^-1 in camera space.
        delta.copy(gyro.q).invert().multiply(held.gyro);
        pose.p.copy(held.p).applyQuaternion(delta);
        pose.q.copy(delta).multiply(held.q);
      }
      if (vis === 0) hasPose = false;
    }
    content.visible = vis > 0;
    content.matrix.compose(pose.p, pose.q, pose.s);
    content.matrixWorldNeedsUpdate = true;
    $("hint").hidden = vis > 0;

    // MindAR's camera works in marker pixels and the anchor scales the poster to
    // 1 unit wide; point sprites ignore object scale, so scale their size by hand.
    const worldScale = pose.s.x || 1;
    beam.points.material.size = 0.035 * worldScale;
    S.orbit.material.size = 0.03 * worldScale * S.group.scale.x;

    // rise out of the printed star, then hover and bob
    tmp.lerpVectors(PAINTED_STAR, HOVER, easeOut(k));
    tmp.y += Math.sin(t * 1.3) * 0.015 * k;
    S.group.position.copy(tmp);
    const sc = 0.35 + 0.65 * easeOutBack(k);
    S.group.scale.setScalar(Math.max(sc, 0.01));

    S.star.rotation.y = Math.sin(t * 0.7) * 0.35;
    S.star.rotation.z = Math.sin(t * 0.4) * 0.08;
    S.star.material.emissiveIntensity = 0.8 + 0.25 * Math.sin(t * 2.2);
    S.star.material.opacity = vis;
    S.glow.material.opacity = (0.75 + 0.2 * Math.sin(t * 2.2)) * k * vis;
    S.glow.scale.setScalar(0.85 + 0.07 * Math.sin(t * 2.2));
    S.rays.children.forEach((m, i) => (m.material.opacity = (i < 2 ? 0.9 : 0.5) * k * vis * (0.75 + 0.25 * Math.sin(t * 3 + i))));

    // keep the glow and rays facing the camera (billboard inside the anchor)
    S.glow.quaternion.copy(S.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(camera.quaternion));
    S.rays.quaternion.copy(S.glow.quaternion);
    S.rays.rotateZ(t * 0.12);

    // orbiting sparkles
    const op = S.orbit.geometry.attributes.position;
    S.orbitSeed.forEach((o, i) => {
      const a = o.p + t * o.s;
      op.setXYZ(i, Math.cos(a) * o.r, Math.sin(a) * o.r * 0.9, o.z + Math.sin(a * 2) * 0.03);
    });
    op.needsUpdate = true;
    S.orbit.material.opacity = k * vis;

    // glitter beam: star -> stable, starts after the star has risen
    const beamOn = Math.max(0, Math.min((t - introStart - INTRO_SECONDS * 0.6) / 0.8, 1));
    const bp = beam.points.geometry.attributes.position;
    const bc = beam.points.geometry.attributes.color;
    beam.seeds.forEach((s, i) => {
      s.t = (s.t + dt * s.v) % 1;
      const x = HOVER.x + (STABLE.x - HOVER.x) * s.t + Math.cos(s.j + t * 2) * s.w;
      const y = HOVER.y + (STABLE.y - HOVER.y) * s.t;
      const z = HOVER.z + (STABLE.z - HOVER.z) * s.t + Math.sin(s.j + t * 2) * s.w;
      bp.setXYZ(i, x, y, z);
      const tw = (0.55 + 0.45 * Math.sin(t * 6 + s.j * 5)) * (1 - s.t * 0.6) * beamOn * vis * (introStart < 0 ? 0 : 1);
      bc.setXYZ(i, tw, tw * 0.88, tw * 0.6);
    });
    bp.needsUpdate = bc.needsUpdate = true;

    renderer.render(scene, camera);
  });

  try {
    await mindar.start();
  } catch (e) {
    showError(e);
    return;
  }
  $("intro").remove();
  window.__ar = { mindar, anchor, isTracking: () => tracking, isVisible: () => content.visible };
}

function showError(e) {
  console.error(e);
  $("error").hidden = false;
  $("error").textContent =
    "Could not open the camera. Please allow camera access, and open this page in Safari (iPhone) or Chrome (Android). " +
    `(${e && e.message ? e.message : e})`;
  $("start").disabled = false;
  $("start").textContent = "Try again";
}

$("start").addEventListener("click", () => start().catch(showError));
if (params.has("autostart")) start().catch(showError); // used by the automated test
