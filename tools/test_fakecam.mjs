// End-to-end check without a phone: feed Chrome a fake camera video of the
// poster, wait until MindAR reports the target as tracked, screenshot.
// usage: node tools/test_fakecam.mjs <camera.y4m> <out.png> [waitAfterFoundMs]
// BASE_URL=https://... tests the deployed site instead of a local server.
import puppeteer from "puppeteer-core";
import { resolve } from "node:path";
import { serve } from "./serve.mjs";

const [y4m, out = "test-shot.png", after = "2500"] = process.argv.slice(2);
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const BASE = process.env.BASE_URL || "http://localhost:8092/";
const server = process.env.BASE_URL ? null : await serve(8092);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  // Real GPU by default: phones detect on the GPU, and a marker that only tracks
  // under the software renderer (SWIFTSHADER=1) will fail on a phone.
  headless: process.env.SWIFTSHADER ? true : false,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${resolve(y4m)}`,
    ...(process.env.SWIFTSHADER ? ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] : []),
  ],
});
let code = 0;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(new URL("?autostart" + (process.env.TARGET ? "&target=" + process.env.TARGET : ""), BASE).href, { waitUntil: "load" });
  const t0 = Date.now();
  await page.waitForFunction(() => window.__ar && window.__ar.isTracking(), { timeout: 60000, polling: 200 });
  console.log(`target found after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await new Promise((r) => setTimeout(r, Number(after)));
  console.log("still tracking:", await page.evaluate(() => window.__ar.isTracking()));
  await page.screenshot({ path: out });
  console.log(`screenshot ${out}`);
  if (errors.length) console.log("page errors:\n  " + errors.join("\n  "));
} catch (e) {
  console.error("FAIL:", e.message);
  code = 1;
} finally {
  await browser.close();
  server?.close();
  process.exit(code);
}
