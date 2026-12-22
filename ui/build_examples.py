# Builds the kit's pages of examples, for review, screenshots and the checks; not tools and not linked from anywhere:
#   ui/examples/shell.html    the top bar, menu and dialog (ui/shell.js, ui/dialog.js); checked by qa/shell.cjs
#   ui/examples/actions.html  the confirm, the undo bar, unsaved typing (ui/confirm.js, undo.js, unsaved.js);
#                             checked by qa/actions.cjs
# The kit is inlined as the tools' builds do it (kit.css into the <style>; hub.js, registry.js, layer.js, dialog.js,
# confirm.js, undo.js, unsaved.js, shell.js ahead of the page's own script) and the comments are taken out (ui/strip_comments.py).
# Run from anywhere: python3 ui/build_examples.py
#
# shell.html uses invented data only: a person "Zz ...", a session whose rights leave Inventory greyed and Access hidden,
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
<title>__TITLE__</title>
<link rel="icon" href="__FAVICON__">
<style>
/*__KIT_CSS__*/
.demo { max-width: 960px; margin: 0 auto; padding: 32px 24px; }
.demo p { max-width: 560px; margin: 0; }
@media (max-width: 599px) { .demo { padding: 24px 16px; } }
</style>
</head>
<body>
__BODY__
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

SHELL_BODY = '''<div id="app">
<div class="top kit-top">
<header id="bar" class="kit-head"></header>
<nav class="kit-tabs" id="tabs"></nav>
</div>
<main class="demo"><h1 class="title" id="demo-title"></h1><p id="demo-text"></p></main>
</div>'''

# actions.html: the confirm, the undo bar and "unsaved typing asks", under the kit's bar for an invented tool (Tasks, two
# sections, a link among the switches, Lock). The confirm: buttons that open a plain confirm, a destructive one with three
# changes (one without a "was"), one to double-click, one with a pick list (choice), and a button that redraws the page a second later. The undo bar: a
# list of invented briefs; "Archive" takes the first one off and shows the bar with a reverse that puts it back, a second
# one's reverse fails, a third action replaces the bar. A page bar fixed at the bottom, which the undo bar keeps clear of.
# A sheet with one text field and an "Urgent" toggle (a change made by a click alone) registered through kitUnsaved, Save
# and Close; the browser's Back asks through kitUnsavedBack. Address options: ?lang=ru, ?open=plain | danger | choice, ?undo=<seconds> (the undo bar's clock; tests only).
# demo.results lists each confirm's answer ({ name, v }); demo.render() redraws the page behind an open dialog;
# demo.reverses lists the undo reverses called (by action number); demo.leaves the tool's beforeLeave calls and
# demo.leave what it answers; demo.locks counts Lock.
ACTIONS_BODY = """<div id="app">
<header id="bar" class="kit-head"></header>
<main class="demo" id="demo"></main>
<section class="demo" id="more">
<h2 class="h2" id="undo-head"></h2>
<div class="demo-row" id="undo-row"></div>
<ul class="demo-list" id="rows"></ul>
<div class="demo-sheet" id="sheet" role="region" aria-labelledby="sheet-title">
<h2 class="h2" id="sheet-title"></h2>
<label class="lbl" for="note" id="note-lbl"></label>
<input id="note" type="text" autocomplete="off">
<div class="demo-row"><button type="button" class="btn primary" id="note-save"></button><button type="button" class="btn" id="sheet-close"></button><button type="button" class="btn" id="note-urgent" aria-pressed="false"></button></div>
<p class="small" id="note-state"></p>
</div>
<button type="button" class="btn" id="sheet-open" hidden></button>
</section>
<div class="demo-bottom" id="demo-bottom"><span id="bottom-text"></span><button type="button" class="btn" id="bottom-btn"></button></div>
</div>"""

