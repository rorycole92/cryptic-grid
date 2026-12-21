// Imports puzzles from logic-masters.de (LMD) for personal solving.
// Usage: node tools/fetch-lmd.mjs <creator> [<creator> ...] [--min-rating 75] [--min-solves 20]
//        node tools/fetch-lmd.mjs            (no creators: re-check saved puzzles against the allowed rule types)
// Only puzzles whose rules are all on js/allowed-types.js are kept.
// Writes/merges js/puzzles-lmd.js. Puzzle data comes from the SudokuPad / f-puzzles links on each page.
// Needs network access to logic-masters.de, sudokupad.app and tinyurl.com. Uses curl.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../js/vendor/sudokupad-format.js');
require('../js/allowed-types.js');
require('../js/format.js');
const { Format, SPFormat } = globalThis;

const args = process.argv.slice(2);
const opt = (name, d) => { const k = args.indexOf(name); if (k < 0) return d; const v = args[k + 1]; args.splice(k, 2); return Number(v); };
const MIN_RATING = opt('--min-rating', 75), MIN_SOLVES = opt('--min-solves', 20);
const authors = args;
console.log('Allowed rule types: ' + globalThis.ALLOWED_TYPES.join(', '));

const UA = 'Mozilla/5.0 (personal puzzle importer)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const curl = (url, extra = []) => execFileSync('curl', ['-sS', '-m', '40', '--retry', '4', '--retry-all-errors', '-A', UA, ...extra, url], { encoding: 'utf8', maxBuffer: 50e6 });
const redirectOf = url => { const h = curl(url, ['-o', '/dev/null', '-D', '-']); const m = h.match(/^location:\s*(\S+)/im); return m ? m[1] : null; };
const unescape = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function searchAuthor(author) {
  const url = `https://logic-masters.de/Raetselportal/Suche/erweitert.php?suchautor=${encodeURIComponent(author)}&suchtext=&suchgenre=&suchtyp=&suchbewertung=&suchlicence=0`;
  const html = curl(url);
  const out = [], re = /<a href="\/Raetselportal\/Raetsel\/zeigen\.php\?id=([0-9A-Z]+)">([\s\S]*?)<\/a>(?:<br>|\s)*<span[^>]*>von ([\s\S]*?)\(am ([^)]*)\)/g;
  let m;
  while ((m = re.exec(html))) out.push({ lmdId: m[1], title: unescape(m[2].replace(/<[^>]+>/g, '')).trim(), by: unescape(m[3].replace(/<[^>]+>/g, '')).trim(), date: m[4] });
  return out;
}

