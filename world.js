// World mode: WebXR immersive-ar with hit-test + anchors (Android Chrome on ARCore phones).
// The visitor points at the floor, taps, and the star is anchored in the room. They can
// walk around it; it stays put, like a spatial anchor on Quest. No poster needed.
import * as THREE from "three";
import { createStarScene, glowTexture, additive } from "./star-scene.js";

const SCALE = 2.0; // metres per scene unit: the star is ~0.7 m across
const PAINTED = new THREE.Vector3(0, 0.05, 0); // the rise starts just above the floor
const HOVER = new THREE.Vector3(0, 0.8, 0); // floats ~1.6 m up, about eye height
const FLOOR = new THREE.Vector3(0, 0, 0); // glitter lands on the chosen spot
const MIN_UP = 0.75; // only accept floor/table-like surfaces (normal close to vertical)

const $ = (id) => document.getElementById(id);

export async function isWorldSupported() {
  try {
    return !!(navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar")));
  } catch {
    return false;
  }
}

/**
 * Must be called from a tap handler (requestSession needs a user gesture).
 * @param {{ onEnd: () => void }} opts
 */
export async function startWorld({ onEnd }) {
  const overlay = $("xr-overlay");
  const msg = $("xr-msg");

  // Ask for the session first, while we still hold the user gesture.
  const session = await navigator.xr.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["anchors", "dom-overlay"],
    domOverlay: { root: overlay },
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local");
  $("ar").appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 50);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x202040, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(0.5, 2, 1);
  scene.add(key);

  // reticle: where the star will go
  const reticle = new THREE.Group();
  reticle.add(new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.14, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 })));
  reticle.add(new THREE.Mesh(
    new THREE.CircleGeometry(0.025, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff })));
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  // the content, anchored in the room
  const content = new THREE.Group();
  content.matrixAutoUpdate = false;
  content.visible = false;
  const inner = new THREE.Group();
  inner.scale.setScalar(SCALE);
  const star = createStarScene({ painted: PAINTED, hover: HOVER, stable: FLOOR, spin: true });
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), additive(glowTexture(), 0.85));
  floorGlow.position.y = 0.003;
  inner.add(star.root, floorGlow);
  content.add(inner);
  scene.add(content);

  await renderer.xr.setSession(session);
  const viewerSpace = await session.requestReferenceSpace("viewer");
  const hitSource = await session.requestHitTestSource({ space: viewerSpace });

  // ---- state ----
  let placing = true; // looking for a spot
  let wantPlace = false; // a tap is waiting for the next frame
  let anchor = null; // XRAnchor, when the phone supports anchors
  let anchorToken = 0;
  let introStart = -1;
  let lastHitAt = -1;
  const clock = new THREE.Clock();
  const hitMatrix = new THREE.Matrix4();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  const up = new THREE.Vector3();
  const camPos = new THREE.Vector3();

  const say = (text) => { if (msg.textContent !== text) msg.textContent = text; };
  overlay.hidden = false;
  $("xr-move").hidden = true;
  say("Point your phone at the floor and move it slowly…");

  session.addEventListener("select", () => { if (placing) wantPlace = true; });
  // Taps on our buttons must not also place the star.
  for (const b of overlay.querySelectorAll("button")) b.addEventListener("beforexrselect", (e) => e.preventDefault());
  $("xr-move").onclick = () => {
    placing = true;
    $("xr-move").hidden = true;
    say("Tap to place the star somewhere new");
  };
  $("xr-exit").onclick = () => session.end();

  session.addEventListener("end", () => {
    renderer.setAnimationLoop(null);
    hitSource.cancel && hitSource.cancel();
    if (anchor) anchor.delete();
    renderer.domElement.remove();
    renderer.dispose();
    overlay.hidden = true;
    window.__ar = null;
    onEnd();
  });

  function place(frame, refSpace) {
    // Upright star, turned to face the visitor; position from the hit point.
    hitMatrix.decompose(pos, quat, scl);
    camera.getWorldPosition(camPos);
    const yaw = Math.atan2(camPos.x - pos.x, camPos.z - pos.z);
    quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    content.matrix.compose(pos, quat, new THREE.Vector3(1, 1, 1));
    content.visible = true;
    introStart = clock.elapsedTime;
    placing = false;
    reticle.visible = false;
    $("xr-move").hidden = false;
    say("Walk around it ✨");

    // Anchor it so ARCore keeps it fixed as its map of the room improves.
    if (anchor) { anchor.delete(); anchor = null; }
    const token = ++anchorToken;
    if (frame.createAnchor) {
      const t = new XRRigidTransform({ x: pos.x, y: pos.y, z: pos.z }, { x: quat.x, y: quat.y, z: quat.z, w: quat.w });
      frame.createAnchor(t, refSpace).then((a) => {
        if (token === anchorToken) anchor = a; else a.delete();
      }).catch(() => { /* no anchor: the local-space pose still holds well */ });
    }
  }

  renderer.setAnimationLoop((time, frame) => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (frame) {
      const refSpace = renderer.xr.getReferenceSpace();

      if (placing) {
        const hits = frame.getHitTestResults(hitSource);
        let ok = false;
        if (hits.length) {
          const p = hits[0].getPose(refSpace);
          if (p) {
            hitMatrix.fromArray(p.transform.matrix);
            up.setFromMatrixColumn(hitMatrix, 1); // surface normal
            ok = up.y > MIN_UP;
          }
        }
        reticle.visible = ok;
        if (ok) {
          reticle.matrix.copy(hitMatrix);
          lastHitAt = t;
          say("Tap the screen to place the star");
          if (wantPlace) place(frame, refSpace);
        } else if (t - lastHitAt > 1.5) {
          say("Point your phone at the floor and move it slowly…");
        }
        wantPlace = false;
      }

      if (anchor && frame.trackedAnchors && frame.trackedAnchors.has(anchor)) {
        const ap = frame.getPose(anchor.anchorSpace, refSpace);
        if (ap) content.matrix.fromArray(ap.transform.matrix);
      }
      content.matrixWorldNeedsUpdate = true;
    }

    if (content.visible) {
      star.update({ t, dt, introAge: introStart < 0 ? -1 : t - introStart, vis: 1, pointScale: SCALE, camera });
    }
    renderer.render(scene, camera);
  });

  window.__ar = { mode: "world", session, isPlaced: () => !placing, hasAnchor: () => !!anchor };
}
