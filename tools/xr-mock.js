// A small fake WebXR runtime for desktop tests of world mode. It is injected before the page
// loads. It implements just what three.js r160 and world.js use: immersive-ar sessions,
// viewer pose, hit-test against a flat floor at y = 0, and anchors.
// The test drives the virtual phone through window.__xrMock. This checks our logic and the
// three.js integration; it does not replace a test on a real ARCore phone.
(() => {
  const DEG = Math.PI / 180;
  const state = { pos: [0, 1.5, 0], pitch: -35 * DEG, yaw: 0, session: null };
  window.__xrMock = state;

  // column-major 4x4 of R = Ry(yaw) * Rx(pitch), then translate
  function poseMatrix(pos, pitch, yaw) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return new Float32Array([
      cy, 0, -sy, 0,
      sy * sp, cp, cy * sp, 0,
      sy * cp, -sp, cy * cp, 0,
      pos[0], pos[1], pos[2], 1,
    ]);
  }
  const forward = () => {
    const m = poseMatrix(state.pos, state.pitch, state.yaw);
    return [-m[8], -m[9], -m[10]];
  };
  function projection(aspect) {
    const f = 1 / Math.tan(35 * DEG), n = 0.01, fa = 100;
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0]);
  }
  const translation = (p) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1]);

  function quatToMatrix(p, q) {
    const { x, y, z, w } = q;
    return new Float32Array([
      1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
      p.x, p.y, p.z, 1,
    ]);
  }

  window.XRRigidTransform = class {
    constructor(p = { x: 0, y: 0, z: 0 }, o = { x: 0, y: 0, z: 0, w: 1 }) {
      this.position = p; this.orientation = o; this.matrix = quatToMatrix(p, o);
    }
  };
  window.XRWebGLLayer = class {
    constructor(session, gl) {
      this.framebuffer = null; // render straight to the canvas
      this.framebufferWidth = gl.drawingBufferWidth;
      this.framebufferHeight = gl.drawingBufferHeight;
      this.antialias = true;
      this.ignoreDepthValues = false;
    }
    getViewport() { return { x: 0, y: 0, width: this.framebufferWidth, height: this.framebufferHeight }; }
  };

  // Desktop Chrome has no XR device, so the real makeXRCompatible() rejects (InvalidStateError).
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (C) C.prototype.makeXRCompatible = () => Promise.resolve();
  }

  const anchors = new Set();
  function makeFrame(session) {
    return {
      session,
      getViewerPose() {
        const m = poseMatrix(state.pos, state.pitch, state.yaw);
        const bl = session.renderState.baseLayer;
        const aspect = bl ? bl.framebufferWidth / bl.framebufferHeight : 1;
        return { transform: { matrix: m }, views: [{ eye: "none", transform: { matrix: m }, projectionMatrix: projection(aspect) }] };
      },
      getHitTestResults() {
        const d = forward();
        if (d[1] > -0.05) return []; // looking at the horizon: no floor hit
        const t = -state.pos[1] / d[1];
        const p = [state.pos[0] + d[0] * t, 0, state.pos[2] + d[2] * t];
        state.lastHit = p;
        return [{ getPose: () => ({ transform: { matrix: translation(p) } }) }];
      },
      createAnchor(xf) {
        const a = { anchorSpace: { m: xf.matrix }, delete() { anchors.delete(a); state.anchorDeletes = (state.anchorDeletes || 0) + 1; } };
        anchors.add(a);
        return Promise.resolve(a);
      },
      get trackedAnchors() { return anchors; },
      getPose(space) { return space && space.m ? { transform: { matrix: space.m } } : null; },
    };
  }

  class Session extends EventTarget {
    constructor(opts) {
      super();
      this.opts = opts;
      this.renderState = { baseLayer: null, depthNear: 0.1, depthFar: 1000 };
      this.inputSources = [];
      this.enabledFeatures = ["local", "viewer", "hit-test", "anchors", "dom-overlay"];
      this.environmentBlendMode = "alpha-blend";
      this.visibilityState = "visible";
      this.ended = false;
    }
    updateRenderState(s) { Object.assign(this.renderState, s); }
    async requestReferenceSpace(type) { return { type }; }
    async requestHitTestSource() { return { cancel() { state.hitCancelled = true; } }; }
    requestAnimationFrame(cb) { return window.requestAnimationFrame((t) => { if (!this.ended) cb(t, makeFrame(this)); }); }
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); }
    async updateTargetFrameRate() {}
    async end() { this.ended = true; this.dispatchEvent(new Event("end")); }
  }

  const xr = {
    isSessionSupported: async (mode) => mode === "immersive-ar",
    requestSession: async (mode, opts) => {
      state.requestedWith = opts;
      state.session = new Session(opts);
      return state.session;
    },
    addEventListener() {}, removeEventListener() {},
  };
  // navigator.xr is a getter on Navigator.prototype in Chrome; plain assignment is ignored.
  Object.defineProperty(navigator, "xr", { value: xr, configurable: true });
  state.tap = () => {
    const e = new Event("select");
    e.inputSource = {};
    state.session.dispatchEvent(e);
  };
  state.anchorCount = () => anchors.size;
})();
