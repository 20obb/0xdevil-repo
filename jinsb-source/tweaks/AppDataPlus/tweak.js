// App Data Plus for JinSB, iOS 27, by 0xdevil. An app's files, from its icon's menu on the Home Screen.
// The idea is from AppData by Fouad Raheb; the two methods of the icon's menu are the ones the AppData for JinSB by johndie uses.
// Everything on the screen is UIKit's own: alerts, a sheet with a navigation bar, buttons, a text view.
const NAME = "App Data Plus", TYPE = "com.0xdevil.appdataplus", LEVEL = 1101, MOST = 200000, ROWS = 150, TABS = 5;
const app = cls("UIApplication").sharedApplication(), files = cls("NSFileManager").defaultManager(), color = name => cls("UIColor").call(name);
let isOn = true;

// ================================================= text and property lists =================================================
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toBase64(b) { let s = ""; for (let i = 0; i < b.length; i += 3) { const n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += B64[n >> 18] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "="); } return s; }
function fromBase64(s) { const out = []; let n = 0, bits = 0; for (const c of s) { const v = B64.indexOf(c); if (v < 0) continue; n = (n << 6 | v) & 0xffffff; if ((bits += 6) >= 8) out.push(n >> (bits -= 8) & 255); } return Uint8Array.from(out); }
const utf8 = s => Uint8Array.from(unescape(encodeURIComponent(s)), c => c.charCodeAt(0));

