// Terminal - a console over SpringBoard: look at files, and SSH to another computer. By 0xdevil, MIT.
//
// Two halves. PAGE is the terminal (screen, keyboard, commands, the SSH protocol) and runs in a WKWebView, in a process of
// its own. The rest runs in SpringBoard: the window, reading files, and the bare network connection, whose bytes it passes on.
// From the page to SpringBoard: document.title, which is looked at while the console is open. Back: evaluateJavaScript.
// It reads files and never writes them. It does not open while the device is locked.

// ==================================================== the page ====================================================
function PAGE(config) {
  'use strict';
  const $ = id => document.getElementById(id), utf8 = new TextEncoder(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  // ---- the bridge ----
  const asked = new Map(), queue = [], tabs = []; let number = 0, sent = 0, waiting = false, now = null, made = 0;
  function flush() { if (waiting || !queue.length) return; waiting = true; document.title = ++sent + ':' + toB64(utf8.encode(JSON.stringify(queue.splice(0, 50)))); }
  const post = m => { queue.push(m); flush(); }, ask = m => new Promise(r => { m.id = ++number; asked.set(m.id, r); post(m); });
  window.B = { on(m) {
    if (m.ack === sent) { waiting = false; flush(); }
    if (m.id) { const r = asked.get(m.id); asked.delete(m.id); if (r) r(m.r); }
    const net = m.tab && (tabs.find(t => t.id === m.tab) || {}).net; if (net) { if (m.rx && net.rx) net.rx(fromB64(m.rx)); if (m.tcp === 'open' && net.open) net.open(); if (m.tcp === 'closed' && net.end) net.end(m.why); }
    if (m.look) { config.look = m.look; dress(); } if (m.font) config.font = m.font; if (m.font || m.shown) now.fit();
  } };
  const make = (tag, name, ...inside) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...inside); return e; };
  const keep = { get: k => { try { return localStorage.getItem(k); } catch (e) { return keep[':' + k] || null; } }, set: (k, v) => { keep[':' + k] = v; try { localStorage.setItem(k, v); } catch (e) {} }, drop: k => { delete keep[':' + k]; try { localStorage.removeItem(k); } catch (e) {} } };
  const hosts = () => { try { return JSON.parse(keep.get('hosts')) || []; } catch (e) { return []; } }, remember = h => keep.set('hosts', JSON.stringify([h, ...hosts().filter(x => x !== h)].slice(0, 8)));      // (where, never the password)

  // ==== one terminal ====
  function Tab(id) {
  const history = make('div', 'back'), screen = make('div', 'screen'), out = make('div', 'term', history, screen), net = {}; let name = "Terminal"; $("stage").append(out);
  const tell = m => post(Object.assign(m, { tab: id }));
  // ---- the screen ---- (what xterm does, as far as shells, editors and top need it)
  const COLORS = Array.from({ length: 16 }, (_, i) => `var(--c${i})`);
  const colorOf = n => n < 16 ? COLORS[n] : n > 231 ? `rgb(${Array(3).fill((n - 232) * 10 + 8)})` : `rgb(${[(n - 16) / 36 | 0, ((n - 16) / 6 | 0) % 6, (n - 16) % 6].map(v => v ? v * 40 + 55 : 0)})`;
  const LINES = { j: '┘', k: '┐', l: '┌', m: '└', n: '┼', q: '─', t: '├', u: '┤', v: '┴', w: '┬', x: '│', a: '▒', '~': '·', '`': '◆' };
  let cols = 80, rows = 24, grid = [], other = null, saved = [0, 0, ''], x = 0, y = 0, top = 0, bottom = 23, css = '', pen = {}, cursor = true, appKeys = false, paste = false, drawing = false, wrap = false, state = '', args = '', painting = false;
  const back = [], dirty = new Set(), blank = () => Array.from({ length: cols }, () => [' ', pen.bg && !pen.r ? 'background:' + pen.bg : '']);
  let reply = () => {};
  function paint() {
    painting = false; const end = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
    const show = (div, line, at) => { div.textContent = ''; let run = '', was = null; const put = () => { if (!run) return; const s = document.createElement('span'); if (was) s.style.cssText = was; s.textContent = run; div.append(s); run = ''; };
      line.forEach(([c, s], i) => { if (i === at) s = (s || '') + ';background:var(--cursor);color:var(--bg)'; if (s !== was) { put(); was = s; } run += c; }); put(); return div; };
    for (const line of back.splice(0)) history.append(show(document.createElement('div'), line, -1)); while (history.childElementCount > 1000) history.firstChild.remove();
    while (screen.childElementCount > rows) screen.lastChild.remove(); while (screen.childElementCount < rows) { dirty.add(screen.childElementCount); screen.append(document.createElement('div')); }
    for (const r of dirty) if (r < rows) show(screen.children[r], grid[r], cursor && r === y ? Math.min(x, cols - 1) : -1); dirty.clear(); if (end) out.scrollTop = out.scrollHeight;
  }
  const soon = () => { if (!painting) { painting = true; requestAnimationFrame(paint); } }, all = () => { for (let r = 0; r < rows; r++) dirty.add(r); };
  function move(nx, ny) { dirty.add(y); x = Math.max(0, Math.min(cols - 1, nx)); y = Math.max(0, Math.min(rows - 1, ny)); dirty.add(y); wrap = false; }
  function scroll(n, from = top) {              // n > 0: up
    for (let i = Math.min(Math.abs(n), bottom - from + 1); i--;) if (n > 0) { const line = grid.splice(from, 1)[0]; grid.splice(bottom, 0, blank()); if (!from && !top && !other) { back.push(line); if (back.length > 1000) back.shift(); } } else { grid.splice(bottom, 1); grid.splice(from, 0, blank()); } all();
  }
  function down() { if (y === bottom) scroll(1); else move(x, y + 1); }
  function wipe(r, a, b) { const e = blank(); for (let i = a; i < b && i < cols; i++) grid[r][i] = e[i]; dirty.add(r); }
  function sgr(list) {
    const more = i => list[i + 1] === 5 ? [colorOf(list[i + 2] & 255), 2] : list[i + 1] === 2 ? [`rgb(${list[i + 2] & 255},${list[i + 3] & 255},${list[i + 4] & 255})`, 4] : [null, 0];
    for (let i = 0; i < list.length; i++) { const n = list[i]; if (!n) pen = {}; else if (n === 1) pen.b = 1; else if (n === 2) pen.d = 1; else if (n === 3) pen.i = 1; else if (n === 4) pen.u = 1; else if (n === 7) pen.r = 1; else if (n === 22) pen.b = pen.d = 0; else if (n === 23) pen.i = 0; else if (n === 24) pen.u = 0; else if (n === 27) pen.r = 0;
      else if (n === 38 || n === 48) { const [c, used] = more(i); pen[n === 38 ? 'fg' : 'bg'] = c; i += used; } else if (n === 39) pen.fg = null; else if (n === 49) pen.bg = null; else if (n >= 30 && n < 38) pen.fg = COLORS[n - 30]; else if (n >= 40 && n < 48) pen.bg = COLORS[n - 40]; else if (n >= 90 && n < 98) pen.fg = COLORS[n - 82]; else if (n >= 100 && n < 108) pen.bg = COLORS[n - 92]; }
    const [f, b] = pen.r ? [pen.bg || "var(--bg)", pen.fg || "var(--fg)"] : [pen.fg, pen.bg]; css = (f ? 'color:' + f + ';' : '') + (b ? 'background:' + b + ';' : '') + (pen.b ? 'font-weight:700;' : '') + (pen.d ? 'opacity:.6;' : '') + (pen.i ? 'font-style:italic;' : '') + (pen.u ? 'text-decoration:underline;' : '');
  }
  function mode(list, on) {
    for (const n of list) if (n === 1) appKeys = on; else if (n === 25) { cursor = on; dirty.add(y); } else if (n === 2004) paste = on;
      else if ((n === 1049 || n === 47 || n === 1047) && on !== !!other) { if (on) { other = { grid, at: [x, y] }; grid = Array.from({ length: rows }, blank); } else { grid = other.grid; const at = other.at; other = null; resize(cols, rows); move(...at); } top = 0; bottom = rows - 1; all(); }
  }
  function csi(c) {
    const own = args[0] === '?', list = args.replace(/^[?>=!]/, '').split(/[;:]/).map(n => parseInt(n, 10) || 0), n = Math.max(1, list[0]), m = list[0];
    if (/^[>=!]/.test(args)) return;
    if (c === 'm') sgr(list); else if (c === 'H' || c === 'f') move((list[1] || 1) - 1, n - 1); else if (c === 'A') move(x, Math.max(y >= top ? top : 0, y - n)); else if (c === 'B') move(x, Math.min(y <= bottom ? bottom : rows - 1, y + n)); else if (c === 'C') move(x + n, y); else if (c === 'D') move(x - n, y);
    else if (c === 'E') move(0, y + n); else if (c === 'F') move(0, y - n); else if (c === 'G' || c === '`') move(n - 1, y); else if (c === 'd') move(x, n - 1);
    else if (c === 'J') { if (m === 0) wipe(y, x, cols); else if (m === 1) wipe(y, 0, x + 1); for (let r = m === 0 ? y + 1 : 0; r < (m === 1 ? y : rows); r++) wipe(r, 0, cols); } else if (c === 'K') wipe(y, m === 0 ? x : 0, m === 1 ? x + 1 : cols);
    else if (c === 'L' || c === 'M') { if (y >= top && y <= bottom) scroll(c === 'L' ? -n : n, y); } else if (c === 'S') scroll(n); else if (c === 'T') scroll(-n); else if (c === 'X') wipe(y, x, x + n);
    else if (c === 'P') { grid[y].splice(x, Math.min(n, cols - x)); grid[y].push(...blank().slice(0, cols - grid[y].length)); dirty.add(y); } else if (c === '@') { grid[y].splice(x, 0, ...blank().slice(0, n)); grid[y].length = cols; dirty.add(y); }
    else if (c === 'r') { const b = list[1] || rows; if (n < b && b <= rows) { top = n - 1; bottom = b - 1; move(0, 0); } } else if (c === 'h' || c === 'l') { if (own) mode(list, c === 'h'); } else if (c === 's') saved = [x, y, css]; else if (c === 'u') { move(saved[0], saved[1]); }
    else if (c === 'n') { if (m === 6) reply(`\x1b[${y + 1};${x + 1}R`); else if (m === 5) reply('\x1b[0n'); } else if (c === 'c' && !own) reply('\x1b[?6c');
  }
  function write(text) {
    for (const c of text) {
      const k = c.codePointAt(0);
      if (state === 'osc') { if (c === '\x07' || c === '\\' && args === '\x1b') state = ''; args = c; continue; }
      if (k === 27) { state = 'esc'; args = ''; continue; }
      if (k < 32) { if (c === '\n' || k === 11 || k === 12) down(); else if (c === '\r') move(0, y); else if (c === '\b') move(x - 1, y); else if (c === '\t') move((x >> 3) + 1 << 3, y); continue; }
      if (state === 'esc') { state = ''; if (c === '[') state = 'csi'; else if (']P_^X'.includes(c)) state = 'osc'; else if ('()*+#%'.includes(c)) state = 'set' + c; else if (c === '7') saved = [x, y, css]; else if (c === '8') move(saved[0], saved[1]); else if (c === 'D') down(); else if (c === 'E') { move(0, y); down(); } else if (c === 'M') { if (y === top) scroll(-1); else move(x, y - 1); } else if (c === 'c') reset(); continue; }
      if (state === 'csi') { if (k >= 64 && k < 127) { state = ''; csi(c); } else if (args.length < 200) args += c; continue; }
      if (state.startsWith('set')) { if (state === 'set(') drawing = c === '0'; state = ''; continue; }
      if (k === 127 || k > 127 && k < 160 || /\p{Mn}/u.test(c)) continue;
      if (wrap) { move(0, y); down(); } grid[y][x] = [drawing && LINES[c] || c, css]; dirty.add(y); if (x === cols - 1) wrap = true; else x++;
    }
    soon();
  }
  function reset() { pen = {}; css = ''; other = null; top = 0; bottom = rows - 1; cursor = true; appKeys = paste = drawing = wrap = false; state = ''; grid = Array.from({ length: rows }, blank); move(0, 0); all(); soon(); }
  function resize(c, r) {
    const was = pen; pen = {}; const fix = (g, keep) => { while (g.length > r) { if (keep && y < g.length - 1 && y < r) g.pop(); else { const l = g.shift(); if (!other) back.push(l); if (keep) y = Math.max(0, y - 1); } } cols = c; while (g.length < r) g.push(blank()); g.forEach((l, i) => { g[i] = l.length > c ? l.slice(0, c) : l.concat(blank().slice(l.length)); }); };
    fix(grid, true); rows = r; pen = was; top = 0; bottom = r - 1; x = Math.min(x, c - 1); y = Math.min(y, r - 1); wrap = false; all(); soon();
  }
  function fit() {
    const ruler = $("measure"); out.style.fontSize = ruler.style.fontSize = config.font + "px"; const m = ruler.getBoundingClientRect(), s = getComputedStyle(out), c = Math.max(20, Math.floor((out.clientWidth - 12) / (m.width / 10))), r = Math.max(5, Math.floor((out.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / m.height)); if (!m.width || !out.clientHeight) return;
    if (c !== cols || r !== rows) { if (other) { const g = grid, o = other; grid = o.grid; resize(c, r); o.grid = grid; grid = g; } resize(c, r); if (session) session.size(); } out.scrollTop = out.scrollHeight; bar();
  }

  // ---- SSH ---- RFC 4253, 4252, 4254, 5656, 8332, 8731; the arithmetic is WebCrypto's
  let session = null;
  const S = crypto.subtle, cat = (...a) => { const r = new Uint8Array(a.reduce((n, b) => n + b.length, 0)); let i = 0; for (const b of a) { r.set(b, i); i += b.length; } return r; };
  const u32 = n => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n), str = v => { const b = typeof v === 'string' ? utf8.encode(v) : v; return cat(u32(b.length), b); }, sha = async b => new Uint8Array(await S.digest('SHA-256', b));
  const mpint = b => { let i = 0; while (i < b.length && !b[i]) i++; b = b.subarray(i); return str(b[0] & 128 ? cat([0], b) : b); }, url = b => toB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function reader(b) { let i = 0; const take = n => { if (n < 0 || i + n > b.length) throw new Error('the server sent a broken message'); return b.subarray(i, i += n); }, num = () => { const t = take(4); return (t[0] << 24 | t[1] << 16 | t[2] << 8 | t[3]) >>> 0; }, s = () => take(num()); return { byte: () => take(1)[0], skip: take, num, str: s, text: () => new TextDecoder().decode(s()), list: () => { const t = new TextDecoder().decode(s()); return t ? t.split(',') : []; } }; }
  const plain = t => t.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').replace(/\n/g, '\r\n');
  const KEX = ['curve25519-sha256', 'curve25519-sha256@libssh.org', 'ecdh-sha2-nistp256'], KEYS = ['ssh-ed25519', 'ecdsa-sha2-nistp256', 'rsa-sha2-512', 'rsa-sha2-256'], CIPHERS = ['aes256-ctr', 'aes128-ctr'], MACS = ['hmac-sha2-256'];
  async function genuine(alg, blob, sig, H) {   // did the owner of this key sign the exchange
    const k = reader(blob), s = reader(sig), type = k.text(), how = s.text(), value = s.str(); if (how !== alg || type !== (alg.startsWith('rsa') ? 'ssh-rsa' : alg)) return false;
    if (alg === 'ssh-ed25519') return S.verify('Ed25519', await S.importKey('raw', k.str(), 'Ed25519', false, ['verify']), value, H);
    if (alg === 'ecdsa-sha2-nistp256') { k.str(); const v = reader(value), full = () => { let b = v.str(); while (b.length > 32 && !b[0]) b = b.subarray(1); return cat(new Uint8Array(32 - b.length), b); }; return S.verify({ name: 'ECDSA', hash: 'SHA-256' }, await S.importKey('raw', k.str(), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), cat(full(), full()), H); }
    const cut = b => b[0] ? b : b.subarray(1), e = cut(k.str()), n = cut(k.str()); if (n.length < 256) throw new Error('the RSA key of the server is shorter than 2048 bits');
    return S.verify('RSASSA-PKCS1-v1_5', await S.importKey('jwk', { kty: 'RSA', e: url(e), n: url(n) }, { name: 'RSASSA-PKCS1-v1_5', hash: alg === 'rsa-sha2-512' ? 'SHA-512' : 'SHA-256' }, false, ['verify']), value, H);
  }

  async function ssh(user, host, port) {
    let input = new Uint8Array(0), wake = null, dead = null, opened = null, tx = null, rx = null, seqOut = 0, seqIn = 0, chain = Promise.resolve();
    const stir = () => { if (wake) { const w = wake; wake = null; w(); } };
    net.rx = b => { input = cat(input, b); stir(); }; net.open = () => opened && opened(); net.end = why => { dead = dead || why || 'the connection was closed'; stir(); if (opened) opened(); };
    const need = async n => { while (input.length < n) { if (dead) throw new Error(dead); await new Promise(r => { wake = r; }); } const r = input.slice(0, n); input = input.slice(n); return r; };
    const counter = (k, n) => { let v = k.iv + BigInt(n); const b = new Uint8Array(16); for (let i = 15; i >= 0; i--) { b[i] = Number(v & 255n); v >>= 8n; } return { name: 'AES-CTR', counter: b, length: 128 }; }, aes = async (k, b) => new Uint8Array(await S.encrypt(counter(k, k.blocks), k.key, b));
    const send = body => (chain = chain.then(async () => {
      const size = tx ? 16 : 8; let pad = size - (body.length + 5) % size; if (pad < 4) pad += size; let p = cat(u32(body.length + pad + 1), [pad], body, crypto.getRandomValues(new Uint8Array(pad)));
      if (tx) { const mac = new Uint8Array(await S.sign('HMAC', tx.mac, cat(u32(seqOut), p))), c = await aes(tx, p); tx.blocks += p.length / 16; p = cat(c, mac); } seqOut = seqOut + 1 >>> 0; tell({ t: "tx", d: toB64(p) });
    }));
    async function packet() {
      for (;;) {
        let p; if (!rx) { const h = await need(4), n = reader(h).num(); if (n > 262144 || n < 6) throw new Error('this is not an SSH server'); p = cat(h, await need(n)); }
        else { const first = await need(16), n = reader(await aes(rx, first)).num(); if (n > 262144 || n < 12 || (n + 4) % 16) throw new Error('the encrypted data does not fit'); const c = cat(first, await need(n - 12)), mac = await need(32); p = await aes(rx, c); rx.blocks += c.length / 16; if (!await S.verify('HMAC', rx.mac, mac, cat(u32(seqIn), p))) throw new Error('the encrypted data was changed on its way'); }
        seqIn = seqIn + 1 >>> 0; if (p[4] + 1 > p.length - 4) throw new Error('the server sent a broken message'); const b = p.slice(5, p.length - p[4]);
        if (b[0] === 1) { const r = reader(b.subarray(1)); r.num(); throw new Error('the server ended it: ' + plain(r.text())); } if (b[0] === 2 || b[0] === 4) continue; if (b[0] === 3) throw new Error('the server does not know a message'); return b;
      }
    }
    const expect = async code => { const b = await packet(); if (b[0] !== code) throw new Error('message ' + b[0] + ' came instead of ' + code); return reader(b.subarray(1)); };

    write(`Connecting to ${host}:${port}...\r\n`); tell({ t: "tcp", host, port });
    await Promise.race([new Promise(r => { opened = r; }), sleep(15000).then(() => { if (!dead && opened) dead = 'no answer after 15 seconds'; })]); opened = null; if (dead) throw new Error(dead);
    const mine = 'SSH-2.0-0xTerm_1.0', VC = utf8.encode(mine); tell({ t: "tx", d: btoa(mine + '\r\n') });
    let VS = null; for (let i = 0; i < 50 && !VS; i++) { const l = []; for (;;) { const c = (await need(1))[0]; if (c === 10) break; l.push(c); if (l.length > 1024) throw new Error('this is not an SSH server'); } const t = String.fromCharCode(...l).replace(/\r$/, ''); if (t.startsWith('SSH-')) { if (!/^SSH-(2\.0|1\.99)-/.test(t)) throw new Error('the server speaks ' + t); VS = Uint8Array.from(t, c => c.charCodeAt(0)); } } if (!VS) throw new Error('this is not an SSH server');

    const names = [KEX, KEYS, CIPHERS, CIPHERS, MACS, MACS, ['none'], ['none'], [], []], IC = cat([20], crypto.getRandomValues(new Uint8Array(16)), ...names.map(l => str(l.join(','))), [0], u32(0)); send(IC);
    const IS = await packet(); if (IS[0] !== 20) throw new Error('the server does not exchange keys'); const r = reader(IS.subarray(17)), theirs = names.map(() => r.list()), follows = r.byte();
    const [kex, keyType, cOut, cIn] = names.slice(0, 8).map((l, i) => { const hit = l.find(n => theirs[i].includes(n)); if (!hit) throw new Error(['key exchange', 'host key', 'cipher', 'cipher', 'MAC', 'MAC', 'compression', 'compression'][i] + ': nothing in common. The server has ' + theirs[i].join(', ')); return hit; }); if (follows && (theirs[0][0] !== kex || theirs[1][0] !== keyType)) await packet();
    const curve = kex.startsWith('curve') ? { name: 'X25519' } : { name: 'ECDH', namedCurve: 'P-256' }, pair = await S.generateKey(curve, false, ['deriveBits']), QC = new Uint8Array(await S.exportKey('raw', pair.publicKey)); send(cat([30], str(QC)));
    const a = await expect(31), KS = a.str(), QS = a.str(), sig = a.str(), K = new Uint8Array(await S.deriveBits({ name: curve.name, public: await S.importKey('raw', QS, curve, false, []) }, pair.privateKey, 256)); if (!K.some(b => b)) throw new Error('the key exchange failed');
    const k = mpint(K), H = await sha(cat(str(VC), str(VS), str(IC), str(IS), str(KS), str(QC), str(QS), k)); if (!await genuine(keyType, KS, sig, H)) throw new Error('the signature of the server is wrong');
    const print = 'SHA256:' + toB64(await sha(KS)).replace(/=+$/, ''), place = `host ${host}:${port}`, before = keep.get(place);
    if (before && before !== print) throw new Error(`THE KEY OF ${host} HAS CHANGED.\r\nSomebody may be between you and the server, or it was set up again.\r\nBefore: ${before}\r\nNow:    ${print}\r\nIf you know why, type: forget ${host}${port === 22 ? '' : ':' + port}`);
    if (!before) { write(`The server is not known yet. Its key (${keyType}) is\r\n${print}\r\n`); if (!/^y(es)?$/i.test(await line('Is that right? (yes/no) '))) throw new Error('not connected'); keep.set(place, print); }
    const derive = async (c, n) => (await sha(cat(k, H, utf8.encode(c), H))).subarray(0, n), keys = async (iv, key, mac, cipher) => ({ iv: (await derive(iv, 16)).reduce((v, b) => v << 8n | BigInt(b), 0n), blocks: 0, key: await S.importKey('raw', await derive(key, cipher === 'aes256-ctr' ? 32 : 16), 'AES-CTR', false, ['encrypt']), mac: await S.importKey('raw', await derive(mac, 32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) });
    const out = await keys('A', 'C', 'E', cOut), into = await keys('B', 'D', 'F', cIn); send([21]); chain = chain.then(() => { tx = out; }); await expect(21); rx = into;

    send(cat([5], str('ssh-userauth'))); await expect(6); const auth = (method, ...more) => send(cat([50], str(user), str('ssh-connection'), str(method), ...more));
    const answer = async () => { for (;;) { const b = await packet(); if (b[0] !== 53) return b; write(plain(reader(b.subarray(1)).text())); } };
    auth('none'); let b = await answer(), tries = 0;
    while (b[0] !== 52) {
      if (b[0] !== 51) throw new Error('the server answered the sign-in with message ' + b[0]); const ways = reader(b.subarray(1)).list(); if (tries++ === 3) throw new Error('the server did not accept it');
      if (tries > 1) write('Not accepted.\r\n');
      if (ways.includes('password')) { auth('password', [0], str(await line(`${user}@${host}'s password: `, true))); b = await answer(); if (b[0] === 60) throw new Error('the server wants a new password first: change it from another computer'); }
      else if (ways.includes('keyboard-interactive')) { auth('keyboard-interactive', str(''), str('')); b = await answer(); while (b[0] === 60) { const q = reader(b.subarray(1)), head = [q.text(), q.text()].filter(t => t); q.text(); for (const t of head) write(plain(t) + '\r\n'); const n = q.num(), said = []; for (let i = 0; i < n && i < 20; i++) { const t = plain(q.text()); said.push(str(await line(t, !q.byte()))); } send(cat([61], u32(said.length), ...said)); b = await answer(); } }
      else throw new Error('the server accepts only: ' + ways.join(', ') + '. Terminal signs in with a password');
    }

    send(cat([90], str('session'), u32(0), u32(1 << 20), u32(32768))); b = await packet(); while (b[0] === 80) b = await packet(); if (b[0] !== 91) throw new Error('the server gives no session');
    const c = reader(b.subarray(1)); c.num(); const channel = c.num(), to = u32(channel); let window = c.num(), used = 0, code = null; const most = Math.min(c.num(), 16384); let pending = new Uint8Array(0);
    const push = () => { while (pending.length && window > 0) { const n = Math.min(pending.length, window, most); send(cat([94], to, str(pending.slice(0, n)))); pending = pending.slice(n); window -= n; } }, request = (name, want, ...more) => send(cat([98], to, str(name), [want], ...more));
    request('pty-req', 1, str('xterm-256color'), u32(cols), u32(rows), u32(0), u32(0), str('')); request('shell', 1);
    name = host; remember(`${user}@${host}${port === 22 ? "" : ":" + port}`); bar();
    session = { key: t => { pending = cat(pending, utf8.encode(t)); push(); }, size: () => request('window-change', 0, u32(cols), u32(rows), u32(0), u32(0)), end: () => net.end('closed here') }; reply = session.key; const text = new TextDecoder();
    for (;;) {
      b = await packet(); const m = reader(b.subarray(1)), what = b[0];
      if (what === 94 || what === 95) { m.num(); if (what === 95) m.num(); const d = m.str(); write(text.decode(d, { stream: true })); used += d.length; if (used > 1 << 19) { send(cat([93], to, u32(used))); used = 0; } if ((used & 65535) < d.length) await sleep(0); }
      else if (what === 93) { m.num(); window += m.num(); push(); } else if (what === 97) { send(cat([97], to)); await chain; return code; } else if (what === 100) throw new Error('the server gives no shell');
      else if (what === 98) { m.num(); const name = m.text(), want = m.byte(); if (name === 'exit-status') code = m.num(); if (want) send(cat([100], to)); } else if (what === 80) { m.str(); if (m.byte()) send([82]); } else if (what === 90) { m.str(); send(cat([92], u32(m.num()), u32(1), str(''), str(''))); }
      else if (what === 20) throw new Error('the server wants new keys, which Terminal cannot do. Connect again');       // shortcut: no rekeying, add it when sessions of many gigabytes matter
    }
  }

  // ---- the commands ----
  let cwd = '/', prompt = null, typed = '', hiddenInput = false, past = [], at = 0, busy = false, early = [], held = false;       // early: what is typed before the prompt is there
  const late = () => { held = false; for (const k of early.splice(0)) key(k); };
  const line = (text, secret = false) => new Promise(done => { write(text); typed = ""; hiddenInput = secret; at = past.length; prompt = done; if (busy) early = []; else late(); });       // (never into a question of SSH: it could be the password)
  const resolve = p => { const parts = []; for (const s of ((p || '.')[0] === '/' ? p : cwd + '/' + (p || '.')).split('/')) if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); return '/' + parts.join('/'); };
  const words = t => (t.match(/"[^"]*"|'[^']*'|(?:\\.|[^\s"'])+/g) || []).map(w => /^["']/.test(w) ? w.slice(1, -1) : w.replace(/\\(.)/g, '$1')), say = t => write(String(t).replace(/\r?\n/g, '\r\n') + '\r\n'), size = n => n < 1024 ? n + 'B' : n < 1048576 ? (n / 1024).toFixed(1) + 'K' : n < 1073741824 ? (n / 1048576).toFixed(1) + 'M' : (n / 1073741824).toFixed(1) + 'G';
  const clean = t => t.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '?');
  const COMMANDS = {
    help: ['', 'this list', () => { for (const [n, [a, t]] of Object.entries(COMMANDS)) say(`\x1b[36m${(n + ' ' + a).padEnd(24)}\x1b[0m${t}`); say('tab completes a path, \u2191 brings back a command'); }],
    ls: ['[-l] [folder]', 'what is in a folder', async w => {
      const long = w.includes('-l'), p = resolve(w.filter(s => s !== '-l')[0]), r = await ask({ t: 'ls', path: p }); if (r.error) return say(`ls: ${p}: ${r.error}`);
      const name = e => (e.dir ? '\x1b[34;1m' : e.link ? '\x1b[36m' : '') + clean(e.name) + '\x1b[0m' + (e.dir ? '/' : ''); if (long) for (const e of r.list) say(`${(e.dir ? 'dir' : e.link ? 'link' : size(e.size)).padStart(8)}  ${e.time ? new Date(e.time).toISOString().slice(0, 16).replace('T', ' ') : ''.padEnd(16)}  ${name(e)}`);
      else { const w = Math.min(cols, Math.max(1, ...r.list.map(e => e.name.length)) + 3), n = Math.max(1, Math.floor(cols / w)); for (let i = 0; i < r.list.length; i += n) say(r.list.slice(i, i + n).map(e => name(e) + ' '.repeat(Math.max(1, w - e.name.length - (e.dir ? 1 : 0)))).join('')); } if (r.more) say(`... and ${r.more} more`); }],
    cd: ['[folder]', 'go to a folder', async w => { const p = resolve(w[0] || config.home), r = await ask({ t: 'ls', path: p, only: 1 }); if (r.error) say(`cd: ${p}: ${r.error}`); else cwd = p; }],
    pwd: ['', 'the folder you are in', () => say(cwd)],
    cat: ['<file>', 'show a file (text, plist, or the first bytes)', async w => { if (!w[0]) return say('cat <file>'); const p = resolve(w.join(' ')), r = await ask({ t: 'cat', path: p }); if (r.error) return say(`cat: ${p}: ${r.error}`);
      if (r.text !== undefined) say(r.text.split('\n').map(clean).join('\n')); else { const d = fromB64(r.bytes); for (let i = 0; i < d.length; i += 8) { const part = [...d.subarray(i, i + 8)]; say(i.toString(16).padStart(4, '0') + '  ' + part.map(v => v.toString(16).padStart(2, '0')).join(' ').padEnd(25) + part.map(v => v > 31 && v < 127 ? String.fromCharCode(v) : '.').join('')); } } if (r.more) say(`... ${size(r.more)} more`); }],
    info: ['', 'this device', async () => { for (const [k, v] of Object.entries(await ask({ t: 'info' }))) say(`\x1b[36m${k.padEnd(9)}\x1b[0m${v}`); }],
    open: ['<bundle id>', 'start an app', async w => { const r = await ask({ t: 'open', app: w[0] || '' }); if (r !== true) say(r || 'open: no such app'); }],
    js: ['<code>', 'run JavaScript in SpringBoard. A mistake can crash it', async (w, rest) => say(await ask({ t: 'js', code: rest }))],
    ssh: ['user@host [-p port]', 'sign in on another computer', async w => {
      const i = w.indexOf('-p'), given = i >= 0 ? w.splice(i, 2)[1] : null, m = /^([^@\s]+)@(\[[0-9a-f:]+\]|[^:\s\/]+)(?::(\d+))?$/i.exec(w[0] || ''), port = Number(given || m && m[3] || 22); if (!m || !(port > 0 && port < 65536)) return say('ssh user@host [-p port]');
      let end; try { const code = await ssh(m[1], m[2].replace(/[[\]]/g, '').toLowerCase(), port); end = 'Connection closed.' + (code ? ' (' + code + ')' : ''); } catch (e) { end = 'ssh: ' + (e.message || e.name || e); }
      session = null; name = "Terminal"; bar(); reply = () => {}; net.rx = net.end = net.open = null; tell({ t: "end" }); mode([1049], false); mode([1, 2004], false); sgr([0]); cursor = true; drawing = false; top = 0; bottom = rows - 1; write(`${x ? '\r\n' : ''}`); say(end); }],
    forget: ['<host[:port]>', 'forget the key of a server', w => { const h = (w[0] || '').toLowerCase(); keep.drop('host ' + (/:\d+$/.test(h) ? h : h + ':22')); say('forgotten: ' + h); }],
    clear: ['', 'empty the screen', () => { history.textContent = ""; back.length = 0; reset(); }],
    exit: ["", "close this tab", () => closeTab(self)],
  };
  async function shell() {
    write(`\x1b[1mTerminal\x1b[0m \x1b[90mtype help\x1b[0m\r\n`);
    for (;;) {
      const t = (await line(`\x1b[32m${cwd}\x1b[0m $ `)).trim(); if (!t) continue; if (past[past.length - 1] !== t) past.push(t);
      const [name, ...w] = words(t), c = Object.prototype.hasOwnProperty.call(COMMANDS, name) ? COMMANDS[name] : null; busy = true; try { if (c) await c[2](w, t.slice(name.length).trim()); else say(`${clean(name)}: no such command. This is not the shell of a Mac: type help`); } catch (e) { say(name + ': ' + e.message); } busy = false;
    }
  }
  async function complete() {
    const part = (/(?:\\.|[^\s])*$/.exec(typed) || [''])[0].replace(/\\(.)/g, '$1'), cut = part.lastIndexOf('/') + 1, r = await ask({ t: 'ls', path: resolve(part.slice(0, cut) || '.') }); if (r.error || !prompt) return;
    const hits = r.list.filter(e => e.name.startsWith(part.slice(cut))); if (!hits.length) return; let common = hits[0].name; for (const h of hits) while (!h.name.startsWith(common)) common = common.slice(0, -1);
    const add = (common.slice(part.length - cut) + (hits.length === 1 && hits[0].dir ? '/' : '')).replace(/[\s\\"']/g, '\\$&'); typed += add; write(clean(add));
  }
  const ARROWS = { up: 'A', down: 'B', right: 'C', left: 'D' };
  function key(k) {                               // a text, or the name of an arrow
    if (session) { session.key(ARROWS[k] ? (appKeys ? '\x1bO' : '\x1b[') + ARROWS[k] : k); return; }
    if (!prompt || held) { if (k === "\x03" && net.end) net.end("stopped"); else if (k !== "\x03" && early.length < 200) early.push(k); return; }
    if (k === '\r') { const p = prompt, t = typed; prompt = null; write('\r\n'); p(t); } else if (k === '\x7f') { if (typed) { const last = [...typed].pop(); typed = typed.slice(0, -last.length); if (!hiddenInput) write(x ? '\b \b' : `\x1b[A\x1b[${cols}G \x1b[${cols}G`); } }
    else if (k === '\x03') { write('^C\r\n'); const p = prompt; prompt = null; p(''); if (busy && net.end) net.end('stopped'); } else if (k === '\t') { if (!busy) { held = true; complete().finally(late); } } else if (k === '\x0c') { if (!busy) { const p = prompt; prompt = null; COMMANDS.clear[2](); p(''); } }
    else if (k === 'up' || k === 'down') { if (busy) return; at = Math.max(0, Math.min(past.length, at + (k === 'up' ? -1 : 1))); const back = [...typed].length; typed = past[at] || ''; write('\b \b'.repeat(Math.min(back, x)) + typed); } else if (!ARROWS[k] && !/[\x00-\x1f]/.test(k)) { typed += k; if (!hiddenInput) write(k); }
  }

  const self = { id, out, net, key, fit, name: () => name, size: () => cols + '×' + rows, text: () => [...history.children, ...screen.children].map(d => d.textContent.trimEnd()).join('\n').trimEnd(), run: t => { for (const k of t + '\r') key(k); }, stop: () => { if (net.end) net.end('closed here'); tell({ t: 'end' }); } };
  cwd = config.home; reset(); setTimeout(shell); return self;
  }

  // ==== the app around the terminals ====
  function bar() {
    if (!now) return; $('title').textContent = `${now.name()} — ${now.size()}`; const strip = $('tabs'); strip.hidden = tabs.length < 2; strip.textContent = '';
    if (tabs.length > 1) for (const t of tabs) { const b = make('button', t === now ? 'on' : '', t.name() + ' ' + t.size()), x = make('button', 'x', '✕'); x.setAttribute('aria-label', 'Close this tab'); b.onclick = () => show(t); x.onclick = () => closeTab(t); strip.append(make('div', '', b, x)); }
  }
  function show(t) { now = t; for (const o of tabs) o.out.classList.toggle('on', o === t); bar(); document.body.classList.toggle('many', tabs.length > 1); t.fit(); }
  function newTab() { if (tabs.length < 8) { const t = Tab(++made); tabs.push(t); show(t); } }
  function closeTab(t) { const i = tabs.indexOf(t); if (i < 0) return; t.stop(); t.out.remove(); tabs.splice(i, 1); if (tabs.length) show(t === now ? tabs[Math.min(i, tabs.length - 1)] : now); else { newTab(); post({ t: 'close' }); } }
  function dress() { document.documentElement.style.colorScheme = { Dark: 'dark', Light: 'light' }[config.look] || 'light dark'; }
  function menu(from, items) {
    const m = $('menu'), same = !m.hidden && m.dataset.of === from; m.hidden = same; if (same) return; m.dataset.of = from; m.className = 'glass ' + (from === 'grid' ? 'right' : ''); m.textContent = '';
    for (const [title, sub, go] of items) { const b = make('button', '', make('b', '', title), make('span', '', sub)); b.onclick = () => { m.hidden = true; go(); }; m.append(b); }
  }
  const type = t => () => now.run(t);
  $('cmd').onclick = () => menu('cmd', [['ls -l', 'what is in this folder', type('ls -l')], ['info', 'this iPhone', type('info')], ['help', 'all commands', type('help')], ['clear', 'empty the screen', type('clear')], ['Copy', 'the text of this tab', () => post({ t: 'copy', text: now.text() })], ['Close', 'hide Terminal; SSH goes on', () => post({ t: 'close' })]]);
  $('book').onclick = () => menu('book', [...hosts().map(h => [h, 'SSH', type('ssh ' + h)]), ...['/', '/System/Library', '/Applications', '/var/mobile'].map(p => [p, 'folder', type('cd ' + p)])]);
  $('plus').onclick = newTab; $('grid').onclick = () => menu('grid', [...tabs.map((t, i) => [`${i + 1}. ${t.name()}`, t.size(), () => show(t)]), ['New tab', '', newTab]]);
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#top')) $('menu').hidden = true; });

  // ---- the keyboard ---- of our own: the one of iOS may not come up over SpringBoard
  const END = ['.', ',', '?', '!', "'", 'del'], PAGES = { abc: [[...'qwertyuiop'], [...'asdfghjkl'], ['shift', ...'zxcvbnm', 'del'], ['123', 'space', 'enter']], 123: [[...'1234567890'], [...'-/:;()$&@"'], ['more', ...END], ['abc', 'space', 'enter']], more: [[...'[]{}#%^*+='], [...'_\\|~<>`$&@'], ['123', ...END], ['abc', 'space', 'enter']] };
  const ARROW = { left: '←', up: '↑', down: '↓', right: '→' }, FACE = { ...ARROW, shift: '⇧', del: '⌫', enter: '⏎', more: '#+=', abc: 'ABC', space: '', ctrl: 'control' }, SEND = { esc: '\x1b', tab: '\t', del: '\x7f', enter: '\r', space: ' ' };
  let shift = false, ctrl = false, page = 'abc', repeat = null;
  function press(k) {
    if (k === 'shift') { shift = !shift; keys(); return; } if (k === 'ctrl') { ctrl = !ctrl; keys(); return; } if (PAGES[k]) { page = k; keys(); return; }
    let t = SEND[k] || k; if (t.length === 1 && shift) t = t.toUpperCase(); if (ctrl && /^[a-z@[\\\]^_ ]$/i.test(t)) t = String.fromCharCode(t.toUpperCase().charCodeAt(0) & 31); now.key(t); if (shift || ctrl) { shift = ctrl = false; keys(); }
  }
  const button = (k, name = '') => { const b = make('button', name, FACE[k] !== undefined ? FACE[k] : shift && k.length === 1 ? k.toUpperCase() : k); b.dataset.k = k; b.setAttribute('aria-label', k); if (k === 'shift' && shift || k === 'ctrl' && ctrl) b.classList.add('on'); return b; };
  function keys() {
    $('keys').replaceChildren(...PAGES[page].map((r, i) => make('div', i === 1 && page === 'abc' ? 'in' : '', ...r.map(k => button(k, k === 'space' ? 'space' : k.length > 1 ? 'dark ' + (i === 3 ? 'wide' : '') : '')))));
    $('acc').replaceChildren(...['esc', 'ctrl', 'tab'].map(k => button(k, 'glass')), make('i'), ...Object.keys(ARROW).map(k => button(k, 'glass')));
  }
  const still = () => { clearTimeout(repeat); repeat = null; };
  for (const where of ['keys', 'acc']) $(where).addEventListener('pointerdown', e => { e.preventDefault(); still(); const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; press(k); if (k === 'del' || ARROW[k]) { const again = ms => { repeat = setTimeout(() => { press(k); again(60); }, ms); }; again(400); } });
  for (const n of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(n, still);
  document.addEventListener('keydown', e => { const named = { Enter: '\r', Backspace: '\x7f', Tab: '\t', Escape: '\x1b', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key]; if (e.metaKey || !named && e.key.length !== 1) return; e.preventDefault(); now.key(named || (e.ctrlKey && /^[a-z]$/i.test(e.key) ? String.fromCharCode(e.key.toUpperCase().charCodeAt(0) & 31) : e.key)); });
  let from = null; $('foot').addEventListener('pointerdown', e => { from = e.clientY; $('foot').setPointerCapture(e.pointerId); }); $('foot').addEventListener('pointermove', e => { if (from !== null && from - e.clientY > 40) { from = null; post({ t: 'close' }); } });       // up from the bottom, as with an app
  $('hide').onclick = () => post({ t: 'close' });
  const [t, , b] = config.insets; document.documentElement.style.setProperty('--top', Math.max(20, t) + 'px'); document.documentElement.style.setProperty('--end', b + 'px'); dress(); keys(); newTab(); new ResizeObserver(() => now.fit()).observe($('stage'));
}
const ICON = { cmd: '<path d="M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>', book: '<path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.500 2-1.500 5-2 9-1.500V5c-4-.5-7 0-9 1.500zm0 0V19"/>', plus: '<path d="M12 5v14M5 12h14"/>', grid: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M5 16a2 2 0 0 1-1-2V7a3 3 0 0 1 3-3h7a2 2 0 0 1 2 1"/>', hide: '<path d="M6 9l6 6 6-6"/>' };
const svg = (id, label) => `<button id="${id}" aria-label="${label}"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg></button>`;
// light-dark() follows the phone, or the setting. .glass is the real material of iOS where WebKit lets us have it, else one drawn here
const STYLE = `:root{color-scheme:light dark;--bg:light-dark(#fdfdfb,#0a0a0c);--fg:light-dark(#1c1c1e,#ececee);--dim:light-dark(#77777c,#98989f);--cursor:light-dark(#8e8e93,#a0a0a6);--key:light-dark(#fff,#6b6b70);--key2:light-dark(#b9bcc4,#434347);--pad:light-dark(rgba(209,211,217,.82),rgba(38,38,42,.78))}
:root{--c0:light-dark(#1c1c1e,#3a3a3c);--c1:light-dark(#c8281e,#ff6b6b);--c2:light-dark(#1f8a3b,#5fd787);--c3:light-dark(#9a6b00,#ffd75f);--c4:light-dark(#0a5fd0,#6cb6ff);--c5:light-dark(#9333b8,#d7a0ff);--c6:light-dark(#0b7c86,#5fd7d7);--c7:light-dark(#8a8a8e,#d8d8d8);--c8:light-dark(#77777c,#7c7c82);--c9:light-dark(#e0392e,#ff8f8f);--c10:light-dark(#2aa14b,#87ffaf);--c11:light-dark(#b07d00,#ffe787);--c12:light-dark(#2b7de9,#9ccfff);--c13:light-dark(#ab4fd0,#e5c0ff);--c14:light-dark(#1496a1,#87ffff);--c15:light-dark(#3a3a3c,#fff)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}[hidden]{display:none!important}html,body{margin:0;height:100%;overflow:hidden;background:var(--bg);color:var(--fg);-webkit-user-select:none;user-select:none}body{display:flex;flex-direction:column;font:16px -apple-system,system-ui,sans-serif}button{border:0;padding:0;margin:0;background:none;color:inherit;font:inherit}
.glass{background:light-dark(rgba(255,255,255,.5),rgba(120,120,130,.26));-webkit-backdrop-filter:blur(10px) saturate(1.9) brightness(1.06);backdrop-filter:blur(10px) saturate(1.9) brightness(1.06);box-shadow:inset 0 1px .5px light-dark(#fff,rgba(255,255,255,.42)),inset 0 -1px .5px light-dark(rgba(255,255,255,.7),rgba(255,255,255,.1)),inset 0 0 0 .5px light-dark(rgba(0,0,0,.05),rgba(255,255,255,.14)),0 4px 16px light-dark(rgba(0,0,0,.12),rgba(0,0,0,.4))}
@supports (-apple-visual-effect:-apple-system-glass-material){.glass{-apple-visual-effect:-apple-system-glass-material;background:none;-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none}}
#stage{position:relative;flex:1;min-height:0}#measure{position:absolute;visibility:hidden;white-space:pre}.term,#measure{font-family:Menlo,ui-monospace,Consolas,monospace;line-height:1.25}
.term{position:absolute;inset:0;display:none;overflow-y:auto;overscroll-behavior:contain;padding:calc(var(--top) + 54px) 6px 58px;-webkit-user-select:text;user-select:text}.term.on{display:block}.term::-webkit-scrollbar,#menu::-webkit-scrollbar{display:none}.many .term{padding-top:calc(var(--top) + 94px)}.term div div{white-space:pre;height:1.25em;overflow:hidden}
#top{position:absolute;z-index:2;top:var(--top);left:12px;right:12px;height:46px;display:flex;align-items:center;justify-content:space-between}#top>div{display:flex;border-radius:23px}#top button{width:46px;height:44px;display:grid;place-items:center}#title{flex:1;min-width:0;padding:0 8px;text-align:center;font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#top::before{content:"";position:absolute;z-index:-1;inset:calc(-1 * var(--top)) -12px -14px;pointer-events:none;background:linear-gradient(color-mix(in srgb,var(--bg) 92%,transparent) 62%,transparent)}
#tabs{position:absolute;z-index:2;top:calc(var(--top) + 52px);left:12px;right:12px;height:34px;display:flex;gap:2px;padding:3px;border-radius:17px}#tabs div{flex:1;min-width:0;display:flex;align-items:center;border-radius:14px}#tabs div:has(.on){background:light-dark(rgba(0,0,0,.09),rgba(255,255,255,.17))}#tabs button{flex:1;min-width:0;height:28px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#tabs .x{flex:none;width:28px;color:var(--dim)}
#menu{position:absolute;z-index:3;top:calc(var(--top) + 54px);left:12px;width:270px;max-height:60%;overflow-y:auto;padding:8px;border-radius:26px;-webkit-backdrop-filter:blur(30px) saturate(1.9);backdrop-filter:blur(30px) saturate(1.9)}#menu.right{left:auto;right:12px}#menu button{display:flex;flex-direction:column;width:100%;padding:9px 12px;border-radius:18px;text-align:left}#menu button:active{background:light-dark(rgba(0,0,0,.08),rgba(255,255,255,.14))}#menu b{font-weight:500}#menu span{font-size:12px;color:var(--dim)}
#acc{position:absolute;z-index:1;left:8px;right:8px;bottom:8px;display:flex;gap:6px;align-items:center}#acc i{flex:1}#acc button{height:42px;min-width:42px;padding:0 11px;border-radius:21px;font-size:15px}#acc .on{color:light-dark(#0a5fd0,#6cb6ff);font-weight:700}
#kb{position:relative;padding:9px 4px 0;border-radius:26px 26px 0 0;background:var(--pad);touch-action:none}#keys div{display:flex;justify-content:center;gap:6px;margin-bottom:11px}#keys .in{padding:0 5%}#keys button{flex:1;height:43px;border-radius:9px;background:var(--key);box-shadow:0 1px 0 light-dark(rgba(0,0,0,.28),rgba(0,0,0,.45));font-size:22px;font-weight:400}#keys .dark{flex:1.35;background:var(--key2);font-size:16px}#keys .wide{flex:2.4}#keys .space{flex:5}#keys .on{background:light-dark(#fff,#e8e8ea);color:#000}#keys button:active{opacity:.55}
#foot{position:relative;height:calc(38px + var(--end));margin-top:-4px;touch-action:none}#foot #hide{position:absolute;left:14px;top:0;width:44px;height:36px;color:var(--dim)}#foot s{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:var(--fg);opacity:.85}`;
const html = config => `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"><style>${STYLE}</style><body>
<div id="stage"><span id="measure">MMMMMMMMMM</span><div id="top"><div class="glass">${svg('cmd', 'Commands')}${svg('book', 'Places')}</div><span id="title"></span><div class="glass">${svg('plus', 'New tab')}${svg('grid', 'Tabs')}</div></div><div id="tabs" class="glass" hidden></div><div id="menu" class="glass" hidden></div><div id="acc"></div></div>
<div id="kb"><div id="keys"></div><div id="foot">${svg('hide', 'Hide Terminal')}<s></s></div></div><script>(${PAGE})(${JSON.stringify(config)})</script></body></html>`;

// ================================================= in SpringBoard =================================================
const LOGO = "iVBORw0KGgoAAAANSUhEUgAAAJwAAACcCAYAAACKuMJNAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAdESURBVHhe7d3rT5Z1HMfx35/g+Qzi+XwCbs4HQTQdzsYSBZEQF+Q8oA3NGYqazPCBjqgmGg5SMTcPpeFKNynFpnhAa0JtUA21DWtj9cD18Nt+10bL37fg4ob7y++++Tx4PRF+313b9d51uL2uG5WQkEwAUpT5DwC+pOLjkwhACoIDUQgORKm4uIUEIAXBgSgEB6JUbGwiAUhBcCAKwYEoFROTQABSEByIQnAgCsGBKBUdHU8AUhAciEJwIEpFRcURgBQEB6IQHIhSkZGxBCAFwYEoBAeiVEREDAFIQXAgCsGBKAQHopTHE00AUhAciEJwIEp5PFEEIEWFh0cRgBQEB6JUeHgkAUhBcCAKwYEoFRYWQQBSEByIQnAgCsGBKBUa6iEAKQgORCE4EKUWLAgnACnWB7do0RJavz7PYf4M/I+1wenQ6upu0IsXf/2jtfUX2r59J/td8B9q/vwwsk1y8mJqbf35pdj+rabmLEVERLN1YD8rg6uq+oRFZrp79z7FxSWytWA3K4N7+vRXFth/0UfB9PTVbD3YS82bF0o2iYiIYmF1paPjTyosfJvNATtZF5zW1fXb/9GnYXMO2MfK4MrLP2JBuXH9+jcUG5vA5oE9rAxOn1YbGu6zoNxobv6RVqxIYzPBDmru3AVko6SkRV5H9/z577Rly1Y2E/qftcFpHk8knT79KQvKrfLyD9lM6F9WB9dp7979zt2oGZQbly594YRrzoT+oebMmU/+IDMzyzlVmkG58fDh97RkyTI2E+T5TXCajkbHYwblho41J2c9mwmy/Co4LTw8wjlNmkG5VVLyHpsJctTs2fPIH5WUHGQxuXXq1Bnn+XpzJvie3wan5eW96fV1XUPDPUpMTGYzwbf8OjgtNfVVam7+gQXlxpMnzygjI4vNBN9Rs2bNJX8XGRlDV658xYJyo6PjD9q58x02E3wjIILrVFb2AQvKrRMnqtg86HsBFZy2bVuhc9Qyg3Kjvv5b52hpzoS+E3DBaWlpr1FLS88fcdL0Or3enAl9Q82cOYcCkX7nob7+FgvKDX2E3LhxM5sJvRewwXWqrKxiQblVVlbO5kHvBHxw2p49e72+rjt5sobNA++pGTNm00CwalWG87mbGZQbu3cXs3ngnQETnKZfK7xz5x4Lqjv6RsKcBd4ZUMFp+lW1s2fPsai6o2M1Z0HPqenTZ9FAor/Y+ObNnt+96nXmLOi5ARXc0qWp1NTU8/931WvMWeCdARPchg2bvH6ypKDgLTYPvKOmTZtJge7IkfdZRG7pteY88F5AB6df2rh48XMWkRv6c7uioj1sJvROwAaXlJRCjY3fsZDc0J/XrVy5ms2E3gvI4Nasyab2du+u13SkMTHxbCb0DTV16gwKJEVFu1lEbunTr37Rw5wJfSdggtOhVFefZhG5tW/fATYT+l5ABBcdHUe3b99lEbmhT72ZmdlsJviGmjJlOvmz5ctXUEvLTywkN5qammnx4mVsJviOXwe3efNWrx87qq39kkJDw9lM8C2/De748RMsIrcOHy5j80CGmjx5GvkT/V3/165dZxG5oY+G+qhozgQ5fhVcSspS57rLDMkNfZ2XmrqCzQRZfhNcfv4Gam//jYXkxo0b9c6R0ZwJ8tSkSVPJdgcPlrKI3KqqOuk8S2/OhP5hdXA6lAsXPmMRuaGv13btKmIzoX9ZG1xCwkJqbHzEQnKjre0ZpaWtZDOh/1kZnH7v4PFj724OdKQ6VnMm2EFNnDiFbHPs2McsJDf06Ve/qGHOA3tYGVxb21MWU3eKi/ezOb6i/9rNjh27qKKi0gqHDh2h/PxNzuM/5rbaxsrgzJi6oj8qyc5ex2b4Sm5uPl29+jXV1d2yTk3NOec7VcxttomaMGEy2cbtEU5f5+k/5muu95WUlFfYTrbN0aOVbLttYmVwFRXdX8NdvnzFeWfBXOtLpaWH2Q62kf7uYnPbbWFlcB5PVJd3qfpPGplrJOhTlrlzbZSbm8e23RYqJGQS2Ug/wXv+/MWXQnvw4BGtXfs6+10p1dVn2M61UVbWOrbttrA2uE46vPT0DOerFsyfSTtwoJTtXBslJCSxbbeF9cHZJDo63to71E76OtPcbpuo8eMnEriXnp5JtbXX2I62gb5D1R98m9tsEwTnhbCwSCooKKTy8qPOTu5vxcXvUk7OG2w7bYTgQBSCA1EqOHgCAUhBcCAKwYEoFRwcQgBSVFBQCAFIQXAgSgUFjScAKQgORCE4EKXGjQsmACkIDkQhOBCF4ECUGjs2iACkIDgQheBAlBozZhwBSEFwIArBgSg1evRYApCC4EAUggNRatSoMQQgBcGBKAQHohAciFIjR44mACkIDkQhOBClRowYRQBSEByIQnAgSg0fPpIApCA4EIXgQJQaNmwEAUhBcCAKwYEoBAei1NChwwlACoIDUQgORKkhQ4YRgBQEB6IQHIhSgwcPJQApCA5EITgQpQYNGkIAUhAciPob1xoLVWRRSSEAAAAASUVORK5CYII=";
const LEVEL = 1101, MOST = 200000, app = cls("UIApplication").sharedApplication(), files = cls("NSFileManager").defaultManager();
let panel = null, web = null, button = null, stopTick = null, last = "", turns = 0, isOn = true;
const number = (key, low, high, other) => { const n = Number(pref(key)); return n >= low && n <= high ? n : other; };
const tell = m => { if (web) web.evaluateJavaScript_completionHandler_("B.on(" + JSON.stringify(m) + ")", null); };
const textOf = data => cls("NSString").alloc().initWithData_encoding_(data, 4), decoded = s => cls("NSData").alloc().initWithBase64EncodedString_options_(s, 0);

function locked() {                                // when nothing can say it, it counts as locked
  try { const C = cls("SBLockScreenManager"), m = C && C.sharedInstance(); if (m && m.respondsToSelector_("isUILocked")) return !!m.isUILocked(); } catch (e) { }
  try { return !app.isProtectedDataAvailable(); } catch (e) { return true; }
}

// ---- files ---- only reading
function why(path) { return files.fileExistsAtPath_(path) ? "iOS does not allow it" : "No such file or directory"; }
function list({ path, only }) {
  const names = files.contentsOfDirectoryAtPath_error_(path, null); if (!names) { const a = files.attributesOfItemAtPath_error_(path, null); return { error: a && a.NSFileType !== "NSFileTypeDirectory" ? "Not a folder" : why(path) }; } if (only) return {};
  names.sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
  return { more: Math.max(0, names.length - 400), list: names.slice(0, 400).map(name => { const a = files.attributesOfItemAtPath_error_(path + "/" + name, null) || {}, d = a.NSFileModificationDate; return { name, dir: a.NSFileType === "NSFileTypeDirectory", link: a.NSFileType === "NSFileTypeSymbolicLink", size: Number(a.NSFileSize) || 0, time: d instanceof Date ? d.getTime() : 0 }; }) };
}
function show({ path }) {
  const a = files.attributesOfItemAtPath_error_(path, null); if (a && a.NSFileType === "NSFileTypeDirectory") return { error: "Is a folder" }; if (a && !["NSFileTypeRegular", "NSFileTypeSymbolicLink"].includes(a.NSFileType)) return { error: "Not a file" };       // (a pipe would wait for ever)
  const h = files.isReadableFileAtPath_(path) ? cls("NSFileHandle").fileHandleForReadingAtPath_(path) : null; if (!h) return { error: why(path) };
  const data = h.readDataOfLength_(MOST); h.closeFile(); const n = Number(data.length()), more = Math.max(0, (Number(a && a.NSFileSize) || 0) - n); if (!n) return { text: "" };
  const head = data.subdataWithRange_([0, Math.min(8, n)]); if (!more && (/\.(plist|strings)$/.test(path) || head.isEqual_(decoded("YnBsaXN0MDA=")))) { const p = cls("NSPropertyListSerialization").propertyListWithData_options_format_error_(data, 0, null, null); if (p) return { text: JSON.stringify(p, null, 2) || String(p) }; }
  for (let cut = 0; cut < (more ? 4 : 1); cut++) { const t = textOf(data.subdataWithRange_([0, n - cut])); if (typeof t === "string" && !t.includes("\0")) return { text: t, more }; }       // (the end may be in the middle of a letter)
  return { bytes: data.subdataWithRange_([0, Math.min(512, n)]).base64EncodedStringWithOptions_(0), more: Math.max(0, more + n - 512) };
}
function info() {
  const d = cls("UIDevice").currentDevice(), p = cls("NSProcessInfo").processInfo(), fs = files.attributesOfFileSystemForPath_error_("/var", null) || {}, g = n => (Number(n) / 1e9).toFixed(1) + " GB", was = d.isBatteryMonitoringEnabled(); d.setBatteryMonitoringEnabled_(true); const level = Number(d.batteryLevel()); d.setBatteryMonitoringEnabled_(was);
  const up = Number(p.systemUptime()); return { Model: device.model, iOS: device.system, Memory: g(p.physicalMemory()), Disk: g(fs.NSFileSystemFreeSize || 0) + " free of " + g(fs.NSFileSystemSize || 0), Battery: level < 0 ? "?" : Math.round(level * 100) + " %", "Up for": Math.floor(up / 3600) + " h " + Math.floor(up / 60 % 60) + " min", "I am": "mobile, as SpringBoard. Not root" };
}
function run({ code }) { try { const v = eval(code); return v === undefined ? "undefined" : typeof v === "string" ? v : v && v.__h !== undefined ? String(v) : String(JSON.stringify(v)); } catch (e) { return "error: " + e; } }

// ---- the network connections ---- one for each tab: a pair of CFStreams. Making one takes a C function, which only the engine in SpringBoard reaches
const links = new Map(), address = p => typeof p === "number" ? BigInt(p) : p.p;
function hangUp(tab) { for (const [k, t] of [...links]) if (tab === undefined || k === tab) { links.delete(k); for (const s of [t.input, t.output]) try { s.close(); } catch (e) { } } }
function connect({ tab, host, port }) {
  hangUp(tab); const T = typeof __jinsb === "undefined" ? null : __jinsb.tools; if (!T) { tell({ tab, tcp: "closed", why: "SSH needs \"Stay without jinsb\" (JinSB, first tab, gear)" }); return; }
  const cells = cls("NSMutableData").dataWithLength_(16), p = cells.mutableBytes(), cell = address(p), name = T.keep(String(host));
  T.C("CFStreamCreatePairWithSocketToHost", T.C("CFAllocatorGetDefault"), name.p, BigInt(port), cell, cell + 8n);
  const pair = cls("NSArray").arrayWithObjects_count_(p, 2), [input, output] = pair, kept = pair.map(s => T.keep(T.unwrap(s))); for (const k of kept) T.C("CFRelease", k.p);      // (ours came retained; the script holds them now)
  const loop = cls("NSRunLoop").mainRunLoop(); for (const s of pair) { s.scheduleInRunLoop_forMode_(loop, "kCFRunLoopCommonModes"); s.open(); } const buffer = cls("NSMutableData").dataWithLength_(32768);
  // Not read:maxLength: and write:maxLength: - their uint8_t * is encoded like a C string, and JinSB would make one out of the address
  links.set(tab, { input, output, buffer, out: [], open: false, name, read: () => Number(BigInt.asIntN(64, T.C("CFReadStreamRead", kept[0].p, address(buffer.mutableBytes()), 32768n))), write: (d, n) => Number(BigInt.asIntN(64, T.C("CFWriteStreamWrite", kept[1].p, address(d.bytes()), BigInt(n)))) });
}
function pump(tab, t) {
  const status = Number(t.input.streamStatus()); if (!t.open && status >= 2 && status <= 4 && t.output.hasSpaceAvailable()) { t.open = true; tell({ tab, tcp: "open" }); }
  while (t.out.length && t.output.hasSpaceAvailable()) { const d = t.out[0], n = Number(d.length()), w = t.write(d, n); if (w <= 0) break; if (w < n) { t.out[0] = d.subdataWithRange_([w, n - w]); break; } t.out.shift(); }
  for (let i = 0; i < 4 && t.input.hasBytesAvailable(); i++) { const n = t.read(); if (n <= 0) break; tell({ tab, rx: t.buffer.subdataWithRange_([0, n]).base64EncodedStringWithOptions_(0) }); }
  if (Number(t.input.streamStatus()) >= 5) { const e = t.input.streamError() || t.output.streamError(); hangUp(tab); tell({ tab, tcp: "closed", why: e ? e.localizedDescription() : null }); }
}

// ---- what the page asks for ----
const ASKED = { ls: list, cat: show, info, js: run, open: ({ app: id }) => !!id && !!cls("LSApplicationWorkspace").defaultWorkspace().openApplicationWithBundleIdentifier_(id) };
function handle(m) {
  if (m.t === "close") close(); else if (m.t === "tcp") connect(m); else if (m.t === "tx") { const t = links.get(m.tab); if (t) t.out.push(decoded(m.d)); } else if (m.t === "end") hangUp(m.tab); else if (m.t === "copy") cls("UIPasteboard").generalPasteboard().setString_(String(m.text));
  else if (ASKED[m.t]) { let r; try { r = ASKED[m.t](m); } catch (e) { r = { error: String(e) }; if (m.t === "open") r = String(e); } tell({ id: m.id, r }); if (m.t === "open" && r === true) close(); }
}
function tick() {
  if (++turns % 30 === 0 && !panel.isHidden() && locked()) close(true);
  const title = web.title(); if (title && title !== last) { last = title; const m = /^(\d+):([\w+\/=]+)$/.exec(title); if (m) { for (const one of JSON.parse(textOf(decoded(m[2])))) try { handle(one); } catch (e) { log(one.t + ": " + e); if (one.t === "tcp") { hangUp(one.tab); tell({ tab: one.tab, tcp: "closed", why: String(e) }); } } tell({ ack: Number(m[1]) }); } }
  for (const [tab, t] of [...links]) pump(tab, t); if (panel && panel.isHidden() && !links.size && stopTick) { stopTick(); stopTick = null; }       // closed, and no connection to keep
}

// ---- windows ----
function scene() {
  let best = null, most = -1; for (const s of app.connectedScenes().allObjects()) { if (!s.isKindOfClass_(cls("UIWindowScene"))) continue; const n = (s.activationState() === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0); if (n > most) { most = n; best = s; } } return best;
}
function window(frame, level) { const w = cls("UIWindow").alloc().initWithWindowScene_(scene()); w.setFrame_(frame); w.setWindowLevel_(level); w.setClipsToBounds_(true); whenGone(w, "setHidden:", 1); return w; }
function animate(seconds, change) { const V = cls("UIView"); V.beginAnimations_context_(null, null); try { V.setAnimationDuration_(seconds); change(); } finally { V.commitAnimations(); } }
let closing = false; const small = [0.9, 0, 0, 0.9, 0, 0], whole = [1, 0, 0, 1, 0, 0];
function close(atOnce) {
  if (!panel || panel.isHidden()) return; if (atOnce) { closing = false; panel.setHidden_(true); return; } if (closing) return; closing = true; const w = panel;
  animate(0.2, () => { w.setAlpha_(0); w.setTransform_(small); }); after(0.22, () => { if (closing && w === panel) { closing = false; w.setHidden_(true); } });
}
const settings = () => ({ font: number("font", 8, 20, 12), look: ["Dark", "Light"].includes(pref("look")) ? pref("look") : "System" });
function open() {
  if (!web) {
    let K = cls("WKWebView"); if (!K) { const b = cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/WebKit.framework"); if (b) b.load(); K = cls("WKWebView"); } if (!K) { log("no WebKit in SpringBoard"); return; }
    const b = panel.bounds(), i = panel.safeAreaInsets(), conf = cls("WKWebViewConfiguration").alloc().init(), prefs = conf.preferences(), v = K.alloc().initWithFrame_configuration_([0, 0, b[2], b[3]], conf), s = v.scrollView(); v.setOpaque_(false); v.setBackgroundColor_(cls("UIColor").clearColor()); s.setScrollEnabled_(false); s.setContentInsetAdjustmentBehavior_(2); panel.addSubview_(v);
    for (const o of [prefs, v]) if (o.respondsToSelector_("_setUseSystemAppearance:")) { o._setUseSystemAppearance_(true); log("glass of iOS"); break; }
    v.loadHTMLString_baseURL_(html({ ...settings(), home: "/var/mobile", insets: [i[0], i[1], i[2], i[3]] }), cls("NSURL").URLWithString_("https://0xterm.localhost/")); web = v; last = "";       // (https: without it the page gets no cryptography)
  }
  if (panel.isHidden() || closing) { closing = false; panel.setAlpha_(0); panel.setTransform_(small); panel.setHidden_(false); animate(0.25, () => { panel.setAlpha_(1); panel.setTransform_(whole); }); } tell({ shown: 1 });
  if (!stopTick) stopTick = every(0.03, () => { try { tick(); } catch (e) { log("tick: " + e); if (stopTick) { stopTick(); stopTick = null; } hangUp(); close(true); } });
}
function summon() { try { if (!panel) log("not ready yet"); else if (locked()) log("not while the device is locked"); else open(); } catch (e) { log("open: " + e); } }
const spot = (w, h) => [pref("side") === "Left" ? 6 : w - 58, Math.round(h * 0.6), 52, 52];
function put() {
  const [, , w, h] = cls("UIScreen").mainScreen().fixedCoordinateSpace().bounds(); if (!scene()) return false;
  panel = window([0, 0, w, h], LEVEL); panel.setBackgroundColor_(cls("UIColor").clearColor()); button = window(spot(w, h), LEVEL - 1); button.layer().setCornerRadius_(12);
  const logo = cls("UIImageView").alloc().initWithFrame_([0, 0, 52, 52]); logo.setImage_(cls("UIImage").imageWithData_scale_(decoded(LOGO), 3)); button.addSubview_(logo);
  button.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().initWithTarget_action_(panel, "makeKeyAndVisible")); button.setHidden_(pref("side") === "Hidden"); return true;       // (the tap calls our hook below)
}
function away() { hangUp(); closing = false; if (stopTick) { stopTick(); stopTick = null; } for (const w of [panel, button]) if (w) w.setHidden_(true); if (web) { web.stopLoading(); web.removeFromSuperview(); } panel = button = web = null; }

if (!hook("UIWindow", "makeKeyAndVisible", (self, orig) => { if (!panel || !self.isEqual_(panel)) orig(); else summon(); })) throw new Error("-[UIWindow makeKeyAndVisible] cannot be hooked here");

// ---- the icon on the Home Screen ---- a web clip named Terminal (docs/Terminal.md). Its tap opens the console instead of the page. Which of these
// methods this iOS uses is not known for sure, so each that exists is asked, and the log says which those are
const NAME = "Terminal", can = (o, sel) => !!o && typeof o === "object" && typeof o.respondsToSelector_ === "function" && !!o.respondsToSelector_(sel);
const ours = x => { const icon = can(x, "icon") ? x.icon() : x; return can(icon, "displayName") && String(icon.displayName()) === NAME; };
const taps = [["SBBookmarkIcon", "launchFromLocation:context:"], ["SBHIconManager", "iconTapped:"], ["SBIconView", "tapGestureDidChange:"], ["SBIconView", "_handleTap"]].filter(([c, sel]) => { const C = cls(c); return C && C.instancesRespondToSelector_(sel) && hook(c, sel, (self, orig, first) => {
  let mine = false; try { mine = isOn && (ours(self) || ours(first)) && !(can(self, "isEditing") && self.isEditing()) && !(sel.startsWith("tapG") && Number(first.state()) !== 3); } catch (e) { log("icon: " + e); }
  if (!mine) return orig(); summon(); return true;
}); });
log("Home Screen icon: " + (taps.map(t => t.join(" ")).join(", ") || "no way found on this iOS, use the button"));

function begin(left) { if (!isOn || panel) return; if (put()) log("ready"); else if (left) after(2, () => begin(left - 1)); else log("no scene for the window"); }
begin(5);
onPrefs(() => { tell(settings()); if (button) { const b = panel.bounds(); button.setFrame_(spot(b[2], b[3])); button.setHidden_(pref("side") === "Hidden"); } });
onSwitch(on => { isOn = on; if (on) begin(5); else away(); });
