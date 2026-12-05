/* arras.io+ spytab overlay (client-side rework).
 * Hold Tab to list players the client already knows: leaderboard + on-screen
 * name/score bars. The server stopped broadcasting hidden-player data after the
 * old experiment window, so this rebuilds the spy view from local text draws.
 * Works with both renderers: Canvas2D (positions) and WebGL (draw-order runs).
 */
(() => {
  'use strict';
  if (window.__spytab) return;
  window.__spytab = true;

  const players = new Map();
  let runs = [];           // ordered text runs for the current frame
  let holding = false;
  const now = () => performance.now();

  const scoreRe = /^\s*([\d,]+(?:\.\d+)?)\s*([kmb]?)\s*$/i;
  function parseScore(t) {
    const m = scoreRe.exec(t || '');
    if (!m) return null;
    return parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] || 1);
  }
  function put(name, scoreText, src) {
    if (!name || name.length > 32 || parseScore(name) != null) return;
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
    if (!rs.length) return;
    const W = innerWidth, H = innerHeight;
    // 1) position pairing (Canvas2D): score drawn just below its name, same center
    for (let i = 0; i < rs.length; i++) {
      const a = rs[i];
      if (a.x == null || parseScore(a.text) != null) continue;
      for (let j = 0; j < rs.length; j++) {
        const b = rs[j];
        if (b.x == null || i === j || parseScore(b.text) == null) continue;
        if (Math.abs(a.x - b.x) < 6 && b.y > a.y && b.y - a.y < (a.size || 16) * 2.4) {
          put(a.text, b.text, 'visible');
        }
      }
    }
    // 2) draw-order adjacency (WebGL + fallback): name run followed by score run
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

  // frame boundary: harvest previous frame's runs at each rAF tick
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((ts) => { harvest(); cb(ts); });
  setInterval(harvest, 500);

  // ---- panel ----
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
    'min-width:340px;max-width:480px;max-height:72vh;overflow:auto;background:rgba(18,18,18,.93);' +
    'color:#eee;font:bold 13px Ubuntu,sans-serif;border:2px solid #555;border-radius:6px;padding:8px 12px;' +
    'display:none;pointer-events:none;';
  const title = document.createElement('div');
  title.textContent = 'Spytab (client-side)';
  title.style.cssText = 'font-size:14px;margin-bottom:6px;color:#9fd;';
  const list = document.createElement('div');
  const note = document.createElement('div');
  note.style.cssText = 'margin-top:6px;font-weight:normal;font-size:11px;color:#999;';
  note.textContent = 'Lists players this client currently receives (leaderboard + on-screen). Off-screen / hidden builds are not broadcast by the server.';
  panel.append(title, list, note);
  (document.body || document.documentElement).appendChild(panel);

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
  function setHold(on) {
    holding = on;
    panel.style.display = on ? 'block' : 'none';
    if (on) render();
  }
  addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); if (!holding) setHold(true); } }, true);
  addEventListener('keyup', e => { if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); setHold(false); } }, true);
  addEventListener('blur', () => setHold(false));
  setInterval(() => { if (holding) render(); }, 300);
})();
