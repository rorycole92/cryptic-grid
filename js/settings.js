// Settings, colour themes and the shading palette (stored in localStorage).
(function () {
  const KEY = 'cs.settings.v1';

  // Theme variables: bg (page), panel, panel2 (buttons), text, muted, accent, accentText,
  // paper (grid background), ink (clue colour), gridLine, regionLine, given, digit, pencil,
  // select (selection tint), selectEdge, cage, error.
  const THEMES = {
    classic: { name: 'Classic', dark: false, bg: '#eef0f3', panel: '#ffffff', panel2: '#f1f3f6', text: '#1d2330', muted: '#667085', accent: '#3b6fd8', accentText: '#ffffff',
      paper: '#ffffff', ink: '#111111', gridLine: '#9aa1ad', regionLine: '#111111', given: '#111111', digit: '#1e5bd8', pencil: '#1e5bd8', select: 'rgba(255,215,0,0.45)', selectEdge: 'rgba(64,140,255,0.85)', cage: '#222222', error: '#ff3b3b' },
    paper: { name: 'Paper', dark: false, bg: '#efe8da', panel: '#fbf7ee', panel2: '#f0e8d8', text: '#3a2f22', muted: '#85735c', accent: '#a0522d', accentText: '#ffffff',
      paper: '#fffaf0', ink: '#2b2118', gridLine: '#b5a58c', regionLine: '#2b2118', given: '#2b2118', digit: '#2b6a8a', pencil: '#2b6a8a', select: 'rgba(240,190,90,0.45)', selectEdge: 'rgba(160,82,45,0.8)', cage: '#3a2f22', error: '#e5482f' },
    mint: { name: 'Mint', dark: false, bg: '#e6f2ee', panel: '#ffffff', panel2: '#edf6f2', text: '#163a30', muted: '#5f7f75', accent: '#1f9a73', accentText: '#ffffff',
      paper: '#ffffff', ink: '#122b24', gridLine: '#9db8ae', regionLine: '#122b24', given: '#122b24', digit: '#1f7a5c', pencil: '#1f7a5c', select: 'rgba(120,220,180,0.45)', selectEdge: 'rgba(31,154,115,0.85)', cage: '#1d3a31', error: '#ff4b4b' },
    lavender: { name: 'Lavender', dark: false, bg: '#efecf7', panel: '#ffffff', panel2: '#f3f0fa', text: '#2a2440', muted: '#7a7298', accent: '#7856d6', accentText: '#ffffff',
      paper: '#ffffff', ink: '#1d1830', gridLine: '#aaa3c6', regionLine: '#1d1830', given: '#1d1830', digit: '#6a44cf', pencil: '#6a44cf', select: 'rgba(190,170,255,0.45)', selectEdge: 'rgba(120,86,214,0.85)', cage: '#2a2440', error: '#ff4466' },
    dark: { name: 'Dark', dark: true, bg: '#14161b', panel: '#1e2128', panel2: '#2a2e37', text: '#e6e8ee', muted: '#9aa1b0', accent: '#5b8cff', accentText: '#ffffff',
      paper: '#1b1e24', ink: '#e8eaf0', gridLine: '#4a505c', regionLine: '#d5d9e2', given: '#f2f4f8', digit: '#7fb0ff', pencil: '#9cc2ff', select: 'rgba(255,214,90,0.28)', selectEdge: 'rgba(110,160,255,0.9)', cage: '#c7ccd6', error: '#ff5c5c' },
    midnight: { name: 'Midnight', dark: true, bg: '#0b1020', panel: '#121a30', panel2: '#1c2742', text: '#dfe6ff', muted: '#8d99bd', accent: '#7aa2ff', accentText: '#0b1020',
      paper: '#0f1629', ink: '#dbe4ff', gridLine: '#34405f', regionLine: '#c9d4f5', given: '#eef2ff', digit: '#ffcf6b', pencil: '#ffd98a', select: 'rgba(122,162,255,0.28)', selectEdge: 'rgba(122,162,255,0.95)', cage: '#b8c4e8', error: '#ff6070' },
    forest: { name: 'Forest', dark: true, bg: '#111814', panel: '#18221c', panel2: '#223028', text: '#e1ede5', muted: '#8fa597', accent: '#5fbf87', accentText: '#0d1410',
      paper: '#16201a', ink: '#e1ede5', gridLine: '#3c4d42', regionLine: '#cfe0d5', given: '#f0f7f2', digit: '#8fd8ae', pencil: '#a6e3c0', select: 'rgba(240,220,120,0.25)', selectEdge: 'rgba(95,191,135,0.9)', cage: '#bdd2c4', error: '#ff6b6b' },
    dusk: { name: 'Dusk', dark: true, bg: '#1b1621', panel: '#251e2d', panel2: '#31283b', text: '#efe6f5', muted: '#a596b3', accent: '#e07aa8', accentText: '#1b1621',
      paper: '#211a28', ink: '#efe6f5', gridLine: '#4b3f58', regionLine: '#e3d6ee', given: '#f7f0fb', digit: '#f0a3c6', pencil: '#f4bcd5', select: 'rgba(224,122,168,0.25)', selectEdge: 'rgba(224,122,168,0.9)', cage: '#d4c4e0', error: '#ff6b6b' },
  };

  // Default shading palette (similar spirit to CtC, softer tones).
  const DEFAULT_PALETTE = ['#c9cdd4', '#7d8590', '#3e4450', '#8fdc8f', '#e7a3e7', '#f5b56b', '#f07c7c', '#fbe36a', '#7fb6ff'];

  // Swatch collections for the shading-colour picker (plus a free colour wheel).
  // Classic is laid out as rows of colour families, light to dark.
  // Metallic colours are stored as "metal:#rrggbb" and drawn with a sheen.
  const hex2 = v => Math.round(v * 255).toString(16).padStart(2, '0');
  function hslHex(h, sat, l) {
    const S = sat / 100, L = l / 100, k = n => (n + h / 30) % 12, a = S * Math.min(L, 1 - L);
    const f = n => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return '#' + hex2(f(0)) + hex2(f(8)) + hex2(f(4));
  }
  // Blend a colour toward white (t > 0) or black (t < 0).
  function mixHex(hex, t) {
    const v = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255);
    return '#' + v.map(x => hex2(t > 0 ? x + (1 - x) * t : x * (1 + t))).join('');
  }
  const hueRows = (hues, shades) => hues.map(([n, h]) => [n, shades.map(([sat, l]) => hslHex(h, sat, l))]);
  const SWATCH_SETS = {
    classic: { name: 'Classic', rows: [
      ['Grey', ['#f3f4f6', '#e5e7eb', '#c9cdd4', '#9ca3af', '#7d8590', '#4b5563', '#1f2937']],
      ['Red', ['#fee2e2', '#fecaca', '#fca5a5', '#f87171', '#ef4444', '#dc2626', '#991b1b']],
      ['Orange', ['#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#9a3412']],
      ['Yellow', ['#fef9c3', '#fef08a', '#fde047', '#facc15', '#eab308', '#ca8a04', '#854d0e']],
      ['Green', ['#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#166534']],
      ['Teal', ['#ccfbf1', '#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#115e59']],
      ['Blue', ['#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1e40af']],
      ['Purple', ['#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#5b21b6']],
      ['Pink', ['#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#9d174d']],
      ['Brown', ['#f5ebe0', '#e6ccb2', '#d5bdaf', '#b08968', '#9c6644', '#7f5539', '#582f0e']],
    ] },
    // Pastel, neon and metallic use the same rows-of-shades layout, generated from a hue (or base metal) per row.
    pastel: { name: 'Pastel', rows: hueRows([['Red', 0], ['Peach', 22], ['Butter', 50], ['Pistachio', 95], ['Mint', 150], ['Aqua', 178],
      ['Sky', 205], ['Periwinkle', 232], ['Lavender', 268], ['Pink', 325]], [[70, 93], [75, 89], [78, 85], [80, 81], [78, 77], [72, 73], [65, 69]]) },
    neon: { name: 'Neon', rows: hueRows([['Red', 350], ['Orange', 25], ['Yellow', 58], ['Lime', 85], ['Green', 118], ['Spring', 160],
      ['Cyan', 188], ['Blue', 218], ['Violet', 268], ['Magenta', 305]], [[100, 80], [100, 72], [100, 64], [100, 57], [100, 50], [100, 44], [100, 38]]) },
    metallic: { name: 'Metallic', rows: [['Gold', '#d4af37'], ['Silver', '#b8b8bc'], ['Bronze', '#cd7f32'], ['Copper', '#b87333'], ['Rose gold', '#e0a899'],
      ['Gunmetal', '#6b7078'], ['Emerald', '#2e8b57'], ['Sapphire', '#2f5fa7'], ['Ruby', '#a8233a'], ['Amethyst', '#8a5fbf']]
      .map(([n, b]) => [n, [0.6, 0.4, 0.2, 0, -0.2, -0.38, -0.55].map(t => 'metal:' + mixHex(b, t))]) },
  };
  // Font choices for the digits in the grid (system fonts only, so they work offline).
  const DIGIT_FONTS = {
    system: { name: 'Standard', css: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
    rounded: { name: 'Rounded', css: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Varela Round", "Nunito", system-ui, sans-serif' },
    serif: { name: 'Serif', css: 'ui-serif, "New York", Georgia, Cambria, "Times New Roman", serif' },
    classic: { name: 'Classic', css: 'Palatino, "Palatino Linotype", "Book Antiqua", "URW Palladio L", Georgia, serif' },
    geometric: { name: 'Geometric', css: '"Avenir Next", Avenir, "Century Gothic", Futura, "Trebuchet MS", sans-serif' },
    mono: { name: 'Typewriter', css: 'ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace' },
    hand: { name: 'Handwritten', css: '"Bradley Hand", "Segoe Print", "Chalkboard SE", "Comic Sans MS", "Comic Neue", cursive' },
  };
  const isMetal = c => typeof c === 'string' && c.startsWith('metal:');
  const baseHex = c => isMetal(c) ? c.slice(6) : c;
  // CSS background for showing a palette colour on buttons and swatches.
  function cssSwatch(c) {
    if (!isMetal(c)) return c;
    const b = baseHex(c), R = window.Render;
    return `linear-gradient(135deg, ${R.shade(b, 0.32)} 0%, ${b} 38%, ${R.shade(b, -0.22)} 52%, ${b} 66%, ${R.shade(b, 0.25)} 100%)`;
  }

  const DEFAULTS = {
    theme: 'classic',
    customTheme: null,
    palette: DEFAULT_PALETTE.slice(),
    colourOpacity: 0.75,
    showErrors: true,
    highlightSame: true,
    highlightPeers: false,
    autoRemoveMarks: true,
    cageHelper: true,
    digitFont: 'system',
    showTimer: true,
    startMode: 'smart',
  };

  let settings = load();
  const listeners = [];

  function load() {
    try { return Object.assign({}, DEFAULTS, { palette: DEFAULT_PALETTE.slice() }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage unavailable */ } listeners.forEach(f => f(settings)); }
  function set(k, v) { settings[k] = v; if (k === 'theme' || k === 'customTheme') applyTheme(); save(); }

  function currentTheme() {
    if (settings.theme === 'custom' && settings.customTheme) return settings.customTheme;
    return THEMES[settings.theme] || THEMES.classic;
  }
  const hexToRgb = h => { const p = window.Render.parseColor(h) || { r: 0, g: 0, b: 0 }; return [p.r, p.g, p.b]; };

  function applyTheme() {
    const t = currentTheme();
    const root = document.documentElement.style;
    const map = { bg: '--bg', panel: '--panel', panel2: '--panel2', text: '--text', muted: '--muted', accent: '--accent', accentText: '--accent-text',
      paper: '--paper', ink: '--ink', gridLine: '--grid-line', regionLine: '--region-line', given: '--given', digit: '--digit', pencil: '--pencil',
      select: '--select', selectEdge: '--select-edge', cage: '--cage', error: '--error' };
    for (const [k, v] of Object.entries(map)) if (t[k]) root.setProperty(v, t[k]);
    root.setProperty('--same-digit', t.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)');
    root.setProperty('--peer', t.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)');
    document.documentElement.classList.toggle('theme-dark', !!t.dark);
    root.setProperty('--digit-font', (DIGIT_FONTS[settings.digitFont] || DIGIT_FONTS.system).css);
    if (window.Render && window.Render.clearMetrics) window.Render.clearMetrics();
    window.Render.setTheme({ dark: !!t.dark, paper: hexToRgb(t.paper), ink: hexToRgb(t.ink) });
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t.bg);
  }

  // Palette colours as drawn on the grid (with the chosen opacity).
  // Metallic slots become SVG gradients (pal-metal-k), others plain rgba fills.
  function gridPalette() {
    return settings.palette.map((c, k) => {
      if (isMetal(c)) return `url(#pal-metal-${k})`;
      const p = window.Render.parseColor(c); if (!p) return c;
      return `rgba(${p.r},${p.g},${p.b},${settings.colourOpacity})`;
    });
  }
  function gridDefs() {
    return settings.palette.map((c, k) => isMetal(c) ? window.Render.metalGradient(`pal-metal-${k}`, baseHex(c), settings.colourOpacity) : '').join('');
  }

  window.Settings = {
    THEMES, SWATCH_SETS, DIGIT_FONTS, DEFAULT_PALETTE, get: () => settings, set, save, applyTheme, currentTheme, gridPalette, gridDefs, cssSwatch, isMetal, baseHex,
    onChange: f => listeners.push(f),
    reset() { settings = Object.assign({}, DEFAULTS, { palette: DEFAULT_PALETTE.slice() }); applyTheme(); save(); },
  };
})();
