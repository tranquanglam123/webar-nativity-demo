# Star of Bethlehem: WebAR demo

One link, one QR code, no app, no account, no platform fees. Static files on GitHub Pages.
The page checks what the visitor's phone can do and picks the best AR experience it supports:

| Phone | What the visitor gets |
|---|---|
| **Android, Chrome, ARCore phone** | **World mode.** Point at the floor and tap. The star appears **in the room**, fixed in place with a WebXR anchor. Visitors can walk around it. No poster needed. |
| **iPhone** | **AR Quick Look**, Apple's built-in AR viewer. The star is placed on the floor and anchored by ARKit. |
| Android, other browser | A one-tap "Open in Chrome" button for world mode (plain Android intent link, nothing to install) |
| Anything else | **Poster mode**: point at the *Follow the Star* poster and the star rises out of it (MindAR image tracking) |

Poster mode is always offered as a fallback ("Or use the poster instead"). Add `?mode=poster` to force it.

**Live:** https://tranquanglam123.github.io/webar-nativity-demo/
**Poster:** [`assets/marker-star.png`](assets/marker-star.png) · **QR + poster test card:** [`media/test-card.png`](media/test-card.png)

![World mode, desktop test with a simulated phone: intro, floor reticle, placed star, same star after walking to its side](media/world-mode-test.png)

*World mode in the automated desktop test. The phone is simulated (see "How it was tested"), so the background is dark instead of camera video.*

![Poster mode, desktop test with a fake camera feed](media/fakecam-test.png)

## How it works

| Part | What |
|---|---|
| World mode (`world.js`) | WebXR `immersive-ar` with `hit-test` (required), plus `anchors` and `dom-overlay` (optional). A reticle shows on floor-like surfaces only (surface normal close to vertical). Tapping places the star facing the visitor and creates an `XRAnchor`, so ARCore keeps it fixed as its map of the room improves. "Move the star" re-places it and deletes the old anchor. |
| iPhone (`assets/star.usdz`) | `<a rel="ar">` opens AR Quick Look. The USDZ is exported from the same star geometry by `tools/make_usdz.mjs` (three.js USDZExporter), with horizontal-plane anchoring. The star floats 1.6 m above a glowing floor disc. |
| Poster mode (`poster.js`) | MindAR 1.2.5 image tracking on a stained-glass poster. The star shows after 2 good frames and survives about 0.4 s of shaky tracking. When the poster leaves the view, the phone's gyro holds the star in place for 6 s, then it fades. |
| Shared scene (`star-scene.js`) | The star, glow, light rays, orbiting sparkles and glitter stream, all built in code. No model files, no asset licences. |
| Routing (`app.js`) | Feature detection (`navigator.xr.isSessionSupported('immersive-ar')`, `relList.supports('ar')`) plus a user-agent check. Errors are shown on screen so a phone tester can screenshot them. |
| Hosting | Plain static files; three.js and MindAR are vendored in `vendor/`, so there's no CDN dependency on the day. |

## How it was tested, and what that shows

| Test | What it covers | Result |
|---|---|---|
| `tools/test_world.mjs` | World mode end to end, against **a fake WebXR runtime** (`tools/xr-mock.js`: simulated phone pose, floor hit-test, anchors) running the real three.js and `world.js` code | 14/14 pass: routing, session features, reticle and guidance text, tap to place, anchor created, star stays put when walking to its side, Move re-anchors, Exit cleans up, no errors |
| `tools/test_routes.mjs` | Which experience each phone gets (spoofed user agents) | 6/6 pass |
| `tools/test_fakecam.mjs` | Poster mode, real GPU, fake camera video of the poster | Found in about 1.6 to 3 s, keeps tracking |
| `tools/test_hold.mjs` | Poster leaves the view: star is held, then fades | Pass |

What the tests **don't** prove: that ARCore and Apple's Quick Look behave on real devices. The
WebXR runtime in `test_world.mjs` is a simulation. The real checks are a Samsung Galaxy A33 (ARCore,
Chrome) for world mode, and any iPhone for Quick Look.

Lesson from the first poster: a dark night sky full of identical star dots only tracked with Chrome's
software renderer, never on a GPU or a phone. The stained-glass design fixes that: every lead-line
junction is a unique corner. Always test markers in GPU mode.

## Files

```
index.html, style.css        page + UI
app.js                       picks the experience for this phone
world.js                     WebXR world mode (hit-test + anchors)
poster.js                    MindAR poster mode (+ gyro hold)
star-scene.js                the star scene, shared
assets/star.usdz             iPhone AR Quick Look model
assets/marker-star.png       the poster;  targets/star.mind = its compiled MindAR target
vendor/                      three.js r160 + MindAR 1.2.5 (self-hosted)
tools/make_marker.py         poster art (seeded)          tools/compile_target.mjs  poster -> .mind
tools/make_usdz.mjs          star -> USDZ                 tools/make_card.py        QR + poster test card
tools/xr-mock.js             fake WebXR runtime           tools/test_world.mjs      world-mode test
tools/test_routes.mjs        routing test                 tools/test_fakecam.mjs    poster-mode test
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
