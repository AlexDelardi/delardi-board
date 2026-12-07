// The home page draws its tiles from the registry (ui/registry.json, inlined by ui/inline_registry.py); it holds no tool id,
// name or description of its own. Run from the repository root:  node qa/home-tools.cjs
const fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'ui/registry.json'), 'utf8'));
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const ids = registry.map((t) => t.id);
ok(ids.length === 7 && ids[ids.length - 1] === 'access', 'the registry lists seven tools, Access last: ' + ids.join(','));

// the page itself: nothing hand-written about any tool (the registry's own inlined copy, ui/registry.js, is the one place they are)
const RA = '/* ---- ui/registry.js', RB = '/* ---- end ui/registry.js ---- */';
ok(home.includes(RA) && home.includes(RB), 'the page carries the registry script');
const own = home.slice(0, home.indexOf(RA)) + home.slice(home.indexOf(RB) + RB.length);
for (const t of registry) {
  ok(!own.includes('data-tool="' + t.id + '"'), t.id + ' has no hand-written tile');
  ok(!own.includes('href="' + t.id + '/"'), t.id + ' has no hand-written link');
  for (const l of ['en', 'ru']) {
    ok(!own.includes(t.desc[l]), t.id + ' description (' + l + ') is not written in the page');
    ok(!own.includes('"' + t.short[l] + '"') && !own.includes('"' + t.name[l] + '"'), t.id + ' name (' + l + ') is not written in the page');
  }
}
ok(!/\bTOOL_IDS\b/.test(home), 'the page keeps no list of tool ids');
ok(!/\b(sales|stock|crm|cat|tasks|perf|access)_(name|desc):/.test(home), 'the page keeps no per-tool name or description text');
ok(!home.includes('class="tool-icon"'), 'the small icons are gone from the cards');
ok(home.includes("default-src 'none'; connect-src https://hugduzqwyqwryicfzipu.supabase.co; img-src data: 'self';"), 'the page may load pictures from its own site and ask the sign-in API, and nothing else');
ok(!/\son(click|load|error|keydown|submit)\s*=/i.test(home), 'no inline event handlers');
ok(!home.includes('data-session='), 'the cards no longer read each tool\'s own session');
ok(/<nav class="tools" id="tools"[^>]* hidden>/.test(home) && /<form class="signin" id="signin"[^>]* hidden>/.test(home), 'nothing but the header shows before the script decides: the cards and the sign-in card start hidden');
for (const t of registry) {
  const f = path.join(root, 'ui/cards', t.art);
  ok(fs.existsSync(f) && fs.statSync(f).size < 40000, t.id + ' picture ' + t.art + ' is there and under 40 KB');
}