function readPage(id) {
  const html = curl(`https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=${id}`);
  const lvl = html.match(/level(\d)\.png" alt="(\d)"/);
  const rat = html.match(/Bewertung:<td>\s*<span[^>]*>(\d+)&nbsp;%/);
  const sol = html.match(/Gelöst:<td>(\d+) mal/);
  const links = [...new Set([...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(x => unescape(x[1])))]
    .filter(u => /sudokupad\.app|f-puzzles\.com|tinyurl\.com|crackingthecryptic\.com/.test(u));
  // Rules text as written on the page (used when the puzzle data has none).
  let rules = '';
  const rm = html.match(/Eingestellt am[\s\S]*?<\/a>\s*\)([\s\S]*?)(?:<img|<a href="https?:)/);
  if (rm) rules = unescape(rm[1].replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { difficulty: lvl ? +lvl[2] : null, rating: rat ? +rat[1] : null, solves: sol ? +sol[1] : 0, links, rules };
}

// Resolve a link to a puzzle data string the app understands, or null.
function resolve(link) {
  let u = link.replace(/^http:\/\//, 'https://');
  for (let hop = 0; hop < 3 && /tinyurl\.com/.test(u); hop++) { u = redirectOf(u); if (!u) return null; u = u.replace(/^http:\/\//, 'https://'); }
  const fp = u.match(/f-puzzles\.com\/?\?(?:load=|id=)(.+)$/);
  if (fp) {
    if (/\?id=/.test(u)) return resolve('https://tinyurl.com/' + fp[1]);
    return 'fpuzzles' + decodeURIComponent(fp[1]);
  }
  const sp = u.match(/(?:sudokupad\.app|crackingthecryptic\.com\/sudoku)\/(?:\?puzzleid=)?(.+)$/);
  if (!sp) return null;
  const id = decodeURIComponent(sp[1]).replace(/\?.*$/, '');
  if (/^(scl|ctc|fpuz)/.test(id)) return id;
  const data = curl(`https://sudokupad.app/api/puzzle/${id.split('/').map(encodeURIComponent).join('/')}`).trim();
  if (!data || /^Error/.test(data)) return null;
  return /^(scl|ctc|fpuz|scf)/.test(data) ? data : 'scl' + SPFormat.loadFPuzzle.compressPuzzle(data);
}

const OUT = new URL('../js/puzzles-lmd.js', import.meta.url);
let existing = [];
if (existsSync(OUT)) { const t = readFileSync(OUT, 'utf8'); const m = t.match(/window\.LMD_PUZZLES = ([\s\S]*);\s*$/); if (m) existing = JSON.parse(m[1]); }
const byId = new Map(existing.map(p => [p.id, p]));

// Rule types of a puzzle: detected from its data and rules, plus type words in the title.
// Unusual rules (see Format.unusualRules) add "Other", which is never allowed unless listed.
function classify(model, title, pageRules) {
  const types = new Set(model.detectedTypes);
  if (pageRules && Format.unusualRules(pageRules).length) types.add('Other');
  const t = title.toLowerCase();
  [['kropki', 'Kropki'], ['killer', 'Killer'], ['little killer', 'Little Killer'], ['thermo', 'Thermo'], ['arrow', 'Arrow'], ['palindrome', 'Palindrome'],
   ['quadruple', 'Quadruple'], ['xv', 'XV'], ['sandwich', 'Sandwich'], ['renban', 'Renban'], ['whisper', 'German Whispers'], ['irregular', 'Irregular'], ['jigsaw', 'Irregular']]
    .forEach(([k, v]) => { if (t.includes(k)) types.add(v); });
  return Format.TYPE_LIST.filter(x => types.has(x));
}
const describe = (types, model, pageRules) => {
  const bad = types.filter(x => !globalThis.ALLOWED_TYPES.includes(x));
  const odd = [...(model.unusual || []), ...(pageRules ? Format.unusualRules(pageRules) : [])][0];
  return bad.join(', ') + (bad.includes('Other') && odd ? ` – "${odd.slice(0, 70)}"` : '');
};

for (const author of authors) {
  const list = searchAuthor(author).filter(x => x.by.toLowerCase() === author.toLowerCase() || x.by.toLowerCase().startsWith(author.toLowerCase()));
  console.log(`\n${author}: ${list.length} puzzles on LMD`);
  for (const item of list) {
    await sleep(800);
    const page = readPage(item.lmdId);
    const tag = `  ${item.title} [${page.rating ?? '-'}%, ${page.solves} solves, level ${page.difficulty ?? '-'}]`;
    if ((page.rating ?? 0) <= MIN_RATING || page.solves < MIN_SOLVES) { console.log(tag + ' - skipped (rating/solves)'); continue; }
    let chosen = null;
    for (const link of page.links) {
      try {
        const data = resolve(link); if (!data) continue;
        const d = Format.decodeData(data); const model = Format.normalize(d.json, d.fpuzzle);
        if (/example/i.test(model.title)) continue;
        chosen = { data, model }; break;
      } catch (e) { /* try next link */ }
    }
    if (!chosen) { console.log(tag + ' - skipped (no SudokuPad/f-puzzles link that could be read)'); continue; }
    const id = 'lmd-' + item.lmdId;
    const noRules = !chosen.model.rules || /^No rules provided/.test(chosen.model.rules);
    const types = classify(chosen.model, item.title, noRules ? page.rules : '');
    if (!Format.isAllowed(types)) { byId.delete(id); console.log(tag + ' - skipped (rules: ' + describe(types, chosen.model, noRules ? page.rules : '') + ')'); continue; }
    byId.set(id, {
      id, title: item.title, author: item.by.replace(/!$/, ''), types,
      ...(noRules && page.rules ? { rules: page.rules } : {}),
      difficulty: page.difficulty, rating: page.rating, solves: page.solves, published: item.date,
      source: `https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=${item.lmdId}`, data: chosen.data,
    });
    console.log(tag + ' - imported (' + types.join(', ') + ')');
  }
}

// Re-check every saved puzzle against the allowed list (covers earlier imports too).
for (const [id, p] of byId) {
  const d = Format.decodeData(p.data); const model = Format.normalize(d.json, d.fpuzzle);
  const types = classify(model, p.title, p.rules || '');
  if (!Format.isAllowed(types)) { byId.delete(id); console.log(`  removed ${p.title} (rules: ${describe(types, model, p.rules || '')})`); }
  else p.types = types;
}

const all = [...byId.values()];
writeFileSync(OUT, '// Puzzles imported from logic-masters.de by tools/fetch-lmd.mjs, for personal solving only.\n' +
  'window.LMD_PUZZLES = ' + JSON.stringify(all, null, 1) + ';\n');
console.log(`\nSaved ${all.length} puzzles to js/puzzles-lmd.js`);
