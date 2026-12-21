// SVG rendering of a puzzle model plus the player's marks.
(function () {
  const CS = 64; // SudokuPad thicknesses/font sizes assume 64px cells.
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- colour handling for dark themes ----------
  function parseColor(c) {
    if (!c || typeof c !== 'string') return null;
    c = c.trim();
    let m = c.match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      let h = m[1];
      if (h.length <= 4) h = h.split('').map(x => x + x).join('');
      const n = [0, 2, 4, 6].map(i => i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255);
      return { r: n[0], g: n[1], b: n[2], a: n[3] / 255 };
    }
    m = c.match(/^rgba?\(([^)]+)\)$/i);
    if (m) { const p = m[1].split(',').map(parseFloat); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; }
    const named = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], blue: [0, 0, 255], green: [0, 128, 0], grey: [128, 128, 128], gray: [128, 128, 128] }[c.toLowerCase()];
    return named ? { r: named[0], g: named[1], b: named[2], a: 1 } : null;
  }
  const toRgba = ({ r, g, b, a }) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`;
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    if (!s) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  // In dark themes the puzzle's own colours are remapped: greys/black/white flip so that
  // black kropki dots, thermo bulbs etc. stay visible; strong colours are dimmed a little.
  let themeCtx = { dark: false, paper: [255, 255, 255], ink: [0, 0, 0] };
  function pc(c, fallback) {
    if (c === undefined || c === null || c === '') return fallback;
    if (c === 'none' || c === 'transparent') return 'none';
    const p = parseColor(c);
    if (!p) return c;
    if (!themeCtx.dark) return toRgba(p);
    let [h, s, l] = rgbToHsl(p.r, p.g, p.b);
    if (s < 0.18) {
      const t = 1 - l; // 0 => paper, 1 => ink
      const P = themeCtx.paper, I = themeCtx.ink;
      return toRgba({ r: P[0] + (I[0] - P[0]) * t, g: P[1] + (I[1] - P[1]) * t, b: P[2] + (I[2] - P[2]) * t, a: p.a });
    }
    l = l > 0.6 ? 0.25 + (l - 0.6) * 0.5 : l * 0.85;
    const [r, g, b] = hslToRgb(h, Math.min(1, s * 0.8), l);
    return toRgba({ r, g, b, a: p.a });
  }

  // ---------- static layers (puzzle clues) ----------
  const X = c => c * CS, Y = r => r * CS;

  // Quadruple circles (on a cell corner, holding up to four digits) are drawn a little smaller than
  // the puzzle data asks for, with the digits packed closer together.
  function quadAdjust(o) {
    if (!o.center || !o.rounded || o.text === undefined || o.text === '') return o;
    const [r, c] = o.center, w = o.width || 0, h = o.height || 0;
    if (Math.abs(r - Math.round(r)) > 0.05 || Math.abs(c - Math.round(c)) > 0.05) return o;
    if (w < 0.5 || w > 0.9 || Math.abs(w - h) > 0.05 || !/^[\d\s?,]+$/.test(String(o.text))) return o;
    const digits = String(o.text).replace(/[\s,]+/g, '');
    if (!digits.length || digits.length > 4) return o;
    const size = 0.56;
    return Object.assign({}, o, { width: size, height: size, text: digits, fontSize: [0, 14, 13.5, 12.5, 10.5][digits.length], quad: true });
  }

  function shape(o, layer) {
    o = quadAdjust(o);
    const cx = X(o.center[1]), cy = Y(o.center[0]);
    const w = (o.width || 0) * CS, h = (o.height || 0) * CS;
    let out = '';
    let fill = pc(o.backgroundColor, 'none');
    let stroke = pc(o.borderColor, 'none');
    // Kropki-style dots: small round black/white/grey clues keep their real colour in dark themes
    // (a flipped black dot would change the rule). Black dots get a light rim so they stay visible.
    const bg = parseColor(o.backgroundColor);
    if (themeCtx.dark && o.rounded && bg && bg.a > 0.5 && (o.width || 0) <= 0.5 && (o.height || 0) <= 0.5 && rgbToHsl(bg.r, bg.g, bg.b)[1] < 0.18) {
      fill = toRgba(bg);
      stroke = rgbToHsl(bg.r, bg.g, bg.b)[2] < 0.5 ? 'rgba(235,235,235,0.9)' : toRgba(parseColor(o.borderColor) || { r: 0, g: 0, b: 0, a: 1 });
    }
    const sw = o.borderSize !== undefined ? o.borderSize : (stroke !== 'none' ? 2 : 0);
    const op = o.opacity !== undefined ? ` opacity="${o.opacity}"` : '';
    if (w > 0 && h > 0 && (fill !== 'none' || stroke !== 'none')) {
      const transform = o.angle ? ` transform="rotate(${o.angle} ${cx} ${cy})"` : '';
      if (o.rounded) out += `<ellipse cx="${cx}" cy="${cy}" rx="${w / 2 - sw / 2}" ry="${h / 2 - sw / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${op}${transform}/>`;
      else out += `<rect x="${cx - w / 2 + sw / 2}" y="${cy - h / 2 + sw / 2}" width="${Math.max(0, w - sw)}" height="${Math.max(0, h - sw)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${op}${transform}/>`;
    }
    if (o.text !== undefined && o.text !== '') {
      const fs = o.fontSize || 16;
      const col = pc(o.color || o.textColor, 'var(--ink)');
      const textStroke = layer === 'overlay' && fill !== 'none' && (o.width || 0) < 0.4 ? '' : '';
      out += o.quad
        ? `<text ${centred(o.text, cx, cy, fs)} font-size="${fs}" fill="${col}" class="clue-text" letter-spacing="0.4">${esc(o.text)}</text>`
        : `<text x="${cx}" y="${cy}" font-size="${fs}" fill="${col}" text-anchor="middle" dominant-baseline="central" class="clue-text"${textStroke}>${esc(o.text)}</text>`;
    }
    return out;
  }

  function polyline(l) {
    const pts = l.wayPoints.map(p => `${X(p[1])},${Y(p[0])}`).join(' ');
    const col = pc(l.color, 'var(--ink)');
    const op = l.opacity !== undefined ? ` opacity="${l.opacity}"` : '';
    const dash = l['stroke-dasharray'] ? ` stroke-dasharray="${l['stroke-dasharray']}"` : '';
    return `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${l.thickness || 2}" stroke-linecap="${l['stroke-linecap'] || 'round'}" stroke-linejoin="${l['stroke-linejoin'] || 'round'}"${op}${dash}/>`;
  }

  function arrow(a) {
    let out = polyline(a);
    const p = a.wayPoints, n = p.length;
    if (n >= 2) {
      const [r1, c1] = p[n - 2], [r2, c2] = p[n - 1];
      const ang = Math.atan2(r2 - r1, c2 - c1), hl = (a.headLength || 0.3) * CS;
      const x = X(c2), y = Y(r2);
      const a1 = ang + Math.PI * 0.75, a2 = ang - Math.PI * 0.75;
      out += `<polyline points="${x + hl * Math.cos(a1)},${y + hl * Math.sin(a1)} ${x},${y} ${x + hl * Math.cos(a2)},${y + hl * Math.sin(a2)}" fill="none" stroke="${pc(a.color, 'var(--ink)')}" stroke-width="${a.thickness || 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return out;
  }

  // Dashed killer-cage outline inset from the cell borders.
  function cage(cg, model) {
    const set = new Set(cg.cells.map(([r, c]) => r + ',' + c));
    const inC = (r, c) => set.has(r + ',' + c);
    const d = 0.065 * CS;
    let segs = '';
    const dirs = [[-1, 0], [0, 1], [1, 0], [0, -1]];
    for (const [r, c] of cg.cells) {
      for (const [dr, dc] of dirs) {
        if (inC(r + dr, c + dc)) continue;
        // side runs perpendicular to (dr,dc); its ends point in directions p and -p
        const perp = dr ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        const ends = perp.map(([pr, pc2]) => {
          // corner position along the side
          let along;
          if (!inC(r + pr, c + pc2)) along = -d;           // convex corner: stop short
          else if (inC(r + pr + dr, c + pc2 + dc)) along = d; // concave corner: reach into neighbour
          else along = 0;                                      // straight continuation
          const baseR = r + 0.5 + dr * 0.5, baseC = c + 0.5 + dc * 0.5; // middle of the side
          const offR = -dr * d / CS, offC = -dc * d / CS;                  // inset
          return [baseR + offR + pr * (0.5 + along / CS), baseC + offC + pc2 * (0.5 + along / CS)];
        });
        segs += `M${X(ends[0][1])},${Y(ends[0][0])}L${X(ends[1][1])},${Y(ends[1][0])}`;
      }
    }
    const col = pc(cg.color, 'var(--cage)');
    let out = `<path d="${segs}" fill="none" stroke="${col}" stroke-width="1.6" stroke-dasharray="5 3.5" stroke-linecap="butt"/>`;
    if (cg.value) {
      const [r, c] = [...cg.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
      const x = X(c) + 3, y = Y(r) + 2, fs = 14, w = String(cg.value).length * fs * 0.58 + 3;
      out += `<rect x="${x - 1}" y="${y}" width="${w}" height="${fs + 1}" fill="var(--paper)"/>`;
      out += `<text x="${x + 0.5}" y="${y + fs * 0.5 + 1}" font-size="${fs}" fill="${pc(cg.textColor, 'var(--ink)')}" dominant-baseline="central" class="cage-text">${esc(cg.value)}</text>`;
    }
    return out;
  }

  function gridLines(m) {
    const { rows, cols, regionOf, playable } = m;
    const P = (r, c) => r >= 0 && c >= 0 && r < rows && c < cols && playable[r * cols + c];
    let thin = '', thick = '', outer = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!playable[i]) continue;
      // right and bottom edges between playable cells
      if (P(r, c + 1)) { const s = `M${X(c + 1)},${Y(r)}V${Y(r + 1)}`; if (regionOf[i] !== regionOf[i + 1]) thick += s; else thin += s; }
      if (P(r + 1, c)) { const s = `M${X(c)},${Y(r + 1)}H${X(c + 1)}`; if (regionOf[i] !== regionOf[i + cols]) thick += s; else thin += s; }
      // border edges
      if (!P(r - 1, c)) outer += `M${X(c)},${Y(r)}H${X(c + 1)}`;
      if (!P(r + 1, c)) outer += `M${X(c)},${Y(r + 1)}H${X(c + 1)}`;
      if (!P(r, c - 1)) outer += `M${X(c)},${Y(r)}V${Y(r + 1)}`;
      if (!P(r, c + 1)) outer += `M${X(c + 1)},${Y(r)}V${Y(r + 1)}`;
    }
    return `<path d="${thin}" stroke="var(--grid-line)" stroke-width="1" fill="none"/>` +
      `<path d="${thick}" stroke="var(--region-line)" stroke-width="3" fill="none" stroke-linecap="square"/>` +
      `<path d="${outer}" stroke="var(--region-line)" stroke-width="4" fill="none" stroke-linecap="square"/>`;
  }
  function paper(m) {
    let d = '';
    m.playable.forEach((p, i) => { if (p) d += `M${X(i % m.cols)},${Y(Math.floor(i / m.cols))}h${CS}v${CS}h${-CS}z`; });
    return `<path d="${d}" fill="var(--paper)"/>`;
  }

  function staticSvg(m) {
    const under = m.underlays.map(o => shape(o, 'underlay')).join('');
    const lines = m.lines.map(polyline).join('');
    const arrows = m.arrows.map(arrow).join('');
    const cages = m.cages.map(c => cage(c, m)).join('');
    const over = m.overlays.map(o => shape(o, 'overlay')).join('');
    return { under, above: lines + arrows, grid: gridLines(m), cages, over };
  }

  function viewBox(m, pad = 0.12) {
    const b = m.bounds;
    return [X(b.minC - pad), Y(b.minR - pad), X(b.maxC - b.minC + 2 * pad), Y(b.maxR - b.minR + 2 * pad)].join(' ');
  }

  // Full board: static clues are cached, dynamic layers are redrawn on every change.
  function createBoard(svg, model) {
    const st = staticSvg(model);
    svg.setAttribute('viewBox', viewBox(model));
    svg.innerHTML = `
      <defs class="l-paldefs"></defs>
      <defs>
        <filter id="err-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter>
      </defs>
      ${paper(model)}
      <g class="l-colours"></g>
      <g class="l-under">${st.under}</g>
      <g class="l-select"></g>
      <g class="l-errors"></g>
      <g class="l-lines">${st.above}</g>
      <g class="l-grid">${st.grid}</g>
      <g class="l-cages">${st.cages}</g>
      <g class="l-over">${st.over}</g>
      <g class="l-digits"></g>`;
    const L = name => svg.querySelector('.l-' + name);
    return { svg, model, slots: cornerSlots(model), layers: { paldefs: L('paldefs'), colours: L('colours'), select: L('select'), errors: L('errors'), digits: L('digits') } };
  }

  // ---------- corner-mark placement ----------
  // Corner marks go in CtC order (TL, TR, BL, BR, T, B, L, R). Any spot covered by a clue
  // (cage total, quadruple circle, kropki dot, X/V, other clue text...) is skipped and the next free
  // spot is used, with a few in-between spots as spares. Worked out once per puzzle.
  const CORNER_POS = [[0.2, 0.2], [0.2, 0.8], [0.8, 0.2], [0.8, 0.8], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]];
  const SPARE_POS = [[0.2, 0.35], [0.2, 0.65], [0.8, 0.35], [0.8, 0.65], [0.35, 0.2], [0.65, 0.2], [0.35, 0.8], [0.65, 0.8],
    [0.35, 0.35], [0.35, 0.65], [0.65, 0.35], [0.65, 0.65], [0.5, 0.5]];
  // Inside a killer cage the dashed outline runs near the cell edge, so marks sit further in.
  const pull = ([r, c]) => [0.5 + (r - 0.5) * 0.73, 0.5 + (c - 0.5) * 0.73];
  const MARK_HALF = [0.11, 0.085]; // half height / half width of a corner mark, in cells

  function obstacles(m) {
    const out = []; // {r, c, hr, hc, round} boxes in grid units
    m.cages.forEach(cg => {
      if (!cg.value || !cg.cells.length) return;
      const [r, c] = [...cg.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
      const w = (String(cg.value).length * 14 * 0.58 + 6) / CS, h = 19 / CS;
      out.push({ r: r + h / 2, c: c + w / 2, hr: h / 2, hc: w / 2 });
    });
    [...m.underlays, ...m.overlays].map(quadAdjust).forEach(o => {
      if (!o.center) return;
      const [r, c] = o.center, w = o.width || 0, h = o.height || 0, txt = o.text !== undefined && o.text !== '';
      if (w >= 0.9 || h >= 0.9) return;                          // cell-sized backgrounds: marks sit on top
      const centred = Math.abs(r - Math.floor(r) - 0.5) < 0.12 && Math.abs(c - Math.floor(c) - 0.5) < 0.12;
      if (centred && !txt) return;                                // bulbs, arrow circles, odd/even shapes
      if (!txt && Math.max(w, h) >= 0.5) return;                  // shading patches: marks sit on top
      let hr = h / 2, hc = w / 2;
      if (txt) { const fs = (o.fontSize || 16) / CS; hr = Math.max(hr, fs * 0.42); hc = Math.max(hc, String(o.text).length * fs * 0.3); }
      if (hr <= 0 || hc <= 0) return;
      out.push({ r, c, hr, hc, round: !!o.rounded && (!txt || !!o.quad) });
    });
    return out;
  }
  function blocked(obs, pr, pc) {
    const [mh, mw] = MARK_HALF;
    return obs.some(o => o.round
      ? ((pr - o.r) / (o.hr + mh)) ** 2 + ((pc - o.c) / (o.hc + mw)) ** 2 < 1
      : Math.abs(pr - o.r) < o.hr + mh && Math.abs(pc - o.c) < o.hc + mw);
  }
  function cornerSlots(m) {
    const obs = obstacles(m), caged = new Set();
    m.cages.forEach(cg => cg.cells.forEach(([r, c]) => caged.add(r * m.cols + c)));
    const slots = new Array(m.rows * m.cols);
    for (let i = 0; i < slots.length; i++) {
      if (!m.playable[i]) continue;
      const r = Math.floor(i / m.cols), c = i % m.cols, inCage = caged.has(i);
      const near = obs.filter(o => Math.abs(o.r - r - 0.5) < o.hr + 0.7 && Math.abs(o.c - c - 0.5) < o.hc + 0.7);
      const cand = [...CORNER_POS, ...SPARE_POS].map(p => inCage ? pull(p) : p);
      const free = [], busy = [];
      let stdBlocked = 0;
      cand.forEach((p, k) => { const b = near.length && blocked(near, r + p[0], c + p[1]); if (b && k < 8) stdBlocked++; (b ? busy : free).push(p); });
      slots[i] = { pos: free.concat(busy), cage: inCage, free: free.length, stdBlocked };
    }
    return slots;
  }

  function pie(cx, cy, colours) {
    const n = colours.length;
    if (n === 1) return `<rect x="${cx - CS / 2}" y="${cy - CS / 2}" width="${CS}" height="${CS}" fill="${colours[0]}"/>`;
    // Wedges clipped to the cell square, starting at the top-right like CtC.
    let out = `<clipPath id="cp${cx}_${cy}"><rect x="${cx - CS / 2}" y="${cy - CS / 2}" width="${CS}" height="${CS}"/></clipPath><g clip-path="url(#cp${cx}_${cy})">`;
    const R = CS;
    for (let k = 0; k < n; k++) {
      const a0 = -Math.PI / 3 + (2 * Math.PI * k) / n, a1 = a0 + (2 * Math.PI) / n;
      out += `<path d="M${cx},${cy}L${cx + R * Math.cos(a0)},${cy + R * Math.sin(a0)}A${R},${R} 0 0 1 ${cx + R * Math.cos(a1)},${cy + R * Math.sin(a1)}Z" fill="${colours[k]}"/>`;
    }
    return out + '</g>';
  }

  // ---------- true centring of digits ----------
  // Fonts place digits slightly off the middle of their line box, so the ink of each digit is
  // measured once per font (canvas text metrics) and the text is positioned so the ink is centred.
  const metricCache = {};
  function digitFont() {
    const f = getComputedStyle(document.documentElement).getPropertyValue('--digit-font').trim();
    return f || 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  }
  function glyph(ch, weight) {
    const fam = digitFont(), key = fam + '|' + weight + '|' + ch;
    if (metricCache[key]) return metricCache[key];
    let g = { dx: 0, dy: 0.36 };
    try {
      const ctx = (glyph.cv || (glyph.cv = document.createElement('canvas'))).getContext('2d');
      ctx.font = `${weight} 100px ${fam}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const m = ctx.measureText(ch);
      if (m.actualBoundingBoxAscent !== undefined && m.actualBoundingBoxAscent > 0) {
        // ink spans x: [-left, right], y: [-ascent, descent] relative to the left baseline point
        g = { dx: -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 200, dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 200 };
      }
    } catch (e) { /* keep defaults */ }
    return (metricCache[key] = g);
  }
  // <text> attributes that centre the ink of string s (font size fs) on (cx, cy).
  function centred(s, cx, cy, fs, weight = 400) {
    const str = String(s);
    if (str.length === 1) { const g = glyph(str, weight); return `x="${(cx + g.dx * fs).toFixed(2)}" y="${(cy + g.dy * fs).toFixed(2)}"`; }
    // several digits: centre horizontally by advance, vertically by the digits' common height
    const g = glyph('0123456789', weight);
    return `x="${cx}" y="${(cy + g.dy * fs).toFixed(2)}" text-anchor="middle"`;
  }
  function clearMetrics() { for (const k in metricCache) delete metricCache[k]; }

  // state: {cells:[{v,corner,centre,colours}], selected:Set, errors:Set, highlightDigit}
  function drawDynamic(board, state, opts) {
    const { model, layers } = board;
    const { cols, givens } = model;
    let col = '', sel = '', err = '', dig = '';
    const palette = opts.palette, hd = opts.highlightDigit || 0;
    state.cells.forEach((cell, i) => {
      const r = Math.floor(i / cols), c = i % cols, x = X(c), y = Y(r), cx = x + CS / 2, cy = y + CS / 2;
      if (cell.colours && cell.colours.length) col += pie(cx, cy, cell.colours.map(k => palette[k] || '#ccc'));
      const given = givens[i];
      const v = given || cell.v;
      if (hd && !state.selected.has(i)) {
        const hl = v === hd ? 'var(--hl-same)' : (!v && ((cell.corner || []).includes(hd) || (cell.centre || []).includes(hd))) ? 'var(--hl-mark)' : '';
        if (hl) err += `<rect x="${x}" y="${y}" width="${CS}" height="${CS}" fill="${hl}" opacity="0.14"/>` +
          `<rect x="${x + 6}" y="${y + 6}" width="${CS - 12}" height="${CS - 12}" rx="12" fill="none" stroke="${hl}" stroke-width="4" opacity="0.85" filter="url(#err-glow)"/>`;
      }
      if (opts.peers && opts.peers.has(i) && !state.selected.has(i)) sel += `<rect x="${x}" y="${y}" width="${CS}" height="${CS}" fill="var(--peer)"/>`;
      if (state.errors.has(i)) {
        err += `<rect x="${x}" y="${y}" width="${CS}" height="${CS}" fill="var(--error)" opacity="0.12"/>` +
               `<rect class="err-glow" x="${x + 6}" y="${y + 6}" width="${CS - 12}" height="${CS - 12}" rx="12" fill="none" stroke="var(--error)" stroke-width="4" filter="url(#err-glow)"/>`;
      }
      if (v) {
        const cls = given ? 'd-given' : (state.errors.has(i) ? 'd-user d-err' : 'd-user');
        dig += `<text ${centred(v, cx, cy, 40, given ? 500 : 400)} class="${cls}">${v}</text>`;
      } else {
        if (cell.centre && cell.centre.length) {
          const s = cell.centre.join('');
          const fs = s.length <= 4 ? 17 : s.length <= 6 ? 14 : 11.5;
          dig += `<text ${centred(s, cx, cy, fs)} class="d-centre" font-size="${fs}">${s}</text>`;
        }
        if (cell.corner && cell.corner.length) {
          cell.corner.forEach((d, k) => {
            const sl = board.slots[i] || { pos: CORNER_POS, cage: false }, pos = sl.pos, inCage = sl.cage;
            const [pr, pcx] = pos[k] || pos[pos.length - 1];
            dig += `<text ${centred(d, x + pcx * CS, y + pr * CS, inCage ? 15 : 16.5)} class="d-corner${inCage ? ' d-corner-cage' : ''}">${d}</text>`;
          });
        }
      }
    });
    // Selection: tinted cells plus an outline around the selected area.
    const s = state.selected;
    let outline = '';
    s.forEach(i => {
      const r = Math.floor(i / cols), c = i % cols, x = X(c), y = Y(r);
      sel += `<rect x="${x}" y="${y}" width="${CS}" height="${CS}" fill="var(--select)"/>`;
      const inset = 3;
      if (r === 0 || !s.has(i - cols)) outline += `M${x},${y + inset}H${x + CS}`;
      if (r === model.rows - 1 || !s.has(i + cols)) outline += `M${x},${y + CS - inset}H${x + CS}`;
      if (c === 0 || !s.has(i - 1)) outline += `M${x + inset},${y}V${y + CS}`;
      if (c === cols - 1 || !s.has(i + 1)) outline += `M${x + CS - inset},${y}V${y + CS}`;
    });
    if (outline) sel += `<path d="${outline}" stroke="var(--select-edge)" stroke-width="6" fill="none"/>`;
    if (layers.paldefs.dataset.v !== (opts.defs || '')) { layers.paldefs.innerHTML = opts.defs || ''; layers.paldefs.dataset.v = opts.defs || ''; }
    layers.colours.innerHTML = col;
    layers.select.innerHTML = sel;
    layers.errors.innerHTML = err;
    layers.digits.innerHTML = dig;
  }

  // Small static preview for library cards.
  function thumbnail(model) {
    const st = staticSvg(model);
    let dig = '';
    model.givens.forEach((v, i) => { if (v) dig += `<text ${centred(v, X(i % model.cols) + CS / 2, Y(Math.floor(i / model.cols)) + CS / 2, 40, 500)} class="d-given">${v}</text>`; });
    return `<svg viewBox="${viewBox(model, 0.08)}" xmlns="${NS}">${paper(model)}${st.under}${st.above}${st.grid}${st.cages}${st.over}${dig}</svg>`;
  }

  function cellFromEvent(board, evt) {
    const pt = board.svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    const p = pt.matrixTransform(board.svg.getScreenCTM().inverse());
    const c = Math.floor(p.x / CS), r = Math.floor(p.y / CS);
    if (r < 0 || c < 0 || r >= board.model.rows || c >= board.model.cols || !board.model.playable[r * board.model.cols + c]) return -1;
    // Ignore the outer rim of a cell while dragging diagonally (easier selection, like CtC).
    if (evt.type === 'pointermove') {
      const fx = p.x / CS - c, fy = p.y / CS - r;
      if (Math.min(fx, fy, 1 - fx, 1 - fy) < 0.12) return -2;
    }
    return r * board.model.cols + c;
  }

  function setTheme(ctx) { themeCtx = ctx; }

  // Lighten (amt > 0) or darken (amt < 0) a hex colour, returned as hex.
  function shade(hex, amt) {
    const p = parseColor(hex); if (!p) return hex;
    let [h, s, l] = rgbToHsl(p.r, p.g, p.b);
    l = Math.max(0, Math.min(1, l + amt));
    return '#' + hslToRgb(h, s, l).map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
  }
  // Diagonal sheen used for metallic shading colours.
  function metalGradient(id, hex, opacity) {
    const stops = [[0, shade(hex, 0.32)], [0.38, hex], [0.52, shade(hex, -0.22)], [0.66, hex], [1, shade(hex, 0.25)]];
    return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${opacity}"/>`).join('')}</linearGradient>`;
  }

  window.Render = { CS, clearMetrics, cornerSlots, shade, metalGradient, createBoard, drawDynamic, thumbnail, cellFromEvent, setTheme, parseColor };
})();
