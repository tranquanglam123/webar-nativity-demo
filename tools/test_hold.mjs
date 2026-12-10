// Checks what happens when the poster leaves the view: the star should stay
// (held) for a moment, then fade, instead of vanishing the instant tracking drops.
// Feed: poster for a few seconds, then bare wall (see make_fakecam.py --gone).
// Prints a timeline, one char per 200 ms:  T = tracking, h = held (visible, not tracking), . = hidden
// usage: node tools/test_hold.mjs <camera.y4m> [seconds]
import puppeteer from "puppeteer-core";
import { resolve } from "node:path";
import { serve } from "./serve.mjs";

const [y4m, secs = "14"] = process.argv.slice(2);
const server = await serve(8095);
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: false,
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${resolve(y4m)}`],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  await page.goto("http://localhost:8095/?autostart");
  await page.waitForFunction(() => window.__ar, { timeout: 60000 });
  let line = "";
  for (let i = 0; i < Number(secs) * 5; i++) {
    const [tr, vis] = await page.evaluate(() => [window.__ar.isTracking(), window.__ar.isVisible()]);
    line += tr ? "T" : vis ? "h" : ".";
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log(line);
} finally {
  await browser.close();
  server.close();
}
