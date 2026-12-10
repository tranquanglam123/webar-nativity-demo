// Entry point. The visitor scans the QR code on the sign, the camera opens by itself,
// they point at the sign and the star rises out of it. Same flow on iPhone and Android,
// no app, no account, no extra step. (The client asked for image-marker tracking.)
// If the browser will not open the camera without a tap, a single "Tap to start" button shows.
// URL overrides: ?mode=world (experimental WebXR floor mode, Android Chrome only).
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------- errors go on screen, so a phone tester can screenshot them ----------
function showError(e) {
  console.error(e);
  const box = $("error");
  box.hidden = false;
  box.textContent = `Something went wrong: ${e && e.message ? e.message : e}`;
}
window.addEventListener("error", (e) => showError(e.error || e.message));
window.addEventListener("unhandledrejection", (e) => showError(e.reason));

// iOS asks for motion permission (used to hold the star in place when the sign leaves the view).
// It must be requested inside a tap, so the first touch anywhere asks for it. Optional.
function requestGyro() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") return DOE.requestPermission().catch(() => {});
  return Promise.resolve();
}
document.addEventListener("touchend", requestGyro, { once: true });
document.addEventListener("click", requestGyro, { once: true });

function showIntro(text, label, onClick) {
  $("route-text").innerHTML = text;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cta";
  b.textContent = label;
  b.addEventListener("click", () => onClick(b));
  $("primary").replaceChildren(b);
  $("intro").hidden = false;
}

let posterMod = null;
async function startPoster() {
  posterMod ||= await import("./poster.js");
  await posterMod.startPoster();
  $("intro").hidden = true;
}

async function goPosterFromTap(btn) {
  requestGyro();
  btn.disabled = true;
  btn.textContent = "Opening camera…";
  try {
    await startPoster();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Tap to start";
    explain(e);
  }
}

// MindAR rejects with no error object when the camera cannot be opened (blocked, busy, none).
function explain(e) {
  if (!e || e.name === "NotAllowedError" || e.name === "NotFoundError" || e.name === "NotReadableError") {
    $("route-text").innerHTML = "Couldn't open the camera. If your browser asked, <b>allow camera access</b>, then tap below.";
  } else {
    showError(e);
  }
}

async function route() {
  if (params.get("mode") === "world") {
    const { isWorldSupported, startWorld } = await import("./world.js");
    if (await isWorldSupported()) {
      return showIntro("Experimental: point at the floor, tap, and the star appears in the room.", "Start AR", (btn) => {
        btn.disabled = true;
        startWorld({ onEnd: () => { $("intro").hidden = false; btn.disabled = false; } })
          .then(() => { $("intro").hidden = true; })
          .catch((e) => { btn.disabled = false; showError(e); });
      });
    }
  }

  // Default: open the camera straight away. No button to press.
  try {
    await startPoster();
  } catch (e) {
    showIntro("Tap to open the camera, then point it at the <b>Follow the Star</b> sign.", "Tap to start", goPosterFromTap);
    if (e) explain(e);
  }
}

route().catch(showError);
