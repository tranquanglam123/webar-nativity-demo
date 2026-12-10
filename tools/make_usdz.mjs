// Build assets/star.usdz for iPhone AR Quick Look (Apple's built-in AR viewer).
// Same star geometry as the web scene, exported with three.js's USDZExporter in headless Chrome.
// Quick Look puts the bottom of the model on the floor, so the scene includes a glowing floor
// disc and a thin light beam: the star itself floats ~1.6 m up.
// usage: node tools/make_usdz.mjs [assets/star.usdz]
import puppeteer from "puppeteer-core";
import { writeFile } from "node:fs/promises";
import { serve } from "./serve.mjs";

const out = process.argv[2] || "assets/star.usdz";
const server = await serve(8096);
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log("[page]", m.text()));
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  await page.goto("http://localhost:8096/tools/blank.html");
  const b64 = await page.evaluate(async () => {
    const THREE = await import("three");
    const { USDZExporter } = await import("three/addons/exporters/USDZExporter.js");
    const { makeStarGeometry } = await import("/star-scene.js");

    const SCALE = 2.0; // same as world mode: star ~0.7 m across
    const root = new THREE.Group();

    const star = new THREE.Mesh(makeStarGeometry(), new THREE.MeshStandardMaterial({
      color: 0xffe2a0, emissive: 0xffb43a, emissiveIntensity: 1.0, metalness: 0.55, roughness: 0.28,
    }));
    star.scale.setScalar(SCALE);
    star.position.y = 1.6;
    root.add(star);

    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1.45, 16), new THREE.MeshStandardMaterial({
      color: 0xffe6a8, emissive: 0xffc860, emissiveIntensity: 1.0, transparent: true, opacity: 0.45,
    }));
    beam.position.y = 1.45 / 2;
    root.add(beam);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.01, 48), new THREE.MeshStandardMaterial({
      color: 0xffe08a, emissive: 0xffb43a, emissiveIntensity: 0.8, transparent: true, opacity: 0.55,
    }));
    disc.position.y = 0.005;
    root.add(disc);

    const scene = new THREE.Scene();
    scene.add(root);
    scene.updateMatrixWorld(true);
    const ab = await new USDZExporter().parse(scene, { quickLookCompatible: true });
    const bytes = new Uint8Array(ab);
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  });
  const buf = Buffer.from(b64, "base64");
  await writeFile(out, buf);
  console.log(`wrote ${out} (${buf.length} bytes)`);
} finally {
  await browser.close();
  server.close();
}
