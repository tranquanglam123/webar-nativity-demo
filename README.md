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
| Phone UX | A tap-to-start screen, so the camera prompt never comes unexplained. A hint shows while the poster is out of view, and the rise-up intro replays only after the poster has been lost for 3 s, not on every tracking flicker. |

## Files

```
index.html, app.js, style.css   the experience
targets/star.mind               compiled image target
assets/marker-star.png          the poster (1000x1000, print at A4/A3)
vendor/                         MindAR + three.js (self-hosted)
tools/make_marker.py            generates the poster art (seeded, reproducible)
tools/compile_target.mjs        poster -> .mind using MindAR's compiler in headless Chrome
tools/test_fakecam.mjs          end-to-end test: fake camera video of the poster -> wait for tracking -> screenshot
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

- **Automated:** `tools/test_fakecam.mjs` feeds headless Chrome a fake camera video of the poster
  on a wall, tilted 7 degrees, and checks that MindAR finds and keeps tracking it. It's a desktop test with a synthetic camera, **not footage from a phone**.
- **Known quirk:** on the dev machine (RTX 5060, Chrome/ANGLE), detection only worked with the
  software renderer (SwiftShader); the GPU path never locked on and showed no errors. Phones use
  different GPU stacks, which is why the phone test below matters.
- **Phone:** to be checked on a real iPhone and Android before use at an event.

## Adding the other scenes

Each scene is one more compiled marker plus one more scene builder. MindAR can compile
several posters into one `.mind` file (`addAnchor(0..n)`), or each scene can have its own page and QR code.
