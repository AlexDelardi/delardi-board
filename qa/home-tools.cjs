// The home page (index.html) is built from home/src with the kit (home/src/build.py) and draws its tiles from the registry
// (ui/registry.json, inlined by ui/inline_registry.py); it holds no tool id, name or description of its own. It keeps the
// house rules: white page, square corners, no shadows, 44 px controls, nothing under 11 px, four, three or two columns.
// After the registry's tiles, under the heading "Coming soon", come the tools still to come (PLANNED in home/src/app.js):
// greyed, not links, "Coming soon" in small letters by the name, and a tap says they are coming soon.
// Run from the repository root:  node qa/home-tools.cjs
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
const regBare = require('child_process').execFileSync('python3', ['-I', '-c', "import sys; sys.path.insert(0, 'ui'); from inline_registry import registry_js; from strip_comments import strip_js; sys.stdout.write(strip_js(registry_js()))"], { cwd: root, encoding: 'utf8' }).trim();
ok(regBare.length > 0 && home.split(regBare).length === 2, 'the page carries the registry script (ui/registry.js with ui/registry.json), once');
const own = home.replace(regBare, '');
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
// the tools still to come: their pictures are there and small; their names are the page's own (they are in no registry)
const PLANNED = [
  { id: 'labels', art: 'labels.webp', short: { en: 'Labels', ru: 'Бирки' }, desc: { en: 'Print the barcode tag for any piece, one by one or a whole delivery.', ru: 'Напечатать бирку со штрихкодом для любого изделия: по одной или на всю поставку.' } },
  { id: 'website', art: 'website.webp', short: { en: 'Website', ru: 'Сайт' }, desc: { en: 'What delardi.uz shows: pieces, prices, photos and stock.', ru: 'Что показывает delardi.uz: изделия, цены, фото и наличие.' } },
];
for (const p of PLANNED) {
  const f = path.join(root, 'ui/cards', p.art);
  ok(fs.existsSync(f) && fs.statSync(f).size < 40000, p.id + ' (coming soon) picture ' + p.art + ' is there and under 40 KB');
  ok(!ids.includes(p.id), p.id + ' is not in the registry: a tool still to come is in no menu and no rights screen');
}

