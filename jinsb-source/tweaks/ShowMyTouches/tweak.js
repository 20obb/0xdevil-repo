// ShowMyTouches for jinsb - a circle under every finger.
// A rewrite in JavaScript of dvntm's tweak (https://github.com/dayanch96/ShowMyTouches); no code of it is used.
//
// SpringBoard gets every touch of the device, also those on apps, through the window of the system gestures. Like the
// original, this looks at them in -[UIApplication sendEvent:], after the original method has run. The circles are in a
// window of our own that takes no touches. docs/ARCHITECTURE.md says why it is built this way.

const BEGAN = 0, MOVED = 1, ENDED = 3, CANCELLED = 4;     // UITouchPhase
const LEVEL = 100000000;                                  // above everything, as NetHUD's window
const RELEASE_SCALE = 1.5;                                // the circle grows while it fades, as in the original
const SAME_FINGER = 1;                                    // pt: one finger can be a touch in two windows
const REST = 5;                                           // seconds without a touch until the window is hidden
const MOST_ERRORS = 5;

const PALETTE = {
  White: [1, 1, 1], Black: [0, 0, 0], Gray: [0.5, 0.5, 0.5], Red: [1, 0.23, 0.19], Orange: [1, 0.58, 0], Yellow: [1, 0.8, 0],
  Green: [0.2, 0.78, 0.35], Teal: [0.19, 0.69, 0.78], Blue: [0, 0.48, 1], Purple: [0.69, 0.32, 0.87], Pink: [1, 0.18, 0.33],
};

// ---- settings ----
let look = null, switchedOn = true, enabled = true, errors = 0;

function number(key, low, high, other) {
  const raw = pref(key), n = typeof raw === "string" && !raw.trim() ? NaN : Number(raw);
  return raw === null || raw === undefined || !Number.isFinite(n) ? other : Math.min(high, Math.max(low, n));
}
function flag(key, other) { const raw = pref(key); return raw === null || raw === undefined ? other : !!raw; }
function paint(name, other) {
  const [r, g, b] = Object.prototype.hasOwnProperty.call(PALETTE, name) ? PALETTE[name] : PALETTE[other];
  return cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, 1);
}
function readSettings() {
  const size = number("touchSize", 20, 100, 40), fill = pref("touchColor");
  enabled = flag("enabled", true);
  look = {
    size, opacity: number("touchOpacity", 10, 100, 100) / 100,
    fill: Object.prototype.hasOwnProperty.call(PALETTE, fill) ? paint(fill) : cls("UIColor").secondaryLabelColor(),       // "System": what the original uses
    // (a colour owns its CGColor, so the border's colour is held here. It is never one of the system's dynamic colours)
    border: paint(pref("borderColor"), "Gray"), borderWidth: Math.min(number("borderWidth", 0, 10, 3), size / 2),
    fade: flag("fadeAnimation", true) ? number("fadeDuration", 0.1, 3, 0.3) : 0,
  };
}

// ---- the window ----
let overlay = null, space = null, resting = false;

function sceneOn(screen) {                                // SpringBoard has more scenes than that of its interface
  let best = null, most = -1;
  for (const s of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) {
    if (!s.isKindOfClass_(cls("UIWindowScene")) || !s.screen().isEqual_(screen)) continue;
    const n = (s.activationState() === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0);
    if (n > most) { most = n; best = s; }
  }
  return best;
}
// The render server must not find our layers under a finger: the touch would go to SpringBoard instead of the app.
function passThrough(layer) { if (layer.respondsToSelector_("setAllowsHitTesting:")) layer.setAllowsHitTesting_(false); }

function ready(touched) {                                 // the window is there, and on the display of the touched one
  if (overlay && active.size) return true;
  const screen = touched.screen();
  if (overlay) {
    const s = overlay.windowScene();
    if (!s || s.activationState() === -1 || !s.screen().isEqual_(screen)) dropOverlay();
  }
  if (!overlay) {
    const scene = sceneOn(screen); if (!scene) return false;
    space = screen.fixedCoordinateSpace();
    overlay = cls("UIWindow").alloc().initWithWindowScene_(scene);
    overlay.setFrame_(space.bounds()); overlay.setWindowLevel_(LEVEL);
    overlay.setBackgroundColor_(cls("UIColor").clearColor()); overlay.setUserInteractionEnabled_(false);
    passThrough(overlay.layer()); whenGone(overlay, "setHidden:", 1);
  }
  if (overlay.isHidden()) overlay.setHidden_(false);       // (a new window is; it can also be after the phone was locked)
  return true;
}
function dropOverlay() {
  const w = overlay, views = [...fading]; overlay = null; space = null; fading.clear(); if (!w) return;
  w.setHidden_(true); for (const view of views) view.removeFromSuperview();
}
function restSoon() {                                     // an empty window is not left on the screen; one timer at most
  if (resting || active.size || fading.size) return;
  resting = true;
  after(REST, () => {
    resting = false; if (!overlay || active.size || fading.size) return;
    const quiet = (Date.now() - lastTouch) / 1000; if (quiet < REST - 0.5) { restSoon(); return; }
    overlay.setHidden_(true);
  });
}

