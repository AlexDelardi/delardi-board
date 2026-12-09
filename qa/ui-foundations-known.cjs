// Proves that the two findings fixed in the Catalogue (pale grey text, gold brand names) now fail outright if they return.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { evaluate } = require('./ui-foundations.cjs');
const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };
const real = name => fs.readFileSync(path.join(root, name), 'utf8');
// The catalogue page with its --muted (and, optionally, --gold) changed; every other file is the real one.
const withPage = (edit) => name => name === 'catalogue/index.html' ? edit(real(name)) : real(name);
const idsKnown = r => [...new Set(r.known.map(k => k.id))].sort().join(',');

check('unchanged: nothing is known and nothing fails', () => {
  const r = evaluate(real);
  assert.deepEqual(r.failures, []);
  assert.equal(idsKnown(r), '');
});
check('a pale --muted fails outright (it is no longer a known finding)', () => {
  const r = evaluate(withPage(h => h.replace(/--muted:(\s*)#5B6478/, '--muted:$1#8892A6')));
  assert.ok(r.failures.some(f => /^catalogue-muted-contrast: /.test(f) && !/known finding/.test(f)), JSON.stringify(r.failures));
});
check('gold on a brand name fails outright (it is no longer a known finding)', () => {
  const r = evaluate(withPage(h => h.replace(/(\.card \.brandname[^{}]*\{[^}]*color:\s*)var\(--ink-2\)/, '$1var(--gold)')));
  assert.ok(r.failures.some(f => /^catalogue-brand-gold-text: /.test(f) && !/known finding/.test(f)), JSON.stringify(r.failures));
});
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
