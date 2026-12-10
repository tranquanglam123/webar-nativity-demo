// Which experience does each phone get? Checks the routing in app.js with spoofed user agents.
// usage: node tools/test_routes.mjs
import puppeteer from "puppeteer-core";
import { serve } from "./serve.mjs";

const cases = [
  { name: "Android Chrome, ARCore (A33)", ua: "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", xr: true, want: "Start AR" },
  { name: "Android Chrome, no ARCore", ua: "Mozilla/5.0 (Linux; Android 12; SM-A035F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", xr: false, want: "Tap to start" },
  { name: "Samsung Internet (no WebXR AR)", ua: "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", xr: false, want: "Open in Chrome for full AR" },
  { name: "iPhone Safari (Quick Look)", ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", xr: false, quickLook: true, want: "View the star in your room" },
  { name: "Desktop Chrome", ua: null, xr: false, want: "Tap to start" },
  { name: "?mode=poster on A33", ua: "Mozilla/5.0 (Linux; Android 14; SM-A336E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", xr: true, query: "?mode=poster", want: "Tap to start" },
];

const server = await serve(8098);
const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let failed = 0;
try {
  for (const c of cases) {
    const page = await browser.newPage();
    if (c.ua) await page.setUserAgent(c.ua);
    await page.evaluateOnNewDocument((xr, ql) => {
      Object.defineProperty(navigator, "xr", { configurable: true, value: { isSessionSupported: async (m) => xr && m === "immersive-ar" } });
      if (ql) { const orig = DOMTokenList.prototype.supports; DOMTokenList.prototype.supports = function (t) { return t === "ar" ? true : orig.call(this, t); }; }
    }, c.xr, !!c.quickLook);
    await page.goto(`http://localhost:8098/${c.query || ""}`);
    await page.waitForFunction(() => document.querySelector("#primary .cta"), { timeout: 10000 });
    const got = (await page.$eval("#primary .cta", (b) => b.textContent)).trim();
    const extra = await page.$eval("#primary .cta", (b) => b.getAttribute("href") || b.getAttribute("rel") || "");
    const ok = got === c.want;
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}: "${got}" ${extra}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
}
