// Run with Node. No browser, API calls, production data or third-party packages.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function luminance(hex) {
  const rgb = hex.match(/../g).map(x => parseInt(x, 16) / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function ratio(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }

// The colours of guideline v4, section 1, by their names in ui/kit.css, and what stands on what: words need 4.5:1, a line that must
// be seen to use the page (the border of a field, the rule under the open tab, the focus ring on the navy bar) 3:1. Sky and mist are
// never words on a light ground (section 1), so they are not in the list as such.
const COLOURS = { navy: '082966', 'navy-deep': '001A4A', slate: '5B6478', sky: '8FA8CC', mist: 'D3DCE9', card: 'EEF1F7', white: 'FFFFFF', alert: '8C2F2F' };
const WORDS = [['slate', ['white', 'card', 'mist']], ['navy', ['white', 'card', 'mist']], ['navy-deep', ['white', 'card', 'mist']], ['alert', ['white', 'card']],
  ['white', ['navy', 'navy-deep', 'alert']], ['sky', ['navy-deep']]];
const LINES = [['slate', ['white', 'card']], ['navy', ['white', 'card']], ['alert', ['white']], ['sky', ['navy-deep']]];
const PAGES = ['index.html', 'crm/index.html', 'catalogue/index.html', 'inventory/index.html', 'registry/index.html', 'tasks/index.html', 'performance/index.html', 'labels/index.html', 'access/index.html'];

// The one exception to the rule about the colours of words: the `color: #000` in the `.lbl-tag` rule of the Labels page
// (labels/src/css/tags.css). A printed tag is black on white for the thermal printer; the house colours are for the screen.
// It is taken out once, in that file, before the rule is read: any other black there, or this one in another page, still fails.
const TAG_BLACK = { file: 'labels/index.html', declaration: /((?:^|[{}])\s*\.lbl-tag\s*\{(?:[^{}]*;)?\s*)color:\s*#000\s*(?=[;}])/ };

// Findings that are real and known, waiting for a design decision (the owner's, not ours). Each is pinned to what was
// accepted: the measured value and where it was measured. If the measurement differs (paler, darker, or fixed), the
// script fails with a line saying so, so a known finding cannot get worse unnoticed. Update or remove the entry then.
// slate-on-mist: small slate words in a table row while the pointer is on it (the guideline's hover is mist). Everywhere else slate
// stands on white or card. Seen when this script began to measure the guideline's own colours (slice 6.7, December 2026).
const KNOWN = { 'slate-on-mist': '#5B6478 on #D3DCE9 4.29' };

// Runs every check against the files `read(name)` returns. Returns what was found, so a test can feed it other files.
function evaluate(read) {
  let checks = 0;
  const failures = [], known = [];
  const seen = {};                       // id -> {failing: bool, signature, details: []}
  const ok = (value, label, id, signature, detail) => {
    checks++;
    if (!id) { if (!value) failures.push(label); return; }
    const s = seen[id] || (seen[id] = { failing: false, signature: '', details: [] });
    if (!value) { s.failing = true; s.details.push(detail); }
    if (!s.signature.includes(signature + '; ')) s.signature += signature + '; ';
  };
  for (const file of PAGES) {
    const html = read(file), css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script, { filename: file });
    ok(true, file + ' JavaScript parses');
    // each colour as the page itself sets it: once, and the guideline's
    const own = {};
    for (const [name, hex] of Object.entries(COLOURS)) {
      const set = [...css.matchAll(new RegExp('--' + name + ':\\s*([^;}]+)', 'g'))].map(m => m[1].trim());
      own[name] = (/^#([0-9a-f]{6})$/i.exec(set[set.length - 1] || '') || [])[1];
      ok(set.length === 1 && (own[name] || '').toUpperCase() === hex, file + ' --' + name + ' is set once, to the guideline\'s #' + hex + ' (found: ' + (set.join(', ') || 'nothing') + ')');
    }
    for (const [pairs, least, what] of [[WORDS, 4.5, 'words'], [LINES, 3, 'lines']]) for (const [ink, grounds] of pairs) for (const ground of grounds) {
      const r = own[ink] && own[ground] ? ratio(own[ink], own[ground]) : 0, id = what === 'words' && ink === 'slate' && ground === 'mist' ? 'slate-on-mist' : undefined;
      const said = ('#' + own[ink] + ' on #' + own[ground]).toUpperCase().replace(/ ON /, ' on ') + ' ' + r.toFixed(2);
      ok(r >= least, file + ' ' + what + ' in ' + ink + ' on ' + ground + ': ' + said + ':1, need ' + least + ':1', id, said, file + ': ' + what + ' in ' + ink + ' on ' + ground + ', ' + said + ':1, need ' + least + ':1');
    }
    // words in no other colour: what a rule gives as its text colour is one of these, by name or by its value
    const words = file === TAG_BLACK.file ? css.replace(TAG_BLACK.declaration, '$1') : css;
    const names = Object.keys(COLOURS), values = Object.values(COLOURS);
    const other = [...new Set([...words.matchAll(/[{;\s]color:\s*([^;}]+)/g)].map(m => m[1].replace(/!important/, '').trim()).filter(c => {
      const v = /^var\(--([a-z0-9-]+)\)$/.exec(c), h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c), full = h && (h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1]).toUpperCase();
      return v ? !names.includes(v[1]) : h ? !values.includes(full) : !/^(inherit|transparent|currentcolor)$/i.test(c); }))];
    ok(!other.length, file + ' gives words a colour that is not the guideline\'s: ' + other.join(', '));
  }

  for (const [id, s] of Object.entries(seen)) {
    const pinned = KNOWN[id];
    if (!pinned) { if (s.failing) failures.push(id + ': ' + s.details.join('; ')); continue; }
    if (!s.failing) { failures.push(id + ': this finding is fixed (the check now passes); remove its entry from KNOWN'); continue; }
    if (s.signature.replace(/; $/, '') !== pinned) {
      failures.push(id + ': the known finding changed (now: ' + s.signature.replace(/; $/, '') + '): update or remove its entry in KNOWN');
      continue;
    }
    for (const d of s.details) known.push({ id, detail: d });
  }
  return { checks, failures, known };
}

module.exports = { evaluate, KNOWN };
if (require.main === module) {
  const { checks, failures, known } = evaluate(name => fs.readFileSync(path.join(root, name), 'utf8'));
  console.log(checks + ' UI foundation checks run (syntax and contrast): ' + (checks - failures.length - known.length) + ' passed, ' + failures.length + ' failed, ' + new Set(known.map(k => k.id)).size + ' known.');
  if (known.length) {
    console.log('\nKnown, waiting for a design decision (pinned to the values measured when accepted)');
    for (const k of known) console.log('  - [' + k.id + '] ' + k.detail);
  }
  if (failures.length) { console.log('\nFAILED'); for (const f of failures) console.log('  - ' + f); process.exitCode = 1; }
}
