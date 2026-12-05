// ==UserScript==
// @name         arras.io+ loader (spytab rework)
// @namespace    https://github.com/vvaahhee/arras.io-plus
// @version      2.0.2-spytab.3
// @description  Loads arras.io+ at arras.io/+ with live gameplay broadcaster
// @author       vahe
// @icon         https://raw.githubusercontent.com/vvaahhee/arras.io-plus/main/icon.png
// @match        https://arras.io/+*
// @run-at       document-start
// @inject-into  page
// @noframes
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @downloadURL  none
// @updateURL    none
// ==/UserScript==

(() => {
  'use strict';
  const DIST = 'https://raw.githubusercontent.com/vvaahhee/arras.io-plus/main/dist/';

  const LOCK = [
    "default-src 'none'",
    "script-src 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com",
    "worker-src blob:",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com https://cdn.jsdelivr.net/npm/@fontsource/noto-emoji@5.3.2/ " +
      'https://cdn.jsdelivr.net/npm/twemoji-colr-font@15.0.3/',
    'img-src data: blob:',
    'media-src blob:',
    'connect-src https://arras.io:* wss://arras.io:* https://*.arras.io:* wss://*.arras.io:* https://*.uvwx.xyz:* ' +
      'wss://*.uvwx.xyz:* ws://127.0.0.1:* http://127.0.0.1:* https://raw.githubusercontent.com/vvaahhee/arras.io-plus/main/CHANGELOG.md blob: data:',
    'frame-src https://challenges.cloudflare.com',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');


  const OVERLAY = "/* arras.io+ spytab overlay (client-side rework).\n * Tap the \"Spy\" button (or hold Tab on desktop) to list players the client\n * already knows: leaderboard + on-screen name/score bars. The server stopped\n * broadcasting hidden-player data after the old experiment window, so this\n * rebuilds the spy view from local text draws. Touch + mouse friendly.\n */\n(() => {\n  'use strict';\n  if (window.__spytab) return;\n  window.__spytab = true;\n\n  const players = new Map();\n  let runs = [];\n  let lastRuns = [];\n  let hudScore = null, hudLevel = null;\n  let holding = false;   // Tab held (desktop)\n  let pinned = false;    // tap toggle (mobile + desktop)\n  const now = () => performance.now();\n\n  const scoreRe = /^\\s*([\\d,]+(?:\\.\\d+)?)\\s*([kmb]?)\\s*$/i;\n  function parseScore(t) {\n    const m = scoreRe.exec(t || '');\n    if (!m) return null;\n    return parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] || 1);\n  }\n  const STOP = new Set(['level', 'score', 'players', 'fps', 'ping', 'ms', 'spectators', 'leaderboard',\n    'scoreboard', 'time', 'timer', 'wave', 'round', 'kills', 'deaths', 'kd', 'k/d', 'rank', 'team',\n    'blue', 'red', 'green', 'purple', 'yellow', 'cyan', 'magenta', 'white', 'black', 'total']);\n  function put(name, scoreText, src) {\n    if (!name || name.length > 32 || parseScore(name) != null) return;\n    if (STOP.has(name.toLowerCase())) return;\n    const sc = parseScore(scoreText);\n    const rec = players.get(name) || { name, score: 0, scoreText: '', src, seen: 0 };\n    if (sc != null) { rec.score = sc; rec.scoreText = scoreText.trim(); }\n    rec.src = src; rec.seen = now();\n    players.set(name, rec);\n  }\n  function push(text, x, y, size) {\n    if (typeof text === 'string' && text.trim()) runs.push({ text: text.trim(), x, y, size });\n  }\n  window.__spytabText = (s) => push(s, null, null, 0);   // WebGL glyph-run hook\n\n  // Canvas2D text hook (positions available)\n  const C2D = window.CanvasRenderingContext2D;\n  if (C2D) for (const fn of ['fillText', 'strokeText']) {\n    const orig = C2D.prototype[fn];\n    C2D.prototype[fn] = function (text, x, y, ...rest) {\n      try {\n        if (typeof text === 'string' && /Ubuntu/i.test(this.font || '')) {\n          const tr = this.getTransform ? this.getTransform() : null;\n          const sx = tr ? tr.a * x + tr.c * y + tr.e : x;\n          const sy = tr ? tr.b * x + tr.d * y + tr.f : y;\n          const size = parseFloat((this.font.match(/(\\d+(?:\\.\\d+)?)px/) || [])[1] || 16) * (tr ? Math.abs(tr.a) : 1);\n          push(text, sx, sy, size);\n        }\n      } catch (e) {}\n      return orig.call(this, text, x, y, ...rest);\n    };\n  }\n\n  function harvest() {\n    const rs = runs; runs = [];\n    lastRuns = rs.slice(-200);\n    for (let i = 0; i + 1 < rs.length; i++) {\n      const t = rs[i].text, nx = rs[i + 1].text;\n      if (/^score$/i.test(t)) { const v = parseScore(nx); if (v != null) hudScore = v; }\n      if (/^level$/i.test(t)) { const v = parseInt(nx, 10); if (!isNaN(v)) hudLevel = v; }\n    }\n    if (!rs.length) return;\n    const W = innerWidth, H = innerHeight;\n    // 0) single run carrying \"name <sep> score\"\n    for (const d of rs) {\n      const m = /^(.{1,32}?)[\\s:·|-]+([\\d,]+(?:\\.\\d+)?[kmb]?)$/i.exec(d.text);\n      if (m) put(m[1], m[2], 'combined');\n    }\n    // 1) position pairing (Canvas2D): score just below its name, same center\n    for (let i = 0; i < rs.length; i++) {\n      const a = rs[i];\n      if (a.x == null || parseScore(a.text) != null) continue;\n      for (let j = 0; j < rs.length; j++) {\n        const b = rs[j];\n        if (b.x == null || i === j || parseScore(b.text) == null) continue;\n        if (Math.abs(a.x - b.x) < 6 && b.y > a.y && b.y - a.y < (a.size || 16) * 2.4) put(a.text, b.text, 'visible');\n      }\n    }\n    // 2) draw-order adjacency (WebGL + fallback): name run then score run\n    for (let i = 0; i + 1 < rs.length; i++) {\n      const a = rs[i], b = rs[i + 1];\n      if (parseScore(a.text) == null && parseScore(b.text) != null) put(a.text, b.text, 'visible');\n    }\n    // 3) leaderboard block (top-right): name then score on same row\n    const lb = rs.filter(d => d.x != null && d.x > W * 0.7 && d.y < H * 0.45);\n    for (const d of lb) {\n      if (parseScore(d.text) == null) continue;\n      const nm = lb.find(o => o !== d && parseScore(o.text) == null && Math.abs(o.y - d.y) < 5 && o.x < d.x);\n      if (nm) put(nm.text, d.text, 'leaderboard');\n    }\n    const t = now();\n    for (const [k, v] of players) if (t - v.seen > 20000) players.delete(k);\n  }\n\n  const raf = window.requestAnimationFrame.bind(window);\n  window.requestAnimationFrame = (cb) => raf((ts) => { harvest(); cb(ts); });\n  setInterval(harvest, 500);\n\n  // ---- panel ----\n  const panel = document.createElement('div');\n  panel.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483646;' +\n    'min-width:300px;max-width:92vw;max-height:72vh;overflow:auto;background:rgba(18,18,18,.93);' +\n    'color:#eee;font:bold 13px Ubuntu,sans-serif;border:2px solid #555;border-radius:6px;padding:8px 12px;' +\n    'display:none;';\n  const title = document.createElement('div');\n  title.textContent = 'Spytab (client-side)';\n  title.style.cssText = 'font-size:14px;margin-bottom:6px;color:#9fd;';\n  const list = document.createElement('div');\n  const note = document.createElement('div');\n  note.style.cssText = 'margin-top:6px;font-weight:normal;font-size:11px;color:#999;';\n  note.textContent = 'Players this client currently receives (leaderboard + on-screen). Off-screen / hidden builds are not broadcast.';\n  panel.append(title, list, note);\n\n  // ---- tap toggle button (touch friendly) ----\n  const btn = document.createElement('div');\n  btn.textContent = 'Spy';\n  btn.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:2147483647;padding:12px 18px;' +\n    'background:rgba(18,18,18,.9);color:#9fd;font:bold 15px Ubuntu,sans-serif;border:2px solid #555;' +\n    'border-radius:10px;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation;';\n  const root = document.body || document.documentElement;\n  root.append(panel, btn);\n\n  function render() {\n    const rows = [...players.values()].sort((a, b) => b.score - a.score);\n    list.textContent = '';\n    if (!rows.length) {\n      const d = document.createElement('div');\n      d.textContent = 'No players seen yet.'; d.style.color = '#888';\n      list.appendChild(d);\n    }\n    for (const r of rows.slice(0, 80)) {\n      const row = document.createElement('div');\n      row.style.cssText = 'display:flex;justify-content:space-between;gap:14px;padding:1px 0;';\n      const n = document.createElement('span'); n.textContent = r.name;\n      const s = document.createElement('span'); s.textContent = r.scoreText || String(Math.round(r.score));\n      s.style.color = '#fc6';\n      row.append(n, s); list.appendChild(row);\n    }\n  }\n  function update() {\n    const on = pinned || holding;\n    panel.style.display = on ? 'block' : 'none';\n    panel.style.pointerEvents = on ? 'auto' : 'none';\n    btn.style.borderColor = pinned ? '#9fd' : '#555';\n    if (on) render();\n  }\n  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pinned = !pinned; update(); });\n  btn.addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });\n\n  addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); holding = true; update(); } }, true);\n  addEventListener('keyup', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); holding = false; update(); } }, true);\n  addEventListener('blur', () => { holding = false; update(); });\n  setInterval(() => { if (pinned || holding) render(); }, 300);\n\n  // debug aid for tuning against a real game\n  window.__spytabDebug = {\n    get runs() { return lastRuns; },\n    get players() { return [...players.values()]; },\n    get pinned() { return pinned; },\n  };\n\n  // ---- live gameplay broadcaster (push to local relay for OBS overlay) ----\n  (function broadcast() {\n    const URL_INGEST = 'ws://127.0.0.1:8790/?role=ingest';\n    let ws = null, lastScore = null, lastLbKey = '', events = [];\n    function snapshot() {\n      const score = hudScore, level = hudLevel;\n      const all = [...players.values()].sort((a, b) => b.score - a.score);\n      const lb = all.filter(p => p.src === 'leaderboard').map(p => ({ name: p.name, scoreText: p.scoreText }));\n      const pl = all.slice(0, 30).map(p => ({ name: p.name, scoreText: p.scoreText, src: p.src }));\n      if (score != null && lastScore != null && score > lastScore) {\n        events.push({ t: Date.now(), type: 'score', text: 'Score ' + lastScore + ' → ' + score });\n      }\n      if (score != null) lastScore = score;\n      const key = lb.map(x => x.name).join(',');\n      if (key && key !== lastLbKey) { events.push({ t: Date.now(), type: 'lb', text: 'Leaderboard changed' }); lastLbKey = key; }\n      events = events.slice(-40);\n      return { score, level, leaderboard: lb, players: pl, events };\n    }\n    function send() { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(snapshot())); } catch (e) {} } }\n    function connect() {\n      try { ws = new WebSocket(URL_INGEST); } catch (e) { setTimeout(connect, 3000); return; }\n      ws.onopen = send;\n      ws.onclose = () => setTimeout(connect, 3000);\n      ws.onerror = () => { try { ws.close(); } catch (e) {} };\n    }\n    setInterval(send, 1000);\n    connect();\n  })();\n\n  update();\n})();";
  const inject = (page) => {
    // feed WebGL glyph-run strings to the overlay (the atlas hides positions)
    const m = page.match(/new Float32Array\(\w+\(\)\.buffer,/);
    if (m) {
      const fi = m.index;
      const head = page.lastIndexOf('=>{', fi);
      const sig = page.lastIndexOf(':', head);
      const params = page.slice(sig + 1, head).match(/\(([^)]*)\)/);
      if (params) {
        const p0 = params[1].split(',')[0].trim();
        const body = page.slice(head + 3, fi);
        const dec = body.match(new RegExp('(\\w+)\\(' + p0 + '\\)'));
        if (dec) {
          const hook = 'window.__spytabText&&window.__spytabText(' + dec[1] + '(' + p0 + '));';
          page = page.slice(0, head + 3) + hook + page.slice(head + 3);
        }
      }
    }
    const tag = '<script>' + OVERLAY + '</' + 'script>';
    if (page.includes('</head>')) page = page.replace('</head>', tag + '</head>');
    else page = tag + page;
    return page;
  };

  const write = (html) => {
    document.open();
    document.write(`<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${LOCK}">` + html);
    document.close();
  };
  write('<!DOCTYPE html><html style="background:#484848"><head><meta charset="utf-8"></head>' +
    '<body style="margin:0;padding-top:45vh;text-align:center;color:#d8d8d8;font:bold 16px Ubuntu,sans-serif"></body></html>');

  const db = (mode, act) => new Promise((resolve, reject) => {
    const open = indexedDB.open('client', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode), req = act(tx.objectStore('files'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
  const load = () => db('readonly', (s) => s.get('release')).catch(() => null);
  const save = (release) => db('readwrite', (s) => s.put(release, 'release'));

  const get = (url, responseType) => new Promise((resolve, reject) => GM_xmlhttpRequest({
    url, responseType, nocache: true,
    onload: (r) => r.status === 200 ? resolve(r.response) : reject(r.status),
    onerror: reject, ontimeout: reject,
  }));
  const latest = () => get(`${DIST}release.json?${Date.now()}`, 'json').then((r) => r.version);
  const unzip = async (file) => new Uint8Array(await new Response(
    new Response(await get(DIST + file, 'arraybuffer')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

  const download = async (version) => {
    const [page, wasm] = await Promise.all([unzip(`page-${version}.html.gz`), unzip(`app-${version}.wasm.gz`)]);
    let binary = '';
    for (let i = 0; i < wasm.length; i += 32768) binary += String.fromCharCode(...wasm.subarray(i, i + 32768));
    return { version, page: new TextDecoder().decode(page), wasm: btoa(binary) };
  };

  const newer = (a, b) => {
    const x = a.split('.'), y = b.split('.');
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] | 0) !== (y[i] | 0)) return (x[i] | 0) > (y[i] | 0);
    }
    return false;
  };

  const update = async (running) => {
    try {
      const saved = await load();
      if (!saved || !newer(saved.version, running)) {
        const version = await latest();
        if (!newer(version, running)) return setTimeout(update, 60000, running);
        await save(await download(version));
      }
      document.documentElement.setAttribute('data-update-ready', '');
      dispatchEvent(new Event('update-ready'));
    } catch {
      setTimeout(update, 60000, running);
    }
  };

  const start = (release) => {
    write(inject(release.page).replace('/*WASM*/null', () => JSON.stringify(release.wasm)));
    update(release.version);
  };

  const first = async () => {
    document.body.textContent = 'Downloading arras.io+...';
    try {
      const release = await download(await latest());
      await save(release).catch(() => {});
      start(release);
    } catch {
      setTimeout(first, 5000);
    }
  };

  load().then((release) => release ? start(release) : first());
})();
