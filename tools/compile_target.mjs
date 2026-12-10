// Compile an image into a MindAR .mind target, using MindAR's own browser
// compiler inside headless Chrome (the Node compiler needs node-canvas,
// which has no build for current Node).
// usage: node tools/compile_target.mjs assets/marker-star.png targets/star.mind
import puppeteer from "puppeteer-core";
import { writeFile } from "node:fs/promises";
import { serve } from "./serve.mjs";

const [img = "assets/marker-star.png", out = "targets/star.mind"] = process.argv.slice(2);
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const server = await serve(8091);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  // Real GPU, like a phone. (Set SWIFTSHADER=1 for the software renderer.)
  headless: process.env.SWIFTSHADER ? true : false,
  args: process.env.SWIFTSHADER ? ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] : [],
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log("[page]", m.text()));
  await page.goto("http://localhost:8091/tools/blank.html");
  const b64 = await page.evaluate(async (src) => {
    const { Compiler } = await import("/vendor/mindar/mindar-image.prod.js");
    const im = new Image();
    im.src = src;
    await im.decode();
    const c = new Compiler();
    let last = -10;
    await c.compileImageTargets([im], (p) => {
      if (p - last >= 10) { console.log(`compile ${p.toFixed(0)}%`); last = p; }
    });
    const buf = await c.exportData();
    let s = "";
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return btoa(s);
  }, "/" + img);
  const bytes = Buffer.from(b64, "base64");
  await writeFile(out, bytes);
  console.log(`wrote ${out} (${bytes.length} bytes)`);
} finally {
  await browser.close();
  server.close();
}
