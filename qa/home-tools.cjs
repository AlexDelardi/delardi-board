// The home page (index.html) is built from home/src with the kit (home/src/build.py) and draws its tiles from the registry
// (ui/registry.json, inlined by ui/inline_registry.py); it holds no tool id, name or description of its own. It keeps the
// house rules: white page, square corners, no shadows, 44 px controls, nothing under 11 px, four, three or two columns.
// After the registry's tiles come the tools still to come (PLANNED in home/src/app.js): greyed, not links, a "Coming soon"
// badge in normal case, and a tap says they are coming soon.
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
  { id: 'labels', art: 'labels.webp', short: { en: 'Labels', ru: 'Бирки' }, desc: { en: 'Print the barcode tag for any piece, one by one or a whole delivery.', ru: 'Напечатать бирку со штрихкодом для любого изделия — по одной или на всю поставку.' } },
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
    ok((await page.textContent('#notice')) === soonText && new URL(page.url()).pathname === '/delardi-board/', lang + ': a tap on a tool still to come says so and goes nowhere');
    await page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('notice').textContent = ''; });
    await page.focus('.tool[data-planned="website"]');
    await page.keyboard.press('Enter');
    ok((await page.textContent('#notice')) === soonText && new URL(page.url()).pathname === '/delardi-board/', lang + ': Enter on a tool still to come says so too');
    ok(errors.length === 0 && blocked.length === 0, lang + ': no script errors and nothing outside the site: ' + errors.concat(blocked).join(' | '));
    await ctx.close();
  }
  // without the right: Access is not drawn at all, the others are greyed and say so when tapped
  const some = Object.assign({}, all, { access: false, inventory: false });
  const { ctx, page } = await openPage(browser, some, 'en');
  const drawn = await page.$$eval('#tools .tool', (as) => as.map((a) => (a.getAttribute('data-tool') || 'planned:' + a.getAttribute('data-planned')) + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawn === 'registry inventory:off crm catalogue tasks performance planned:labels:off planned:website:off', 'no right: Access is not drawn, Inventory is greyed, the tools still to come follow: ' + drawn);
  ok(await page.$('#tools .tool[data-tool="access"]') === null, 'Access has no tile at all without the right');
  ok((await page.getAttribute('.tool[data-tool="inventory"]', 'aria-disabled')) === 'true', 'a greyed tile is marked disabled');
  await page.click('.tool[data-tool="inventory"]', { force: true });
  ok(/do not have access/.test(await page.textContent('#notice')) && new URL(page.url()).pathname === '/delardi-board/', 'a greyed tile says so when tapped and goes nowhere');
  await ctx.close();
  // a session stored before go-live has only the old labels
  const old = { sales: true, stock: false, crm: true, catalogue: true, tasks: true, perf: true, access: false };
  const o = await openPage(browser, old, 'en');
  const drawnOld = await o.page.$$eval('#tools .tool[data-tool]', (as) => as.map((a) => a.getAttribute('data-tool') + (a.classList.contains('off') ? ':off' : '')).join(' '));
  ok(drawnOld === 'registry inventory:off crm catalogue tasks performance', 'old labels only: the rights are read through the aliases: ' + drawnOld);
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
  // a tile: picture (5:2 or lower), short name in Palatino 17, one description line in Small, at most two lines
  for (const w of [1280, 1024, 768, 390]) {
    const o = await at(true, 'ru', w, 900);
    const t = await o.page.$$eval('#tools .tool', (as) => as.map((a) => { const img = a.querySelector('.tool-art').getBoundingClientRect(), nm = getComputedStyle(a.querySelector('.tool-name')), d = a.querySelector('.tool-desc'), dc = getComputedStyle(d);
      return { ratio: img.width / img.height, font: nm.fontFamily, size: nm.fontSize, w: nm.fontWeight, ds: dc.fontSize, lines: Math.round(d.getBoundingClientRect().height / parseFloat(dc.lineHeight)) }; }));
    ok(t.every((x) => x.ratio >= 2.5 - 0.02), w + ' px: every picture is 5:2 or lower: ' + t.map((x) => x.ratio.toFixed(2)).join(' '));
    ok(t.every((x) => /Palatino/.test(x.font) && x.size === '17px' && Number(x.w) < 600), w + ' px: tile names in Palatino 17, not bold');
    ok(t.every((x) => x.ds === '13px' && x.lines >= 1 && x.lines <= 2), w + ' px: descriptions in Small (13 px), one or two lines: ' + t.map((x) => x.lines).join(' '));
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
      main: getComputedStyle(document.querySelector('main')).backgroundColor, tile: document.querySelector('#tools .tool') ? getComputedStyle(document.querySelector('#tools .tool')).backgroundColor : 'rgb(255, 255, 255)',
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

  await browser.close();
  console.log(n + ' home page checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