// A binary property list as XML, which iOS reads just as well. Not through JinSB's copies of the objects: those lose what
// is a whole number and what is not. (XML has no fractions of a second in a date.)
function plistToXML(b) {
  const int = (at, n) => { if (at < 0 || at + n > b.length) throw new Error("damaged property list"); let v = 0n; for (let i = 0; i < n; i++) v = v << 8n | BigInt(b[at + i]); return v; };
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), end = b.length - 32, width = b[end + 6], ref = b[end + 7], table = Number(int(end + 24, 8)); let made = 0;
  const safe = s => { if (/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(s)) throw new Error("has characters XML cannot hold"); return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;"); };
  const real = v => Number.isNaN(v) ? "nan" : v === Infinity ? "+infinity" : v === -Infinity ? "-infinity" : String(v);
  function one(index, depth) {
    if (depth > 60 || ++made > 40000) throw new Error("too large to edit here");
    let at = Number(int(table + index * width, width)); const kind = b[at] >> 4, pad = "\t".repeat(depth); let n = b[at++] & 15;
    if (kind === 0 && (n === 8 || n === 9)) return pad + (n === 9 ? "<true/>" : "<false/>");
    if (kind === 1) return `${pad}<integer>${BigInt.asIntN(n >= 3 ? 8 << n : 64, int(at, 1 << n))}</integer>`;
    if (kind === 2 && (n === 2 || n === 3)) return `${pad}<real>${real(n === 2 ? view.getFloat32(at) : view.getFloat64(at))}</real>`;
    if (kind === 3) return `${pad}<date>${new Date((view.getFloat64(at) + 978307200) * 1000).toISOString().replace(/\.\d+/, "")}</date>`;
    if (kind === 8) return `${pad}<dict>\n${pad}\t<key>CF$UID</key>\n${pad}\t<integer>${int(at, n + 1)}</integer>\n${pad}</dict>`;
    if (n === 15) { const size = 1 << (b[at] & 15); n = Number(int(at + 1, size)); at += 1 + size; }
    const long = { 4: n, 5: n, 6: n * 2, 10: n * ref, 13: n * ref * 2 }[kind]; if (long === undefined || at + long > b.length) throw new Error("not a kind XML can hold");
    if (kind === 4) return `${pad}<data>${toBase64(b.subarray(at, at + n))}</data>`;
    if (kind === 5 || kind === 6) { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(kind === 5 ? b[at + i] : view.getUint16(at + 2 * i)); return `${pad}<string>${safe(s)}</string>`; }
    const item = (i, d) => one(Number(int(at + i * ref, ref)), d), tag = kind === 10 ? "array" : "dict"; if (!n) return `${pad}<${tag}/>`; const lines = [];
    for (let i = 0; i < n; i++) if (kind === 10) lines.push(item(i, depth + 1)); else { const key = item(i, depth + 1); if (!key.includes("<string>")) throw new Error("damaged property list"); lines.push(key.replace("<string>", "<key>").replace("</string>", "</key>"), item(n + i, depth + 1)); }
    return `${pad}<${tag}>\n${lines.join("\n")}\n${pad}</${tag}>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${one(Number(int(end + 16, 8)), 0)}\n</plist>\n`;
}

// ================================================= files =================================================
const join = (folder, name) => folder.replace(/\/$/, "") + "/" + name, lastOf = path => path.split("/").pop() || "/", above = path => path.slice(0, path.lastIndexOf("/")) || "/";
const about = path => files.call("attributesOfItemAtPath:error:", path, null);          // of a link: the link itself
const names = path => files.call("contentsOfDirectoryAtPath:error:", path, null);       // null: no folder, or not allowed
const isFolder = a => !!a && a.NSFileType === "NSFileTypeDirectory", stamp = a => { const d = a && a.NSFileModificationDate; return !d ? 0 : d instanceof Date ? d.getTime() : Number(d.timeIntervalSince1970()) * 1000; };
const read = fn => { try { return fn(); } catch (e) { return null; } };            // what this iOS may not have
const pathOf = url => url ? String(url.path()) : "", real = path => pathOf(cls("NSURL").fileURLWithPath_(path).URLByResolvingSymlinksInPath());
const size = n => String(cls("NSByteCountFormatter").call("stringFromByteCount:countStyle:", Number(n) || 0, 0));
const dataOf = bytes => cls("NSData").alloc().call("initWithBase64EncodedString:options:", toBase64(bytes), 0);
function allowed(done, what) { if (!done) throw new Error("iOS did not allow it: " + what); }
function free(folder, name) {                     // a name that is not taken: "a.txt", "a 2.txt", "a 3.txt"
  const dot = name.lastIndexOf("."), [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""]; let path = join(folder, name); for (let i = 2; about(path); i++) path = join(folder, `${stem} ${i}${end}`); return path;
}
// One item at a time, so that a large folder does not hold SpringBoard up
function* remove(path) { if (isFolder(about(path))) for (const name of names(path) || []) yield* remove(join(path, name)); allowed(files.call("removeItemAtPath:error:", path, null), path); yield; }
function* copy(from, to) {
  if (!isFolder(about(from))) allowed(files.call("copyItemAtPath:toPath:error:", from, to, null), from);
  else { const inside = names(from); allowed(inside, from); allowed(files.call("createDirectoryAtPath:withIntermediateDirectories:attributes:error:", to, false, null, null), to); for (const name of inside) yield* copy(join(from, name), join(to, name)); } yield;
}
let busy = false;
function work(steps, done) {
  if (busy) { tell("Wait", "The last one is not finished yet."); return; } busy = true;
  const finish = e => { busy = false; safely(done); if (e) tell("Not finished", String(e.message || e) + "\nWhat was done before that stays done."); };
  const go = () => { try { for (const until = Date.now() + 25; Date.now() < until;) if (steps.next().done) return finish(); } catch (e) { return finish(e); } after(0.02, go); }; go();
}

// ================================================= what is on the screen =================================================
let window = null, host = null, before = null, watch = null, deck = null, tabs = [], current = 0, shown = null, clip = null, count = 0; const taps = new Map();
function locked() {                                // when nothing can say it, it counts as locked
  try { const C = cls("SBLockScreenManager"), m = C && C.sharedInstance(); if (m && m.respondsToSelector_("isUILocked")) return !!m.isUILocked(); } catch (e) { }
  try { return !app.isProtectedDataAvailable(); } catch (e) { return true; }
}
function scene() {
  let best = null, most = -1; for (const s of app.connectedScenes().allObjects()) { if (!s.isKindOfClass_(cls("UIWindowScene"))) continue; const n = (s.activationState() === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0); if (n > most) { most = n; best = s; } } return best;
}
const tab = () => tabs[Number(deck.selectedIndex())], editing = () => tabs.some(t => t.pages.some(p => p.editing));
function away() {                                  // out of sight; the tabs stay, with what is typed in them
  if (watch) { watch(); watch = null; } if (!window || window.isHidden()) return; if (deck && deck.presentedViewController()) { deck.call("dismissViewControllerAnimated:completion:", false, null); shown = null; } window.setHidden_(true); if (before) before.makeKeyWindow(); before = null;
}
function hide() {                                  // and nothing stays
  away(); if (host) host.call("dismissViewControllerAnimated:completion:", false, null); window = host = deck = shown = null; tabs = []; current = 0; taps.clear();
}
// A script cannot be a delegate, so it looks whether the sheet was swiped away, or another tab was chosen
function look() {
  if (!isOn || !host.presentedViewController() || locked() && !deck) { hide(); return; } if (locked()) { away(); return; } if (!deck) return;
  const now = Number(deck.selectedIndex()); if (now !== current) { current = now; again(); } for (const t of tabs) { const title = String(t.nav.topViewController().title() || ""); if (title !== t.title) { t.title = title; t.item.setTitle_(title); } }
}
function show() {
  if (!window) {
    const s = scene(); if (!s) throw new Error("no scene for the window"); window = cls("UIWindow").alloc().initWithWindowScene_(s); host = cls("UIViewController").alloc().init(); host.view().setBackgroundColor_(color("clearColor"));
    window.setWindowLevel_(LEVEL); window.setBackgroundColor_(color("clearColor")); window.setRootViewController_(host); whenGone(window, "setHidden:", 1);
  }
  if (window.isHidden()) { before = app.keyWindow(); window.makeKeyAndVisible(); } if (!watch) watch = every(0.4, () => { try { look(); } catch (e) { log("look: " + e); hide(); } });
}
function present(what) { show(); (deck || host).call("presentViewController:animated:completion:", what, true, null); }
function safely(fn) { try { fn(); } catch (e) { log(String(e)); try { tell("Not possible", String(e.message || e)); } catch (again) { log(String(again)); } } }

// A script has no block for a button of an alert. iOS's own method tells which one it was
function ask(title, message, buttons, field) {     // buttons: [title, fn, style]; style 1 = cancel, 2 = red
  if (locked()) { log("not while the device is locked"); return; }
  const alert = cls("UIAlertController").call("alertControllerWithTitle:message:preferredStyle:", title, message, 1);
  if (field !== undefined) { alert.addTextFieldWithConfigurationHandler_(null); const f = alert.textFields()[0]; f.setText_(field); f.setAutocorrectionType_(1); f.setAutocapitalizationType_(0); f.setSmartDashesType_(1); f.setSmartQuotesType_(1); }
  for (const [label, , style] of buttons) alert.addAction_(cls("UIAlertAction").call("actionWithTitle:style:handler:", label, style || 0, null));
  shown = { alert, buttons }; present(alert);
}
hook("UIAlertController", "_invokeHandlersForAction:", (self, orig, action) => {
  orig(); if (!shown || !action || !self.isEqual_(shown.alert)) return; const { alert, buttons } = shown, title = String(action.title()), hit = buttons.find(b => b[0] === title); shown = null;
  if (hit && hit[1]) { const field = alert.textFields(), text = field && field.length ? String(field[0].text() || "") : ""; after(0.35, () => safely(() => hit[1](text))); }      // (the alert is gone by then)
});
const tell = (title, message) => ask(title, message, [["OK", null, 1]]), CANCEL = ["Cancel", null, 1];
function askName(title, old, use) {
  ask(title, null, [CANCEL, ["OK", text => { const name = text.trim(); if (!name || name === old) return; if (/[\/\0]/.test(name) || name === "." || name === "..") throw new Error("This is not a name for a file."); use(name); }]], old);
}

// Every button sends "description", which does nothing, to the app. This hook knows the button by its tag
const ACTION = "description", tapped = fn => { taps.set(++count, fn); return count; };
if (!hook("UIApplication", "sendAction:to:from:forEvent:", (self, orig, action, target, sender) => {
  if (action !== ACTION || !sender || !sender.respondsToSelector_("tag")) return orig(); const fn = taps.get(Number(sender.tag())); if (!fn) return orig(); safely(fn); return true;
})) throw new Error("-[UIApplication sendAction:to:from:forEvent:] cannot be hooked here");

const symbol = name => cls("UIImage").systemImageNamed_(name);
function barButton(what, fn) {                     // a number: one of the system's; otherwise the name of a symbol
  const item = cls("UIBarButtonItem").alloc(), b = typeof what === "number" ? item.call("initWithBarButtonSystemItem:target:action:", what, app, ACTION) : item.call("initWithImage:style:target:action:", symbol(what), 0, app, ACTION); if (typeof what === "string") b.setAccessibilityLabel_(what === "plus" ? "New Tab" : "Actions"); b.setTag_(tapped(fn)); return b;
}
function page(title, { right = [], left, fill }, fresh) {       // fresh: in a tab of its own
  const vc = cls("UIViewController").alloc().init(), item = vc.navigationItem(), me = { vc, fill }; if (!left) right = [...right, barButton("plus", () => choose(true))]; vc.setTitle_(title); vc.view().setBackgroundColor_(color("clearColor")); item.setRightBarButtonItems_(right); if (left) { item.setHidesBackButton_(true); item.setLeftBarButtonItem_(left); }
  if (deck && !fresh) { const t = tab(); trim(t); t.pages.push(me); fill(me); t.nav.pushViewController_animated_(vc, true); return me; }
  if (locked()) { log("not while the device is locked"); return me; } if (tabs.length >= TABS) throw new Error(`${TABS} tabs are the most. Close one first.`);
  item.setLeftBarButtonItem_(barButton(24, closeTab)); fill(me); const nav = cls("UINavigationController").alloc().initWithRootViewController_(vc), tabItem = cls("UITabBarItem").alloc().call("initWithTitle:image:tag:", title, symbol("folder"), 0); nav.setTabBarItem_(tabItem); tabs.push({ nav, item: tabItem, title, pages: [me] });
  if (deck) { arrange(tabs.length - 1); show(); return me; }
  const sheet = cls("UITabBarController").alloc().init(), how = sheet.sheetPresentationController(), D = cls("UISheetPresentationControllerDetent"); sheet.view().setBackgroundColor_(color("clearColor")); how.setDetents_([D.mediumDetent(), D.largeDetent()]); how.setPrefersGrabberVisible_(true); deck = sheet; arrange(0); show(); host.call("presentViewController:animated:completion:", sheet, true, null); return me;      // (the glass is the sheet's own)
}
const forget = me => { for (const tag of me.tags || []) taps.delete(tag); me.tags = []; }, trim = t => { t.pages.splice(t.nav.viewControllers().length).forEach(forget); };      // (the pages one has gone back from)
function arrange(index) { deck.setViewControllers_animated_(tabs.map(t => t.nav), false); deck.setSelectedIndex_(index); bar(); current = index; }
// While an editor is open no swipe may throw the text away, nor a tap on its own tab, which goes back to the tab's first page
function bar() { const typing = editing(); deck.setModalInPresentation_(typing); deck.setTabBarHidden_animated_(typing || tabs.length < 2, false); }
function closeTab() { if (tabs.length < 2) { host.call("dismissViewControllerAnimated:completion:", true, null); return; } const i = Number(deck.selectedIndex()); tabs.splice(i, 1)[0].pages.forEach(forget); arrange(Math.max(0, i - 1)); again(); }
const again = () => { if (!deck) return; const t = tab(); trim(t); const me = t.pages[t.pages.length - 1]; if (me) me.fill(me); };
const back = (t = tab()) => { if (!tabs.includes(t)) return; t.nav.popViewControllerAnimated_(true); bar(); after(0.4, () => safely(again)); };
function rows(me, list, note) {                    // list: [symbol, title, subtitle, fn]; fn gets a function that changes the symbol
  const old = me.scroll && me.scroll.contentOffset(); if (me.scroll) me.scroll.removeFromSuperview(); forget(me); me.most = me.most || ROWS;
  const view = me.vc.view(), [, , w, h] = view.bounds(), scroll = me.scroll = cls("UIScrollView").alloc().initWithFrame_([0, 0, w, h]); scroll.setAutoresizingMask_(18); scroll.setAlwaysBounceVertical_(true); view.addSubview_(scroll); let y = 8;
  if (note) { const l = cls("UILabel").alloc().initWithFrame_([20, y, w - 40, 60]); l.setAutoresizingMask_(2); l.setNumberOfLines_(3); l.setText_(note); l.setTextColor_(color("secondaryLabelColor")); l.setFont_(cls("UIFont").systemFontOfSize_(13)); scroll.addSubview_(l); y += 64; }
  const left = list.length - me.most; for (const [image, title, subtitle, fn] of left > 0 ? [...list.slice(0, me.most), ["ellipsis.circle", "Show more", left + " left", () => { me.most += ROWS; me.fill(me); }]] : list) {
    const c = cls("UIButtonConfiguration").plainButtonConfiguration(); c.setTitle_(title); c.setSubtitle_(subtitle); c.setImage_(symbol(image)); c.setImagePadding_(12); c.setTitleLineBreakMode_(5); c.setSubtitleLineBreakMode_(5); c.setBaseForegroundColor_(color("labelColor")); c.setContentInsets_([8, 20, 8, 20]);
    const b = cls("UIButton").call("buttonWithConfiguration:primaryAction:", c, null), mark = name => { c.setImage_(symbol(name)); b.setConfiguration_(c); }; b.setFrame_([0, y, w, 58]); b.setAutoresizingMask_(2); b.setContentHorizontalAlignment_(4); me.tags.push(tapped(() => fn(mark))); b.setTag_(count); b.call("addTarget:action:forControlEvents:", app, ACTION, 64); scroll.addSubview_(b); y += 58;
  }
  scroll.setContentSize_([0, y + 24]); if (old) scroll.setContentOffset_([0, Math.min(old[1], Math.max(0, y + 24 - h))]);       // (the place in the list stays)
}

// ================================================= the pages =================================================
const clean = path => { const p = path.trim().replace(/\/+/g, "/").replace(/(.)\/$/, "$1"); if (!p.startsWith("/")) throw new Error("A path begins with /"); return p; };
const PLACES = ["/var/mobile", "/var/mobile/Documents", "/var/mobile/Library", "/var/mobile/Library/Preferences", "/var/mobile/Media", "/var", "/Library", "/Applications", "/System/Library", "/"];
function folders() { page("Folders", { fill: me => rows(me, [["keyboard", "Type a Path…", "Any other folder", () => ask("Open Folder", null, [CANCEL, ["Open", text => { const path = clean(text); if (!names(path)) throw new Error("No such folder, or iOS does not allow it: " + path); folder(path); }]], "/var/mobile")], ...PLACES.filter(p => names(p)).map(p => ["folder", lastOf(p), p, () => folder(p)])]) }); }
function choose(fresh) {                           // an app, or a folder
  page("Files", { fill: me => {
    const list = cls("LSApplicationWorkspace").defaultWorkspace().allInstalledApplications().map(p => ({ id: String(p.applicationIdentifier()), name: String(p.localizedName() || p.applicationIdentifier()), user: p.applicationType() === "User" }));
    list.sort((a, b) => b.user - a.user || a.name.localeCompare(b.name));
    rows(me, [["folder.badge.gearshape", "Folders…", "Choose one, or type its path", folders], ...list.map(a => [a.user ? "app" : "gearshape", a.name, a.id, () => places(a.id)])]);
  } }, fresh);
}
function places(id, fresh) {                       // the folders of one app
  const p = cls("LSApplicationProxy").applicationProxyForIdentifier_(id); if (!p) throw new Error("This app is not there any more.");
  page(String(p.localizedName() || id), { fill: me => {
    const list = [["Data", "folder", pathOf(p.dataContainerURL())], ["App (read only)", "app", pathOf(p.bundleURL())]], groups = read(() => p.groupContainerURLs()) || {}; for (const key of Object.keys(groups)) list.push([key, "folder.badge.person.crop", pathOf(groups[key])]);
    rows(me, list.filter(l => l[2]).map(([title, image, path]) => [image, title, path, () => folder(path, title)]), running(id) ? "The app is running. Close it in the app switcher before you change its files, or it can write over them." : null);
  } }, fresh);
}
function folder(path, title, inside) {             // inside: opened from the folder above it, so it can be renamed or deleted
  const me = page(title || lastOf(path), { right: [barButton("ellipsis", () => folderMenu(path, inside, me))], fill: me => {
    const found = names(path); if (!found) { rows(me, [], "iOS does not let SpringBoard read this folder, or it is gone."); return; } if (me.chosen) me.chosen = new Set(found.filter(name => me.chosen.has(name)));
    const list = found.map(name => ({ name, a: about(join(path, name)) })); list.sort((x, y) => isFolder(y.a) - isFolder(x.a) || x.name.localeCompare(y.name));
    rows(me, list.map(({ name, a }) => { const here = join(path, name), dir = isFolder(a), link = !!a && a.NSFileType === "NSFileTypeSymbolicLink", dot = () => me.chosen.has(name) ? "checkmark.circle.fill" : "circle";
      return [me.chosen ? dot() : dir ? "folder" : link ? "link" : "doc", name, dir ? "Folder" : link ? "Link" : !a ? "" : size(a.NSFileSize) + " · " + new Date(stamp(a)).toLocaleString(), mark => { if (me.chosen) { if (!me.chosen.delete(name)) me.chosen.add(name); mark(dot()); } else if (dir) folder(here, name, true); else fileMenu(here, link && !!names(here)); }]; }), me.chosen ? "Tap the files and folders, then … to copy, cut or delete them." : list.length ? null : "This folder is empty.");
  } });
}
const called = paths => paths.length === 1 ? lastOf(paths[0]) : paths.length + " items";
function folderMenu(path, inside, me) {
  const here = tab(), select = set => { me.chosen = set; again(); };
  if (me.chosen) { const paths = [...me.chosen].map(name => join(path, name)); ask(paths.length + " selected", path, [...(paths.length ? transfers(paths, () => select(null)) : []), ["Select All", () => select(new Set(names(path) || []))], ["Done", () => select(null)], CANCEL]); return; }
  const make = (title, old, how) => askName(title, old, name => { const to = join(path, name); if (about(to)) throw new Error("There is already something with this name."); allowed(how(to), to); again(); });
  ask(lastOf(path), path, [
    ...(clip ? [["Paste " + called(clip.paths), () => paste(path)]] : []), ["Select", () => select(new Set())],
    ["New File", () => make("New File", "new.txt", to => files.call("createFileAtPath:contents:attributes:", to, null, null))],
    ["New Folder", () => make("New Folder", "New Folder", to => files.call("createDirectoryAtPath:withIntermediateDirectories:attributes:error:", to, false, null, null))],
    ...(inside ? [rename(path, () => back(here)), ...transfers([path], () => back(here), () => {})] : []), CANCEL]);
}
function fileMenu(path, toFolder) { ask(lastOf(path), path, [["Open", () => toFolder ? folder(path) : open(path)], rename(path, again), ...transfers([path], again), CANCEL]); }
const rename = (path, done) => ["Rename", () => askName("Rename", lastOf(path), name => { const to = join(above(path), name); if (about(to) && name.toLowerCase() !== lastOf(path).toLowerCase()) throw new Error("There is already something with this name."); allowed(files.call("moveItemAtPath:toPath:error:", path, to, null), path); done(); })];
const transfers = (paths, deleted, kept = deleted) => [
  ["Copy", () => { clip = { paths }; kept(); }], ["Cut", () => { clip = { paths, move: true }; kept(); }],
  ["Delete", () => ask("Delete " + called(paths) + "?", paths.slice(0, 8).join("\n") + (paths.length > 8 ? "\n…" : "") + "\n\nThis cannot be undone.", [CANCEL, ["Delete", () => work((function* () { for (const path of paths) yield* remove(path); })(), deleted), 2]]), 2]];
function paste(into) {
  const { paths, move } = clip, target = real(into); for (const path of paths) { if (!about(path)) throw new Error("It is not there any more: " + path); if (isFolder(about(path)) && (target + "/").startsWith(real(path) + "/")) throw new Error("A folder cannot go into itself."); }
  if (move) clip = null; work((function* () {
    for (const path of paths) { if (move && real(above(path)) === target) continue; const to = free(into, lastOf(path)); if (move) { allowed(files.call("moveItemAtPath:toPath:error:", path, to, null), path); yield; } else yield* copy(path, to); }
  })(), again);
}
function open(link) {
  const path = real(link), a = about(path); if (!a || a.NSFileType !== "NSFileTypeRegular") throw new Error("This is not a file that can be opened.");       // (a pipe would wait for ever)
  const name = lastOf(link); if (/\.(png|jpe?g|heic|gif|webp)$/i.test(name)) { const image = cls("UIImage").imageWithContentsOfFile_(path); if (image) { page(name, { fill: me => { if (me.image) return; const view = me.vc.view(), [, , w, h] = view.bounds(), v = me.image = cls("UIImageView").alloc().initWithFrame_([0, 0, w, h]); v.setAutoresizingMask_(18); v.setContentMode_(1); v.setImage_(image); view.addSubview_(v); } }); return; } }
  if (Number(a.NSFileSize) > MOST) throw new Error("Only files up to " + size(MOST) + " open here. This one has " + size(a.NSFileSize) + ".");
  const data = cls("NSData").dataWithContentsOfFile_(path); if (!data) throw new Error("iOS does not let SpringBoard read this file.");
  const bytes = fromBase64(String(data.base64EncodedStringWithOptions_(0))), binary = String.fromCharCode(...bytes.subarray(0, 8)) === "bplist00"; let text;
  if (binary) text = plistToXML(bytes); else { try { text = decodeURIComponent(escape(Array.from(bytes, c => String.fromCharCode(c)).join(""))); } catch (e) { text = "\0"; } if (text.includes("\0")) throw new Error("This file is not text."); }
  edit(path, name, text, binary || /^\s*(\ufeff)?<\?xml[^]*<plist/.test(text.slice(0, 500)), stamp(a));
}
function edit(path, name, first, plist, time) {
  let field = null, original = first; const now = () => String(field.text() || ""), leave = () => { me.editing = false; back(); };
  const write = () => {
    const text = now(), data = dataOf(utf8(text)); if (plist && cls("NSPropertyListSerialization").call("propertyListWithData:options:format:error:", data, 0, null, null) === null) throw new Error("Not saved: this is not a valid property list.");
    allowed(data.call("writeToFile:options:error:", path, 1, null), path); leave();       // (1: atomic, the old file stays until the new one is complete)
  };
  const me = page(name, {
    left: barButton(1, () => { if (now() === original) leave(); else ask("Discard your changes?", null, [["Keep Editing", null, 1], ["Discard", leave, 2]]); }),
    right: [barButton(3, () => { if (stamp(about(path)) === time) write(); else ask("Replace the file?", "It was changed or deleted since you opened it.", [CANCEL, ["Replace", write, 2]]); })],
    fill: me => {
      if (field) return; const view = me.vc.view(); field = cls("UITextView").alloc().initWithFrame_(view.bounds()); field.setBackgroundColor_(color("clearColor")); field.setFont_(cls("UIFont").call("monospacedSystemFontOfSize:weight:", 13, 0));
      for (const [set, v] of [["setAutocorrectionType:", 1], ["setAutocapitalizationType:", 0], ["setSpellCheckingType:", 1], ["setSmartQuotesType:", 1], ["setSmartDashesType:", 1], ["setSmartInsertDeleteType:", 1]]) field.call(set, v);
      field.setText_(first); original = now(); view.addSubview_(field); field.setTranslatesAutoresizingMaskIntoConstraints_(false);      // (as UIKit gives it back)
      for (const [a, b] of [[field.topAnchor(), view.topAnchor()], [field.leadingAnchor(), view.leadingAnchor()], [field.trailingAnchor(), view.trailingAnchor()], [field.bottomAnchor(), view.keyboardLayoutGuide().topAnchor()]]) a.constraintEqualToAnchor_(b).setActive_(true);
    } });
  me.editing = true; bar();
}

// ================================================= where it opens from =================================================
const running = id => { const a = cls("SBApplicationController").sharedInstance().applicationWithBundleIdentifier_(id), s = a && a.processState(); return !!s && !!s.isRunning(); };
function info(id) {
  const p = cls("LSApplicationProxy").applicationProxyForIdentifier_(id); if (!p) throw new Error("iOS knows nothing about " + id); const bytes = Number(read(() => p.staticDiskUsage())) || 0;
  const lines = [["Version", read(() => p.shortVersionString())], ["Build", read(() => p.bundleVersion())], ["App size", bytes > 0 && size(bytes)], ["Running", running(id) ? "Yes" : "No"]].filter(l => l[1]).map(l => l.join(": "));
  ask(String(p.localizedName() || id), [id, ...lines].join("\n"), [["Show File App", () => places(id, true)], ["Copy Bundle ID", () => cls("UIPasteboard").generalPasteboard().setString_(id)], CANCEL]);
}
const menu = hook("SBHomeScreenController", "iconManager:applicationShortcutItemsForIconView:", (self, orig, manager, view) => {
  const items = orig(); if (!isOn || !items || !view.applicationBundleIdentifierForShortcuts()) return items;
  const item = cls("SBSApplicationShortcutItem").alloc().init(); item.setType_(TYPE); item.setLocalizedTitle_(NAME); item.setIcon_(cls("SBSApplicationShortcutSystemIcon").alloc().initWithSystemImageName_("folder")); return [...items, item];
}) && hook("SBHomeScreenController", "iconManager:shouldActivateApplicationShortcutItem:atIndex:forIconView:", (self, orig, manager, item, index, view) => {
  if (String(item.type()) !== TYPE) return orig(); const id = view.applicationBundleIdentifierForShortcuts(); if (id) after(0.45, () => safely(() => info(String(id)))); return 0;       // (the menu closes first)
});
function start() { if (!isOn) return; if (locked()) { log("not while the device is locked"); return; } if (deck) show(); else { hide(); choose(true); } }      // (the tabs from before, if the lock had closed them)
let flipped = !!pref("files");

// ---- shake ---- the accelerometer, asked 20 times a second while the device is unlocked. A shake is three strong jolts
// within 1.2 s, each against the one before; steps and bumps all go the same way
const JOLT = { Light: 1.7, Normal: 2.2, Hard: 3 };    // in g, 1 is the device at rest
let motion = null, stopMotion = null, strength = null;
function feel() {
  const limit = isOn ? JOLT[pref("shake")] : undefined; if (limit === strength) return; strength = limit; if (stopMotion) { stopMotion(); stopMotion = null; motion.stopAccelerometerUpdates(); } if (!limit) return;
  if (!motion) { if (!cls("CMMotionManager")) cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/CoreMotion.framework").load(); motion = cls("CMMotionManager").alloc().init(); motion.setAccelerometerUpdateInterval_(0.04); }
  let turn = 0, rests = true, jolts = [], last = null;
  stopMotion = every(0.05, () => {
    if (turn++ % 20 === 0) { const now = locked(); if (now !== rests) { rests = now; if (rests) motion.stopAccelerometerUpdates(); else motion.startAccelerometerUpdates(); } } if (rests) return;
    const data = motion.accelerometerData(); if (!data) { if (turn === 100) log("no answer from the accelerometer"); return; } const [x, y, z] = data.acceleration(), at = Date.now(); if (Math.hypot(x, y, z) < limit) return;
    jolts = jolts.filter(t => at - t < 1200); if (!jolts.length || x * last[0] + y * last[1] + z * last[2] < 0) { jolts.push(at); last = [x, y, z]; } if (jolts.length < 3) return;
    jolts = []; if (!window || window.isHidden()) { log("shaken"); safely(start); }
  });
}
onPrefs(() => { safely(feel); const now = !!pref("files"); if (now !== flipped) { flipped = now; safely(start); } });
onSwitch(on => { isOn = !!on; if (!on) hide(); safely(feel); });
safely(feel);
log(menu ? "ready" : "no menu on the icons of this iOS. Files in the settings of App Data Plus works");
