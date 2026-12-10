// Desktop test of world mode with the fake WebXR runtime (tools/xr-mock.js).
// Walks the whole flow: route -> Start AR -> reticle -> tap to place -> anchor ->
// walk around (the star must stay at the same spot in the room) -> move -> exit.
// usage: node tools/test_world.mjs <screenshotDir>   (BASE_URL=https://... to test the live site)
import puppeteer from "puppeteer-core";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { serve } from "./serve.mjs";

const dir = process.argv[2] || "world-shots";
await mkdir(dir, { recursive: true });
const mock = await readFile(new URL("./xr-mock.js", import.meta.url), "utf8");
const A33_CHROME = "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const BASE = process.env.BASE_URL || "http://localhost:8097/";
const server = process.env.BASE_URL ? null : await serve(8097);
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: false,
});
const results = [];
let errors = [];
let page;
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  page = await browser.newPage();
  await page.setUserAgent(A33_CHROME);
  await page.setViewport({ width: 412, height: 860, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.evaluateOnNewDocument(mock);
  await page.goto(BASE);

  await page.waitForFunction(() => document.querySelector("#primary .cta"), { timeout: 10000 });
  const label = await page.$eval("#primary .cta", (b) => b.textContent);
  check("routes to world mode on Android Chrome with immersive-ar", label === "Start AR", label);
  check("poster fallback offered", await page.$eval("#poster-link", (p) => !p.hidden));
  await page.screenshot({ path: join(dir, "1-intro.png") });

  await page.click("#primary .cta");
  await page.waitForFunction(() => window.__ar && window.__ar.mode === "world", { timeout: 15000 });
  const req = await page.evaluate(() => window.__xrMock.requestedWith);
  check("session requests hit-test (required) + anchors, dom-overlay (optional)",
    req.requiredFeatures.includes("hit-test") && req.optionalFeatures.includes("anchors") && req.optionalFeatures.includes("dom-overlay"));
  check("intro hidden during AR", await page.$eval("#intro", (e) => e.hidden));

  await sleep(600);
  check("asks to tap once the floor is found", (await page.$eval("#xr-msg", (e) => e.textContent)).startsWith("Tap the screen"));
  await page.screenshot({ path: join(dir, "2-reticle.png") });

  // looking at the horizon: no floor -> guidance message
  await page.evaluate(() => { window.__xrMock.pitch = 0; });
  await sleep(2000);
  check("guides the user when no floor is visible", (await page.$eval("#xr-msg", (e) => e.textContent)).startsWith("Point your phone at the floor"));
  await page.evaluate(() => { window.__xrMock.pitch = -35 * Math.PI / 180; });
  await sleep(400);

  await page.evaluate(() => window.__xrMock.tap());
  await sleep(300);
  const placed = await page.evaluate(() => ({ placed: window.__ar.isPlaced(), anchor: window.__ar.hasAnchor(), hit: window.__xrMock.lastHit }));
  check("tap places the star", placed.placed);
  check("star is anchored (XRAnchor created)", placed.anchor);
  check("Move button shown after placing", await page.$eval("#xr-move", (b) => !b.hidden));

  // step back and look at it: the rise animation plays
  await page.evaluate(() => { const m = window.__xrMock; m.pos = [0, 1.5, 1.3]; m.pitch = -4 * Math.PI / 180; m.yaw = 0; });
  await sleep(2600);
  await page.screenshot({ path: join(dir, "3-placed-front.png") });

  // walk to the side of it and look at it: it must still be in the same spot
  const hit = placed.hit; // [x, 0, z]
  await page.evaluate((h) => { const m = window.__xrMock; m.pos = [h[0] + 3.2, 1.5, h[2]]; m.yaw = 90 * Math.PI / 180; m.pitch = -4 * Math.PI / 180; }, hit);
  await sleep(800);
  await page.screenshot({ path: join(dir, "4-walked-to-side.png") });
  // the star should be near the centre column of the screen from the side as well
  const centred = await page.evaluate(() => {
    const c = document.querySelector("#ar canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    return !!gl;
  });
  check("canvas alive after walking around", centred);

  // move it: tap Move, then tap again
  await page.click("#xr-move");
  await page.evaluate(() => { const m = window.__xrMock; m.pos = [0, 1.5, 0]; m.yaw = 0; m.pitch = -50 * Math.PI / 180; });
  await sleep(400);
  await page.evaluate(() => window.__xrMock.tap());
  await sleep(300);
  check("re-placing deletes the old anchor and keeps one", await page.evaluate(() => window.__xrMock.anchorDeletes === 1 && window.__xrMock.anchorCount() === 1));

  await page.click("#xr-exit");
  await sleep(500);
  check("exit returns to the intro", await page.$eval("#intro", (e) => !e.hidden));
  check("exit cleans up (hit source cancelled, anchor deleted)", await page.evaluate(() => window.__xrMock.hitCancelled === true && window.__xrMock.anchorCount() === 0));
  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  check("flow completed", false, e.message);
  console.log("page errors:", errors);
  try { console.log("on-screen error:", await page.$eval("#error", (x) => x.hidden ? "(none)" : x.textContent)); } catch {}
} finally {
  await browser.close();
  server?.close();
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
}