// the single sign-in (ui/hub.js) is carried by the home page and by every tool, the same text everywhere; every page is built and carries it without its comments (ui/strip_comments.py)
const hub = fs.readFileSync(path.join(root, 'ui/hub.js'), 'utf8').trim();
const hubBare = require('child_process').execFileSync('python3', ['-I', '-c', "import sys; sys.path.insert(0, 'ui'); from strip_comments import strip_js; sys.stdout.write(strip_js(open('ui/hub.js', encoding='utf-8').read()))"], { cwd: root, encoding: 'utf8' }).trim();
ok(hubBare.length > 0 && hubBare.length < hub.length, 'ui/hub.js has comments that the built pages leave out');
for (const id of ['', ...ids]) ok(fs.readFileSync(path.join(root, id, 'index.html'), 'utf8').includes(hubBare), (id || 'home page') + ' carries ui/hub.js as it is in the repository (without comments)');
for (const id of ids) {
  const page = fs.readFileSync(path.join(root, id, 'index.html'), 'utf8');
  ok(page.includes('kitHubGate(TOOL_ID') && page.includes('kitHubAdopt(TOOL_ID') && page.includes('const TOOL_ID = "' + id + '"'), id + ' hands its sign-in to the home page');
  ok(page.includes('function kitHeader(') && /kitHeader\(\{/.test(page) && !page.includes('function kitToolsMenu(') && !page.includes('function kitPhoneMenu('), id + ' has the kit\'s bar and menu (the tools in it), and not the old drop-down');
}
// the page is built: home/src/build.py writes it, and qa/check-builds.py fails when it differs from the build
{
  const cp = require('child_process');
  ok(['template.html', 'home.css', 'app.js', 'build.py'].every((f) => fs.existsSync(path.join(root, 'home/src', f))), 'the home page has its sources in home/src');
  const keep = fs.readFileSync(path.join(root, 'index.html'));
  try {
    cp.execFileSync('python3', [path.join(root, 'home/src/build.py')], { cwd: '/', stdio: 'pipe' });
    ok(Buffer.compare(fs.readFileSync(path.join(root, 'index.html')), keep) === 0, 'index.html is exactly what home/src/build.py writes');
  } finally { fs.writeFileSync(path.join(root, 'index.html'), keep); }
  const runCheck = () => { try { return { rc: 0, out: cp.execFileSync('python3', [path.join(root, 'qa/check-builds.py')], { cwd: root, encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { rc: e.status, out: String(e.stdout) }; } };
  let r = runCheck();
  ok(r.rc === 0 && /PASS home\b/.test(r.out), 'check-builds rebuilds the home page and finds it the same');
  try {
    fs.writeFileSync(path.join(root, 'index.html'), keep.toString('utf8').replace('</body>', '<p>hand edit</p></body>'));
    r = runCheck();
    ok(r.rc === 1 && /FAIL home\b/.test(r.out), 'check-builds fails when index.html differs from the build');
    ok(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('<p>hand edit</p>'), 'check-builds puts the page back as it found it');
  } finally { fs.writeFileSync(path.join(root, 'index.html'), keep); }
}
ok(!/<!--/.test(home.replace(/<!DOCTYPE html>/i, '')), 'the built page carries no HTML comments');
ok(!home.includes('board_theme') && !/data-theme|prefers-color-scheme|sysdark/.test(home), 'the page has no light/dark switch: board_theme is not read, no dark rules');
ok(!/id="theme"/.test(home), 'the light/dark button is gone');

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
    const tiles = await page.$$eval('#tools .tool[data-tool]', (as) => as.map((a) => ({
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
    // after them, the tools still to come: greyed, not links, the badge in normal case, a tap says they are coming soon
    const order = await page.$$eval('#tools .tool', (as) => as.map((a) => a.getAttribute('data-tool') || 'planned:' + a.getAttribute('data-planned')).join());
    ok(order === ids.concat(PLANNED.map((p) => 'planned:' + p.id)).join(), lang + ': the tools still to come follow the registry tiles: ' + order);
    const soon = await page.$$eval('#tools .tool[data-planned]', (as) => as.map((a) => ({
      id: a.getAttribute('data-planned'), tag: a.tagName, href: a.getAttribute('href'), off: a.classList.contains('off'), disabled: a.getAttribute('aria-disabled'), tab: a.tabIndex,
      name: a.querySelector('.tool-name').textContent, desc: a.querySelector('.tool-desc').textContent, src: a.querySelector('img.tool-art').getAttribute('src'),
      loaded: a.querySelector('img.tool-art').complete && a.querySelector('img.tool-art').naturalWidth > 0,
      badge: a.querySelector('.status-text').textContent, transform: getComputedStyle(a.querySelector('.status')).textTransform, cursor: getComputedStyle(a).cursor,
      art: getComputedStyle(a.querySelector('.tool-art')).filter, h: a.getBoundingClientRect().height,
    })));
    ok(soon.length === PLANNED.length, lang + ': ' + PLANNED.length + ' tools still to come are drawn');
    const head = await page.$eval('#tools .coming', (n) => ({ h: n.querySelector('h2').textContent, by: n.getAttribute('aria-labelledby') === n.querySelector('h2').id, in: n.querySelectorAll('.tool[data-planned]').length, live: n.querySelectorAll('.tool[data-tool]').length,
      above: n.querySelector('h2').getBoundingClientRect().bottom <= Math.min(...[...n.querySelectorAll('.tool')].map((t) => t.getBoundingClientRect().top)) }));
    ok(head.h === (lang === 'en' ? 'Coming soon' : 'Скоро') && head.by && head.in === PLANNED.length && head.live === 0 && head.above, lang + ': they stand under a heading of their own: ' + JSON.stringify(head));
    for (const [i, p] of PLANNED.entries()) {
      const x = soon[i];
      ok(x.id === p.id && x.tag !== 'A' && x.href === null, lang + ': ' + p.id + ' (coming soon) is not a link');
      ok(x.off && x.disabled === 'true' && x.cursor === 'not-allowed' && /grayscale/.test(x.art), lang + ': ' + p.id + ' (coming soon) is greyed: ' + JSON.stringify(x));
      ok(x.tab === 0 && x.h >= 44, lang + ': ' + p.id + ' (coming soon) can be reached with the keyboard and is a big enough target');
      ok(x.name === p.short[lang] && x.desc === p.desc[lang] && x.src === 'ui/cards/' + p.art && x.loaded, lang + ': ' + p.id + ' (coming soon) shows its short name, description and picture');
      ok(x.badge === (lang === 'en' ? 'Coming soon' : 'Скоро') && x.transform === 'none', lang + ': ' + p.id + ' badge says "' + x.badge + '", not in capitals (' + x.transform + ')');
    }
    const soonText = lang === 'en' ? 'This tool is coming soon.' : 'Этот инструмент скоро появится.';
    await page.click('.tool[data-planned="labels"]', { force: true });
    ok((await page.textContent('#say p')) === soonText && new URL(page.url()).pathname === '/delardi-board/', lang + ': a tap on a tool still to come says so and goes nowhere');
    await page.keyboard.press('Escape');
    ok((await page.$('#say p')) === null, lang + ': Escape closes the message');
    await page.focus('.tool[data-planned="website"]');
    await page.keyboard.press('Enter');
    ok((await page.textContent('#say p')) === soonText && new URL(page.url()).pathname === '/delardi-board/', lang + ': Enter on a tool still to come says so too');
    ok(errors.length === 0 && blocked.length === 0, lang + ': no script errors and nothing outside the site: ' + errors.concat(blocked).join(' | '));
    await ctx.close();
  }
  // without the right: greyed, "No access" in small letters by the name, and it says so when tapped. Access too: greyed,
  // not left out, though the registry says no_right "hide" (that word is for the menu)
  const some = Object.assign({}, all, { access: false, inventory: false });
  const { ctx, page } = await openPage(browser, some, 'en');
  const drawn = await page.$$eval('#tools .tool', (as) => as.map((a) => (a.getAttribute('data-tool') || 'planned:' + a.getAttribute('data-planned')) + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawn === 'registry inventory:off crm catalogue tasks performance access:off planned:labels:off planned:website:off', 'no right: Inventory and Access are greyed, the tools still to come follow: ' + drawn);
  ok(registry.find((t) => t.id === 'access').no_right === 'hide', 'the registry still says "hide" for Access (the menu reads it), and Home draws it greyed all the same');
  for (const id of ['inventory', 'access']) {
    const g = await page.$eval('.tool[data-tool="' + id + '"]', (a) => { const st = a.querySelector('.status'), nm = a.querySelector('.tool-name').getBoundingClientRect(), r = st.getBoundingClientRect(), c = getComputedStyle(st), o = document.querySelector('.tool[data-tool="crm"] .status').getBoundingClientRect();
      return { tag: a.tagName, href: a.getAttribute('href'), disabled: a.getAttribute('aria-disabled'), text: st.textContent, size: c.fontSize, transform: c.textTransform, w: r.width, beside: r.left >= nm.left && r.top < nm.bottom + 2 && r.bottom > nm.top, open: Math.round(o.width) }; });
    ok(g.tag !== 'A' && g.href === null && g.disabled === 'true', id + ': a greyed tile is no link and marked disabled: ' + JSON.stringify(g));
    ok(g.text === 'No access' && g.size === '13px' && g.transform === 'none' && g.w > 40 && g.beside && g.open <= 1, id + ': "No access" in small letters by the name, and nothing written on an open tile: ' + JSON.stringify(g));
    await page.click('.tool[data-tool="' + id + '"]', { force: true });
    ok(/do not have access/.test(await page.textContent('#say p')) && new URL(page.url()).pathname === '/delardi-board/', id + ': a greyed tile says so when tapped and goes nowhere');
    await page.keyboard.press('Escape');
  }
  await ctx.close();
  // a session stored before go-live has only the old labels
  const old = { sales: true, stock: false, crm: true, catalogue: true, tasks: true, perf: true, access: false };
  const o = await openPage(browser, old, 'en');
  const drawnOld = await o.page.$$eval('#tools .tool[data-tool]', (as) => as.map((a) => a.getAttribute('data-tool') + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawnOld === 'registry inventory:off crm catalogue tasks performance access:off', 'old labels only: the rights are read through the aliases: ' + drawnOld);
  await o.ctx.close();

  // ---- the house rules, in a browser ----
  // the page at a size, signed in (every right) or out, in a language; extra: things to put in storage first
  async function at(signed, lang, width, height, extra, query) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: (extra && extra.dark) ? 'dark' : 'light' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const answer = { name: 'Zz Tester-Longname', expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: all, notices_unread: 3 };
    await ctx.route('**/*', async (r) => {
      const u = r.request().url();
      if (u.startsWith('data:')) return r.continue();
      if (u === HUB) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(answer) });
      if (u.startsWith(BASE)) {
        let rel = decodeURIComponent(new URL(u).pathname.replace('/delardi-board/', ''));
        if (rel === '' || rel.endsWith('/')) rel += 'index.html';
        const f = path.join(root, rel);
        if (!f.startsWith(root) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
        return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
      }
      return r.fulfill({ status: 404, body: '' });
    });
    const session = signed ? JSON.stringify({ token: 'tok-' + 'x'.repeat(40), name: answer.name, expires_at: answer.expires_at, tools: all }) : null;
    await ctx.addInitScript(([l, s, th]) => { try { localStorage.setItem('delardi_lang', l); if (s) localStorage.setItem('delardi_session', s); if (th) localStorage.setItem('board_theme', th); } catch (e) { /* ignore */ } }, [lang, session, extra && extra.theme]);
    await page.goto(BASE + (query || '?season=off'));
    await page.waitForSelector(signed ? '#tools:not([hidden])' : '#signin:not([hidden])');
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
    await page.waitForTimeout(100);
    return { ctx, page, errors };
  }
  const cols = (page) => page.$$eval('#tools .tool', (as) => { const top = as[0].getBoundingClientRect().top; return as.filter((a) => Math.abs(a.getBoundingClientRect().top - top) < 1).length; });
  // every rule the page must keep at any size, measured in the browser
  const rules = (page) => page.evaluate(() => {
    const bad = { radius: [], shadow: [], small: [], text: [] };
    const seen = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
    const name = (n) => n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).join('.') : '');
    for (const n of document.querySelectorAll('*')) {
      for (const pseudo of [null, '::before', '::after']) {
        const c = getComputedStyle(n, pseudo);
        if (pseudo && (c.content === 'none' || c.content === 'normal')) continue;
        if (['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].some((k) => c[k] !== '0px')) bad.radius.push(name(n) + (pseudo || ''));
        if (c.boxShadow !== 'none') bad.shadow.push(name(n) + (pseudo || ''));
      }
      if (!seen(n)) continue;
      const tab = n.matches('a[href], button, input, select, textarea, [tabindex]') && n.tabIndex >= 0 && !n.disabled;
      if (tab) { const r = n.getBoundingClientRect(); if (r.width < 44 || r.height < 44) bad.small.push(name(n) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
      const own = [...n.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim());
      if (own && parseFloat(getComputedStyle(n).fontSize) < 11) bad.text.push(name(n) + ' ' + getComputedStyle(n).fontSize);
    }
    return { ...bad, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  const clean = (r) => !r.radius.length && !r.shadow.length && !r.small.length && !r.text.length && !r.wide;

  // columns: four at 1100 px and up, three from 600 to 1099 px, two at 599 px and under
  for (const [w, c] of [[1280, 4], [1100, 4], [1099, 3], [1024, 3], [768, 3], [600, 3], [599, 2], [390, 2], [360, 2]]) {
    const o = await at(true, 'ru', w, 900);
    ok((await cols(o.page)) === c, 'at ' + w + ' px the tiles are in ' + c + ' columns');
    await o.ctx.close();
  }
  // all seven tiles of the live tools fully visible without scrolling on a 1280 x 720 desktop and a 1024 x 700 iPad in
  // landscape, in both languages, also in the Christmas season (its band takes 36 px); the tools still to come come after
  // them and may be below the fold there
  for (const [w, h] of [[1280, 720], [1024, 700]]) for (const lang of ['en', 'ru']) for (const q of ['?season=off', '?season=christmas']) {
    const o = await at(true, lang, w, h, null, q);
    const fit = await o.page.$$eval('#tools .tool[data-tool]', (as) => ({ n: as.length, all: as.every((a) => { const r = a.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }), y: scrollY,
      low: Math.max(...as.map((a) => Math.round(a.getBoundingClientRect().bottom))) }));
    ok(fit.n === 7 && fit.all && fit.y === 0, lang + ' ' + w + 'x' + h + ' (' + q.slice(8) + '): all seven live tiles fully visible without scrolling (lowest edge ' + fit.low + ')');
    await o.ctx.close();
  }
  // all nine, the tools still to come included, on an iPad held sideways (1024 x 768), in both languages
  for (const lang of ['en', 'ru']) {
    const o = await at(true, lang, 1024, 768);
    const fit = await o.page.$$eval('#tools .tool', (as) => ({ n: as.length, y: scrollY, low: Math.max(...as.map((a) => Math.round(a.getBoundingClientRect().bottom))), top: Math.min(...as.map((a) => Math.round(a.getBoundingClientRect().top))) }));
    ok(fit.n === 9 && fit.y === 0 && fit.top >= 56 && fit.low <= 768, lang + ' 1024x768: all nine tiles in sight without scrolling: ' + JSON.stringify(fit));
    await o.ctx.close();
  }
  // a tile: picture (5:2, and 4:1 from 900 to 1099 px, the whole picture in it), short name in Palatino 22 (18 on a phone) on
  // at most two lines, the description in Small and whole at every width
  for (const lang of ['ru', 'en']) for (const w of [1280, 1100, 1099, 1024, 900, 899, 768, 600, 599, 390, 360]) {
    const o = await at(true, lang, w, 900);
    const t = await o.page.$$eval('#tools .tool', (as) => as.map((a) => { const pic = a.querySelector('.tool-art'), img = pic.getBoundingClientRect(), name = a.querySelector('.tool-name'), nm = getComputedStyle(name), d = a.querySelector('.tool-desc'), dc = getComputedStyle(d), box = a.getBoundingClientRect();
      const text = document.createRange(); text.selectNodeContents(d); const tr = text.getBoundingClientRect();
      const c = getComputedStyle(a), art = getComputedStyle(pic);
      return { id: a.getAttribute('data-tool') || a.getAttribute('data-planned'), ratio: img.width / img.height, fit: art.objectFit, font: nm.fontFamily, size: nm.fontSize, w: nm.fontWeight, nlines: Math.round(name.getBoundingClientRect().height / parseFloat(nm.lineHeight)),
        ds: dc.fontSize, whole: d.scrollHeight <= d.clientHeight && tr.right <= box.right && tr.bottom <= box.bottom && dc.webkitLineClamp === 'none' && dc.textOverflow !== 'ellipsis' && dc.whiteSpace === 'normal',
        line: ['Top', 'Right', 'Bottom', 'Left'].map((k) => c['border' + k + 'Width'] + ' ' + c['border' + k + 'Style'] + ' ' + c['border' + k + 'Color']).join('|') }; }));
    const want = w >= 900 && w < 1100 ? 4 : 2.5, at2 = lang + ' ' + w + ' px: ';
    ok(t.length === 9 && t.every((x) => Math.abs(x.ratio - want) < 0.05 && x.fit === 'contain'), at2 + 'every picture stands whole in ' + want + ':1: ' + t.map((x) => x.ratio.toFixed(2) + ' ' + x.fit).join(' '));
    ok(t.every((x) => /Palatino/.test(x.font) && x.size === (w < 600 ? '18px' : '22px') && Number(x.w) < 600 && x.nlines >= 1 && x.nlines <= 2), at2 + 'tile names in Palatino ' + (w < 600 ? 18 : 22) + ', not bold, at most two lines: ' + t.map((x) => x.size + '/' + x.nlines).join(' '));
    ok(t.every((x) => x.ds === '13px' && x.whole), at2 + 'descriptions in Small (13 px) and whole: ' + t.filter((x) => !x.whole).map((x) => x.id).join(' '));
    ok(t.every((x) => x.line === Array(4).fill('1px solid rgb(143, 168, 204)').join('|')), at2 + 'every tile stands in the sky frame, on all four sides: ' + JSON.stringify(t.find((x) => x.line !== t[0].line) || t[0].line));
    await o.ctx.close();
  }
  // the title is the page's own, in the guideline's title size, with the line under it; signed in, the bar holds the wordmark
  // alone at its left and keeps the name for a screen reader; signed out it shows the rule and the name as before
  for (const signed of [true, false]) for (const lang of ['ru', 'en']) for (const w of [1280, 768, 390, 360]) {
    const o = await at(signed, lang, w, 800);
    const t = await o.page.evaluate(() => { const h = document.querySelector('main h1'), c = getComputedStyle(h), l = document.querySelector('main .lede'), k = document.querySelector('.kit-head .kit-rule'), nm = document.querySelector('.kit-head .kit-tool'), hr = h.getBoundingClientRect(), lr = l.getBoundingClientRect();
      const shown = (n) => { const r = document.createRange(); r.selectNodeContents(n); return [...n.querySelectorAll('*')].concat(n).some((x) => { const b = x.getBoundingClientRect(); return b.width > 2 && b.height > 2; }); };
      return { n: document.querySelectorAll('h1').length, text: h.textContent, size: c.fontSize, font: c.fontFamily, weight: c.fontWeight, under: lr.top >= hr.bottom - 1 && lr.top - hr.bottom < 12, first: hr.top < lr.top && lr.height > 0,
        rule: !!k && k.getClientRects().length > 0, name: shown(nm), whole: nm.scrollWidth <= nm.clientWidth, words: nm.textContent.trim(), hidden: !!nm.closest('[aria-hidden="true"],[hidden]') || getComputedStyle(nm).display === 'none' || getComputedStyle(nm).visibility === 'hidden' }; });
    const at2 = (signed ? 'signed in ' : 'signed out ') + lang + ' ' + w + ' px: ';
    ok(t.n === 1 && t.text === (lang === 'en' ? 'Internal tools' : 'Внутренние инструменты') && t.size === (w < 600 ? '24px' : '28px') && /Palatino/.test(t.font) && Number(t.weight) < 600 && t.under, at2 + 'the title with the line under it: ' + JSON.stringify(t));
    if (signed) ok(!t.rule && !t.name && t.words.length > 0 && !t.hidden, at2 + 'no rule and no name in the bar, the name is there for a screen reader: ' + JSON.stringify(t));
    else ok(t.name && t.whole && t.rule === (w >= 600), at2 + 'the bar names the page, not cut: ' + JSON.stringify(t));
    await o.ctx.close();
  }
  // everything the page says stands in a frame: the sign-in, a notice under the title; the passcode field has a slate border
  // that the eye finds, and one ring when it is chosen; a border that says "wrong" stays red with its ring
  for (const w of [1280, 390]) {
    const o = await at(false, 'en', w, 800, null, '?season=off&why=ended');
    const read = () => o.page.evaluate(() => { const b = (n) => { const c = getComputedStyle(n); return ['Top', 'Right', 'Bottom', 'Left'].map((k) => c['border' + k + 'Width'] + ' ' + c['border' + k + 'Color']).join('|'); };
      const f = document.querySelector('#signin input'), c = getComputedStyle(f), box = document.getElementById('notice-box');
      return { card: b(document.getElementById('signin')), notice: box.hidden ? null : getComputedStyle(box).borderRightWidth + ' ' + getComputedStyle(box).borderRightColor, field: b(f), ring: c.outlineStyle === 'none' ? 'none' : c.outlineWidth + ' ' + c.outlineColor + ' ' + c.outlineOffset, on: document.activeElement === f }; });
    const SKY = Array(4).fill('1px rgb(143, 168, 204)').join('|'), all4 = (x) => Array(4).fill('1px rgb(' + x + ')').join('|');
    await o.page.evaluate(() => document.activeElement.blur());
    const a = await read();
    ok(a.card === SKY && a.notice === '1px rgb(143, 168, 204)' && a.field === all4('91, 100, 120') && a.ring === 'none', w + ' px: the sign-in and what is said over it stand in the sky frame, its field has the slate border: ' + JSON.stringify(a));
    await o.page.focus('#signin input');
    const c = await read();
    ok(c.on && c.field === all4('8, 41, 102') && c.ring === '2px rgb(8, 41, 102) -1px', w + ' px: the chosen field has one ring, its border under it in the same colour: ' + JSON.stringify(c));
    await o.page.click('#signin button[type=submit]');
    await o.page.waitForSelector('.signin-err:not([hidden])');
    await o.page.focus('#signin input');
    const e = await read();
    ok(e.field === Array(4).fill('2px rgb(140, 47, 47)').join('|') && /^2px rgb\(140, 47, 47\) -1px$/.test(e.ring), w + ' px: a field that is wrong keeps its red border, with one red ring: ' + JSON.stringify(e));
    await o.ctx.close();
    const d = await at(true, 'en', w, 800, null, '?season=off&denied=inventory');
    const nb = await d.page.evaluate(() => { const box = document.getElementById('notice-box'), c = getComputedStyle(box), t = document.querySelector('main h1').getBoundingClientRect(); return { hidden: box.hidden, line: c.borderTopWidth + ' ' + c.borderLeftWidth, top: c.borderTopStyle, c: c.borderRightColor, under: box.getBoundingClientRect().top >= t.bottom, text: box.textContent.trim() }; });
    ok(!nb.hidden && nb.top === 'solid' && parseFloat(nb.line) >= 1 && nb.c === 'rgb(143, 168, 204)' && nb.under && /do not have access/.test(nb.text), w + ' px: a notice stands in a frame under the title: ' + JSON.stringify(nb));
    await d.ctx.close();
  }
  // on paper: no bar, no buttons, no short message; the tiles stay, whole and in their frames
  {
    const o = await at(true, 'ru', 794, 1123, null, '?season=off&denied=inventory');
    await o.page.click('.tool[data-planned="labels"]', { force: true });
    await o.page.waitForSelector('#say p');
    await o.page.emulateMedia({ media: 'print' });
    const p = await o.page.evaluate(() => { const seen = (n) => n.getClientRects().length > 0; return { bar: [...document.querySelectorAll('.kit-head')].some(seen), buttons: [...document.querySelectorAll('button, .btn')].filter(seen).map((n) => n.id || n.className), say: [...document.querySelectorAll('#say *')].some(seen), tiles: [...document.querySelectorAll('#tools .tool')].filter(seen).length, title: seen(document.querySelector('main h1')), wide: document.documentElement.scrollWidth > innerWidth }; });
    ok(!p.bar && p.buttons.length === 0 && !p.say && p.tiles === 9 && p.title && !p.wide, 'on paper: the title and the nine tiles, no bar, no buttons, no short message: ' + JSON.stringify(p));
    await o.ctx.close();
  }
  // content up to 1280 px wide
  {
    const o = await at(true, 'en', 1600, 900);
    const g = await o.page.$eval('#tools', (n) => n.getBoundingClientRect().width);
    ok(g <= 1280 && g >= 1200, 'at 1600 px the tiles take at most 1280 px: ' + g);
    await o.ctx.close();
  }
  // no radius, no shadow, no control under 44 px, no text under 11 px, no sideways scroll: signed out and in, both languages,
  // every size; and with the menu and the What's new dialog open
  for (const signed of [false, true]) for (const lang of ['en', 'ru']) {
    const o = await at(signed, lang, 1280, 800);
    for (const w of [360, 390, 768, 1024, 1280]) {
      await o.page.setViewportSize({ width: w, height: 800 });
      await o.page.waitForTimeout(50);
      const r = await rules(o.page);
      ok(clean(r), (signed ? 'signed in' : 'signed out') + ', ' + lang + ', ' + w + ' px: square, no shadows, 44 px controls, text from 11 px, no sideways scroll: ' + JSON.stringify(r));
      if (signed && (w === 390 || w === 1280)) {
        await o.page.click('.kit-head [data-part="burger"]');
        await o.page.waitForSelector('#kit-menu');
        const m = await rules(o.page);
        ok(clean(m), lang + ', ' + w + ' px, the menu open: the same rules hold: ' + JSON.stringify(m));
        await o.page.click('#kit-menu [data-part="news"]');
        await o.page.waitForSelector('.kit-dlg');
        await o.page.waitForTimeout(100);
        const d = await rules(o.page);
        ok(clean(d), lang + ', ' + w + ' px, What\'s new open: the same rules hold: ' + JSON.stringify(d));
        await o.page.keyboard.press('Escape');
      }
    }
    ok(o.errors.length === 0, (signed ? 'signed in' : 'signed out') + ', ' + lang + ': no script errors: ' + o.errors.join(' | '));
    await o.ctx.close();
  }
  // a stored dark theme and a dark device change nothing: the page is white
  for (const signed of [false, true]) {
    const o = await at(signed, 'en', 1280, 800, { theme: 'dark', dark: true });
    const c = await o.page.evaluate(() => ({ body: getComputedStyle(document.body).backgroundColor, html: getComputedStyle(document.documentElement).backgroundColor, theme: document.documentElement.getAttribute('data-theme'),
      main: getComputedStyle(document.querySelector('main')).backgroundColor, tile: document.querySelector('#tools .tool:not(.off)') ? getComputedStyle(document.querySelector('#tools .tool:not(.off)')).backgroundColor : 'rgb(255, 255, 255)',
      card: getComputedStyle(document.querySelector('#signin')).backgroundColor }));
    ok(c.body === 'rgb(255, 255, 255)' && ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'].includes(c.html) && ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'].includes(c.main) && c.tile === 'rgb(255, 255, 255)' && c.theme === null,
      (signed ? 'signed in' : 'signed out') + ': with board_theme "dark" stored on a dark device the page is white: ' + JSON.stringify(c));
    await o.ctx.close();
  }
  // signed out: no tile at all, the tools still to come included
  for (const lang of ['en', 'ru']) {
    const o = await at(false, lang, 1280, 800);
    const seen = await o.page.$$eval('.tool', (as) => as.filter((a) => a.getClientRects().length > 0).length);
    ok(seen === 0 && !(await o.page.isVisible('.tool[data-planned]')), lang + ': signed out, no tile is shown, not even the tools still to come');
    await o.ctx.close();
  }
  // the sign-in card is the guideline's lock card: a navy-deep mast with the wordmark, a white card, one passcode field, one primary button
  {
    const o = await at(false, 'en', 1280, 800);
    const c = await o.page.evaluate(() => { const f = document.getElementById('signin'), mast = f.querySelector('.lock-mast');
      return { mast: mast ? getComputedStyle(mast).backgroundColor : null, mark: !!(mast && mast.querySelector('img[alt]')), card: getComputedStyle(f).backgroundColor, body: !!f.querySelector('.lock-body'),
        fields: f.querySelectorAll('input').length, pass: f.querySelectorAll('input[type=password]').length, buttons: f.querySelectorAll('button').length, primary: f.querySelectorAll('button.btn.primary[type=submit]').length }; });
    ok(c.mast === 'rgb(0, 26, 74)' && c.mark && c.card === 'rgb(255, 255, 255)' && c.body && c.fields === 1 && c.pass === 1 && c.buttons === 1 && c.primary === 1, 'the sign-in card: navy-deep mast with the wordmark, white card, one passcode field, one primary button: ' + JSON.stringify(c));
    await o.ctx.close();
  }

  // the two v4 assertions for Home (qa/lib/v4checks.cjs, home.tiles and home.accessBadge; the v4 shell suite runs them at
  // every size): clean on the page as it is, and each fails on every broken copy made for it, and there alone
  {
    const V4 = require('./lib/v4checks.cjs'), T = require('./lib/v4tools.cjs');
    const run = async (x) => { const [w, h] = x.size || [1280, 800], o = await T.open(browser, { tool: 'home', state: x.state, lang: x.lang || 'en', w, h, transform: x.css ? (html) => html.replace('</head>', '<style>' + x.css + '</style></head>') : x.swap && ((html) => { ok(html.split(x.swap[0]).length === 2, 'the edit finds its place once: ' + x.swap[0]); return html.replace(x.swap[0], () => x.swap[1]); }) });
      try { if (x.after) await o.page.evaluate(x.after); const r = await V4.runToolSet('home', o.page, o.tool.setExp(o.state, o.mock), { step: 'V5' });
        return { bad: r.findings, not: r.notProved, errors: o.errors.slice() }; } finally { await o.close(); } };
    const say = (r) => r.bad.map((f) => f.check + ' ' + f.selector + ': ' + f.detail).slice(0, 3).join(' | ');
    for (const state of ['tiles', 'tiles-few-rights', 'tiles-no-notices', 'tiles-99-more']) for (const [size, lang] of [[[360, 740], 'ru'], [[599, 900], 'en'], [[600, 900], 'ru'], [[899, 900], 'en'], [[900, 900], 'ru'], [[1099, 900], 'en'], [[1100, 900], 'ru'], [[1920, 1080], 'en']]) {
      const r = await run({ state, size, lang });
      ok(r.bad.length === 0 && r.not.length === 0 && r.errors.length === 0, 'v4 home, ' + state + ', ' + lang + ' ' + size.join('x') + ': tiles and accessBadge are proved and clean: ' + say(r) + r.errors.join(' | '));
    }
    const TILES = 'home.tiles', BADGE = 'home.accessBadge';
    for (const x of [
      { fault: 'three columns still at 1100 px', check: TILES, state: 'tiles', size: [1100, 900], css: '.tools{--cols:3!important}', says: /3 tiles in the first row/ },
      { fault: 'three columns on a phone', check: TILES, state: 'tiles', size: [390, 844], css: '.tools{--cols:3!important}', says: /3 tiles in the first row/ },
      { fault: 'the picture 5:2 at 1024 px', check: TILES, state: 'tiles', size: [1024, 768], css: '.tool-art{aspect-ratio:5/2!important}', says: /2\.50:1 at 1024 px; expected 4:1/ },
      { fault: 'the picture 4:1 on a phone', check: TILES, state: 'tiles', size: [390, 844], css: '.tool-art{aspect-ratio:4/1!important}', says: /4\.00:1 at 390 px; expected 5:2/ },
      { fault: 'the picture cut at 1024 px', check: TILES, state: 'tiles', size: [1024, 768], css: '.tool-art{object-fit:cover!important}', says: /cut or stretched/ },
      { fault: 'a name on three lines', check: TILES, state: 'tiles', size: [390, 844], after: () => { document.querySelector('.tool-name').textContent = 'Zz a name that is far too long for a tile here'; }, says: /the name takes [3-9] lines/ },
      { fault: 'names 17 px as before', check: TILES, state: 'tiles', css: '.tool-name{font-size:17px!important}', says: /the name is 17px/ },
      { fault: 'descriptions cut after one line', check: TILES, state: 'tiles', lang: 'ru', css: '.tool-desc{height:20px;overflow:hidden;padding:0 16px!important}', says: /the description is cut/ },
      { fault: 'a navy line on the top of the tiles', check: TILES, state: 'tiles', css: '.tool{border-top:3px solid #082966!important}', says: /expected the sky line on all four sides/ },
      { fault: 'the pale frame, white on white', check: TILES, state: 'tiles', size: [390, 844], css: '.tool{border-color:#D3DCE9!important}', says: /expected the sky line on all four sides/ },
      { fault: 'Access left out for a person who may not open it', check: TILES, state: 'tiles-few-rights', after: () => document.querySelector('.tool[data-tool="access"]').remove(), says: /8 tiles drawn; expected 9/, also: BADGE },
      { fault: 'a greyed tile that is a link', check: TILES, state: 'tiles-few-rights', after: () => { const t = document.querySelector('.tool[data-tool="inventory"]'), a = document.createElement('a'); for (const k of t.attributes) a.setAttribute(k.name, k.value); a.href = 'inventory/'; a.append(...t.childNodes); t.replaceWith(a); }, says: /does not open, and is a, inventory/ },
      { fault: 'a greyed tile without a word why', check: TILES, state: 'tiles-few-rights', size: [390, 844], css: '.tool.off .status{display:none!important}', says: /by its name stands ""; expected "No access"/ },
      { fault: 'a greyed tile as white as the others', check: TILES, state: 'tiles-few-rights', css: '.tool.off{background:#fff!important}', says: /as white as one that does/ },
      { fault: 'the tools still to come without their heading', check: TILES, state: 'tiles', css: '.coming h2{display:none!important}', says: /0 headings in the tiles/ },
      { fault: 'the tools in another order', check: TILES, state: 'tiles', after: () => { const a = document.querySelectorAll('#tools > .tool'); a[1].after(a[0]); }, says: /the tiles are Inventory, Registry/ },
      { fault: 'a badge for a person who may not open Access', check: BADGE, state: 'tiles-few-rights', after: () => { const b = document.createElement('span'); b.className = 'badge'; b.textContent = '4'; b.setAttribute('aria-label', '4 unread notices'); document.querySelector('.tool[data-tool="access"]').append(b); }, says: /for a person who may not open Access/ },
      { fault: 'the page forgets to ask for the right', check: BADGE, state: 'tiles-few-rights', swap: ['shownN = signed && accessOk && unread > 0', 'shownN = signed && unread > 0'], says: /for a person who may not open Access/ },
      { fault: 'the badge is gone', check: BADGE, state: 'tiles', after: () => { document.querySelector('.badge').hidden = true; }, says: /0 badges drawn/ },
      { fault: 'a badge with 0', check: BADGE, state: 'tiles-no-notices', after: () => { const b = document.querySelector('.tool[data-tool="access"] .badge') || document.querySelector('.tool[data-tool="access"]').appendChild(document.createElement('span')); b.className = 'badge'; b.hidden = false; b.textContent = '0'; }, says: /no notice waits/ },
      { fault: 'a badge with another number', check: BADGE, state: 'tiles', after: () => { document.querySelector('.badge').textContent = '2'; }, says: /says "2"; expected "3"/ },
      { fault: '120 written out', check: BADGE, state: 'tiles-99-more', after: () => { document.querySelector('.badge').textContent = '120'; }, says: /says "120"; expected "99\+"/ },
      { fault: 'the badge on another tile', check: BADGE, state: 'tiles', after: () => { document.querySelector('.tool[data-tool="crm"]').append(document.querySelector('.badge')); }, says: /does not lie on the Access tile/ },
      { fault: 'a badge that a screen reader hears as a bare number', check: BADGE, state: 'tiles', after: () => { document.querySelector('.badge').setAttribute('aria-label', '3'); }, says: /a screen reader hears "3"/ },
      { fault: 'a pale badge', check: BADGE, state: 'tiles', css: '.badge{background:#D3DCE9!important}', says: /expected white on navy/ },
    ]) {
      const r = await run(x);
      ok(r.bad.some((f) => f.check === x.check && x.says.test(f.detail)) && r.bad.every((f) => f.check === x.check || f.check === x.also), 'v4 home, a broken copy (' + x.fault + ') fails ' + x.check + ' and nothing else: ' + say(r));
    }
  }

  await browser.close();
  console.log(n + ' home page checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