ACTIONS = r'''
(function () {
  const q = new URLSearchParams(location.search);
  const S = { lang: q.get('lang') === 'ru' ? 'ru' : 'en', saved: '', sheet: true, urgent: false, savedUrgent: false };
  const SECS = Number(q.get('undo')) > 0 ? Number(q.get('undo')) : undefined;
  const T = {
    en: { head: 'Kit examples', title: 'Confirm', text: 'Each button opens the kit\'s confirm. The answer shows below.',
      plain: 'Archive the brief', danger: 'Delete receipt 1042', double: 'Send the order (try a double click)', refresh: 'Redraw the page in 1 second',
      answer: 'Last answer', none: 'none yet', yes: 'confirmed', no: 'cancelled', redraws: 'Redrawn',
      plainTitle: 'Archive the brief?', plainBody: 'It leaves the list of open briefs. It can be found in the archive.', plainOk: 'Archive',
      dangerTitle: 'Delete receipt 1042?', dangerBody: 'The sale is taken back.', dangerOk: 'Delete receipt',
      items: 'Items', total: 'Total', stock: 'Back to stock', pieces: '3 pieces',
      doubleTitle: 'Send the order to Zz Supplier?', doubleBody: 'Zz Supplier receives it by email.', doubleOk: 'Send',
      choice: 'Close the Zz project', choiceTitle: 'Close the Zz project?', choiceBody: 'Its 4 open briefs need someone.', choiceOk: 'Close the project',
      choiceLbl: 'Who takes the open briefs?', choiceNone: 'Leave them with nobody', briefs: 'Open briefs (4)', project: 'Project', open: 'open', closed: 'closed',
      nobody: 'nobody', choiceNote: 'Zz Boris is away this week.',
      list: 'List', archive: 'Archive', swlink: 'Zz board', person: 'Zz Example Person',
      undoHead: 'Undo', archiveOne: 'Archive the first brief', archiveFail: 'Archive (the undo fails)', markDone: 'Mark the first brief done',
      archived: 'archived.', marked: 'marked done.', failMsg: 'Zz server said no.',
      sheet: 'Zz note', note: 'Note', save: 'Save', close: 'Close', reopen: 'Open the note', savedAs: 'Saved', nothing: 'nothing', urgent: 'Urgent',
      bottom: 'Zz bottom bar of the page', bottomBtn: 'Total' },
    ru: { head: 'Примеры набора', title: 'Подтверждение', text: 'Каждая кнопка открывает подтверждение из набора. Ответ виден ниже.',
      plain: 'Отправить бриф в архив', danger: 'Удалить чек 1042', double: 'Отправить заказ (попробуйте двойной щелчок)', refresh: 'Перерисовать страницу через секунду',
      answer: 'Последний ответ', none: 'пока нет', yes: 'подтверждено', no: 'отменено', redraws: 'Перерисовано',
      plainTitle: 'Отправить бриф в архив?', plainBody: 'Он уйдёт из списка открытых брифов. Его можно найти в архиве.', plainOk: 'В архив',
      dangerTitle: 'Удалить чек 1042?', dangerBody: 'Продажа отменяется.', dangerOk: 'Удалить чек',
      items: 'Позиции', total: 'Сумма', stock: 'Вернётся на склад', pieces: '3 шт.',
      doubleTitle: 'Отправить заказ Zz Supplier?', doubleBody: 'Zz Supplier получит его по почте.', doubleOk: 'Отправить',
      choice: 'Закрыть проект Zz', choiceTitle: 'Закрыть проект Zz?', choiceBody: 'Его 4 открытым брифам нужен ответственный.', choiceOk: 'Закрыть проект',
      choiceLbl: 'Кому передать открытые брифы?', choiceNone: 'Оставить без ответственного', briefs: 'Открытые брифы (4)', project: 'Проект', open: 'открыт', closed: 'закрыт',
      nobody: 'без ответственного', choiceNote: 'Zz Boris на этой неделе отсутствует.',
      list: 'Список', archive: 'Архив', swlink: 'Zz доска', person: 'Zz Пример Сотрудника',
      undoHead: 'Отмена действия', archiveOne: 'Отправить первый бриф в архив', archiveFail: 'В архив (отмена не удастся)', markDone: 'Отметить первый бриф выполненным',
      archived: 'отправлен в архив.', marked: 'отмечен выполненным.', failMsg: 'Zz сервер отказал.',
      sheet: 'Zz заметка', note: 'Заметка', save: 'Сохранить', close: 'Закрыть', reopen: 'Открыть заметку', savedAs: 'Сохранено', nothing: 'ничего', urgent: 'Срочно',
      bottom: 'Zz нижняя панель страницы', bottomBtn: 'Итого' }
  };
  const D = window.demo = { results: [], renders: 0, render: render, ask: ask, rows: [], acts: 0, reverses: [], leaves: [], leave: true, locks: 0, choices: [], saves: 0, closes: 0, backLeaves: 0 };
  for (let i = 1; i <= 12; i++) D.rows.push('Zz brief ' + i);
  const note = document.getElementById('note');

  function ask(name) {
    const t = T[S.lang], lang = S.lang;
    let p;
    if (name === 'danger') {
      p = kitConfirm({ title: t.dangerTitle, body: t.dangerBody, danger: true, ok: t.dangerOk, lang: lang,
        changes: [{ label: t.items, was: '3', becomes: '0' }, { label: t.total, was: '1 250 000 UZS', becomes: '0 UZS' }, { label: t.stock, becomes: t.pieces }] });
    } else if (name === 'choice') {
      const who = { anna: 'Zz Anna', boris: 'Zz Boris' };
      p = kitConfirm({ title: t.choiceTitle, body: t.choiceBody, ok: t.choiceOk, lang: lang,
        choice: { label: t.choiceLbl, options: [{ value: 'anna', label: who.anna }, { value: 'boris', label: who.boris }, { value: 'none', label: t.choiceNone }],
          onChange: function (v) { D.choices.push(v); return v === 'boris' ? new Promise(function (r) { setTimeout(function () { r(t.choiceNote); }, 30); }) : ''; } },
        changes: function (v) {
          const rows = [{ label: t.project, was: t.open, becomes: t.closed }];
          if (v) rows.push({ label: t.briefs, was: 'Zz Carl', becomes: who[v] || t.nobody });
          return rows;
        } });
    } else if (name === 'double') {
      p = kitConfirm({ title: t.doubleTitle, body: t.doubleBody, ok: t.doubleOk, lang: lang });
    } else {
      p = kitConfirm({ title: t.plainTitle, body: t.plainBody, ok: t.plainOk, lang: lang });
    }
    p.then(function (v) { D.results.push({ name: name, v: v }); answer(); });
    return p;
  }
  function button(id, label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }
  function section() { return location.hash === '#/archive' ? 'archive' : 'list'; }
  function act(kind) {
    const t = T[S.lang], name = D.rows.shift();
    if (!name) return;
    drawRows();
    const n = ++D.acts;
    const undo = kind === 'fail'
      ? function () { D.reverses.push(n); return Promise.reject(new Error(t.failMsg)); }
      : function () { D.reverses.push(n); D.rows.unshift(name); drawRows(); };
    kitUndo({ text: name + ' ' + (kind === 'done' ? t.marked : t.archived), undo: undo, seconds: SECS, lang: S.lang });
  }
  function drawRows() {
    const ul = document.getElementById('rows');
    ul.replaceChildren.apply(ul, D.rows.slice(0, 4).map(function (r) { const li = document.createElement('li'); li.className = 'item'; li.textContent = r; return li; }));
  }
  function drawSheet() {
    const t = T[S.lang];
    document.getElementById('sheet').hidden = !S.sheet;
    document.getElementById('sheet-open').hidden = S.sheet;
    document.getElementById('note-state').textContent = t.savedAs + ': ' + (S.saved || t.nothing) + (S.savedUrgent ? ' · ' + t.urgent : '');
    document.getElementById('note-urgent').setAttribute('aria-pressed', S.urgent ? 'true' : 'false');
  }
  function render() {
    D.renders++;
    const t = T[S.lang], cur = section();
    const h = kitHeader({
      tool: 'tasks', lang: S.lang, person: t.person,
      sections: [{ label: t.list, href: '#/list', current: cur === 'list' }, { label: t.archive, href: '#/archive', current: cur === 'archive' }],
      switches: function () {
        const a = document.createElement('a');
        a.className = 'kit-hbtn';
        a.href = '#/archive';
        a.setAttribute('data-demo', 'swlink');
        a.textContent = t.swlink;
        return [a];
      },
      onLang: function (l) { S.lang = l; render(); },
      onLock: function () { D.locks++; kitMenuClose(); },
      beforeLeave: function (href) { D.leaves.push(href || 'lock'); return Promise.resolve(D.leave); }
    });
    h.id = 'bar';
    document.getElementById('bar').replaceWith(h);
    const title = document.createElement('h1');
    title.className = 'title';
    title.textContent = t.title;
    const text = document.createElement('p');
    text.textContent = t.text;
    const row = document.createElement('div');
    row.className = 'demo-row';
    row.appendChild(button('open-plain', t.plain, 'btn primary', function () { ask('plain'); }));
    row.appendChild(button('open-danger', t.danger, 'btn', function () { ask('danger'); }));
    row.appendChild(button('open-double', t.double, 'btn', function () { ask('double'); }));
    row.appendChild(button('open-choice', t.choice, 'btn', function () { ask('choice'); }));
    row.appendChild(button('refresh', t.refresh, 'btn quiet', function () { setTimeout(render, 1000); }));
    const ans = document.createElement('p');
    ans.className = 'small';
    ans.id = 'demo-answer';
    ans.setAttribute('aria-live', 'polite');
    document.getElementById('demo').replaceChildren(title, text, row, ans);
    document.getElementById('undo-head').textContent = t.undoHead;
    const ur = document.getElementById('undo-row');
    ur.replaceChildren(button('undo-archive', t.archiveOne, 'btn', function () { act('archive'); }),
      button('undo-fail', t.archiveFail, 'btn', function () { act('fail'); }),
      button('undo-second', t.markDone, 'btn', function () { act('done'); }));
    document.getElementById('sheet-title').textContent = t.sheet;
    document.getElementById('note-lbl').textContent = t.note;
    document.getElementById('note-save').textContent = t.save;
    document.getElementById('sheet-close').textContent = t.close;
    document.getElementById('note-urgent').textContent = t.urgent;
    document.getElementById('sheet-open').textContent = t.reopen;
    document.getElementById('bottom-text').textContent = t.bottom;
    document.getElementById('bottom-btn').textContent = t.bottomBtn;
    document.documentElement.lang = S.lang;
    drawRows();
    drawSheet();
    answer();
  }
  function answer() {
    const t = T[S.lang], last = D.results[D.results.length - 1];
    document.getElementById('demo-answer').textContent = t.answer + ': ' + (last ? (last.v ? t.yes : t.no) : t.none) + ' · ' + t.redraws + ': ' + D.renders;
  }
  document.getElementById('note-save').addEventListener('click', function () { S.saved = note.value; S.savedUrgent = S.urgent; D.saves++; drawSheet(); });
  document.getElementById('note-urgent').addEventListener('click', function () { S.urgent = !S.urgent; drawSheet(); });
  document.getElementById('sheet-close').addEventListener('click', function () {
    kitUnsavedAsk(S.lang).then(function (go) { if (!go) return; note.value = S.saved; S.urgent = S.savedUrgent; S.sheet = false; D.closes++; drawSheet(); });
  });
  document.getElementById('sheet-open').addEventListener('click', function () { S.sheet = true; drawSheet(); note.focus(); });
  kitUnsaved(function () { return S.sheet && (note.value !== S.saved || S.urgent !== S.savedUrgent); });
  kitUnsavedBack({ lang: function () { return S.lang; }, onLeave: function () { note.value = S.saved; S.urgent = S.savedUrgent; drawSheet(); D.backLeaves++; } });
  window.addEventListener('hashchange', function () { note.value = S.saved; S.urgent = S.savedUrgent; render(); });
  render();
  if (['plain', 'danger', 'double', 'choice'].indexOf(q.get('open')) >= 0) ask(q.get('open'));
})();
'''

