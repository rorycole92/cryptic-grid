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

  // Swatches shown in the palette editor (plus a free colour wheel).
  const SWATCHES = [
    '#ffffff', '#e5e7eb', '#c9cdd4', '#9ca3af', '#7d8590', '#4b5563', '#3e4450', '#111827',
    '#fecaca', '#f87171', '#f07c7c', '#ef4444', '#b91c1c', '#fda4af', '#fb7185', '#e11d48',
    '#fed7aa', '#fdba74', '#f5b56b', '#f97316', '#c2410c', '#fde68a', '#fbe36a', '#eab308',
    '#d9f99d', '#a3e635', '#8fdc8f', '#22c55e', '#15803d', '#99f6e4', '#2dd4bf', '#0f766e',
    '#bae6fd', '#7fb6ff', '#38bdf8', '#3b82f6', '#1d4ed8', '#c7d2fe', '#818cf8', '#4f46e5',
    '#e9d5ff', '#c084fc', '#e7a3e7', '#a855f7', '#7e22ce', '#fbcfe8', '#f472b6', '#be185d',
  ];

  const DEFAULTS = {
    theme: 'classic',
    customTheme: null,
    palette: DEFAULT_PALETTE.slice(),
    colourOpacity: 0.75,
    showErrors: true,
    highlightSame: true,
    highlightPeers: false,
    autoClearPencil: false,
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
    window.Render.setTheme({ dark: !!t.dark, paper: hexToRgb(t.paper), ink: hexToRgb(t.ink) });
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t.bg);
  }

  // Palette colours as drawn on the grid (with the chosen opacity).
  function gridPalette() {
    return settings.palette.map(c => {
      const p = window.Render.parseColor(c); if (!p) return c;
      return `rgba(${p.r},${p.g},${p.b},${settings.colourOpacity})`;
    });
  }

  window.Settings = {
    THEMES, SWATCHES, DEFAULT_PALETTE, get: () => settings, set, save, applyTheme, currentTheme, gridPalette,
    onChange: f => listeners.push(f),
    reset() { settings = Object.assign({}, DEFAULTS, { palette: DEFAULT_PALETTE.slice() }); applyTheme(); save(); },
  };
})();
