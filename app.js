// Entry point: pick the best AR the visitor's phone can do, with no app and no account.
//   Android Chrome + ARCore -> world mode (WebXR hit-test + anchors), the star stays put in the room
//   iPhone                  -> AR Quick Look (Apple's built-in viewer) with a USDZ star, world-anchored
//   anything else           -> poster mode (MindAR image tracking)
// Poster mode is always offered as a fallback. URL overrides: ?mode=poster, ?autostart (tests).
import { isWorldSupported, startWorld } from "./world.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const ua = navigator.userAgent;
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isAndroidChrome = isAndroid && /Chrome\/\d+/.test(ua) && !/SamsungBrowser|EdgA|OPR|Firefox|; wv\)/.test(ua);
const canQuickLook = (() => {
  const a = document.createElement("a");
  return !!(a.relList && a.relList.supports && a.relList.supports("ar"));
})();

// ---------- errors go on screen, so a phone tester can screenshot them ----------
function showError(e) {
  console.error(e);
  const box = $("error");
  box.hidden = false;
  box.textContent = `Something went wrong: ${e && e.message ? e.message : e}`;
}
window.addEventListener("error", (e) => showError(e.error || e.message));
window.addEventListener("unhandledrejection", (e) => showError(e.reason));

function busy(btn, text) {
  btn.disabled = true;
  btn.dataset.label = btn.textContent;
  btn.textContent = text;
}
function unbusy(btn) {
  btn.disabled = false;
  if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

// iOS asks for motion permission; it must be requested inside the tap, before any await.
function requestGyro() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") return DOE.requestPermission().catch(() => {});
  return Promise.resolve();
}

async function goPoster(btn) {
  const perm = requestGyro();
  busy(btn, "Starting camera…");
  try {
    const mod = await import("./poster.js");
    await perm;
    await mod.startPoster();
    $("intro").hidden = true;
  } catch (e) {
    unbusy(btn);
    showError(e);
  }
}

function goWorld(btn) {
  busy(btn, "Starting AR…");
  // startWorld calls requestSession synchronously, inside this tap.
  startWorld({
    onEnd: () => { $("intro").hidden = false; unbusy(btn); },
  }).then(() => { $("intro").hidden = true; }).catch((e) => {
    unbusy(btn);
    showError(e);
  });
}

function setIntro(text, primary, showPosterLink) {
  $("route-text").innerHTML = text;
  const slot = $("primary");
  slot.replaceChildren(primary);
  $("poster-link").hidden = !showPosterLink;
}

function button(label, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cta";
  b.textContent = label;
  b.addEventListener("click", () => onClick(b));
  return b;
}

async function route() {
  $("poster-link").querySelector("button").addEventListener("click", (e) => goPoster(e.currentTarget));

  if (params.has("autostart")) return goPoster($("poster-link").querySelector("button"));

  const forcePoster = params.get("mode") === "poster";
  const world = !forcePoster && (await isWorldSupported());

  if (world) {
    setIntro("Point your phone at the floor, tap, and the star appears <b>in the room</b>. Walk around it.",
      button("Start AR", goWorld), true);
  } else if (!forcePoster && isIOS && canQuickLook) {
    // AR Quick Look needs <a rel="ar"> with an <img> as its first child.
    const a = document.createElement("a");
    a.rel = "ar";
    a.href = "./assets/star.usdz";
    a.className = "cta";
    const img = document.createElement("img");
    img.src = "./assets/ar-badge.png";
    img.alt = "";
    a.append(img, document.createTextNode(" View the star in your room"));
    setIntro("Tap below, then point your iPhone at the floor. The star appears <b>in the room</b>.", a, true);
  } else if (!forcePoster && isAndroid && !isAndroidChrome) {
    const a = document.createElement("a");
    a.className = "cta";
    a.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
    a.textContent = "Open in Chrome for full AR";
    setIntro("For the star to appear <b>in the room</b>, this needs Google Chrome.", a, true);
  } else {
    setIntro("Point your camera at the <b>Follow the Star</b> poster and watch the star rise out of it.",
      button("Tap to start", goPoster), false);
  }
}

route().catch(showError);