# the kit, in the order every build inlines it
KIT = ['hub.js', 'registry.js', 'layer.js', 'dialog.js', 'confirm.js', 'undo.js', 'unsaved.js', 'back.js', 'shell.js']

PAGES = {
    'shell.html': ('Delardi kit: bar, menu and dialog', SHELL_BODY, DEMO, KIT, ''),
    'actions.html': ('Delardi kit: confirm, undo and unsaved typing', ACTIONS_BODY, ACTIONS, KIT,
                     '.demo-row { display: flex; flex-wrap: wrap; gap: 12px; margin: 24px 0 16px; }\n'
                     '#app { padding-bottom: 96px; }\n'
                     '.demo-list { margin: 0; padding: 0; list-style: none; }\n'
                     '.demo-list li { padding: 8px 0; border-bottom: 1px solid #D3DCE9; }\n'
                     '.demo-sheet { max-width: 560px; margin: 24px 0 0; padding: 16px; border: 1px solid #D3DCE9; border-top: 2px solid #082966; }\n'
                     '.demo-sheet[hidden] { display: none; }\n'
                     '#note-urgent[aria-pressed="true"] { font-weight: 700; border-color: #082966; }\n'
                     '.demo-bottom { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 12px; '
                     'min-height: 64px; padding: 10px 16px; background: #EEF1F7; border-top: 1px solid #D3DCE9; }\n'),
}


