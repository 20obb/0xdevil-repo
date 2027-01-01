// In a browser: load fake_term.js and this file, then await testTerm(source of tweak.js). -> [{ name, error }]
// (SSH is not in here: it needs a server. fake_term.js takes the address of a TCP bridge for that.)
(function (root) {
'use strict';
root.testTerm = async function (source) {
  const files = () => ({ var: { mobile: { Documents: { 'hello.txt': 'hello\nمرحبا\n', 'my file.txt': 'spaced', 'x.plist': 'bplist00zz', bin: Uint8Array.from([0, 1, 2, 255, 65, 66]), big: 'a'.repeat(199999) + 'é' + 'b'.repeat(50000), evil: 'A\x1b[31mB\x1b]0;t\x07C' }, Library: {}, closed: null } }, etc: { hosts: '127.0.0.1 localhost' } });
  const ok = (v, what) => { if (!v) throw new Error(what); }, shows = async (T, command, ...what) => { T.type('clear\n'); await T.until(() => !T.text().includes('clear')); T.type(command + '\n'); for (const s of what) await T.until(s); };
  const tests = {
    'files: ls, cd, cat, what is not there or not allowed': async T => {
      await shows(T, 'ls', 'Documents/', 'Library/'); await shows(T, 'ls -l /etc', '19B', '2027-01-15', 'hosts'); await shows(T, 'cat Documents/hello.txt', 'hello\n', 'مرحبا'); await shows(T, 'cat "Documents/my file.txt"', 'spaced'); await shows(T, 'cat Documents/my\\ file.txt', 'spaced'); await shows(T, 'cat Documents/x.plist', '"a": 1');
      await shows(T, 'cat Documents/bin', '00 01 02 ff 41 42', '....AB'); await shows(T, 'cat Documents', 'Is a folder'); await shows(T, 'cat nothing', 'No such file'); await shows(T, 'ls closed', 'iOS does not allow it'); await shows(T, 'cat closed', 'iOS does not allow it'); await shows(T, 'ls Documents/bin', 'Not a folder'); await shows(T, 'cd nothing', 'No such file');
      await shows(T, 'cd Documents/..//Library/../../../etc', '/etc $'); await shows(T, 'pwd', '/etc\n'); await shows(T, 'cat hosts', 'localhost'); await shows(T, 'cd', '/var/mobile $'); await shows(T, 'cd /../..', '/ $');
    },
    'a large file, cut in the middle of a letter': async T => { await shows(T, 'cat Documents/big', '48.8K more'); },
    'a file cannot write to the terminal': async T => { await shows(T, 'cat Documents/evil', 'A?[31mB?]0;t?C'); },
    'info, js, open, unknown commands': async T => { await shows(T, 'info', 'iPhone0,0', '50 %', '2 h 1 min'); await shows(T, 'js 6 * 7', '42'); await shows(T, 'js [1, "a b"]', '[1,"a b"]'); await shows(T, 'js nothing.x', 'error:'); await shows(T, 'open x', 'no such app'); await shows(T, 'sudo x', 'no such command'); await shows(T, 'constructor', 'no such command'); await shows(T, 'help', 'ssh user@host'); T.type('open com.apple.Preferences\n'); await T.until(() => T.windows[0].hidden); ok(T.opened.includes('com.apple.Preferences'), 'opened'); },
    'keys on the screen: shift, symbols, ctrl, delete, arrows': async T => { T.press('p', 'w', 'd', 'x', 'del', 'enter'); await T.until('\n/var/mobile\n'); T.press('shift', 'a', 'b', 'more', '#', 'more', '1'); await T.until('$ Ab#1'); T.press('ctrl', 'c'); await T.until('Ab#1^C'); T.press('up'); await T.until(() => T.text().endsWith('$ pwd')); T.press('down'); await T.until(() => T.text().endsWith('$')); T.press('space', 'enter'); await T.until(() => T.text().endsWith('$')); },
    'tab completes': async T => { T.type('cat Doc\t'); await T.until('Documents/'); T.type('my\t\n'); await T.until('spaced'); },
    'ssh: what is typed wrong, no network': async T => { await shows(T, 'ssh nobody', 'ssh user@host'); await shows(T, 'ssh a@b -p 99999', 'ssh user@host'); await shows(T, 'ssh a@b.invalid', 'could not connect'); T.type('pwd\n'); await T.until('/var/mobile\n'); ok(!T.log.some(l => /tick|handle/.test(l)), 'log: ' + T.log); },
    'locked: it does not open, and closes': async T => { T.locked = true; await T.until(() => T.windows[0].hidden); T.tap(); ok(T.windows[0].hidden, 'stays closed'); await T.until(() => !T.timers.size); T.locked = false; T.tap(); ok(!T.windows[0].hidden, 'opens again'); T.type('pwd\n'); await T.until('/var/mobile\n'); },
    'closed: no timer; the switch takes everything away': async T => { T.type('exit\n'); await T.until(() => T.windows[0].hidden && !T.timers.size); T.tap(); ok(T.timers.size === 1, 'one timer'); const old = T.frame; T.turn(false); ok(T.windows.every(w => w.hidden) && !T.timers.size && !old.isConnected, 'nothing left'); T.turn(true); ok(T.windows.length === 4 && !T.windows[3].hidden, 'back'); },
    'settings': async T => { const wide = T.text(); T.setPrefs({ font: 18, side: 'Left' }); ok(T.windows[1].f[0] === 4, 'side'); await T.until(() => T.frame.contentDocument.getElementById('out').style.fontSize === '18px'); ok(T.text() === wide, 'the text stays'); },
    'another window opens as before': async T => { let called = 0; T.hooks['UIWindow makeKeyAndVisible']({ isEqual_: () => false }, () => { called++; }); ok(called === 1, 'orig'); },
  };
  const results = []; for (const [name, test] of Object.entries(tests)) { const place = document.createElement('div'); document.body.append(place); let T, error = null; try { T = startTerm(source, { files: files(), parent: place }); T.tap(); await T.until('$'); await test(T); } catch (e) { error = e.message; } if (T) { for (const t of T.timers) clearInterval(t); } place.remove(); results.push({ name, error }); } return results;
};
})(window);
