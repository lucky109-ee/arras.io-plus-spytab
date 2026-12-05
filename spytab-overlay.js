/* arras.io+ spytab overlay (client-side rework).
 * Tap the "Spy" button (or hold Tab on desktop) to list players the client
 * already knows: leaderboard + on-screen name/score bars. The server stopped
 * broadcasting hidden-player data after the old experiment window, so this
 * rebuilds the spy view from local text draws. Touch + mouse friendly.
 */
(() => {
  'use strict';
  if (window.__spytab) return;
  window.__spytab = true;

  const players = new Map();
  let runs = [];
  let lastRuns = [];
  let hudScore = null, hudLevel = null;
  let holding = false;   // Tab held (desktop)
  let pinned = false;    // tap toggle (mobile + desktop)
  const now = () => performance.now();

  const scoreRe = /^\s*([\d,]+(?:\.\d+)?)\s*([kmb]?)\s*$/i;
  function parseScore(t) {
    const m = scoreRe.exec(t || '');
    if (!m) return null;
    return parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] || 1);
  }
  const STOP = new Set(['level', 'score', 'players', 'fps', 'ping', 'ms', 'spectators', 'leaderboard',
    'scoreboard', 'time', 'timer', 'wave', 'round', 'kills', 'deaths', 'kd', 'k/d', 'rank', 'team',
    'blue', 'red', 'green', 'purple', 'yellow', 'cyan', 'magenta', 'white', 'black', 'total']);
  function put(name, scoreText, src) {
    if (!name || name.length > 32 || parseScore(name) != null) return;
    if (STOP.has(name.toLowerCase())) return;
    const sc = parseScore(scoreText);
    const rec = players.get(name) || { name, score: 0, scoreText: '', src, seen: 0 };
    if (sc != null) { rec.score = sc; rec.scoreText = scoreText.trim(); }
    rec.src = src; rec.seen = now();
    players.set(name, rec);
  }
  function push(text, x, y, size) {
    if (typeof text === 'string' && text.trim()) runs.push({ text: text.trim(), x, y, size });
  }
  window.__spytabText = (s) => push(s, null, null, 0);   // WebGL glyph-run hook

  // Canvas2D text hook (positions available)
  const C2D = window.CanvasRenderingContext2D;
  if (C2D) for (const fn of ['fillText', 'strokeText']) {
    const orig = C2D.prototype[fn];
    C2D.prototype[fn] = function (text, x, y, ...rest) {
      try {
        if (typeof text === 'string' && /Ubuntu/i.test(this.font || '')) {
          const tr = this.getTransform ? this.getTransform() : null;
          const sx = tr ? tr.a * x + tr.c * y + tr.e : x;
          const sy = tr ? tr.b * x + tr.d * y + tr.f : y;
          const size = parseFloat((this.font.match(/(\d+(?:\.\d+)?)px/) || [])[1] || 16) * (tr ? Math.abs(tr.a) : 1);
          push(text, sx, sy, size);
        }
      } catch (e) {}
      return orig.call(this, text, x, y, ...rest);
    };
  }

  function harvest() {
    const rs = runs; runs = [];
    lastRuns = rs.slice(-200);
    for (let i = 0; i + 1 < rs.length; i++) {
      const t = rs[i].text, nx = rs[i + 1].text;
      if (/^score$/i.test(t)) { const v = parseScore(nx); if (v != null) hudScore = v; }
      if (/^level$/i.test(t)) { const v = parseInt(nx, 10); if (!isNaN(v)) hudLevel = v; }
    }
    if (!rs.length) return;
    const W = innerWidth, H = innerHeight;
    // 0) single run carrying "name <sep> score"
    for (const d of rs) {
      const m = /^(.{1,32}?)[\s:·|-]+([\d,]+(?:\.\d+)?[kmb]?)$/i.exec(d.text);
      if (m) put(m[1], m[2], 'combined');
    }
    // 1) position pairing (Canvas2D): score just below its name, same center
    for (let i = 0; i < rs.length; i++) {
      const a = rs[i];
      if (a.x == null || parseScore(a.text) != null) continue;
      for (let j = 0; j < rs.length; j++) {
        const b = rs[j];
        if (b.x == null || i === j || parseScore(b.text) == null) continue;
        if (Math.abs(a.x - b.x) < 6 && b.y > a.y && b.y - a.y < (a.size || 16) * 2.4) put(a.text, b.text, 'visible');
      }
    }
    // 2) draw-order adjacency (WebGL + fallback): name run then score run
    for (let i = 0; i + 1 < rs.length; i++) {
      const a = rs[i], b = rs[i + 1];
      if (parseScore(a.text) == null && parseScore(b.text) != null) put(a.text, b.text, 'visible');
    }
    // 3) leaderboard block (top-right): name then score on same row
    const lb = rs.filter(d => d.x != null && d.x > W * 0.7 && d.y < H * 0.45);
    for (const d of lb) {
      if (parseScore(d.text) == null) continue;
      const nm = lb.find(o => o !== d && parseScore(o.text) == null && Math.abs(o.y - d.y) < 5 && o.x < d.x);
      if (nm) put(nm.text, d.text, 'leaderboard');
    }
    const t = now();
    for (const [k, v] of players) if (t - v.seen > 20000) players.delete(k);
  }

  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((ts) => { harvest(); cb(ts); });
  setInterval(harvest, 500);

  // ---- panel ----
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483646;' +
    'min-width:300px;max-width:92vw;max-height:72vh;overflow:auto;background:rgba(18,18,18,.93);' +
    'color:#eee;font:bold 13px Ubuntu,sans-serif;border:2px solid #555;border-radius:6px;padding:8px 12px;' +
    'display:none;';
  const title = document.createElement('div');
  title.textContent = 'Spytab (client-side)';
  title.style.cssText = 'font-size:14px;margin-bottom:6px;color:#9fd;';
  const list = document.createElement('div');
  const note = document.createElement('div');
  note.style.cssText = 'margin-top:6px;font-weight:normal;font-size:11px;color:#999;';
  note.textContent = 'Players this client currently receives (leaderboard + on-screen). Off-screen / hidden builds are not broadcast.';
  panel.append(title, list, note);

  // ---- tap toggle button (touch friendly) ----
  const btn = document.createElement('div');
  btn.textContent = 'Spy';
  btn.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:2147483647;padding:12px 18px;' +
    'background:rgba(18,18,18,.9);color:#9fd;font:bold 15px Ubuntu,sans-serif;border:2px solid #555;' +
    'border-radius:10px;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation;';
  const root = document.body || document.documentElement;
  root.append(panel, btn);

  function render() {
    const rows = [...players.values()].sort((a, b) => b.score - a.score);
    list.textContent = '';
    if (!rows.length) {
      const d = document.createElement('div');
      d.textContent = 'No players seen yet.'; d.style.color = '#888';
      list.appendChild(d);
    }
    for (const r of rows.slice(0, 80)) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;gap:14px;padding:1px 0;';
      const n = document.createElement('span'); n.textContent = r.name;
      const s = document.createElement('span'); s.textContent = r.scoreText || String(Math.round(r.score));
      s.style.color = '#fc6';
      row.append(n, s); list.appendChild(row);
    }
  }
  function update() {
    const on = pinned || holding;
    panel.style.display = on ? 'block' : 'none';
    panel.style.pointerEvents = on ? 'auto' : 'none';
    btn.style.borderColor = pinned ? '#9fd' : '#555';
    if (on) render();
  }
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pinned = !pinned; update(); });
  btn.addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });

  addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); holding = true; update(); } }, true);
  addEventListener('keyup', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); holding = false; update(); } }, true);
  addEventListener('blur', () => { holding = false; update(); });
  setInterval(() => { if (pinned || holding) render(); }, 300);

  // debug aid for tuning against a real game
  window.__spytabDebug = {
    get runs() { return lastRuns; },
    get players() { return [...players.values()]; },
    get pinned() { return pinned; },
  };

  // ---- live gameplay broadcaster (push to local relay for OBS overlay) ----
  (function broadcast() {
    const URL_INGEST = 'ws://127.0.0.1:8790/?role=ingest';
    let ws = null, lastScore = null, lastLbKey = '', events = [];
    function snapshot() {
      const score = hudScore, level = hudLevel;
      const all = [...players.values()].sort((a, b) => b.score - a.score);
      const lb = all.filter(p => p.src === 'leaderboard').map(p => ({ name: p.name, scoreText: p.scoreText }));
      const pl = all.slice(0, 30).map(p => ({ name: p.name, scoreText: p.scoreText, src: p.src }));
      if (score != null && lastScore != null && score > lastScore) {
        events.push({ t: Date.now(), type: 'score', text: 'Score ' + lastScore + ' → ' + score });
      }
      if (score != null) lastScore = score;
      const key = lb.map(x => x.name).join(',');
      if (key && key !== lastLbKey) { events.push({ t: Date.now(), type: 'lb', text: 'Leaderboard changed' }); lastLbKey = key; }
      events = events.slice(-40);
      return { score, level, leaderboard: lb, players: pl, events };
    }
    function send() { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(snapshot())); } catch (e) {} } }
    function connect() {
      try { ws = new WebSocket(URL_INGEST); } catch (e) { setTimeout(connect, 3000); return; }
      ws.onopen = send;
      ws.onclose = () => setTimeout(connect, 3000);
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    }
    setInterval(send, 1000);
    connect();
  })();

  update();
})();
