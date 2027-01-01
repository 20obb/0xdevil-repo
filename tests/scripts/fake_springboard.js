// A stand-in for SpringBoard and jinsb's script engines, for tests without a device.
//
// It follows jinsb's source where that decides whether a script works: how a method name becomes a selector, that a
// message nobody answers or one with the wrong number of arguments is an error, which values can cross, what hook(),
// after(), pref(), onPrefs() and onSwitch() do, and the scope a script runs in. It has both engines:
//   resident   jinsb/resident.js: the same object is the same JavaScript object each time
//   app        jinsb/Script.m:    each message returns a new one
// What it cannot show: how UIKit draws, and which touches SpringBoard really gets. That takes an iPhone.
(function (root) {
'use strict';
const RAW = Symbol('raw');
const IDENTITY = [0, 0, 0, 0];

function makeWorld(engine, prefs) {
  const world = { engine, prefs: { ...prefs }, log: [], now: 1e6, messages: 0, sent: [], timers: [], depth: 0, live: new Set(), windows: [], hookOK: true, broken: null, calls: [] };
  const wrapped = new WeakMap();

  // ---- objects: { cls, m: { "selector:": fn } } ----
  const object = (cls, m) => { const o = { cls, m: {} }; o.m = { 'isEqual:': x => x === o, 'isKindOfClass:': c => c && c.kinds.includes(cls), 'respondsToSelector:': s => s in o.m, description: () => '<' + cls + '>', ...m(o) }; return o; };
  const wrap = v => {
    if (v === undefined || v === null) return v === undefined ? undefined : null;
    if (Array.isArray(v)) return v.map(wrap);
    if (typeof v !== 'object') return v;
    if (engine === 'resident' && wrapped.has(v)) return wrapped.get(v);
    const p = new Proxy({}, { set: () => false, get(t, k) {
      if (k === RAW) return v; if (k === 'call') return (s, ...a) => send(v, s, a);
      if (k === 'toString' || k === Symbol.toPrimitive) return () => String(send(v, 'description', []));
      if (typeof k !== 'string' || k === 'then' || k === 'toJSON') return undefined; return (...a) => send(v, k, a); } });
    wrapped.set(v, p); return p;
  };
  const unwrap = v => { if (Array.isArray(v)) return v.map(unwrap); if (v && typeof v === 'object') { if (!v[RAW]) throw new Error('not an object of Objective-C'); return v[RAW]; } if (typeof v === 'function') throw new Error('a block cannot be given from a script'); return v; };
  function send(o, name, args) {
    world.messages++; world.sent.push(name);
    const sel = name.includes(':') || !args.length || !name.endsWith('_') ? name : Object.keys(o.m).find(s => s.replace(/:/g, '_') === name && s.split(':').length - 1 === args.length) || name.slice(0, -1) + ':';
    if (!(sel in o.m)) throw new Error('no method ' + sel + ' of ' + o.cls);
    const takes = sel.split(':').length - 1; if (takes !== args.length) throw new Error(sel + ' takes ' + takes + ' argument(s), ' + args.length + ' given');
    if (world.broken === sel) throw new Error('NSInternalInconsistencyException: ' + sel);
    return wrap(o.m[sel](...args.map(unwrap)));
  }
  const numbers = (v, n) => { if (!Array.isArray(v) || v.length !== n || v.some(x => !Number.isFinite(x))) throw new Error('a struct of ' + n + ' numbers is needed, not ' + JSON.stringify(v)); return v; };

  // ---- UIKit ----
  const screens = [0, 1].map(i => object('UIScreen', () => ({ fixedCoordinateSpace: () => screens[i].space, bounds: () => [0, 0, 390, 844] })));
  screens.forEach(s => { s.space = object('_UIScreenFixedCoordinateSpace', () => ({ bounds: () => [0, 0, 390, 844] })); });
  const scene = (role, screen, state) => object('UIWindowScene', o => { o.state = state; const session = object('UISceneSession', () => ({ role: () => role })); return { screen: () => screen, activationState: () => o.state, session: () => session }; });
  const scenes = world.scenes = [object('UIScene', () => ({})), scene('SBWindowSceneSessionRoleSystem', screens[0], 0), scene('UIWindowSceneSessionRoleApplication', screens[0], 0), scene('UIWindowSceneSessionRoleApplication', screens[1], 0)];
  const color = name => object('UIColor', o => { o.name = name; return { CGColor: () => 4096 }; });

  const layer = () => object("CALayer", o => Object.assign(o, { hit: true, radius: 0, border: 0 }) && ({
    ...(world.noHitTesting ? {} : { "setAllowsHitTesting:": v => { o.hit = v; } }), 'setCornerRadius:': v => { o.radius = v; }, 'setBorderWidth:': v => { o.border = v; }, 'setBorderColor:': v => { if (v !== 4096) throw new Error('not a CGColor'); o.borderColor = v; } }));
  let block = null;                                       // the open UIView animation
  const view = cls => object(cls, o => {
    Object.assign(o, { frame: IDENTITY, center: [0, 0], alpha: 1, sub: new Set(), up: null, touchable: true, animated: [], layer: layer() });
    const note = k => { if (block) { block.changes++; o.animated.push([k, block.seconds]); } };
    return { 'initWithFrame:': f => { o.frame = numbers(f, 4); return o; }, layer: () => o.layer, 'setFrame:': f => { o.frame = numbers(f, 4); }, 'setCenter:': c => { o.center = numbers(c, 2); note('center'); },
      'setAlpha:': a => { o.alpha = a; note('alpha'); }, 'setTransform:': t => { o.transform = numbers(t, 6); note('transform'); }, 'setBackgroundColor:': c => { o.color = c; }, 'setUserInteractionEnabled:': v => { o.touchable = v; },
      'addSubview:': v => { v.up = o; o.sub.add(v); world.live.add(v); }, removeFromSuperview: () => { if (o.up) o.up.sub.delete(o); o.up = null; world.live.delete(o); } };
  });
  const windowOn = s => { const w = view('UIWindow'); Object.assign(w, { scene: s, hidden: true, level: 0, turn: p => p }); Object.assign(w.m, {
    'initWithWindowScene:': x => { w.scene = x; world.windows.push(w); return w; }, 'setWindowLevel:': l => { w.level = l; }, 'setHidden:': h => { w.hidden = !!h; }, isHidden: () => w.hidden, windowScene: () => w.scene, screen: () => w.scene.m.screen(),
    'convertPoint:toCoordinateSpace:': (p, space) => { if (space !== w.scene.m.screen().space) throw new Error('another display'); return w.turn(numbers(p, 2)); } }); return w; };
  world.window = (screen, turn) => { const w = windowOn(scenes[screen ? 3 : 2]); if (turn) w.turn = turn; return w; };

  const app = object('UIApplication', () => ({ connectedScenes: () => object('NSSet', () => ({ allObjects: () => scenes })) }));
  const classes = {
    UIApplication: { sharedApplication: () => app }, UIWindowScene: {}, UIScreen: { mainScreen: () => screens[0] },
    UIColor: { clearColor: () => color('clear'), secondaryLabelColor: () => color('secondaryLabel'), 'colorWithRed:green:blue:alpha:': (...c) => color(numbers(c, 4).join()) },
    UIWindow: { alloc: () => windowOn(null) },
    UIView: { alloc: () => view('UIView'), 'beginAnimations:context:': () => { if (block) throw new Error('an animation is open already'); block = { seconds: 0.2, changes: 0 }; }, 'setAnimationDuration:': s => { block.seconds = s; }, commitAnimations: () => { if (!block) throw new Error('no animation is open'); block = null; } },
  };
  for (const n of Object.keys(classes)) { const c = object(n, () => classes[n]); c.kinds = [n]; classes[n] = c; }
  world.animationOpen = () => block !== null;

  // ---- what a script is given ----
  const hooks = [], onPrefs = [], onSwitch = []; let on = true;
  const attempt = (what, fn, ...a) => { try { fn(...a); } catch (e) { world.log.push(what + ': ' + e); } };
  const api = {
    cls: n => classes[n] ? wrap(classes[n]) : null,
    hook: (c, sel, fn) => { if (!world.hookOK) return false; hooks.push({ c, sel, fn }); return true; },
    after: (s, fn) => { world.timers.push({ at: world.now + Math.max(0.02, s) * 1000, fn }); },
    pref: k => k in world.prefs ? world.prefs[k] : null, onPrefs: fn => { onPrefs.push(fn); }, onSwitch: fn => { onSwitch.push(fn); },
    whenGone: (o, sel, n) => { if (!(sel in o[RAW].m)) throw new Error('whenGone: ' + sel); world.gone = [o[RAW], sel, n]; },
    log: (...a) => { world.log.push(a.join(' ')); }, Date: { now: () => world.now }, device: { duo: false },
  };
  world.start = source => {
    if (engine === 'resident') {                          // resident.js, scopeFor() and start()
      const scope = new Proxy(Object.create(null), { has: (t, k) => typeof k === 'string' && k !== '__code' && (k in t || k in api || !(k in globalThis)), get: (t, k) => typeof k !== 'string' ? undefined : k in t ? t[k] : api[k], set: (t, k, v) => { t[k] = v; return true; } });
      new Function('__scope', 'with (__scope) {' + source + '\n}')(scope);
    } else new Function(...Object.keys(api), source)(...Object.values(api));
  };
  world.hooks = hooks;
  world.send = event => {                                 // -[UIApplication sendEvent:]
    let calls = 0; const orig = () => { calls++; world.messagesAtOrig = world.messages; }, before = world.messages;
    if (!on) { orig(); } else for (const h of hooks) attempt('sendEvent:', h.fn, wrap(app), orig, wrap(event)); world.calls.push(calls); return world.messages - before;
  };
  world.setPrefs = p => { Object.assign(world.prefs, p); if (on) for (const fn of onPrefs) attempt('onPrefs', fn); };
  world.turn = state => { on = state; for (const fn of onSwitch) attempt('onSwitch', fn, state); };
  world.pass = seconds => {                               // time goes by; a timer of a tweak that is off does nothing
    const end = world.now + seconds * 1000;
    for (;;) { const due = world.timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; world.timers.splice(world.timers.indexOf(due), 1); world.now = Math.max(world.now, due.at); if (on) attempt('after', due.fn); }
    world.now = end;
  };

  // ---- fingers ----
  world.touch = (window, x, y) => object('UITouch', o => Object.assign(o, { at: [x, y], phase: 0, window }) && ({ phase: () => o.phase, window: () => o.window, 'locationInView:': v => { if (v !== o.window) throw new Error('a view of another window'); return o.at; } }));
  world.event = (touches, type = 0) => object('UITouchesEvent', () => ({ type: () => type, allTouches: () => touches && object('NSSet', () => ({ allObjects: () => touches })) }));
  world.put = (phase, ...touches) => { for (const t of touches) t.phase = phase; return world.send(world.event(touches)); };
  world.move = (t, x, y) => { t.at = [x, y]; return world.put(1, t); };
  world.circles = () => [...world.live].filter(v => v.cls === 'UIView');
  return world;
}
root.makeWorld = makeWorld; if (typeof module !== 'undefined') module.exports = { makeWorld };
})(typeof globalThis !== 'undefined' ? globalThis : this);
