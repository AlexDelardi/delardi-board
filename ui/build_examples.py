# Builds ui/examples/shell.html: a page of examples of the kit's top bar, menu and dialog (ui/shell.js, ui/dialog.js),
# for review, screenshots and qa/shell.cjs. Not a tool and not linked from anywhere. The kit is inlined as the tools'
# builds do it (kit.css into the <style>; hub.js, registry.js, tools.js, dialog.js, shell.js ahead of the page's own
# script) and the comments are taken out (ui/strip_comments.py). Run from anywhere: python3 ui/build_examples.py
#
# The page uses invented data only: a person "Zz ...", a session whose rights leave Inventory greyed and Access hidden,
# and a stand-in for hub-api (kitHubCall) that answers "news" with three made-up announcements.
# Address options: ?lang=ru, ?mode=signedout | client, ?menu=open, ?news=open, ?help=open, ?guard=off (no beforeLeave).
# demo.news = 'ok' | 'markup' | '400' | 'reject' | 'empty' chooses the stand-in's answer; demo.leave = true | false is
# what beforeLeave answers.
import base64
import pathlib
import sys

UI = pathlib.Path(__file__).resolve().parent
ROOT = UI.parent
sys.path.insert(0, str(UI))
from inline_registry import registry_js  # noqa: E402
from strip_comments import strip_page  # noqa: E402

TEMPLATE = '''<!DOCTYPE html>
<html lang="en" translate="no">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="google" content="notranslate">
<title>Delardi kit: bar, menu and dialog</title>
<link rel="icon" href="__FAVICON__">
<style>
/*__KIT_CSS__*/
.demo { max-width: 960px; margin: 0 auto; padding: 32px 24px; }
.demo p { max-width: 560px; margin: 0; }
@media (max-width: 599px) { .demo { padding: 24px 16px; } }
</style>
</head>
<body>
<div id="app">
<header id="bar" class="kit-head"></header>
<nav class="kit-tabs" id="tabs"></nav>
<main class="demo"><h1 class="title" id="demo-title"></h1><p id="demo-text"></p></main>
</div>
<script>
__SCRIPT__
</script>
</body>
</html>
'''