// ---- the circles ----
const active = new Map(), fading = new Set();             // touch -> { window, circle }; views on their way out
let lastTouch = 0;

function animate(seconds, change) {                       // (a script cannot give UIKit a block)
  const V = cls("UIView"); V.beginAnimations_context_(null, null);
  try { V.setAnimationDuration_(seconds); change(); } finally { V.commitAnimations(); }
}
function makeCircle(x, y) {
  const view = cls("UIView").alloc().initWithFrame_([0, 0, look.size, look.size]), layer = view.layer();
  view.setUserInteractionEnabled_(false); passThrough(layer);
  view.setBackgroundColor_(look.fill); layer.setCornerRadius_(look.size / 2);
  if (look.borderWidth > 0) { layer.setBorderWidth_(look.borderWidth); layer.setBorderColor_(look.border.CGColor()); }
  view.setCenter_([x, y]); view.setAlpha_(look.fade ? 0 : look.opacity); overlay.addSubview_(view);
  if (look.fade) { const { opacity, fade } = look; animate(Math.min(0.12, fade / 2), () => view.setAlpha_(opacity)); }
  return { view, x, y, touches: 0 };
}
function removeCircle({ view }) {
  if (!look.fade) { view.removeFromSuperview(); return; }
  fading.add(view);
  after(look.fade + 0.05, () => { if (fading.delete(view)) view.removeFromSuperview(); restSoon(); });
  animate(look.fade, () => { view.setAlpha_(0); view.setTransform_([RELEASE_SCALE, 0, 0, RELEASE_SCALE, 0, 0]); });
}

// ---- the touches ----
// In SpringBoard the same touch is the same JavaScript object each time; where jinsb runs the script it is not.
function known(touch) {
  if (active.has(touch)) return touch;
  for (const t of active.keys()) if (t.isEqual_(touch)) return t;
  return null;
}
const where = (touch, window) => window.convertPoint_toCoordinateSpace_(touch.locationInView_(window), space);

function ended(touch) {
  const entry = active.get(touch); active.delete(touch);
  if (--entry.circle.touches === 0) removeCircle(entry.circle);
}
function began(touch) {
  const old = known(touch); if (old) ended(old);          // UIKit uses a touch again
  for (const t of [...active.keys()]) if (t.phase() >= ENDED) ended(t);        // one whose end never came here
  const window = touch.window(); if (!window || !ready(window)) return;
  const [x, y] = where(touch, window); let circle = null;
  for (const e of active.values()) if (Math.abs(e.circle.x - x) < SAME_FINGER && Math.abs(e.circle.y - y) < SAME_FINGER) { circle = e.circle; break; }
  if (!circle) circle = makeCircle(x, y);
  circle.touches++; active.set(touch, { window, circle }); errors = 0;
}
function moved(touch) {
  const key = known(touch); if (!key) return;
  const { window, circle } = active.get(key), [x, y] = where(touch, window);
  if (Math.abs(circle.x - x) < 0.1 && Math.abs(circle.y - y) < 0.1) return;     // (its touch in the other window was first)
  circle.x = x; circle.y = y; circle.view.setCenter_([x, y]);
}
function follow(event) {
  if (!event || event.type() !== 0) return;               // UIEventTypeTouches
  const all = event.allTouches(); if (!all) return;
  lastTouch = Date.now();
  for (const touch of all.allObjects()) {
    const phase = touch.phase();
    if (phase === MOVED) moved(touch);
    else if (phase === BEGAN) began(touch);
    else if (phase === ENDED || phase === CANCELLED) { const key = known(touch); if (key) ended(key); }
  }
  restSoon();
}

// ---- on and off ----
function clear() {                                        // nothing of ours stays on the screen
  const circles = new Set([...active.values()].map(e => e.circle)); active.clear();
  for (const c of circles) try { c.view.removeFromSuperview(); } catch (e) { log("clear: " + e); }
  try { dropOverlay(); } catch (e) { log("clear: " + e); }
}
function apply() { errors = 0; readSettings(); if (!switchedOn || !enabled) clear(); }

readSettings();
if (!hook("UIApplication", "sendEvent:", (self, orig, event) => {
  orig();                                                 // first, and always: SpringBoard's touches do not depend on us
  if (!switchedOn || !enabled || errors >= MOST_ERRORS) return;
  try { follow(event); } catch (e) {
    clear(); log("touch: " + e);                          // (a circle that was half made goes with the window)
    if (++errors === MOST_ERRORS) log("too many errors in a row: off until a setting or the switch is changed");
  }
})) throw new Error("-[UIApplication sendEvent:] cannot be hooked here");
onPrefs(apply);
onSwitch(on => { switchedOn = on; apply(); });
log("ready");
