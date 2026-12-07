// Guard for the comment stripper (ui/strip_comments.py): for every built tool page, the script and style that ship must be
// the same code as the ones the build had before stripping. Scripts are parsed with acorn and their syntax trees compared
// (positions, the raw text of literals and comments are ignored); styles are compared after esbuild's minifier.
// How it gets both texts: each build.py hands the unstripped page to ui/strip_comments.py:strip_page(), which writes it to
// the file named by DELARDI_STRIP_AUDIT; the guard builds each tool with that set, reads the shipped page, and puts the page
// back as it was. Nothing unstripped is committed. The guard first proves itself on a deliberately mangled page.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const load = n => { try { return require(n); } catch (e) { return require('/opt/npm-tools/node_modules/' + n); } };
const acorn = load('acorn');
let esbuild = null; try { esbuild = load('esbuild'); } catch (e) { /* the style check is skipped, and says so */ }
const root = path.resolve(__dirname, '..');

const scriptsOf = html => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(m => !/\btype\s*=\s*["']?(?!(?:text\/javascript|module|application\/javascript)\b)[^"'\s>]+/i.test(m[1])).map(m => m[2]);
const stylesOf = html => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]);
function tree(code) {
  return JSON.stringify(acorn.parse(code, { ecmaVersion: 'latest' }), function (k, v) {
    if (k === 'start' || k === 'end' || k === 'loc' || k === 'range') return undefined;
    if (k === 'raw' && this && this.type === 'Literal') return undefined;
    return typeof v === 'bigint' ? 'big:' + v : v;
  });
}
// the problems found when `after` is meant to be `before` without its comments (empty list: same code)
function compare(before, after) {
  const problems = [], A = scriptsOf(before), B = scriptsOf(after);
  if (A.length !== B.length) return ['script count differs: ' + A.length + ' before, ' + B.length + ' after'];
  A.forEach((a, i) => {
    let x, y;
    try { x = tree(a); } catch (e) { return problems.push('script ' + i + ' before stripping does not parse: ' + e.message); }
    try { y = tree(B[i]); } catch (e) { return problems.push('script ' + i + ' after stripping does not parse: ' + e.message); }
    if (x !== y) problems.push('script ' + i + ': the syntax tree changed');
  });
  const SA = stylesOf(before), SB = stylesOf(after);
  if (SA.length !== SB.length) problems.push('style count differs');
  else if (esbuild) SA.forEach((a, i) => {
    const m = s => esbuild.transformSync(s, { loader: 'css', minify: true }).code;
    if (m(a) !== m(SB[i])) problems.push('style ' + i + ' changed');
  });
  return problems;
}

let passed = 0, failed = 0;
const check = (name, ok, why) => { if (ok) passed++; else { failed++; console.log('FAIL ' + name + (why ? ': ' + why : '')); } };

// ---- the guard proves itself first
const page = c => '<html><body><script>\n' + c + '\n</script><style>a{b:c}</style></body></html>';
const orig = "// note\nvar a = 1; /* x */\nvar u = 'http://x.test/a//b'; // tail\nvar r = /a\\//.test(u);\n";
check('self: comments only gone', compare(page(orig), page("var a = 1;\nvar u = 'http://x.test/a//b';\nvar r = /a\\//.test(u);\n")).length === 0);
check('self: a truncated script is caught', compare(page(orig), page("var a = 1;\nvar u = 'http:\n")).length > 0);
check('self: code eaten by a comment cut is caught', compare(page(orig), page("var a = 1;\nvar u = 'http://x.test/a//b';\nvar r = /a\\/\n")).length > 0);
check('self: a changed string is caught', compare(page(orig), page("var a = 1;\nvar u = 'http://x.test/a/b';\nvar r = /a\\//.test(u);\n")).length > 0);
check('self: a changed regex is caught', compare(page(orig), page("var a = 1;\nvar u = 'http://x.test/a//b';\nvar r = /a/.test(u);\n")).length > 0);
check('self: a missing script is caught', compare(page(orig), '<html></html>').length > 0);
check('self: a changed style is caught', !esbuild || compare(page(orig), page(orig).replace('a{b:c}', 'a{b:d}')).length > 0);

// ---- every built page
const tools = fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'src', 'build.py'))).sort();
// the home page (home/src/build.py) writes the site's front page, index.html at the root
check('there are built tools to guard', tools.length >= 7, tools.join(','));
check('the home page is built and guarded too', tools.includes('home'), tools.join(','));
for (const t of tools) {
  const pagePath = t === 'home' ? path.join(root, 'index.html') : path.join(root, t, 'index.html'), keep = fs.readFileSync(pagePath);
  const audit = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'strip-guard-')), 'before.html');
  try {
    const r = cp.spawnSync('python3', [path.join(root, t, 'src', 'build.py')], { env: { ...process.env, DELARDI_STRIP_AUDIT: audit }, encoding: 'utf8' });
    check(t + ': builds', r.status === 0, (r.stderr || '').slice(-200));
    if (r.status !== 0) continue;
    check(t + ': the build goes through the stripper', fs.existsSync(audit), 'build.py never called strip_page()');
    if (!fs.existsSync(audit)) continue;
    const problems = compare(fs.readFileSync(audit, 'utf8'), fs.readFileSync(pagePath, 'utf8'));
    check(t + ': shipped scripts and styles are the unstripped code', problems.length === 0, problems.join('; '));
  } finally { fs.writeFileSync(pagePath, keep); fs.rmSync(path.dirname(audit), { recursive: true, force: true }); }
}
if (!esbuild) console.log('note: esbuild not found, styles were not compared');
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
