// Proves that a known finding in qa/ui-foundations.cjs is pinned: unchanged stays known; paler or darker, or fixed, fails.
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

check('unchanged: both findings stay known and nothing fails', () => {
  const r = evaluate(real);
  assert.deepEqual(r.failures, []);
  assert.equal(idsKnown(r), 'catalogue-brand-gold-text,catalogue-muted-contrast');
});
check('paler --muted fails with the changed message', () => {
  const r = evaluate(withPage(h => h.replace(/--muted:(\s*)#8892A6/g, '--muted:$1#A0A8B8')));
  assert.ok(r.failures.some(f => /catalogue-muted-contrast: the known finding changed .*update or remove its entry/.test(f)), JSON.stringify(r.failures));
});
check('darker but still failing --muted also fails (any change is flagged)', () => {
  const r = evaluate(withPage(h => h.replace(/--muted:(\s*)#8892A6/g, '--muted:$1#7A849A')));
  assert.ok(r.failures.some(f => /catalogue-muted-contrast: the known finding changed/.test(f)), JSON.stringify(r.failures));
});
check('fixed --muted fails with the remove-the-entry message', () => {
  const r = evaluate(withPage(h => h.replace(/--muted:(\s*)#8892A6/g, '--muted:$1#3A4258')));
  assert.ok(r.failures.some(f => /catalogue-muted-contrast: this finding is fixed .*remove its entry/.test(f)), JSON.stringify(r.failures));
});
check('a changed gold fails', () => {
  const r = evaluate(withPage(h => h.replace(/--gold:(\s*)#A8894F/g, '--gold:$1#C9A96A')));
  assert.ok(r.failures.some(f => /catalogue-brand-gold-text: the known finding changed/.test(f)), JSON.stringify(r.failures));
});
check('the dark theme\'s gold is not part of the finding: changing it changes nothing', () => {
  const r = evaluate(withPage(h => h.replace(/--gold:(\s*)#C9AE78/g, '--gold:$1#112233')));
  assert.deepEqual(r.failures, []);
  assert.equal(idsKnown(r), 'catalogue-brand-gold-text,catalogue-muted-contrast');
});
check('gold no longer used for brand names fails with the remove-the-entry message', () => {
  const r = evaluate(withPage(h => h.replace(/(\.brandname[^{}]*\{[^}]*color:\s*)var\(--gold\)/g, '$1var(--ink)')));
  assert.ok(r.failures.some(f => /catalogue-brand-gold-text: this finding is fixed .*remove its entry/.test(f)), JSON.stringify(r.failures));
});
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
