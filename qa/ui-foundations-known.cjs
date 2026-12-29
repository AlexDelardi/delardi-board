// Proves that qa/ui-foundations.cjs measures the colours the pages use: a page with a paler, a second or an own colour fails outright,
// and the one known finding (slate on mist) counts as known only as it was measured. The one exception, the black of a printed tag on
// the Labels page, excuses nothing else.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { evaluate } = require('./ui-foundations.cjs');
const root = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };
const real = name => fs.readFileSync(path.join(root, name), 'utf8');
// One page changed (every edit must change something); the others are the real ones.
const withPage = (page, edit) => name => { const text = real(name); if (name !== page) return text; const out = edit(text); assert.notEqual(out, text, 'the edit changed nothing'); return out; };
const everyPage = edit => name => edit(real(name));
const idsKnown = r => [...new Set(r.known.map(k => k.id))].sort().join(',');
const fails = (r, re) => assert.ok(r.failures.some(f => re.test(f)), JSON.stringify(r.failures));

check('unchanged: nothing fails, and slate on mist is the one known finding', () => {
  const r = evaluate(real);
  assert.deepEqual(r.failures, []);
  assert.equal(idsKnown(r), 'slate-on-mist');
});
check('a pale slate fails outright, as words and as another colour than the guideline\'s', () => {
  const r = evaluate(withPage('catalogue/index.html', h => h.replace(/--slate:(\s*)#5B6478/, '--slate:$1#8892A6')));
  fails(r, /^catalogue\/index\.html words in slate on white: #8892A6 on #FFFFFF 3\.\d+:1, need 4\.5:1/);
  fails(r, /^catalogue\/index\.html --slate is set once/);
});
check('a tool that sets a colour of the kit a second time fails', () => {
  fails(evaluate(withPage('tasks/index.html', h => h.replace('</style>', '.zz { --navy: #0B3A8A; }</style>'))), /^tasks\/index\.html --navy is set once/);
});
check('words in a colour of their own fail, by value and by name', () => {
  fails(evaluate(withPage('access/index.html', h => h.replace('</style>', '.zz { color: #B8860B; }</style>'))), /^access\/index\.html gives words a colour that is not the guideline's: #B8860B$/);
  fails(evaluate(withPage('catalogue/index.html', h => h.replace(/(\.brandname[^{}]*\{[^}]*color:\s*)var\(--[a-z0-9-]+\)/, '$1var(--gold)'))), /var\(--gold\)/);
});
check('slate on mist fails when it gets worse, and when it is cured until its entry is taken out', () => {
  fails(evaluate(everyPage(h => h.replace(/--mist:(\s*)#D3DCE9/, '--mist:$1#C3CEDE'))), /^slate-on-mist: the known finding changed/);
  fails(evaluate(everyPage(h => h.replace(/--mist:(\s*)#D3DCE9/, '--mist:$1#EEF1F7'))), /^slate-on-mist: this finding is fixed/);
});
check('Labels: the page as built is read and passes', () => {
  const read = [], r = evaluate(name => { read.push(name); return real(name); });
  assert.ok(read.includes('labels/index.html'), 'labels/index.html is not read');
  assert.deepEqual(r.failures.filter(f => f.includes('labels/index.html')), []);
});
check('Labels: black anywhere but in the tag\'s own rule fails, and so does another colour in that rule', () => {
  const black = /^labels\/index\.html gives words a colour that is not the guideline's: #000$/;
  for (const rule of ['.zz { color: #000; }', '.lbl-tag .zz { color: #000; }', '.lbl-tag, .zz { color: #000; }', '.lbl-tag { color: #000; }'])
    fails(evaluate(withPage('labels/index.html', h => h.replace('</style>', rule + '</style>'))), black);
  fails(evaluate(withPage('labels/index.html', h => h.replace(/(\.lbl-tag \{[^{}]*;\s*color:\s*)#000/, '$1#111'))), /^labels\/index\.html gives words a colour that is not the guideline's: #111$/);
});
check('the tag\'s black is excused on the Labels page only', () => {
  fails(evaluate(withPage('tasks/index.html', h => h.replace('</style>', '.lbl-tag { color: #000; }</style>'))), /^tasks\/index\.html gives words a colour that is not the guideline's: #000$/);
});
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
