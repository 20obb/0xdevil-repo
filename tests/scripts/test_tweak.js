// node tests/scripts/test_tweak.js      runs tweak.js in both of jinsb's engines, as fake_springboard.js imitates them
(function (root) {
'use strict';
const BEGAN = 0, MOVED = 1, ENDED = 3, CANCELLED = 4;

function runTests(makeWorld, source, pkg) {
  const results = [], defaults = Object.fromEntries(pkg.prefs.filter(p => p.key).map(p => [p.key, p.default]));
  const ok = (v, what) => { if (!v) throw new Error(what); }, is = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what + ': ' + JSON.stringify(a) + ', not ' + JSON.stringify(b));
  const near = (a, b, what) => ok(Math.abs(a - b) < 1e-9, what + ': ' + a + ', not ' + b);
  const clean = w => w.log.filter(l => l !== 'ready');
  const tests = {
    'a tap: a circle as the original draws it, gone after the fade': w => {
      const t = w.touch(w.window(), 100, 200); w.put(BEGAN, t); const [c, more] = w.circles(); ok(c && !more, 'one circle');
      is(c.center, [100, 200], 'center'); is(c.frame, [0, 0, 40, 40], 'frame'); is(c.layer.radius, 20, 'radius'); is(c.layer.border, 3, 'border'); is(c.color.name, 'secondaryLabel', 'color'); is(c.alpha, 1, 'alpha');
      w.put(ENDED, t); is(c.alpha, 0, 'fades'); is(c.transform[0], 1.5, 'grows'); is(c.animated.slice(-2), [['alpha', 0.3], ['transform', 0.3]], 'animated'); is(w.circles().length, 1, 'while it fades'); w.pass(0.4); is(w.circles().length, 0, 'after');
    },
    'the circle follows the finger without an animation': w => {
      const t = w.touch(w.window(), 10, 10); w.put(BEGAN, t); const c = w.circles()[0]; for (let i = 0; i < 50; i++) { w.move(t, 10 + i, 20 + i); is(c.center, [10 + i, 20 + i], 'center'); } ok(!c.animated.some(a => a[0] === 'center'), 'no lag'); is(w.circles().length, 1, 'circles');
    },
    'a turned window is converted to the display': w => {
      const t = w.touch(w.window(0, ([x, y]) => [390 - y, x]), 30, 40); w.put(BEGAN, t); is(w.circles()[0].center, [350, 30], 'center'); w.move(t, 50, 60); is(w.circles()[0].center, [330, 50], 'moved');
    },
    'ten fingers, each with its own circle': w => {
      const win = w.window(), all = [...Array(10)].map((_, i) => w.touch(win, i * 35, 100)); w.put(BEGAN, ...all); is(w.circles().length, 10, 'circles');
      all.forEach((t, i) => { t.at = [i * 35, 300 + i]; }); w.put(MOVED, ...all); is(w.circles().map(c => c.center).sort((a, b) => a[0] - b[0]), all.map(t => t.at), 'each at its finger');
      w.put(ENDED, all[3]); w.pass(1); is(w.circles().length, 9, 'one up'); ok(!w.circles().some(c => c.center[0] === 105), 'the right one'); w.put(ENDED, ...all.filter((_, i) => i !== 3)); w.pass(1); is(w.circles().length, 0, 'all up');
    },
    'phases mixed in one event': w => {
      const win = w.window(), a = w.touch(win, 10, 10), b = w.touch(win, 200, 200); w.put(BEGAN, a); a.phase = ENDED; b.phase = BEGAN; w.send(w.event([a, b])); w.pass(1); is(w.circles().map(c => c.center), [[200, 200]], 'circles');
      const c = w.touch(win, 300, 300); b.phase = 2; c.phase = BEGAN; w.send(w.event([b, c])); is(w.circles().length, 2, 'a finger that rests stays');
    },
    'a cancelled touch': w => { const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); w.put(CANCELLED, t); w.pass(1); is(w.circles().length, 0, 'circles'); },
    'one finger in two windows is one circle until both have ended': w => {
      const a = w.touch(w.window(), 50, 60), b = w.touch(w.window(), 50, 60); w.put(BEGAN, a); w.put(BEGAN, b); is(w.circles().length, 1, 'circles');
      w.move(a, 70, 80); w.move(b, 70, 80); is(w.circles()[0].center, [70, 80], 'center'); w.put(CANCELLED, b); w.move(a, 90, 90); is(w.circles().length, 1, 'goes on'); is(w.circles()[0].center, [90, 90], 'follows'); w.put(ENDED, a); w.pass(1); is(w.circles().length, 0, 'gone');
    },
    'a touch object that UIKit uses again': w => { const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); t.at = [90, 90]; w.put(BEGAN, t); w.pass(1); is(w.circles().map(c => c.center), [[90, 90]], 'circles'); },
    'a touch whose end was never seen goes with the next one': w => { const win = w.window(), a = w.touch(win, 5, 5), b = w.touch(win, 90, 90); w.put(BEGAN, a); a.phase = ENDED; w.put(BEGAN, b); w.pass(1); is(w.circles().map(c => c.center), [[90, 90]], 'circles'); },
    'a touch that began before the tweak': w => { const t = w.touch(w.window(), 5, 5); w.move(t, 6, 6); w.put(ENDED, t); is(w.circles().length, 0, 'circles'); is(w.windows.length, 0, 'windows'); },
    'the switch of the tweak: nothing stays, and it starts again': w => {
      const win = w.window(), a = w.touch(win, 5, 5), b = w.touch(win, 90, 90); w.put(BEGAN, a, b); w.put(ENDED, a); w.turn(false); is(w.circles().length, 0, 'circles'); ok(w.windows.every(x => x.hidden), 'window hidden');
      w.move(b, 95, 95); w.pass(10); is(w.circles().length, 0, 'while off'); w.turn(true); w.move(b, 99, 99); is(w.circles().length, 0, 'not for an old touch'); w.put(BEGAN, w.touch(win, 20, 20)); is(w.circles().length, 1, 'on again');
    },
    'the setting "enabled" does the same': w => {
      const win = w.window(); w.put(BEGAN, w.touch(win, 5, 5)); w.setPrefs({ enabled: false }); is(w.circles().length, 0, 'circles'); ok(w.windows.every(x => x.hidden), 'window hidden'); is(w.put(BEGAN, w.touch(win, 9, 9)), 0, 'messages while off');
      w.setPrefs({ enabled: true }); w.put(BEGAN, w.touch(win, 9, 9)); is(w.circles().length, 1, 'on again');
    },
    'settings apply to the next touch': w => {
      w.setPrefs({ touchSize: 80, touchOpacity: 50, touchColor: 'Blue', borderWidth: 0, fadeAnimation: false }); const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); const c = w.circles()[0];
      is(c.frame[2], 80, 'size'); is(c.layer.radius, 40, 'radius'); is(c.alpha, 0.5, 'opacity'); is(c.color.name, '0,0.48,1,1', 'color'); is(c.layer.border, 0, 'border'); w.put(ENDED, t); is(w.circles().length, 0, 'no fade: gone at once'); is(c.animated, [], 'no animation');
    },
    'every colour that is offered is known': w => {
      const names = key => pkg.prefs.find(p => p.key === key).options, seen = new Set(); for (const n of names('touchColor')) { w.setPrefs({ touchColor: n, fadeAnimation: false }); const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); seen.add(w.circles()[0].color.name); w.put(ENDED, t); } is(seen.size, names('touchColor').length, 'different colours');
      ok(names('borderColor').every(n => names('touchColor').includes(n)), 'the same names');
    },
    'values that make no sense': w => {
      for (const bad of [null, undefined, '', 'x', NaN, Infinity, {}, [], -5, 1e9]) {
        w.setPrefs({ touchSize: bad, touchOpacity: bad, borderWidth: bad, fadeDuration: bad, touchColor: bad, borderColor: bad }); const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); const c = w.circles().pop();
        ok(c.frame[2] >= 20 && c.frame[2] <= 100 && c.alpha >= 0.1 && c.alpha <= 1 && c.layer.border >= 0 && c.layer.border <= 10, 'limits for ' + String(bad)); w.put(ENDED, t); w.pass(4); is(w.circles().length, 0, 'gone');
      }
      w.setPrefs({ touchColor: 'constructor', borderColor: '__proto__' }); w.put(BEGAN, w.touch(w.window(), 5, 5)); is(w.circles().length, 1, 'names of Object');
    },
    'without any stored setting the defaults of package.json hold': w => { for (const k of Object.keys(w.prefs)) delete w.prefs[k]; w.setPrefs({}); w.put(BEGAN, w.touch(w.window(), 5, 5)); const c = w.circles()[0]; is([c.frame[2], c.alpha * 100, c.layer.border, c.color.name === 'secondaryLabel' ? 'System' : ''], [defaults.touchSize, defaults.touchOpacity, defaults.borderWidth, defaults.touchColor], 'defaults'); },
    'the original method is called once per event, before anything else': w => {
      const t = w.touch(w.window(), 5, 5), before = w.messages; w.put(BEGAN, t); is(w.messagesAtOrig, before, 'first'); w.move(t, 9, 9); w.put(ENDED, t); w.send(w.event(null)); w.send(w.event([], 1)); w.broken = 'allTouches'; w.put(BEGAN, t); w.broken = null; w.turn(false); w.put(BEGAN, t); ok(w.calls.every(n => n === 1), 'calls: ' + w.calls); w.log.length = 0;
    },
    'events without touches cost one message': w => { is(w.send(w.event([], 1)), 1, 'messages'); is(w.send(w.event([], 3)), 1, 'messages'); is(w.windows.length, 0, 'windows'); },
    'an error leaves nothing behind, and five in a row end it': w => {
      const win = w.window(); for (const sel of ['setAnimationDuration:', 'addSubview:', 'setCenter:', 'convertPoint:toCoordinateSpace:']) { w.broken = sel; w.put(BEGAN, w.touch(win, 5, 5)); ok(!w.animationOpen(), 'animation closed'); w.broken = null; ok(w.circles().every(c => c.up.hidden), sel + ': nothing visible'); w.put(BEGAN, w.touch(win, 50, 50)); ok(w.circles().some(c => !c.up.hidden), sel + ': works again'); w.setPrefs({}); w.turn(false); w.turn(true); }
      w.broken = 'phase'; for (let i = 0; i < 9; i++) w.put(BEGAN, w.touch(win, 5, 5)); w.broken = null; is(w.put(BEGAN, w.touch(win, 5, 5)), 0, 'off'); ok(w.log.some(l => l.includes('too many errors')), 'says so'); w.setPrefs({}); w.put(BEGAN, w.touch(win, 5, 5)); ok(w.circles().some(c => !c.up.hidden), 'a setting starts it again'); w.log.length = 0;
    },
    'the window takes no touches and lies on the scene of the interface': w => {
      w.put(BEGAN, w.touch(w.window(), 5, 5)); const o = w.windows[0], c = w.circles()[0]; ok(!o.touchable && !o.layer.hit && !c.touchable && !c.layer.hit, 'passes touches on'); ok(o.scene === w.scenes[2], 'scene'); is(o.level, 100000000, 'level'); is(o.frame, [0, 0, 390, 844], 'frame'); ok(w.gone[0] === o && w.gone[1] === 'setHidden:' && w.gone[2] === 1, 'hidden when jinsb goes');
    },
    'no scene: no circle, no error': w => { const win = w.window(); w.scenes.length = 1; w.put(BEGAN, w.touch(win, 5, 5)); is(w.circles().length, 0, "circles"); },
    'another display, and a scene that is gone: a new window': w => {
      const tap = win => { const t = w.touch(win, 5, 5); w.put(BEGAN, t); w.put(ENDED, t); w.pass(1); }; const first = w.window(0), second = w.window(1); tap(first); tap(first); is(w.windows.length, 1, 'the same window'); tap(second); is(w.windows.length, 2, 'another display'); ok(w.windows[0].hidden && w.windows[1].scene === w.scenes[3], 'moved');
      w.scenes[3].state = -1; w.scenes.push(w.scenes[3]); w.scenes.splice(3, 1); tap(second); is(w.windows.length, 3, 'scene gone');
    },
    'the window is hidden after a while, and comes back': w => {
      const win = w.window(), tap = () => { const t = w.touch(win, 5, 5); w.put(BEGAN, t); w.pass(0.05); w.put(ENDED, t); w.pass(0.4); }; for (let i = 0; i < 100; i++) tap(); ok(w.timers.length <= 1, 'timers: ' + w.timers.length); ok(!w.windows[0].hidden, 'visible'); w.pass(12); ok(w.windows[0].hidden, 'hidden'); is(w.timers.length, 0, 'no timer is left'); is(w.circles().length, 0, 'no circle is left');
      w.put(BEGAN, w.touch(win, 5, 5)); w.pass(60); ok(!w.windows[0].hidden, 'not while a finger rests'); is(w.windows.length, 1, 'the same window');
    },
    'hidden by somebody else (lock screen): shown with the next touch': w => { const win = w.window(), t = w.touch(win, 5, 5); w.put(BEGAN, t); w.put(ENDED, t); w.pass(1); w.windows[0].hidden = true; w.put(BEGAN, w.touch(win, 5, 5)); ok(!w.windows[0].hidden, 'visible'); },
    'off and on again during a fade': w => { const win = w.window(), t = w.touch(win, 5, 5); w.put(BEGAN, t); w.put(ENDED, t); w.turn(false); w.turn(true); w.put(BEGAN, w.touch(win, 7, 7)); w.pass(1); is(w.circles().length, 1, 'circles'); },
    "a move costs seven messages, and one more where an object has to be compared": w => { const t = w.touch(w.window(), 5, 5); w.put(BEGAN, t); const n = w.move(t, 50, 50); ok(n <= (w.engine === "app" ? 8 : 7), 'messages: ' + n); },
    "without the private allowsHitTesting it goes on": w => { w.noHitTesting = true; w.put(BEGAN, w.touch(w.window(), 5, 5)); is(w.circles().length, 1, "circles"); },
  };

  for (const engine of ['resident', 'app']) {
    for (const [name, test] of Object.entries(tests)) {
      const w = makeWorld(engine, defaults); let error = null;
      try { w.start(source); test(w); is(clean(w), [], 'log'); } catch (e) { error = e.message; } results.push({ engine, name, error });
    }
    const w = makeWorld(engine, defaults); w.hookOK = false; let error = 'it started without its hook'; try { w.start(source); } catch (e) { error = /cannot be hooked/.test(e.message) ? null : e.message; } results.push({ engine, name: 'no hook: the script fails, so that jinsb says so', error });
  }
  return results;
}
root.runTests = runTests;
if (typeof module !== 'undefined' && typeof require !== 'undefined') {
  const fs = require('fs'), path = require('path'), { makeWorld } = require('./fake_springboard.js'), at = path.join(__dirname, '../../jinsb-source/tweaks/ShowMyTouches');
  const results = runTests(makeWorld, fs.readFileSync(path.join(at, 'tweak.js'), 'utf8'), JSON.parse(fs.readFileSync(path.join(at, 'package.json'), 'utf8')));
  for (const r of results) console.log((r.error ? 'FAIL ' : 'ok   ') + r.engine.padEnd(9) + r.name + (r.error ? '\n       ' + r.error : ''));
  const bad = results.filter(r => r.error).length; console.log(results.length - bad + ' passed, ' + bad + ' failed'); process.exitCode = bad ? 1 : 0;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
