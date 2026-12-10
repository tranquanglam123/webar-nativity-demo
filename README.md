# Star of Bethlehem: WebAR demo

Scan a QR code, point the phone at the **Follow the Star** poster, and a 3D Star of
Bethlehem rises out of the printed star, with a stream of glitter falling to the stable.
It runs in the phone's browser (Safari on iPhone, Chrome on Android). No app, no paid
platform, no hosting fees: static files on GitHub Pages.

**Live:** https://tranquanglam123.github.io/webar-nativity-demo/
**Marker to point at:** [`assets/marker-star.png`](assets/marker-star.png) (print it, or open it on another screen)

![Automated test: fake camera feed of the poster, tracked in desktop Chrome](media/fakecam-test.png)

*Screenshot from the automated desktop test (`tools/test_fakecam.mjs`), using a synthetic camera feed rather than a phone.*

**Quick phone test:** open [`media/test-card.png`](media/test-card.png) on a laptop. Scan its QR code with the phone, tap start, then point the phone at the poster on the same screen.

## How it works

| Part | What |
|---|---|
| Tracking | [MindAR](https://github.com/hiukim/mind-ar-js) 1.2.5 image tracking. The poster is compiled into `targets/star.mind`. |
| Rendering | three.js r160. The star, glow, light rays and particles are all built in code, so there are no model files to download and no asset licences to check. |
| Hosting | Plain static files. MindAR and three.js are vendored in `vendor/`, so the page doesn't depend on a CDN on the day. |
| Phone UX | A tap-to-start screen, so the camera prompt never comes unexplained. The star appears after 2 good frames and rides out about 0.4 s of shaky tracking. When the poster leaves the view, the star doesn't vanish: the phone's gyro holds it in place for 6 s (2 s frozen if there's no gyro), then it fades. Add `?gyro=0` to the URL to compare without the gyro hold. The rise-up intro replays only after a real absence. |

## Files

```
index.html, app.js, style.css   the experience
targets/star.mind               compiled image target
assets/marker-star.png          the stained-glass poster (1000x1000, print at A4/A3)
vendor/                         MindAR + three.js (self-hosted)
tools/make_marker.py            generates the poster art (seeded, reproducible)
tools/compile_target.mjs        poster -> .mind using MindAR's compiler in headless Chrome
tools/test_fakecam.mjs          end-to-end test: fake camera video of the poster -> wait for tracking -> screenshot
tools/test_hold.mjs             poster then bare wall: checks the star is held, then fades (timeline T/h/.)
tools/make_fakecam.py           builds the fake camera frame (poster on a wall, tilted)
tools/make_card.py              QR + poster test card
tools/serve.mjs                 local static server
```

## Run locally

```bash
npm install --ignore-scripts   # only needed for the tools (puppeteer-core)
node tools/serve.mjs 8080      # then open http://localhost:8080
```

The camera needs HTTPS on a phone, so use the GitHub Pages URL (or a tunnel) for phone tests.

## How it was tested, and what that shows

- **Automated:** `tools/test_fakecam.mjs` opens the page in Chrome on the **real GPU**, feeds it a fake
  camera video of the poster hung on a wall, and checks that MindAR finds the poster and keeps
  tracking it. Result: found in 1.6 to 1.8 s at 470 px with a 7 degree tilt, at 600 px straight on, and at 340 px with a 12 degree tilt.
  MindAR's own example target scores 1.6 s on the same test. It's a desktop test with a
  synthetic camera, **not footage from a phone**.
- **Lesson from v1:** the first poster was a dark night sky full of small, identical star dots. It
  tracked only with Chrome's software renderer, never on the GPU, and failed on a real phone.
  Identical dots give the tracker nothing distinctive to match. The stained-glass design fixes
  that: every lead-line junction is a unique corner. Always test markers in GPU mode.
- **Phone:** to be checked on a real iPhone and Android before use at an event.

## Adding the other scenes

Each scene is one more compiled marker plus one more scene builder. MindAR can compile
several posters into one `.mind` file (`addAnchor(0..n)`), or each scene can have its own page and QR code.