def build_one(name, title, body, demo, modules, css):
    brand = ROOT / 'brand'
    uri = lambda f, kind: 'data:' + kind + ';base64,' + base64.b64encode((brand / f).read_bytes()).decode()
    parts = []
    for m in modules:
        if m == 'registry.js':
            parts.append(registry_js())
        else:
            parts.append((UI / m).read_text(encoding='utf-8'))
    js = '\n'.join(parts) + '\n' + demo
    assert TEMPLATE.count('/*__KIT_CSS__*/') == 1 and TEMPLATE.count('__SCRIPT__') == 1
    page = TEMPLATE.replace('/*__KIT_CSS__*/', (UI / 'kit.css').read_text(encoding='utf-8') + css)
    page = page.replace('__TITLE__', title).replace('__BODY__', body)
    page = page.replace('__SCRIPT__', js)
    page = page.replace('__WORDMARK__', uri('wordmark_white.svg', 'image/svg+xml'))
    page = page.replace('__FAVICON__', uri('favicon.png', 'image/png'))
    for tok in ('__WORDMARK__', '__FAVICON__', '__SCRIPT__', '__KIT_CSS__', '__TITLE__', '__BODY__'):
        assert tok not in page, tok
    page = strip_page(page)
    dest = UI / 'examples' / name
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(page, encoding='utf-8', newline='\n')
    return dest, len(page)


def build():
    return [build_one(name, *spec) for name, spec in PAGES.items()]


if __name__ == '__main__':
    for dest, size in build():
        print('built', dest.relative_to(ROOT), size, 'bytes')
