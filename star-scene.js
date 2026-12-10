// The Star of Bethlehem scene, shared by the poster mode (MindAR) and the world mode (WebXR).
// Everything is built in code: no model files, no textures to download.
// Units are "scene units"; each mode decides how big one unit is (poster width, or metres).
import * as THREE from "three";

export const INTRO_SECONDS = 1.6;

// ---------- textures ----------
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

export const glowTexture = () =>
  radialTexture([[0, "rgba(255,240,200,0.95)"], [0.18, "rgba(255,200,90,0.55)"], [0.5, "rgba(255,150,40,0.12)"], [1, "rgba(255,120,20,0)"]]);

export const additive = (map, opacity = 1) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });

// ---------- meshes ----------
export function makeStarGeometry() {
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
  return geo;
}

function buildStarGroup() {
  const group = new THREE.Group();
  const star = new THREE.Mesh(makeStarGeometry(), new THREE.MeshStandardMaterial({
    color: 0xffe2a0, emissive: 0xffb43a, emissiveIntensity: 0.9, metalness: 0.55, roughness: 0.28,
    transparent: true, // so it can fade out
  }));
  group.add(star);

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), additive(glowTexture(), 0.9));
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
  orbit.frustumCulled = false; // positions are rewritten every frame; the bounding sphere would be stale
  group.add(orbit);

  group.add(new THREE.PointLight(0xffd27a, 2.2, 2.5, 1.5));
  return { group, star, glow, rays, orbit, orbitSeed };
}

// Glitter falling from the star down to the stable / the floor.
function buildBeam(count = 320) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const seeds = Array.from({ length: count }, () => ({
    t: Math.random(), v: 0.12 + Math.random() * 0.18, j: Math.random() * Math.PI * 2, w: 0.01 + Math.random() * 0.035,
  }));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    map: radialTexture([[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,220,140,0.7)"], [1, "rgba(255,200,80,0)"]], 64),
    size: 0.04, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  return { points, seeds };
}

const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
const easeOut = (x) => 1 - (1 - x) ** 3;

/**
 * @param {{painted: THREE.Vector3, hover: THREE.Vector3, stable: THREE.Vector3, spin?: boolean}} at
 *   painted: where the rise starts, hover: where the star floats, stable: where the glitter lands,
 *   spin: turn all the way round (for world mode, where people walk around it) instead of rocking
 */
export function createStarScene({ painted, hover, stable, spin = false }) {
  const S = buildStarGroup();
  const beam = buildBeam();
  const root = new THREE.Group();
  root.add(S.group, beam.points);
  const tmp = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();

  /**
   * @param {object} f
   * @param {number} f.t          seconds since start
   * @param {number} f.dt         frame delta, seconds
   * @param {number} f.introAge   seconds since the rise began (<0: not begun)
   * @param {number} f.vis        0..1 overall visibility (fades)
   * @param {number} f.pointScale world size of one scene unit (point sprites ignore object scale)
   * @param {THREE.Camera} f.camera for billboarding the glow
   */
  function update({ t, dt, introAge, vis, pointScale, camera }) {
    const k = introAge < 0 ? 0 : Math.min(introAge / INTRO_SECONDS, 1);

    beam.points.material.size = 0.035 * pointScale;
    S.orbit.material.size = 0.03 * pointScale * S.group.scale.x;

    // rise, then hover and bob
    tmp.lerpVectors(painted, hover, easeOut(k));
    tmp.y += Math.sin(t * 1.3) * 0.015 * k;
    S.group.position.copy(tmp);
    S.group.scale.setScalar(Math.max(0.35 + 0.65 * easeOutBack(k), 0.01));

    S.star.rotation.y = spin ? t * 0.6 : Math.sin(t * 0.7) * 0.35;
    S.star.rotation.z = Math.sin(t * 0.4) * 0.08;
    S.star.material.emissiveIntensity = 0.8 + 0.25 * Math.sin(t * 2.2);
    S.star.material.opacity = vis;
    S.glow.material.opacity = (0.75 + 0.2 * Math.sin(t * 2.2)) * k * vis;
    S.glow.scale.setScalar(0.85 + 0.07 * Math.sin(t * 2.2));
    S.rays.children.forEach((m, i) => (m.material.opacity = (i < 2 ? 0.9 : 0.5) * k * vis * (0.75 + 0.25 * Math.sin(t * 3 + i))));

    // glow and rays face the camera
    S.glow.quaternion.copy(S.group.getWorldQuaternion(qTmp).invert().multiply(camera.quaternion));
    S.rays.quaternion.copy(S.glow.quaternion);
    S.rays.rotateZ(t * 0.12);

    const op = S.orbit.geometry.attributes.position;
    S.orbitSeed.forEach((o, i) => {
      const a = o.p + t * o.s;
      op.setXYZ(i, Math.cos(a) * o.r, Math.sin(a) * o.r * 0.9, o.z + Math.sin(a * 2) * 0.03);
    });
    op.needsUpdate = true;
    S.orbit.material.opacity = k * vis;

    // glitter: star -> stable, starts once the star has mostly risen
    const beamOn = introAge < 0 ? 0 : THREE.MathUtils.clamp((introAge - INTRO_SECONDS * 0.6) / 0.8, 0, 1);
    const bp = beam.points.geometry.attributes.position;
    const bc = beam.points.geometry.attributes.color;
    beam.seeds.forEach((s, i) => {
      s.t = (s.t + dt * s.v) % 1;
      bp.setXYZ(i,
        hover.x + (stable.x - hover.x) * s.t + Math.cos(s.j + t * 2) * s.w,
        hover.y + (stable.y - hover.y) * s.t,
        hover.z + (stable.z - hover.z) * s.t + Math.sin(s.j + t * 2) * s.w);
      const tw = (0.55 + 0.45 * Math.sin(t * 6 + s.j * 5)) * (1 - s.t * 0.6) * beamOn * vis;
      bc.setXYZ(i, tw, tw * 0.88, tw * 0.6);
    });
    bp.needsUpdate = bc.needsUpdate = true;
  }

  return { root, update };
}
