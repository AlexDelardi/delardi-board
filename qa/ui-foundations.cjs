// Run with Node. No browser, API calls, production data or third-party packages.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
let checks = 0;
const failures = [];
// Findings that are real and known, waiting for a design decision (the owner's, not ours). They are listed by id; a check
// whose id is not listed here fails the script, so any NEW contrast failure still stops it. Delete an id once it is fixed.
const KNOWN = new Set(['catalogue-muted-contrast', 'catalogue-brand-gold-text']);
const known = [];
const ok = (value, label, id, detail) => {
  checks++;
  if (value) return;
  if (id && KNOWN.has(id)) known.push({ id, label, detail });
  else failures.push(label);
};
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function luminance(hex) {
  const rgb = hex.match(/../g).map(x => parseInt(x, 16) / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function ratio(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
for (const file of ['index.html','crm/index.html','catalogue/index.html']) {
  const html = read(file);
  for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script, {filename:file});
  ok(true, file + ' JavaScript parses');
  const muted = html.match(/--muted:\s*#([0-9a-f]{6})/i)[1];
  const id = file === 'catalogue/index.html' ? 'catalogue-muted-contrast' : undefined;
  for (const background of ['FFFFFF', html.match(/--page:\s*#([0-9a-f]{6})/i)[1], html.match(/--surface-2:\s*#([0-9a-f]{6})/i)[1]]) {
    const r = ratio(muted, background);
    ok(r >= 4.5, file + ' secondary text contrast on ' + background, id,
      file + ': --muted #' + muted + ' on #' + background + ' is ' + r.toFixed(2) + ':1, needs 4.5:1 (catalogue/src/template.html:35, light theme)');
  }
}
// Gold is not used for text. The catalogue's brand names still are (known finding below); the small-caps label colour
// check that used to sit here is gone, since that variable does not exist in the catalogue.
const catalogue = read('catalogue/index.html');
const goldLines = read('catalogue/src/template.html').split('\n')
  .map((l, i) => /\.brandname[^}]*color:\s*var\(--gold\)/.test(l) ? i + 1 : 0).filter(Boolean);
ok(!/\.card \.brandname[^}]*var\(--gold\)/.test(catalogue), 'Brand names do not use gold for text', 'catalogue-brand-gold-text',
  'catalogue: brand names are set in --gold (catalogue/src/template.html:' + goldLines.join(', ') + ')');
console.log(checks + ' UI foundation checks run (syntax and contrast): ' + (checks - failures.length - known.length) + ' passed, ' + failures.length + ' failed, ' + new Set(known.map(k => k.id)).size + ' known.');
if (known.length) {
  console.log('\nKnown, waiting for a design decision');
  for (const k of known) console.log('  - [' + k.id + '] ' + k.detail);
}
if (failures.length) { console.log('\nFAILED'); for (const f of failures) console.log('  - ' + f); process.exitCode = 1; }
