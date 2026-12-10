# Star of Bethlehem: WebAR demo

One link, one QR code, no app, no account, no platform fees. Static files on GitHub Pages.

**The visitor flow:** scan the QR code on the *Follow the Star* sign. The camera opens by itself
(no button, no setup step). Point it at the sign and the star rises out of it, anchored to the sign.
The same flow runs on iPhone (Safari) and Android (Chrome, Samsung Internet), using image-marker
tracking (MindAR), which is what the brief asked for. If the browser blocks the camera, one
"Tap to start" button and a short explanation appear.

`?mode=world` keeps an experimental WebXR floor mode (Android Chrome with ARCore only). It is not in
the default flow: it needs a "scan the floor, then tap" step that visitors don't need.

**Live:** https://tranquanglam123.github.io/webar-nativity-demo/
**Poster:** [`assets/marker-star.png`](assets/marker-star.png) · **QR + poster test card:** [`media/test-card.png`](media/test-card.png)

![Poster mode, desktop test with a fake camera feed](media/fakecam-test.png)

## How it works

| Part | What |
|---|---|
| Poster mode (`poster.js`), the default | MindAR 1.2.5 image tracking on a stained-glass sign. Starts as soon as the page loads. The star shows after 2 good frames and survives about 0.4 s of shaky tracking. When the sign leaves the view, the phone's gyro holds the star in place for 6 s, then it fades. |
| Performance | The 3D layer draws at most 1.5x pixel ratio (phones report 2.5-3x) and at about 30 fps, the camera's own rate, instead of the screen's 90-120 Hz. That is about 9x less GPU work for the 3D layer on a Galaxy A33, which leaves the GPU to the image tracker. The tracker code and the sign data are preloaded while the camera permission prompt is up. |
| World mode (`world.js`, `?mode=world`, experimental) | WebXR `immersive-ar` with `hit-test` (required), plus `anchors` and `dom-overlay` (optional). A reticle shows on floor-like surfaces only (surface normal close to vertical). Tapping places the star facing the visitor and creates an `XRAnchor`, so ARCore keeps it fixed as its map of the room improves. "Move the star" re-places it and deletes the old anchor. |
| `assets/star.usdz` (unused) | `<a rel="ar">` opens AR Quick Look. The USDZ is exported from the same star geometry by `tools/make_usdz.mjs` (three.js USDZExporter), with horizontal-plane anchoring. The star floats 1.6 m above a glowing floor disc. |
| Shared scene (`star-scene.js`) | The star, glow, light rays, orbiting sparkles and glitter stream, all built in code. No model files, no asset licences. |
| Start-up (`app.js`) | Opens the camera on load; on failure shows one retry button. Errors are shown on screen so a phone tester can screenshot them. |
| Hosting | Plain static files; three.js and MindAR are vendored in `vendor/`, so there's no CDN dependency on the day. |

## How it was tested, and what that shows

| Test | What it covers | Result |
|---|---|---|
| `tools/test_routes.mjs` | The visitor flow on A33 Chrome, A33 Samsung Internet, iPhone Safari and desktop user agents, with a fake camera: camera opens with **no tap**, hint shows, pixel ratio capped, no errors. Camera blocked: one retry button and an explanation, no error box | 21/21 pass |
| `tools/test_world.mjs` | Experimental world mode end to end, against **a fake WebXR runtime** (`tools/xr-mock.js`: simulated phone pose, floor hit-test, anchors) running the real three.js and `world.js` code | 13/13 pass: start, session features, reticle and guidance text, tap to place, anchor created, star stays put when walking to its side, Move re-anchors, Exit cleans up, no errors |
| `tools/test_fakecam.mjs` | Poster mode, real GPU, fake camera video of the sign | Found 0.6 to 1.8 s after the camera starts, keeps tracking |
| `tools/test_hold.mjs` | Poster leaves the view: star is held, then fades | Pass |

What the tests **don't** prove: speed and smoothness on a real phone. Desktop Chrome with a fake
camera has a much faster GPU than a Galaxy A33. The real check is the A33 and an iPhone, on the live URL.

Lesson from the first poster: a dark night sky full of identical star dots only tracked with Chrome's
software renderer, never on a GPU or a phone. The stained-glass design fixes that: every lead-line
junction is a unique corner. Always test markers in GPU mode.

## Files

```
index.html, style.css        page + UI
app.js                       opens the camera on load, retry button on failure
world.js                     experimental WebXR floor mode (?mode=world)
poster.js                    MindAR poster mode (+ gyro hold)
star-scene.js                the star scene, shared
assets/marker-thumb.jpg      hint thumbnail of the sign
assets/marker-star.png       the poster;  targets/star.mind = its compiled MindAR target
vendor/                      three.js r160 + MindAR 1.2.5 (self-hosted)
tools/make_marker.py         poster art (seeded)          tools/compile_target.mjs  poster -> .mind
tools/make_usdz.mjs          star -> USDZ                 tools/make_card.py        QR + poster test card
tools/xr-mock.js             fake WebXR runtime           tools/test_world.mjs      world-mode test
tools/test_routes.mjs        visitor-flow test                tools/test_fakecam.mjs    poster-mode test
tools/test_hold.mjs          hold/fade test               tools/serve.mjs           local static server
```

## Run locally

```bash
npm install --ignore-scripts   # tools only (puppeteer-core)
node tools/serve.mjs 8080
```

Phones need HTTPS for the camera and WebXR, so test on the GitHub Pages URL.

## Adding the other scenes

Each scene is one more scene builder (or a GLB model) plus a USDZ for iPhone. World mode places
any of them the same way. In poster mode, MindAR can compile several posters into one `.mind`.
