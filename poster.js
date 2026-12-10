// Poster mode: MindAR image tracking. Works in any phone browser with a camera
// (including iPhone Safari); the star is tied to the printed poster.
import * as THREE from "three";
import { MindARThree } from "mindar-image-three";
import { createStarScene } from "./star-scene.js";

// Marker space: the poster is 1 unit wide, origin at its centre, +y up, +z out of the poster.
const PAINTED_STAR = new THREE.Vector3(0.19, 0.25, 0.0); // where the star is printed
const HOVER = new THREE.Vector3(0.17, 0.3, 0.22); // where the 3D star floats
const STABLE = new THREE.Vector3(0.15, -0.25, 0.02); // the lit stable doorway
const HOLD_SECONDS = 6; // keep the star in place (gyro) after the poster leaves the view
const HOLD_SECONDS_NO_GYRO = 2; // without a gyro we can only freeze it, so hold briefly
const FADE_SECONDS = 0.8;
const REPLAY_AFTER_LOST_SECONDS = HOLD_SECONDS + FADE_SECONDS; // replay the rise only after a real absence

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------- gyro: phone orientation as a three.js camera quaternion ----------
// Same maths as three.js's old DeviceOrientationControls.
const gyro = { q: new THREE.Quaternion(), ok: false };
function listenGyro() {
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

export async function startPoster() {
  listenGyro();
  const mindar = new MindARThree({
    container: $("ar"),
    imageTargetSrc: params.get("target") || "./targets/star.mind", // ?target= is for testing other markers
    uiScanning: "no", // our own hint shows what to point at
    uiLoading: "no", // the intro screen already says "Opening camera"
    uiError: "no", // app.js explains camera problems and offers a retry
    filterMinCF: 0.0001, // less jitter
    filterBeta: 0.01, // still responsive when the phone moves
    warmupTolerance: 2, // show after 2 good frames (default 5)
    missTolerance: 12, // ride out ~0.4 s of shaky frames before calling it lost (default 5)
  });
  const { renderer, scene, camera } = mindar;
  // Phones report a device pixel ratio of 2.5-3: drawing the 3D layer at full resolution costs
  // the GPU that the image tracker needs. 1.5 is still sharp for glowing, soft-edged content.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x202040, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(0.5, 1, 1);
  scene.add(key);

  const anchor = mindar.addAnchor(0);
  const star = createStarScene({ painted: PAINTED_STAR, hover: HOVER, stable: STABLE });
  // The content does not live under MindAR's anchor (which is hidden the instant tracking
  // drops). It follows the anchor while tracked, and is held in place by the gyro after.
  const content = new THREE.Group();
  content.matrixAutoUpdate = false;
  content.visible = false;
  content.add(star.root);
  scene.add(content);

  // pose of the content in camera space (MindAR's camera sits at the origin)
  const pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) };
  const target = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
  const held = { p: new THREE.Vector3(), q: new THREE.Quaternion(), gyro: new THREE.Quaternion() };
  const delta = new THREE.Quaternion();

  let tracking = false, hasPose = false, lostAt = -Infinity, introStart = -1;
  const clock = new THREE.Clock();
  const holdFor = () => (gyro.ok ? HOLD_SECONDS : HOLD_SECONDS_NO_GYRO);

  anchor.onTargetFound = () => {
    const now = clock.elapsedTime;
    const away = now - lostAt;
    if (introStart < 0 || away > REPLAY_AFTER_LOST_SECONDS) introStart = now;
    if (!hasPose || away > holdFor() + FADE_SECONDS) hasPose = false; // snap, don't glide in from a stale spot
    tracking = true;
  };
  anchor.onTargetLost = () => {
    lostAt = clock.elapsedTime;
    tracking = false;
    held.p.copy(pose.p);
    held.q.copy(pose.q);
    held.gyro.copy(gyro.q);
  };

  // The camera delivers ~30 frames a second and the tracker updates the pose at most that often,
  // so drawing at the screen's 90-120 Hz only steals GPU time from tracking. Draw at ~30 fps.
  const FRAME = 1 / 30 - 0.004;
  let since = FRAME;
  renderer.setAnimationLoop(() => {
    since += clock.getDelta();
    if (since < FRAME) return;
    const dt = Math.min(since, 0.1);
    since = 0;
    const t = clock.elapsedTime;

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

    // MindAR's camera works in marker pixels; the anchor scales the poster to 1 unit wide.
    star.update({ t, dt, introAge: introStart < 0 ? -1 : t - introStart, vis, pointScale: pose.s.x || 1, camera });
    renderer.render(scene, camera);
  });

  try {
    await mindar.start();
  } catch (e) {
    // leave nothing behind, so a retry starts clean
    renderer.setAnimationLoop(null);
    try { mindar.video?.srcObject?.getTracks().forEach((t) => t.stop()); } catch {}
    try { mindar.controller?.stopProcessVideo(); } catch {}
    $("ar").replaceChildren();
    throw e;
  }
  window.__ar = { mode: "poster", mindar, anchor, isTracking: () => tracking, isVisible: () => content.visible };
}

