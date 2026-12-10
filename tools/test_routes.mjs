// The visitor flow: scan the QR, the camera opens by itself, no button to press.
// 1. iPhone / Android / desktop user agents with a (fake) camera: the page must go straight into
//    poster tracking with no click, and show the "point at the sign" hint.
// 2. Camera blocked: the page must show one "Tap to start" button and an explanation, no red error.
// usage: node tools/test_routes.mjs   (BASE_URL=https://... to test the live site)
import puppeteer from "puppeteer-core";
import { serve } from "./serve.mjs";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const UAS = {
  "Samsung A33, Chrome": "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  "Samsung A33, Samsung Internet": "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  "iPhone Safari": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  "Desktop Chrome": null,
};

const BASE = process.env.BASE_URL || "http://localhost:8098/";
const server = process.env.BASE_URL ? null : await serve(8098);
let failed = 0;
const check = (name, ok, extra = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`); };

async function run(args, fn) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: false, args });
  try { await fn(browser); } finally { await browser.close(); }
}

try {
  // 1. camera available: no tap
  await run(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], async (browser) => {
    for (const [name, ua] of Object.entries(UAS)) {
      const page = await browser.newPage();
      if (ua) await page.setUserAgent(ua);
      await page.setViewport({ width: 412, height: 860, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 }); // A33-like screen
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const t0 = Date.now();
      await page.goto(BASE);
      let started = true;
      try {
        await page.waitForFunction(() => window.__ar && window.__ar.mode === "poster" && document.getElementById("intro").hidden, { timeout: 30000 });
      } catch { started = false; }
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      check(`${name}: camera opens with no tap`, started, `${secs}s`);
      if (started) {
        check(`${name}: hint shows the sign to point at`, await page.$eval("#hint", (h) => !h.hidden && !!h.querySelector("img").naturalWidth));
        const pr = await page.evaluate(() => window.__ar.mindar.renderer.getPixelRatio());
        check(`${name}: 3D layer pixel ratio capped`, pr <= 1.5, `pixelRatio ${pr}`);
      }
      check(`${name}: no errors`, errors.length === 0 && (await page.$eval("#error", (e) => e.hidden)), errors.join(" | "));
      await page.close();
    }
  });

  // 2. camera blocked: one retry button, friendly text, no red error box
  await run(["--deny-permission-prompts"], async (browser) => {
    const page = await browser.newPage();
    await page.setUserAgent(UAS["iPhone Safari"]);
    await page.goto(BASE);
    let shown = true;
    try { await page.waitForFunction(() => document.querySelector("#primary .cta"), { timeout: 15000 }); } catch { shown = false; }
    check("camera blocked: shows a button", shown);
    if (shown) {
      const label = await page.$eval("#primary .cta", (b) => b.textContent.trim());
      check("camera blocked: button says Tap to start", label === "Tap to start", label);
      check("camera blocked: no red error box", await page.$eval("#error", (e) => e.hidden));
      await page.click("#primary .cta");
      await new Promise((r) => setTimeout(r, 2500));
      const text = await page.$eval("#route-text", (e) => e.textContent);
      check("camera blocked, tapped: explains how to allow the camera", /allow camera access/i.test(text), text);
      check("camera blocked, tapped: button usable again", await page.$eval("#primary .cta", (b) => !b.disabled));
    }
  });
} finally {
  server?.close();
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
}
