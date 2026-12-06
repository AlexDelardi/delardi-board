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

// Findings that are real and known, waiting for a design decision (the owner's, not ours). Each is pinned to what was
// accepted: the measured value and where it was measured. If the measurement differs (paler, darker, or fixed), the
// script fails with a line saying so, so a known finding cannot get worse unnoticed. Update or remove the entry then.
const KNOWN = {
  'catalogue-muted-contrast': '#8892A6 on #FFFFFF; #8892A6 on #F3F1EC; #8892A6 on #F7F5F0',
  'catalogue-brand-gold-text': '--gold (light theme) #A8894F is the text colour of .card .brandname, .mp-info .brandname, .rep-model .brandname, .sel-main .brandname',
};

// The gold finding is about the light theme: only the first --gold in the page (the light one) is read and pinned. The dark
// theme's own --gold is not part of the finding, so changing it is neither excused nor reported (it has no effect here).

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
    s.signature += signature + '; ';
  };
  for (const file of ['index.html', 'crm/index.html', 'catalogue/index.html']) {
    const html = read(file);
    for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script, { filename: file });
    ok(true, file + ' JavaScript parses');
    const muted = html.match(/--muted:\s*#([0-9a-f]{6})/i)[1];
    const id = file === 'catalogue/index.html' ? 'catalogue-muted-contrast' : undefined;
    const backgrounds = ['FFFFFF', html.match(/--page:\s*#([0-9a-f]{6})/i)[1], html.match(/--surface-2:\s*#([0-9a-f]{6})/i)[1]];
    for (const background of backgrounds) {
      const r = ratio(muted, background);
      ok(r >= 4.5, file + ' secondary text contrast on ' + background, id, '#' + muted.toUpperCase() + ' on #' + background.toUpperCase(),
        file + ': --muted #' + muted + ' on #' + background + ' is ' + r.toFixed(2) + ':1, needs 4.5:1');
    }
  }
  // Gold is not used for text. Which brand-name rules set it, and the gold itself, are what the known finding is pinned to.
  const catalogue = read('catalogue/index.html');
  const gold = (catalogue.match(/--gold:\s*#([0-9a-f]{6})/i) || [])[1] || 'none';
  const goldRules = [...catalogue.matchAll(/([^{}]*\.brandname[^{}]*)\{[^}]*color:\s*var\(--gold\)/g)]
    .map(m => m[1].trim()).sort();
  ok(!goldRules.some(s => /\.card \.brandname/.test(s)), 'Brand names do not use gold for text', 'catalogue-brand-gold-text',
    '--gold (light theme) #' + gold.toUpperCase() + ' is the text colour of ' + goldRules.join(', '),
    'catalogue: brand names are set in --gold #' + gold.toUpperCase() + ' (rules: ' + goldRules.join(', ') + ')');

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