// the single sign-in (ui/hub.js) is carried by the home page and by every tool, the same text everywhere; the built tool pages carry it without its comments (ui/strip_comments.py), the hand-kept home page as it is
const hub = fs.readFileSync(path.join(root, 'ui/hub.js'), 'utf8').trim();
const hubBare = require('child_process').execFileSync('python3', ['-I', '-c', "import sys; sys.path.insert(0, 'ui'); from strip_comments import strip_js; sys.stdout.write(strip_js(open('ui/hub.js', encoding='utf-8').read()))"], { cwd: root, encoding: 'utf8' }).trim();
ok(hubBare.length > 0 && hubBare.length < hub.length, 'ui/hub.js has comments that the built pages leave out');
for (const id of ['', ...ids]) ok(fs.readFileSync(path.join(root, id, 'index.html'), 'utf8').includes(id ? hubBare : hub), (id || 'home page') + ' carries ui/hub.js as it is in the repository' + (id ? ' (without comments)' : ''));
for (const id of ids) {
  const page = fs.readFileSync(path.join(root, id, 'index.html'), 'utf8');
  ok(page.includes('kitHubGate(TOOL_ID') && page.includes('kitHubAdopt(TOOL_ID') && page.includes('const TOOL_ID = "' + id + '"'), id + ' hands its sign-in to the home page');
  ok(page.includes('function kitHeader(') && /kitHeader\(\{/.test(page) && !page.includes('function kitToolsMenu(') && !page.includes('function kitPhoneMenu('), id + ' has the kit\'s bar and menu (the tools in it), and not the old drop-down');
}
// the Weekly Board is retired: its page and service are gone from the repository, and nothing offers or links it
ok(!fs.existsSync(path.join(root, 'board')), 'the Board folder is gone from the repository');
ok(!/board-api/.test(fs.readFileSync(path.join(root, 'deploy/functions.json'), 'utf8')), 'the deploy map does not list the Board service');
ok(!ids.includes('board'), 'the registry does not offer the Board');
ok(!/data-tool="board"|href="board\/"|board_name|board_desc|board_session/.test(home), 'the home page has no Weekly Board tile');
// the Christmas season: every tool and the hub carry ui/season.js with its images in place
for (const id of ids.concat([''])) {
  const page = fs.readFileSync(path.join(root, id, 'index.html'), 'utf8');
  ok(page.includes('function seasonDress()') && page.includes('function seasonFor(d)') && !page.includes('__XMAS_'), (id || 'the hub') + ' carries the season with its images');
}
ok(home.includes('<body class="hub">'), 'the hub is marked for the tree');
// the two 15-minute messages the sign-in service can answer with, in both languages (hub-api); the old hour-long text is gone
for (const [en, ru] of [['Too many wrong passcodes. Try again in 15 minutes.', 'Слишком много неверных кодов. Попробуйте через 15 минут.'], ['Sign-in is paused for 15 minutes. Try again later.', 'Вход приостановлен на 15 минут. Попробуйте позже.']])
  ok(home.includes('"' + en + '"') && home.includes('"' + ru + '"'), 'the home page says in both languages: ' + en);
ok(!home.includes('Try again in an hour'), 'the home page no longer promises an hour');

// the page in a browser: one tile per registry entry, in order, in both languages
const BASE = 'https://tools.test/delardi-board/', HUB = 'https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api';
const TYPES = { '.html': 'text/html', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.js': 'text/javascript', '.css': 'text/css' };
async function openPage(browser, tools, lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], blocked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const answer = { name: 'Zz Tester', expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools, notices_unread: 0 };
  await ctx.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('data:')) return r.continue();
    if (u === HUB) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(answer) });
    if (u.startsWith(BASE)) {
      let rel = decodeURIComponent(new URL(u).pathname.replace('/delardi-board/', ''));
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const f = path.join(root, rel);
      if (!f.startsWith(root) || !fs.existsSync(f)) { blocked.push(u); return r.fulfill({ status: 404, body: '' }); }
      return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
    }
    blocked.push(u);
    return r.fulfill({ status: 404, body: '' });
  });
  const session = JSON.stringify({ token: 'tok-' + 'x'.repeat(40), name: answer.name, expires_at: answer.expires_at, tools });
  await ctx.addInitScript(([l, s]) => { try { localStorage.setItem('delardi_lang', l); localStorage.setItem('delardi_session', s); } catch (e) { /* ignore */ } }, [lang, session]);
  await page.goto(BASE + '?season=off');
  await page.waitForSelector('#tools:not([hidden])');
  await page.waitForTimeout(150);
  return { ctx, page, errors, blocked };
}
(async () => {
  const browser = await chromium.launch();
  const all = {}; for (const t of registry) all[t.id] = true;
  for (const lang of ['en', 'ru']) {
    const { ctx, page, errors, blocked } = await openPage(browser, all, lang);
    const tiles = await page.$$eval('#tools .tool', (as) => as.map((a) => ({
      id: a.getAttribute('data-tool'), href: a.getAttribute('href'), off: a.classList.contains('off'),
      name: a.querySelector('.tool-name').textContent, desc: a.querySelector('.tool-desc').textContent,
      src: a.querySelector('img.tool-art').getAttribute('src'), alt: a.querySelector('img.tool-art').getAttribute('alt'),
      loaded: a.querySelector('img.tool-art').complete,
    })));
    ok(tiles.map((t) => t.id).join() === ids.join(), lang + ': one tile per registry entry, in the registry order: ' + tiles.map((t) => t.id).join());
    for (const [i, t] of registry.entries()) {
      ok(tiles[i].name === t.short[lang] && tiles[i].desc === t.desc[lang], lang + ': ' + t.id + ' tile shows the short name and the description');
      ok(tiles[i].href === t.id + '/' && tiles[i].src === 'ui/cards/' + t.art && tiles[i].alt === '', lang + ': ' + t.id + ' tile links to its folder and shows its picture');
      ok(!tiles[i].off, lang + ': ' + t.id + ' is open with the right');
    }
    ok(errors.length === 0 && blocked.length === 0, lang + ': no script errors and nothing outside the site: ' + errors.concat(blocked).join(' | '));
    await ctx.close();
  }
  // without the right: Access is not drawn at all, the others are greyed and say so when tapped
  const some = Object.assign({}, all, { access: false, inventory: false });
  const { ctx, page } = await openPage(browser, some, 'en');
  const drawn = await page.$$eval('#tools .tool', (as) => as.map((a) => a.getAttribute('data-tool') + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawn === 'registry inventory:off crm catalogue tasks performance', 'no right: Access is not drawn, Inventory is greyed: ' + drawn);
  ok(await page.$('#tools .tool[data-tool="access"]') === null, 'Access has no tile at all without the right');
  ok((await page.getAttribute('.tool[data-tool="inventory"]', 'aria-disabled')) === 'true', 'a greyed tile is marked disabled');
  await page.click('.tool[data-tool="inventory"]', { force: true });
  ok(/do not have access/.test(await page.textContent('#notice')) && new URL(page.url()).pathname === '/delardi-board/', 'a greyed tile says so when tapped and goes nowhere');
  await ctx.close();
  // a session stored before go-live has only the old labels
  const old = { sales: true, stock: false, crm: true, catalogue: true, tasks: true, perf: true, access: false };
  const o = await openPage(browser, old, 'en');
  const drawnOld = await o.page.$$eval('#tools .tool', (as) => as.map((a) => a.getAttribute('data-tool') + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawnOld === 'registry inventory:off crm catalogue tasks performance', 'old labels only: the rights are read through the aliases: ' + drawnOld);
  await o.ctx.close();
  await browser.close();
  console.log(n + ' home page checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