DEMO = r'''
(function () {
  const q = new URLSearchParams(location.search);
  const S = { lang: q.get('lang') === 'ru' ? 'ru' : 'en', mode: ['signedout', 'client'].indexOf(q.get('mode')) >= 0 ? q.get('mode') : 'normal', cur: 'USD' };
  const PERSON = 'Zz Alexandrina Montgomery-Zorn';
  const SECTIONS = ['overview', 'brands', 'team', 'plans'];
  const T = {
    en: { title: 'The bar, the menu and the dialog', text: 'The bar above is built by the kit. The menu opens with the three bars, or add ?menu=open to the address.',
      overview: 'Overview', brands: 'Brands', team: 'Team', plans: 'Plans', note: 'Shift until 21:00', leave: 'Leave client view', leaveShort: 'Leave', home: 'Tools', currency: 'Currency' },
    ru: { title: 'Панель, меню и окно', text: 'Панель выше построена набором. Меню открывается тремя полосками, или добавьте ?menu=open к адресу.',
      overview: 'Обзор', brands: 'Бренды', team: 'Команда', plans: 'Планы', note: 'Смена до 21:00', leave: 'Выйти из режима клиента', leaveShort: 'Выйти', home: 'Инструменты', currency: 'Валюта' }
  };
  const NEWS = [
    { id: 2, published_at: '2026-10-21T09:00:00Z', title: { en: 'Catalogue: hide prices', ru: 'Каталог: скрыть цены' },
      body: { en: 'A switch in the bar hides prices from the client.', ru: 'Переключатель в панели скрывает цены для клиента.' } },
    { id: 3, published_at: '2026-11-16T09:00:00Z', title: { en: 'Three tools have new names', ru: 'У трёх инструментов новые названия' },
      body: { en: 'Old bookmarks keep working.', ru: 'Старые закладки продолжают работать.' } },
    { id: 1, published_at: '2026-10-02T09:00:00Z', title: { en: 'A new look for the till', ru: 'Новый вид кассы' },
      body: { en: 'The buttons are larger.\nNothing else changes.', ru: 'Кнопки стали крупнее.\nБольше ничего не меняется.' } }
  ];
  const D = window.demo = { calls: [], leaves: [], locks: 0, leftClient: 0, leave: true, news: 'ok', renders: 0, render: render };

  try {
    localStorage.setItem('delardi_session', JSON.stringify({ token: 'zz-demo-token', name: PERSON, expires_at: '2099-01-01T00:00:00Z',
      tools: { registry: true, inventory: false, crm: true, catalogue: true, tasks: true, performance: true, access: false } }));
  } catch (e) { /* private mode: every tool counts as allowed */ }

  kitHubCall = function (action, body) {
    D.calls.push({ action: action, body: body });
    if (D.news === 'hold') return new Promise(function (res) { D.release = function () { res({ status: 200, data: { news: NEWS } }); }; });
    if (D.news === 'reject') return Promise.reject(new Error('stand-in'));
    if (D.news === '400') return Promise.resolve({ status: 400, data: { error: 'Unknown action' } });
    if (D.news === 'empty') return Promise.resolve({ status: 200, data: { news: [] } });
    const list = D.news === 'markup' ? NEWS.concat([{ id: 4, published_at: '2026-09-01T09:00:00Z', title: { en: 'Markup <b>x</b>', ru: 'Разметка <b>x</b>' }, body: { en: '<i>y</i>', ru: '<i>y</i>' } }]) : NEWS;
    return Promise.resolve({ status: 200, data: { news: list } });
  };

  function section() {
    const h = location.hash.replace(/^#\//, '');
    return SECTIONS.indexOf(h) >= 0 ? h : 'overview';
  }
  function currency() {
    const g = document.createElement('span');
    g.className = 'kit-lang';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', T[S.lang].currency);
    ['USD', 'UZS'].forEach(function (c) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'kit-hbtn';
      b.textContent = c;
      b.setAttribute('aria-pressed', c === S.cur ? 'true' : 'false');
      b.addEventListener('click', function () { S.cur = c; render(); });
      g.appendChild(b);
    });
    return g;
  }
  function render() {
    D.renders++;
    const t = T[S.lang], cur = section();
    const client = S.mode === 'client', signedout = S.mode === 'signedout';
    const h = kitHeader({
      tool: signedout ? null : (client ? 'catalogue' : 'performance'),
      title: signedout ? { en: T.en.home, ru: T.ru.home } : undefined,
      lang: S.lang,
      person: S.mode === 'normal' ? PERSON : null,
      personNote: t.note,
      sections: SECTIONS.map(function (s) { return { label: t[s], href: '#/' + s, current: s === cur }; }),
      switches: function () {
        if (q.get('swlink') !== '1') return [currency()];
        const a = document.createElement('a');
        a.className = 'kit-hbtn';
        a.href = '#/plans';
        a.textContent = t.plans;
        return [a, currency()];
      },
      onLang: function (l) { S.lang = l; render(); },
      onLock: function () { D.locks++; kitMenuClose(); },
      beforeLeave: q.get('guard') === 'off' ? undefined : function (href) { D.leaves.push(href || 'lock'); return Promise.resolve(D.leave); },
      mode: S.mode,
      onLeaveClient: function () { D.leftClient++; },
      leaveClientLabel: t.leave,
      leaveClientShort: t.leaveShort,
      titleHref: '#/overview'
    });
    h.id = 'bar';
    document.getElementById('bar').replaceWith(h);
    const nav = document.getElementById('tabs');
    nav.replaceChildren.apply(nav, SECTIONS.map(function (s) {
      const a = document.createElement('a');
      a.className = 'kit-tab';
      a.id = 'tab-' + s;
      a.href = '#/' + s;
      a.textContent = t[s];
      if (s === cur) a.setAttribute('aria-current', 'page');
      return a;
    }));
    document.documentElement.lang = S.lang;
    document.getElementById('demo-title').textContent = t.title;
    document.getElementById('demo-text').textContent = t.text;
  }
  window.addEventListener('hashchange', render);
  render();
  if (q.get('menu') === 'open') { const b = document.querySelector('.kit-burger'); if (b) b.click(); }
  if (q.get('news') === 'open') kitShellNews(S.lang);
  if (q.get('help') === 'open') kitDialog({ title: kitShellT(S.lang).help, body: Object.assign(document.createElement('p'), { className: 'kit-calm', textContent: kitShellT(S.lang).helpText }), lang: S.lang });
})();
'''

MODULES = ['hub.js', 'registry.js', 'tools.js', 'dialog.js', 'shell.js']


def build():
    brand = ROOT / 'brand'
    uri = lambda f, kind: 'data:' + kind + ';base64,' + base64.b64encode((brand / f).read_bytes()).decode()
    parts = []
    for m in MODULES:
        if m == 'registry.js':
            parts.append(registry_js())
        else:
            parts.append((UI / m).read_text(encoding='utf-8'))
    js = '\n'.join(parts) + '\n' + DEMO
    assert TEMPLATE.count('/*__KIT_CSS__*/') == 1 and TEMPLATE.count('__SCRIPT__') == 1
    page = TEMPLATE.replace('/*__KIT_CSS__*/', (UI / 'kit.css').read_text(encoding='utf-8'))
    page = page.replace('__SCRIPT__', js)
    page = page.replace('__WORDMARK__', uri('wordmark_white.svg', 'image/svg+xml'))
    page = page.replace('__FAVICON__', uri('favicon.png', 'image/png'))
    for tok in ('__WORDMARK__', '__FAVICON__', '__SCRIPT__', '__KIT_CSS__'):
        assert tok not in page, tok
    page = strip_page(page)
    dest = UI / 'examples' / 'shell.html'
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(page, encoding='utf-8', newline='\n')
    return dest, len(page)


if __name__ == '__main__':
    dest, size = build()
    print('built', dest.relative_to(ROOT), size, 'bytes')
