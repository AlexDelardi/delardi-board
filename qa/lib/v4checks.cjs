// The shared assertions of guideline v4, section 8 (wave 6, slice 6.1, task 6.1-1).
// Each check is one async function (page, exp) → findings: [{ check, selector, detail }]; an empty list is a pass.
// `page` is an open Playwright page, `exp` says what is expected for the view (selectors, numbers, the Currency mode),
// so the same checks run on the model page (qa/fixtures/v4/kit.html, from V0) and on each tool (from V1) with the
// tool's own selectors. DEFAULTS below are the kit's names; a caller overrides only what differs.
//
// Slack: SLACK (2 px) is allowed only where text width decides whether something fits or where a part sits (spill,
// clipping at a fold point, the pinned positions, the menu's geometry, the beside rule), because Palatino and
// Evolventa are not in the container and stand-in fonts are measured. Nothing else has slack: 44 px is 44, 11 px is 11,
// 48 px rows are 48, the bar is 56, and G22 keeps the guideline's own 1 px (so a field 2 px out of line fails).
// Sub-pixel rounding (EPS) is not slack.
//
// Checks that change the page (scroll, open the menu, set a frame's width, press keys) put it back before they return.
'use strict';

const SLACK = 2;
const EPS = 0.01;

const COLORS = {
  navy: 'rgb(8, 41, 102)', navyDeep: 'rgb(0, 26, 74)', sky: 'rgb(143, 168, 204)', mist: 'rgb(211, 220, 233)',
  card: 'rgb(238, 241, 247)', white: 'rgb(255, 255, 255)', alert: 'rgb(140, 47, 47)'
};

const DEFAULTS = {
  bar: '.kit-head',
  barView: 'staff',                       // staff | home | client | signedout, or a function (width) → list
  tabsRow: '.kit-tabs',
  tab: '.kit-tabs .kit-tab',
  burger: '.kit-head .kit-burger',
  menuWrap: '#kit-menu',
  menuPanel: '#kit-menu .kit-shell-panel',
  menuScrim: '#kit-menu .kit-shell-scrim',
  menuOrder: ['person', 'tools', 'sections', 'switches', 'lang', 'news', 'help', 'lock'],
  menuSections: '[data-part="sections"] a',
  menuTools: '[data-part="tools"] .kit-p-item',
  greyed: [],                             // tool names that must be greyed (no right)
  currency: { mode: 'menu', sel: '[data-switch="currency"]', where: null },
  frames: '.frame',
  tables: '.tbl',
  spillIn: '.frame, .card, .btn, button, .kit-tab, .kit-tabs, .kit-head, .kit-shell-panel, .panel, td, th, .v4-bottom',
  areas: null,                            // mixed-frame: restrict to these grids/flex boxes (null: every one)
  matrix: null,                           // { table, denied, deniedName (localized), key, dash }
  folds: [],                              // [{ table, frame, limit, selector?, action?, editable? }]
  beside: [],                             // [{ table: frame of the table, area }]
  bottomBar: null,                        // { sel, rows: 1, maxH: 80 (or max), safeArea?, upTo?, tabCap? }
  undoShown: false,                       // the view shows the undo bar (it must be drawn, above the bottom bar)
  expect: { frames: 1, tables: 1 },       // at least this many frames and tables drawn (contrast, rowHeight, mixedFrame)
  openBody: 'tbody.open',                 // a row opened with what belongs to it (Inventory, Review): its whole body on card (contrast)
  totalRow: null,                         // a total row inside tbody (selector), checked as a total, not striped
  totals: [],                             // tables (selectors) that must show a total row (contrast)
  currentTab: null,                       // href of the tab that must be marked current (and in the menu's "This tool"); false: none may be
  menuClose: '#kit-menu .kit-p-close',
  // Options for the live tools (qa/v4-shell.cjs); the model page uses none of them.
  barHolds: null,                         // { part: [regex source, ...] }: exactly these controls, by name, in that bar part
  hasTabs: true,                          // false: the page has no tab row on the kit (keyboard: the bar only)
  ownTabs: null,                          // the word of the current tab in a row of the page's own (tabsRow, tab), under the page's head
  barNext: null,                          // with it: the control that follows the bar (the first in the page's head)
  menuHere: null,                         // hrefs the menu's "This tool" must list, for a page without the kit's tab row
  menuToolList: null,                     // [{ name, href, state: here | link | greyed }]: exactly these tools in the menu, in this order
  brandLink: undefined,                   // where the wordmark leads (its href as written); null: no link; undefined: not checked
  menuInUse: 1,                           // tools marked as the one in use (Home: 0)
  tabCount: null,                         // regex source: a count at the end of a tab's label, not repeated in the menu
  spillOuter: false,                      // true: of parts inside each other that leave the same box, only the outermost
  lengthen: null,                         // selector made long (min-height) while the pinned parts are checked, for short data
  undo: '.kit-undo',
  main: 'main',
  phoneMax: 599,
  rowMin: 48,
  target: 44,
  textMin: 11
};
const cfg = (exp) => Object.assign({}, DEFAULTS, exp || {}, { currency: Object.assign({}, DEFAULTS.currency, (exp && exp.currency) || {}),
  expect: Object.assign({}, DEFAULTS.expect, (exp && exp.expect) || {}) });

// ---- helpers inside the page (window.__v4), put in once per document ----
const HELPERS = String.raw`
window.__v4 = (function () {
  const drawn = (el) => {
    if (!el || !el.isConnected || !el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const desc = (el) => {
    if (!el || el.nodeType !== 1) return String(el);
    if (window.__v4desc) return window.__v4desc(el);   // a caller's own way to name an element (qa/v4-shell.cjs: stable keys)
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    cls.split(/\s+/).filter(Boolean).slice(0, 3).forEach(c => { s += '.' + c; });
    const dp = el.getAttribute('data-part'); if (dp) s += '[data-part=' + dp + ']';
    const host = el.closest('[id]');
    if (host && host !== el) s = '#' + host.id + ' ' + s;
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return t ? s + ' "' + t + '"' : s;
  };
  const rect = (el) => el.getBoundingClientRect();
  const inter = (a, b) => ({ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) });
  // r clipped by every box between node and stop (exclusive) that does not show its overflow
  const clipped = (r, node, stop) => {
    let out = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    for (let a = node; a && a !== stop && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out = inter(out, a.getBoundingClientRect());
    }
    return out;
  };
  const textRect = (t) => { const r = document.createRange(); r.selectNodeContents(t); return r.getBoundingClientRect(); };
  // everything drawn under root that leaves box (± slack); text by its own extent
  const spillOut = (root, box, slack, vertical) => {
    const out = [];
    const bad = (r) => r.right - r.left > 0.5 && (r.right > box.right + slack || r.left < box.left - slack || (vertical && r.bottom - r.top > 0.5 && (r.bottom > box.bottom + slack || r.top < box.top - slack)));
    for (const e of root.querySelectorAll('*')) {
      if (!drawn(e)) continue;
      const cs = getComputedStyle(e);
      if (cs.position === 'fixed') continue;
      const r = clipped(rect(e), e.parentElement, root);
      if (bad(r)) out.push({ el: e, r });
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode;
      if (!t.textContent.trim() || !drawn(t.parentElement)) continue;
      const r = clipped(textRect(t), t.parentElement, root);
      if (bad(r)) out.push({ el: t.parentElement, r, text: t.textContent.trim().slice(0, 24) });
    }
    return out;
  };
  const contentBox = (el) => {
    const r = rect(el), cs = getComputedStyle(el);
    const n = (p) => parseFloat(cs[p]) || 0;
    return { left: r.left + n('borderLeftWidth') + n('paddingLeft'), right: r.right - n('borderRightWidth') - n('paddingRight'),
      top: r.top + n('borderTopWidth') + n('paddingTop'), bottom: r.bottom - n('borderBottomWidth') - n('paddingBottom') };
  };
  // the name a screen reader gives (a plain approximation of the accessible-name rules)
  const textAlt = (n) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1) return '';
    if (n.getAttribute('aria-hidden') === 'true') return '';
    if (n.tagName === 'IMG') return n.getAttribute('alt') || '';
    return Array.from(n.childNodes).map(textAlt).join('');
  };
  const name = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) return lb.split(/\s+/).map(id => { const x = document.getElementById(id); return x ? textAlt(x) : ''; }).join(' ').trim();
    const al = el.getAttribute('aria-label');
    if (al && al.trim()) return al.trim();
    if (el.labels && el.labels.length) return Array.from(el.labels).map(textAlt).join(' ').trim();
    const t = textAlt(el).replace(/\s+/g, ' ').trim();
    return t || (el.getAttribute('title') || '').trim();
  };
  const focusables = (root) => Array.from(root.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]'))
    .filter(n => !n.disabled && n.tabIndex >= 0 && drawn(n) && !n.closest('[inert]'));
  const folded = (table) => { const h = table.querySelector('thead'); return !h || !h.getClientRects().length; };
  // something is drawn that a person sees: text, a replaced or form element, a ground, a border, a shadow or a
  // generated content (a spacer that only takes room is not)
  const boxPaints = (x) => {
    const cs = getComputedStyle(x);
    if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') return true;
    if (cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
    if (['Top', 'Right', 'Bottom', 'Left'].some(s => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none')) return true;
    return ['::before', '::after'].some(p => { const c = getComputedStyle(x, p).content; return !!c && c !== 'none' && c !== 'normal' && c !== '""'; });
  };
  const paints = (el) => {
    if (!drawn(el)) return false;
    if (el.textContent.trim()) return true;
    for (const x of [el].concat(Array.from(el.querySelectorAll('*')))) {
      if (!drawn(x)) continue;
      if (/^(img|svg|canvas|video|iframe|input|select|textarea|button|object|embed)$/i.test(x.tagName) || boxPaints(x)) return true;
    }
    return false;
  };
  // the bottom of what is pinned at the top of the window (the bar and/or the tab row), 0 when nothing is
  const pinnedTop = (rowSel, barSel) => {
    const row = document.querySelector(rowSel), bar = document.querySelector(barSel);
    const r = row ? row.getBoundingClientRect() : null, b = bar ? bar.getBoundingClientRect() : null;
    const fromRow = r && r.bottom > 0 && r.top <= 1 ? r.bottom : 0;
    const fromBar = b && b.top <= 0.5 && b.bottom > 0 ? Math.max(b.bottom, r && r.top <= b.bottom + 1 ? r.bottom : 0) : 0;
    return Math.max(fromRow, fromBar);
  };
  return { drawn, desc, rect, clipped, spillOut, contentBox, name, focusables, folded, textRect, paints, pinnedTop };
})();`;

async function ensure(page) {
  const has = await page.evaluate(() => !!window.__v4);
  if (!has) await page.addScriptTag({ content: HELPERS });
}
const mk = (check) => (selector, detail) => ({ check, selector, detail });
// exp.expect: fewer frames or tables drawn than expected is a finding (a check must not pass because its target is gone)
async function shortfall(page, e, check, kinds) {
  const got = await page.evaluate(([fs, ts]) => {
    const V = window.__v4;
    return { frames: Array.from(document.querySelectorAll(fs)).filter(V.drawn).length, tables: Array.from(document.querySelectorAll(ts)).filter(V.drawn).length };
  }, [e.frames, e.tables]);
  return kinds.filter(k => typeof e.expect[k] === 'number' && got[k] < e.expect[k])
    .map(k => mk(check)(k === 'frames' ? e.frames : e.tables, got[k] + ' ' + k + ' drawn; expected at least ' + e.expect[k]));
}
// exp.lengthen: the page is made long enough to scroll its pinned parts away; returns the way back
async function lengthen(page, sel) {
  if (!sel) return async () => {};
  const had = await page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const k = n.style.minHeight; n.style.minHeight = (innerHeight + 1200) + 'px'; return { k }; }, sel);
  return async () => { if (had) await page.evaluate(([s, k]) => { const n = document.querySelector(s); if (n) { n.style.minHeight = k; if (!n.getAttribute('style')) n.removeAttribute('style'); } }, [sel, had.k]); };
}
const geo = (page) => page.evaluate(() => ({ w: document.documentElement.clientWidth, h: innerHeight, y: scrollY }));

// ---------------------------------------------------------------------------------------------------------------------
// 1. G14: no sideways scroll of the page.
async function pageScroll(page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
  const f = mk('pageScroll');
  return r.sw > r.cw || r.bw > r.cw ? [f('html', 'page is ' + Math.max(r.sw, r.bw) + ' px wide in a ' + r.cw + ' px window')] : [];
}

// 2. G14: no box scrolls sideways (overflow-x auto or scroll with more inside than it shows).
async function boxScroll(page) {
  await ensure(page);
  const out = await page.evaluate(() => {
    const V = window.__v4, o = [];
    for (const e of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(e);
      if (cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') continue;
      if (!V.drawn(e)) continue;
      if (e.scrollWidth > e.clientWidth) o.push([V.desc(e), 'scrolls sideways: ' + e.scrollWidth + ' px in ' + e.clientWidth]);
    }
    return o;
  });
  return out.map(([s, d]) => mk('boxScroll')(s, d));
}

// 3. Nothing spills out of its frame, card, button, tab, bar or panel (± SLACK), and no clipping box hides part of
// what it holds (a box with overflow hidden that is narrower than its content, unless it cuts with an ellipsis).
async function spill(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate(([sel, SLACK, outer]) => {
    const V = window.__v4, o = [], seen = new Set();
    for (const c of document.querySelectorAll(sel)) {
      if (!V.drawn(c)) continue;
      const box = V.rect(c);
      const vertical = c.matches('button, .btn, .kit-tab');
      const left = V.spillOut(c, box, SLACK, vertical);
      for (const s of left) {
        if (outer && left.some(x => x.el !== s.el && x.el.contains(s.el))) continue;
        const key = V.desc(c) + '>' + V.desc(s.el);
        if (seen.has(key)) continue;
        seen.add(key);
        o.push([key, (s.text ? 'text "' + s.text + '"' : 'box') + ' at ' + Math.round(s.r.left) + '..' + Math.round(s.r.right) + ' x ' + Math.round(s.r.top) + '..' + Math.round(s.r.bottom) +
          ' leaves ' + Math.round(box.left) + '..' + Math.round(box.right) + ' x ' + Math.round(box.top) + '..' + Math.round(box.bottom)]);
      }
    }
    for (const b of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(b);
      if (cs.overflowX !== 'hidden' && cs.overflowX !== 'clip') continue;
      if (cs.textOverflow === 'ellipsis' || !V.drawn(b) || b.getBoundingClientRect().width <= 2) continue;
      if (b.scrollWidth > b.clientWidth + SLACK) o.push([V.desc(b), 'clips its content: ' + b.scrollWidth + ' px in ' + b.clientWidth]);
    }
    return o;
  }, [e.spillIn, SLACK, e.spillOuter]);
  return out.map(([s, d]) => mk('spill')(s, d));
}

// 4. G16: areas side by side are framed the same way (both or neither). An area is a drawn child of a grid or flex box
// that is a block of content, not a control and not part of a table: at least AREA_MIN.w × AREA_MIN.h px, not a link,
// button, field or label. Areas side by side are found explicitly (VIS-18 F4): children of one box whose vertical
// ranges overlap share a row, and every rendered row is compared, not only the first. Framed means a visible top and
// left border on the area or on a child of it that is not a control.
const AREA_MIN = { w: 120, h: 80 };
const AREA_CONTROL = 'a, button, input, select, textarea, label, summary, [role=button], [role=link], [role=tab]';
async function mixedFrame(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate(([areas, MIN, CONTROL]) => {
    const V = window.__v4, o = [];
    const boxes = areas ? Array.from(document.querySelectorAll(areas)) : Array.from(document.querySelectorAll('body *'));
    const hb = (k) => { const cs = getComputedStyle(k); return parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== 'none'; };
    for (const g of boxes) {
      const cs = getComputedStyle(g);
      if (!/grid|flex/.test(cs.display) || !V.drawn(g)) continue;
      if (g.closest('table')) continue;
      const kids = Array.from(g.children).filter(k => {
        if (!V.drawn(k) || k.matches(CONTROL)) return false;
        const r = k.getBoundingClientRect();
        return r.width >= MIN.w && r.height >= MIN.h;
      }).map(k => ({ k, r: k.getBoundingClientRect() }));
      if (kids.length < 2) continue;
      // rows: areas whose vertical ranges overlap (by more than a pixel), joined transitively
      const rows = [];
      kids.sort((a, b) => a.r.top - b.r.top).forEach(x => {
        const hit = rows.filter(R => R.some(y => x.r.top < y.r.bottom - 1 && y.r.top < x.r.bottom - 1));
        if (!hit.length) { rows.push([x]); return; }
        const merged = [x].concat(...hit);
        hit.forEach(R => rows.splice(rows.indexOf(R), 1));
        rows.push(merged);
      });
      rows.sort((a, b) => Math.min(...a.map(x => x.r.top)) - Math.min(...b.map(x => x.r.top)));
      rows.forEach((row, ri) => {
        if (row.length < 2) return;
        // side by side: at least two of them do not overlap horizontally
        if (!row.some(a => row.some(b => a !== b && (b.r.left >= a.r.right - 1 || b.r.right <= a.r.left + 1)))) return;
        row.sort((a, b) => a.r.left - b.r.left);
        const fr = row.map(({ k }) => hb(k) || Array.from(k.children).some(c => !c.matches(CONTROL) && hb(c)));
        if (fr.some(x => x) && fr.some(x => !x)) o.push([V.desc(g), 'side by side (row ' + (ri + 1) + ' of the box): ' + row.map(({ k }, i) => V.desc(k) + (fr[i] ? ' framed' : ' flat')).join(' | ')]);
      });
    }
    return o;
  }, [e.areas, AREA_MIN, AREA_CONTROL]);
  return (await shortfall(page, e, 'mixedFrame', ['frames'])).concat(out.map(([s, d]) => mk('mixedFrame')(s, d)));
}

// 5. G15, section 5: the bar holds exactly the expected parts for the view, in order, on one 56 px row.
function barList(view, width) {
  if (typeof view === 'function') return view(width);
  if (Array.isArray(view)) return view;
  // signed out: wordmark, title and language (the 1 px rule beside the title from 600 px, as in a staff bar; a phone
  // drops it, as the kit does)
  if (view === 'signedout') return width <= 599 ? ['brand', 'title', 'lang'] : ['brand', 'rule', 'title', 'lang'];
  if (view === 'client') return width <= 599 ? ['brand', 'lang', 'leave'] : ['brand', 'rule', 'title', 'lang', 'leave'];
  const staff = width <= 599 ? ['brand', 'title', 'burger'] : width <= 899 ? ['brand', 'rule', 'title', 'lock', 'burger'] : ['brand', 'rule', 'title', 'person', 'lock', 'burger'];
  if (view === 'home') return staff.filter(p => p !== 'rule' && p !== 'title');
  return staff;
}
async function bar(page, exp) {
  const e = cfg(exp), f = mk('bar');
  await ensure(page);
  const g = await page.evaluate((sel) => {
    const V = window.__v4, h = document.querySelector(sel);
    if (!h) return null;
    const r = h.getBoundingClientRect();
    const parts = Array.from(h.querySelectorAll(':scope > [data-part]')).filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden');
    // anything drawn that is not a named part (an icon-only button, a badge), and any control outside the named parts
    const other = Array.from(h.children).filter(n => !n.hasAttribute('data-part') && V.paints(n)).map(V.desc);
    const named = Array.from(h.querySelectorAll(':scope > [data-part]'));
    const stray = V.focusables(h).filter(n => !named.some(p => p.contains(n))).map(V.desc);
    const brand = h.querySelector(':scope > [data-part="brand"]');
    const link = brand && (brand.matches('a[href], [role=link]') ? brand : brand.querySelector('a[href], [role=link]'));
    return { brand: !!brand, href: link ? link.getAttribute('href') || '(no address)' : null, h: r.height, parts: parts.map(n => n.getAttribute('data-part')), inside: parts.every(n => { const k = n.getBoundingClientRect(); return k.top >= r.top - 0.5 && k.bottom <= r.bottom + 0.5; }), other, stray,
      controls: parts.map(n => ({ part: n.getAttribute('data-part'), names: V.focusables(n).map(V.name) })), w: document.documentElement.clientWidth };
  }, e.bar);
  if (!g) return [f(e.bar, 'no bar')];
  const want = barList(e.barView, g.w), o = [];
  if (JSON.stringify(g.parts) !== JSON.stringify(want)) o.push(f(e.bar, 'holds ' + g.parts.join(',') + '; expected ' + want.join(',')));
  if (Math.abs(g.h - 56) > 0.5) o.push(f(e.bar, 'is ' + g.h + ' px high; expected one 56 px row'));
  if (!g.inside) o.push(f(e.bar, 'a part leaves the row (it wraps)'));
  if (g.other.length) o.push(f(e.bar, 'holds unnamed parts: ' + g.other.join(', ')));
  if (g.stray.length) o.push(f(e.bar, 'controls outside the named parts: ' + g.stray.join(', ')));
  if (e.brandLink !== undefined && g.brand && g.href !== e.brandLink) o.push(f(e.bar, 'the wordmark ' + (g.href === null ? 'is no link' : 'leads to ' + g.href) + '; expected ' + (e.brandLink === null ? 'a plain image, no link' : 'a link to ' + e.brandLink)));
  for (const c of g.controls) {
    const holds = e.barHolds && e.barHolds[c.part];
    if (holds && (holds.length !== c.names.length || !holds.every((x, i) => new RegExp(x).test(c.names[i])))) o.push(f(e.bar, 'the part "' + c.part + '" holds ' + c.names.join(' | ') + '; expected exactly ' + holds.join(' | ')));
  }
  return o;
}

// 5b. Tabs: under the bar at the top of the page, one marked current, the row wraps and never scrolls, every tab in
// the window. (Section 2, Tabs; 5a item 6.)
async function tabs(page, exp) {
  const e = cfg(exp), f = mk('tabs');
  await ensure(page);
  const y = await page.evaluate(() => scrollY);
  await page.evaluate(() => window.scrollTo(0, 0));
  const g = await page.evaluate(([rowSel, tabSel, barSel]) => {
    const V = window.__v4, row = document.querySelector(rowSel), b = document.querySelector(barSel);
    if (!row) return null;
    const cs = getComputedStyle(row), r = row.getBoundingClientRect(), cw = document.documentElement.clientWidth;
    const ts = Array.from(document.querySelectorAll(tabSel)).filter(V.drawn);
    return { wrap: cs.flexWrap, ox: cs.overflowX, top: r.top, barBottom: b ? b.getBoundingClientRect().bottom : 0, n: ts.length,
      current: ts.filter(t => t.getAttribute('aria-current') === 'page').length,
      currentHref: ts.filter(t => t.getAttribute('aria-current') === 'page').map(t => t.getAttribute('href')),
      out: ts.filter(t => { const k = t.getBoundingClientRect(); return k.left < -0.5 || k.right > cw + 0.5 || k.right > r.right + 0.5 || k.bottom > r.bottom + 0.5; }).map(V.desc) };
  }, [e.tabsRow, e.tab, e.bar]);
  await page.evaluate((y) => window.scrollTo(0, y), y);
  if (!g) return [f(e.tabsRow, 'no tab row')];
  const o = e.ownTabs ? await ownTabs(page, e, f) : [];
  if (!g.n) o.push(f(e.tab, 'no tab drawn'));
  const marks = e.currentTab === false && !e.ownTabs ? 0 : 1, wantTab = e.currentTab === false ? [] : [e.currentTab];
  if (g.current !== marks) o.push(f(e.tab, g.current + ' tabs marked current; expected ' + marks));
  if (g.wrap !== 'wrap' && !e.ownTabs) o.push(f(e.tabsRow, 'the row does not wrap (flex-wrap ' + g.wrap + ')'));
  if (g.ox === 'auto' || g.ox === 'scroll') o.push(f(e.tabsRow, 'the row can scroll sideways (overflow-x ' + g.ox + ')'));
  if (e.ownTabs ? g.top < g.barBottom - SLACK : Math.abs(g.top - g.barBottom) > SLACK) o.push(f(e.tabsRow, 'not under the bar: top ' + g.top + ', bar ends ' + g.barBottom));
  g.out.forEach(t => o.push(f(t, 'tab outside the window or the row')));
  // exp.currentTab: the expected tab is the current one, and the menu's "This tool" list marks the same one (the
  // check opens the menu by a script click on the burger when it is closed, and closes it again)
  if (e.currentTab || e.currentTab === false) {
    if (e.currentTab && JSON.stringify(g.currentHref) !== JSON.stringify(wantTab)) o.push(f(e.tab, 'current tab ' + (g.currentHref.join(',') || 'none') + '; expected ' + e.currentTab));
    const isOpen = () => page.evaluate((sel) => { const p = document.querySelector(sel); return !!p && window.__v4.drawn(p); }, e.menuPanel);
    const toggle = () => page.evaluate((sel) => { const b = document.querySelector(sel); if (b) b.click(); return !!b; }, e.burger);
    const wasOpen = await isOpen();
    if (!wasOpen && !(await toggle())) o.push(f(e.burger, 'no menu button to compare the menu\'s "This tool" list'));
    else if (!(await isOpen())) o.push(f(e.menuPanel, 'the menu does not open to compare its "This tool" list'));
    else {
      const m = await page.evaluate(([panelSel, secSel]) => {
        const V = window.__v4, p = document.querySelector(panelSel);
        const secs = Array.from(p.querySelectorAll(secSel)).filter(V.drawn);
        return { n: secs.length, cur: secs.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.getAttribute('href')) };
      }, [e.menuPanel, e.menuSections]);
      if (!m.n) o.push(f(e.menuSections, 'the menu has no "This tool" list'));
      else if (JSON.stringify(m.cur) !== JSON.stringify(wantTab)) o.push(f(e.menuSections, 'the menu\'s "This tool" marks ' + (m.cur.join(',') || 'none') + '; expected ' + (e.currentTab || 'none')));
      if (!wasOpen) {
        await toggle();
        await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
      }
    }
    await page.evaluate((y) => window.scrollTo(0, y), y);
  }
  return o;
}

// The one exception of section 5: a page with a row of tabs of its own (a client's page in the CRM: Overview, Purchases,
// Details, History). It takes the place of the tool's row, which is not drawn with it; it stands under the page's head and
// sticks like the other (phoneTabs, pinning); it is a tab list with a name, with one tab marked, that one the only stop of
// Tab (the arrows between them are the tool's own suite's). exp.ownTabs: the marked tab's data-tab.
async function ownTabs(page, e, f) {
  const g = await page.evaluate(([rowSel, tabSel]) => {
    const V = window.__v4, row = document.querySelector(rowSel), ts = Array.from(document.querySelectorAll(tabSel)).filter(V.drawn);
    const kit = Array.from(document.querySelectorAll('nav.kit-tabs')).filter(V.drawn).length;
    const on = ts.filter(t => t.getAttribute('aria-selected') === 'true'), stops = ts.filter(t => t.tabIndex >= 0);
    return { kit, role: row.getAttribute('role'), name: V.name(row) || row.getAttribute('aria-label') || '', roles: ts.every(t => t.getAttribute('role') === 'tab'), on: on.map(t => t.getAttribute('data-tab')), stops: stops.map(t => t.getAttribute('data-tab')) };
  }, [e.tabsRow, e.tab]);
  const o = [];
  if (g.kit) o.push(f('nav.kit-tabs', 'the tool\'s tab row is drawn beside the page\'s own'));
  if (g.role !== 'tablist' || !g.roles || !g.name) o.push(f(e.tabsRow, 'not a named tab list (role ' + g.role + ', name "' + g.name + '")'));
  if (g.on.join() !== e.ownTabs) o.push(f(e.tab, 'marked: ' + (g.on.join() || 'none') + '; expected ' + e.ownTabs));
  if (g.stops.join() !== g.on.join()) o.push(f(e.tab, 'stops of Tab: ' + (g.stops.join() || 'none') + '; expected the marked tab alone'));
  return o;
}

// 6. Section 5: the menu's geometry (navy, from the right, 320 px or 86%, 40% navy scrim), its order, the tool's
// destinations repeating the tabs, greyed tools not links. Run with the menu open.
async function menu(page, exp) {
  const e = cfg(exp), f = mk('menu');
  await ensure(page);
  const g = await page.evaluate(([e]) => {
    const V = window.__v4, panel = document.querySelector(e.menuPanel), scrim = document.querySelector(e.menuScrim), wrap = document.querySelector(e.menuWrap);
    if (!panel || !V.drawn(panel)) return null;
    const r = panel.getBoundingClientRect(), s = scrim ? scrim.getBoundingClientRect() : null;
    const cw = document.documentElement.clientWidth, vh = innerHeight;
    const order = Array.from(panel.querySelectorAll('[data-part]')).filter(V.drawn).map(n => n.getAttribute('data-part'));
    const tabs = Array.from(document.querySelectorAll(e.tab)).filter(V.drawn).map(t => ({ href: t.getAttribute('href'), label: t.textContent.trim(), cur: t.getAttribute('aria-current') === 'page' }));
    const secs = Array.from(panel.querySelectorAll(e.menuSections)).filter(V.drawn).map(t => ({ href: t.getAttribute('href'), label: t.textContent.trim(), cur: t.getAttribute('aria-current') === 'page' }));
    const tools = Array.from(panel.querySelectorAll(e.menuTools)).filter(V.drawn).map(t => ({ name: (t.childNodes[0] && t.childNodes[0].textContent || '').trim(), tag: t.tagName, href: t.getAttribute('href'), dis: t.getAttribute('aria-disabled') === 'true', cur: t.getAttribute('aria-current') === 'page', aname: V.name(t), fw: parseFloat(getComputedStyle(t).fontWeight) }));
    return { left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom, cw, vh, bg: getComputedStyle(panel).backgroundColor,
      scrim: s && { left: s.left, top: s.top, right: s.right, bottom: s.bottom, bg: getComputedStyle(scrim).backgroundColor },
      role: wrap && wrap.getAttribute('role'), modal: wrap && wrap.getAttribute('aria-modal'), order, tabs, secs, tools };
  }, [e]);
  if (!g) return [f(e.menuPanel, 'the menu is not open')];
  const o = [];
  const want = Math.min(320, 0.86 * g.cw);
  if (Math.abs(g.right - g.cw) > SLACK) o.push(f(e.menuPanel, 'not at the right edge: ends ' + g.right + ' of ' + g.cw));
  if (Math.abs(g.width - want) > SLACK) o.push(f(e.menuPanel, 'is ' + g.width + ' px wide; expected ' + Math.round(want) + ' (320 px or 86%)'));
  if (Math.abs(g.top) > SLACK || Math.abs(g.bottom - g.vh) > SLACK) o.push(f(e.menuPanel, 'does not run the full height: ' + g.top + '..' + g.bottom));
  if (g.bg !== COLORS.navyDeep && g.bg !== COLORS.navy) o.push(f(e.menuPanel, 'not navy: ' + g.bg));
  if (!g.scrim) o.push(f(e.menuScrim, 'no scrim'));
  else {
    if (g.scrim.bg !== 'rgba(0, 26, 74, 0.4)' && g.scrim.bg !== 'rgba(8, 41, 102, 0.4)') o.push(f(e.menuScrim, 'scrim is ' + g.scrim.bg + '; expected 40% navy'));
    if (g.scrim.left > 0.5 || g.scrim.top > 0.5 || g.scrim.right < g.cw - 0.5 || g.scrim.bottom < g.vh - 0.5) o.push(f(e.menuScrim, 'scrim does not cover the window'));
  }
  if (g.role !== 'dialog' || g.modal !== 'true') o.push(f(e.menuWrap, 'not a modal dialog (role ' + g.role + ', aria-modal ' + g.modal + ')'));
  if (JSON.stringify(g.order) !== JSON.stringify(e.menuOrder)) o.push(f(e.menuPanel, 'order ' + g.order.join(',') + '; expected ' + e.menuOrder.join(',')));
  if (e.tabCount) g.tabs.forEach(t => { t.label = t.label.replace(new RegExp(e.tabCount), '').trim(); });
  if (e.menuHere) {
    if (JSON.stringify(g.secs.map(s => s.href)) !== JSON.stringify(e.menuHere)) o.push(f(e.menuSections, '"This tool" lists ' + JSON.stringify(g.secs.map(s => s.href)) + '; expected ' + JSON.stringify(e.menuHere)));
  } else if (JSON.stringify(g.secs) !== JSON.stringify(g.tabs)) o.push(f(e.menuSections, '"This tool" does not repeat the tabs: ' + JSON.stringify(g.secs.map(s => s.href)) + ' vs ' + JSON.stringify(g.tabs.map(s => s.href))));
  if (e.menuToolList) {
    const got = g.tools.map(t => ({ name: t.name, href: t.href, state: t.cur ? 'here' : t.dis ? 'greyed' : 'link' })), line = (t) => (t ? t.name + ' (' + t.state + (t.href ? ' ' + t.href : '') + ')' : 'nothing');
    for (let i = 0; i < Math.max(got.length, e.menuToolList.length); i++) if (line(got[i]) !== line(e.menuToolList[i])) { o.push(f(e.menuTools, 'tool ' + (i + 1) + ' in the menu is ' + line(got[i]) + '; expected ' + line(e.menuToolList[i]))); break; }
  }
  for (const t of g.tools) {
    if (t.dis && (t.tag === 'A' || t.href)) o.push(f(e.menuTools, 'greyed tool ' + t.name + ' is a link'));
    if (t.dis && !/no access|нет доступа/i.test(t.aname)) o.push(f(e.menuTools, 'greyed tool ' + t.name + ' does not say it has no access: "' + t.aname + '"'));
    if (!t.dis && !t.cur && t.tag !== 'A') o.push(f(e.menuTools, 'tool ' + t.name + ' is neither a link nor greyed nor current'));
    if (t.cur && !(t.fw >= 700)) o.push(f(e.menuTools, 'the tool in use, ' + t.name + ', is not bold (font-weight ' + t.fw + '; at least 700)'));
  }
  if (g.tools.filter(t => t.cur).length !== e.menuInUse) o.push(f(e.menuTools, g.tools.filter(t => t.cur).length + ' tools marked as the one in use; expected ' + e.menuInUse));
  for (const name of e.greyed) {
    const t = g.tools.find(x => x.name === name);
    if (!t) o.push(f(e.menuTools, 'tool ' + name + ' is not listed (a tool without the right is shown greyed)'));
    else if (!t.dis) o.push(f(e.menuTools, 'tool ' + name + ' is not greyed'));
  }
  return o;
}

// 7. G15: Currency. Modes (exp.currency.mode):
//   'menu' (the model page, V0) and 'menu-only' (live tools from V4b): exactly one switch, in the menu, none in the bar
//     or the page;
//   'where-today' (live tools from V1 until V4b): exactly one reachable, inside exp.currency.where;
//   'none': no currency switch anywhere.
// A switch is an element matching exp.currency.sel, or any group whose buttons read so'm/сум/UZS and $/USD. The check
// opens the menu itself when it is closed (a script click on the burger, so an open panel or dialog does not stop it)
// and closes it again.
async function currency(page, exp) {
  const e = cfg(exp), c = e.currency, f = mk('currency');
  await ensure(page);
  const count = () => page.evaluate(([sel, menuSel, barSel, where]) => {
    const V = window.__v4;
    const groups = new Set(Array.from(document.querySelectorAll(sel)).filter(V.drawn));
    for (const g of document.querySelectorAll('[role=group], [role=radiogroup], .kit-lang, .seg, .kit-sw')) {
      if (!V.drawn(g)) continue;
      const texts = Array.from(g.querySelectorAll('button, a, [role=radio]')).filter(V.drawn).map(b => b.textContent.trim());
      if (texts.some(x => /^\$$|^usd$/i.test(x)) && texts.some(x => /^(so'?m|сум|uzs)$/i.test(x))) {
        if (!Array.from(groups).some(x => x.contains(g) || g.contains(x))) groups.add(g);
      }
    }
    return Array.from(groups).map(g => ({ d: V.desc(g), menu: !!g.closest(menuSel), bar: !!g.closest(barSel), here: !!where && !!g.closest(where) }));
  }, [c.sel, e.menuWrap, e.bar, c.where]);
  const isOpen = () => page.evaluate((sel) => { const p = document.querySelector(sel); return !!p && window.__v4.drawn(p); }, e.menuPanel);
  const toggle = () => page.evaluate((sel) => { const b = document.querySelector(sel); if (b) b.click(); return !!b; }, e.burger);
  const wasOpen = await isOpen();
  let seen = await count();
  let menuItems = [];
  if (wasOpen) menuItems = seen.filter(s => s.menu);
  else if (await toggle()) {
    if (await isOpen()) { menuItems = (await count()).filter(s => s.menu); await toggle(); }
  }
  const outside = seen.filter(s => !s.menu);
  const all = outside.concat(menuItems);
  const o = [];
  if (c.mode === 'none') { all.forEach(s => o.push(f(s.d, 'a currency switch where none is expected'))); return o; }
  if (c.mode === 'menu' || c.mode === 'menu-only') {
    if (menuItems.length !== 1) o.push(f(e.menuPanel, menuItems.length + ' currency switches in the menu; expected exactly 1'));
    outside.forEach(s => o.push(f(s.d, 'currency switch outside the menu' + (s.bar ? ' (in the bar)' : ''))));
    return o;
  }
  if (c.mode === 'where-today') {
    if (all.length !== 1) o.push(f(c.sel, all.length + ' currency switches reachable; expected exactly 1'));
    if (!c.where) o.push(f(c.sel, "mode 'where-today' needs currency.where, the place it is today"));
    else all.filter(s => !s.here).forEach(s => o.push(f(s.d, 'currency switch not where it is today (' + c.where + ')')));
    return o;
  }
  return [f('-', 'unknown currency mode ' + c.mode)];
}

// The focus out of the bar (an earlier check may have left it on the menu button): with the keyboard in it the bar stays.
async function leaveBar(page, e) {
  await page.evaluate(async (barSel) => { const a = document.activeElement; if (!a || !a.closest(barSel)) return; a.blur(); await new Promise(r => setTimeout(r, 20)); }, e.bar);
}
// The bar that has scrolled away comes back while the keyboard is in it (WCAG 2.4.7): from the first tab, deep in the
// page, Shift+Tab must go to the bar's last control, which must be in the window, with the page where it was. Nothing is
// said when the row cannot take the focus (a menu or a dialog is open over it). Called while the page is scrolled. Where the
// page has a head of its own between the bar and its tabs, exp.barNext is the control that follows the bar.
async function barFocus(page, e) {
  const from = await page.evaluate(([rowSel, tabSel, barSel]) => {
    const t = document.querySelector(tabSel), b = document.querySelector(barSel);
    if (!t || !b || document.querySelector('#kit-menu, .kit-dlg-wrap') || t.closest('[inert]') || b.getBoundingClientRect().bottom > 0.5) return null;
    window.__v4focus = document.activeElement;
    t.focus({ preventScroll: true });
    return document.activeElement === t ? { y: scrollY } : null;
  }, [e.tabsRow, e.barNext || e.tab, e.bar]);
  if (!from) return null;
  await page.keyboard.press('Shift+Tab');
  const r = await page.evaluate((barSel) => { const a = document.activeElement, r = a.getBoundingClientRect(); return { in: !!a.closest(barSel), d: window.__v4.desc(a), top: r.top, bottom: r.bottom, y: scrollY, h: innerHeight }; }, e.bar);
  await page.evaluate(async () => { const w = window.__v4focus; document.activeElement.blur(); if (w && w !== document.body && w.isConnected) w.focus({ preventScroll: true }); await new Promise(r => setTimeout(r, 20)); });
  if (!r.in) return [r.d, 'has the focus after Shift+Tab from ' + (e.barNext || 'the first tab') + ': the bar that has scrolled away cannot be reached'];
  if (r.top < -SLACK || r.bottom > r.h + SLACK) return [r.d, 'has the keyboard focus out of sight (top ' + r.top + ') while the bar is scrolled away'];
  return r.y !== from.y ? [r.d, 'the page moved from ' + from.y + ' to ' + r.y + ' when the focus went to the bar'] : null;
}

// 8. Section 4 (phone, to 599 px): after scrolling, the tab row is at the top on a white ground and the navy bar has
// scrolled away; the tab rows take under 15% of the screen height, or two rows up to 90 px (short phones).
async function phoneTabs(page, exp) {
  const e = cfg(exp), f = mk('phoneTabs');
  const { w, h, y } = await geo(page);
  if (w > e.phoneMax) return [];
  await ensure(page);
  await leaveBar(page, e);
  const back = await lengthen(page, e.lengthen);
  const g = await page.evaluate(([rowSel, tabSel, barSel]) => {
    const V = window.__v4, row = document.querySelector(rowSel), b = document.querySelector(barSel);
    if (!row || !V.drawn(row)) return null;
    window.scrollTo(0, 0);
    const r0 = row.getBoundingClientRect();
    const tops = new Set(Array.from(document.querySelectorAll(tabSel)).filter(V.drawn).map(t => Math.round(t.getBoundingClientRect().top)));
    const max = document.documentElement.scrollHeight - innerHeight;
    window.scrollTo(0, Math.min(max, Math.max(400, r0.bottom + 200)));
    const r1 = row.getBoundingClientRect(), b1 = b ? b.getBoundingClientRect() : null;
    return { height: r0.height, rows: tops.size, scrolled: scrollY, top: r1.top, barBottom: b1 ? b1.bottom : null, bg: getComputedStyle(row).backgroundColor, need: r0.bottom };
  }, [e.tabsRow, e.tab, e.bar]);
  const lost = g ? await barFocus(page, e) : null;
  await back();
  await page.evaluate((y) => window.scrollTo(0, y), y);
  if (!g) return [f(e.tabsRow, 'no tab row')];
  const o = [];
  if (lost) o.push(f(lost[0], lost[1]));
  if (g.scrolled < g.need) o.push(f('html', 'the page is too short to scroll the bar away (' + g.scrolled + ' px)'));
  if (Math.abs(g.top) > SLACK) o.push(f(e.tabsRow, 'not at the top after scrolling: top ' + g.top));
  if (g.barBottom !== null && g.barBottom > SLACK) o.push(f(e.bar, 'the bar stays after scrolling (ends at ' + g.barBottom + ')'));
  if (g.bg !== COLORS.white) o.push(f(e.tabsRow, 'the pinned row has no white ground: ' + g.bg));
  if (!(g.height < 0.15 * h || (g.rows <= 2 && g.height <= 90))) o.push(f(e.tabsRow, g.rows + ' rows, ' + g.height + ' px: over 15% of ' + h + ' and not two rows within 90 px'));
  return o;
}

// 9. Section 4 (tablet and desktop, from 600 px): header and tabs pinned; when header plus tabs reach 20% of the
// screen height the header scrolls away first and the tabs sit at y = 0, otherwise the tabs at y = the header's height.
// Worked out from the measured heights (56 + 49 px: 768 × 525 reaches 20%, 768 × 526 does not).
async function pinning(page, exp) {
  const e = cfg(exp), f = mk('pinning');
  const { w, h, y } = await geo(page);
  if (w <= e.phoneMax) return [];
  await ensure(page);
  await leaveBar(page, e);
  const back = await lengthen(page, e.lengthen);
  const g = await page.evaluate(([rowSel, barSel]) => {
    const row = document.querySelector(rowSel), b = document.querySelector(barSel);
    if (!row || !window.__v4.drawn(row)) return { no: 'row' };
    if (!b || !window.__v4.drawn(b)) return { no: 'bar' };
    window.scrollTo(0, 0);
    const H = b.getBoundingClientRect().height, T = row.getBoundingClientRect().height;
    const max = document.documentElement.scrollHeight - innerHeight;
    window.scrollTo(0, Math.min(max, 600));
    return { H, T, scrolled: scrollY, tabTop: row.getBoundingClientRect().top, barTop: b.getBoundingClientRect().top, barBottom: b.getBoundingClientRect().bottom };
  }, [e.tabsRow, e.bar]);
  const lost = !g.no ? await barFocus(page, e) : null;
  await back();
  await page.evaluate((y) => window.scrollTo(0, y), y);
  if (g.no) return [g.no === 'row' ? f(e.tabsRow, 'no tab row') : f(e.bar, 'no bar')];
  const o = [], goes = (g.H + g.T) / h >= 0.2;
  if (lost) o.push(f(lost[0], lost[1]));
  if (g.scrolled < g.H + g.T) o.push(f('html', 'the page is too short to test pinning (' + g.scrolled + ' px)'));
  if (goes) {
    if (Math.abs(g.tabTop) > SLACK) o.push(f(e.tabsRow, 'header ' + g.H + ' + tabs ' + g.T + ' reach 20% of ' + h + ': tabs expected at y = 0, found ' + g.tabTop));
    if (g.barBottom > SLACK) o.push(f(e.bar, 'header ' + g.H + ' + tabs ' + g.T + ' reach 20% of ' + h + ': the bar should scroll away, it ends at ' + g.barBottom));
  } else {
    if (Math.abs(g.barTop) > SLACK) o.push(f(e.bar, 'the bar should stay pinned at y = 0, found ' + g.barTop));
    if (Math.abs(g.tabTop - g.H) > SLACK) o.push(f(e.tabsRow, 'tabs expected at y = ' + g.H + ', found ' + g.tabTop));
  }
  return o;
}

// 10. Section 4, rule 7: the bottom bar is exp.bottomBar.rows rows (default 1) of at most exp.bottomBar.maxH px (or
// .max; default 80), stays at the bottom, and leaves the last content row, the focus and the Undo bar visible; at least
// one ordinary row (48 px) of content height is left between the pinned top and the bar. The Cash Registry sale's
// exception (V3) is set by configuration: { rows: 2, maxH: 120, safeArea: true } (two rows within 120 px plus the
// device's safe area, measured as env(safe-area-inset-bottom)). Rows are the bar's drawn children grouped by
// overlapping vertical ranges. With upTo (899 for the till sale, 720 for the CRM client page) it must show to that
// width and not beyond. exp.undoShown: the view shows the undo bar; it must be drawn (at every width), and above the
// bottom bar where that shows.
// Focus is walked with the real keyboard: from a point just before main, Tab is pressed until focus leaves main (or
// tabCap presses, default 300); the browser scrolls each control into view itself (scroll padding counts), the scroll
// is never reset between presses, and each focused control must sit fully between the pinned top and the bar.
const BOTTOM_LEFT_MIN = 48; // proposed minimum (one ordinary 48 px row), pending Alex's confirmation
async function bottomBar(page, exp) {
  const e = cfg(exp), f = mk('bottomBar');
  if (!e.bottomBar) return [];
  await ensure(page);
  const { w, y } = await geo(page);
  const shown = await page.evaluate((sel) => { const b = document.querySelector(sel); return !!b && window.__v4.drawn(b); }, e.bottomBar.sel);
  const pre = [];
  if (e.undoShown && !(await page.evaluate((sel) => { const u = document.querySelector(sel); return !!u && window.__v4.drawn(u); }, e.undo))) pre.push(f(e.undo, 'the undo bar is not shown in a view that shows it'));
  const upTo = e.bottomBar.upTo;
  if (upTo !== undefined && shown && w > upTo) return pre.concat([f(e.bottomBar.sel, 'shown at ' + w + ' px; only up to ' + upTo)]);
  if (upTo !== undefined && !shown && w <= upTo) return pre.concat([f(e.bottomBar.sel, 'missing at ' + w + ' px; expected up to ' + upTo)]);
  if (!shown) return pre;
  const g = await page.evaluate(([e, MIN]) => {
    const V = window.__v4, bb = document.querySelector(e.bottomBar.sel);
    if (!bb || !V.drawn(bb)) return null;
    const vh = innerHeight;
    const out = [];
    const H = bb.getBoundingClientRect().height;
    // rows: the drawn children of the bar grouped by overlapping vertical ranges (joined transitively)
    const kids = Array.from(bb.children).filter(V.drawn).map(k => ({ d: V.desc(k), r: k.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
    const lines = [];
    for (const k of kids) { const L = lines[lines.length - 1]; if (L && k.r.top < Math.max(...L.map(x => x.r.bottom)) - 0.01) L.push(k); else lines.push([k]); }
    const rows = e.bottomBar.rows || 1;
    if (lines.length > rows) out.push([(rows === 1 ? 'not one row' : lines.length + ' rows; at most ' + rows) + ': ' + kids.map(k => k.d + ' ' + Math.round(k.r.top) + '..' + Math.round(k.r.bottom)).join(' | ')]);
    // the device's safe area at the bottom (0 where there is none)
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;visibility:hidden;height:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const safe = probe.getBoundingClientRect().height;
    probe.remove();
    window.scrollTo(0, 0);
    if (Math.abs(bb.getBoundingClientRect().bottom - vh) > 0.5) out.push(['not at the bottom of the window at the top of the page (ends ' + bb.getBoundingClientRect().bottom + ' of ' + vh + ')']);
    window.scrollTo(0, document.documentElement.scrollHeight);
    const top = bb.getBoundingClientRect().top;
    if (Math.abs(bb.getBoundingClientRect().bottom - vh) > 0.5) out.push(['not at the bottom of the window at the end of the page']);
    const main = document.querySelector(e.main);
    if (!main) { out.push([e.main + ' not found']); return { H, out, safe }; }
    const last = Array.from(main.querySelectorAll('*')).filter(V.drawn).reduce((m, n) => Math.max(m, n.getBoundingClientRect().bottom), 0);
    if (last > top + 0.5) out.push(['the last content ends at ' + Math.round(last) + ', under the bar (top ' + Math.round(top) + ')']);
    const left = top - V.pinnedTop(e.tabsRow, e.bar);
    if (left < MIN - 0.01) out.push(['only ' + Math.round(left * 100) / 100 + ' px of content height left between the pinned top and the bar; at least ' + MIN]);
    const u = document.querySelector(e.undo);
    if (u && V.drawn(u) && u.getBoundingClientRect().bottom > bb.getBoundingClientRect().top + 0.5) out.push(['the undo bar overlaps the bottom bar']);
    return { H, out, safe, controls: V.focusables(main).length };
  }, [e, BOTTOM_LEFT_MIN]);
  const o = pre.concat(g ? g.out.map(([d]) => f(e.bottomBar.sel, d)) : []);
  if (g) {
    const max = (e.bottomBar.maxH || e.bottomBar.max || 80) + (e.bottomBar.safeArea ? g.safe : 0);
    if (g.H > max + EPS) o.push(f(e.bottomBar.sel, 'is ' + g.H + ' px high; at most ' + max + (e.bottomBar.safeArea ? ' (with the safe area, ' + g.safe + ' px)' : '')));
    // the keyboard walk
    await page.evaluate((mainSel) => {
      if (document.activeElement) document.activeElement.blur();
      window.scrollTo(0, 0);
      const m = document.querySelector(mainSel), s = document.createElement('div');
      s.tabIndex = -1; s.id = 'v4-bb-start';
      m.parentNode.insertBefore(s, m);
      s.focus();
    }, e.main);
    const cap = e.bottomBar.tabCap || 300;
    let reached = 0, left = false;
    for (let i = 0; i < cap; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(([e]) => {
        const V = window.__v4, a = document.activeElement, m = document.querySelector(e.main), bb = document.querySelector(e.bottomBar.sel);
        if (!a || a === document.body || a === m || !m.contains(a)) return null;
        const k = a.getBoundingClientRect();
        return { d: V.desc(a), top: k.top, bottom: k.bottom, pt: V.pinnedTop(e.tabsRow, e.bar), bt: bb.getBoundingClientRect().top };
      }, [e]);
      if (!r) { left = true; break; }
      reached++;
      if (r.bottom > r.bt + 0.5 || r.top < r.pt - 0.5) o.push(f(e.bottomBar.sel, 'focus hidden after Tab ' + (i + 1) + ': ' + r.d + ' at ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ', visible ' + Math.round(r.pt) + '..' + Math.round(r.bt)));
    }
    if (!left) o.push(f(e.main, 'focus did not leave ' + e.main + ' after ' + cap + ' presses of Tab'));
    if (!reached && g.controls) o.push(f(e.main, 'Tab from before ' + e.main + ' reaches none of its ' + g.controls + ' controls'));
    await page.evaluate(() => { const s = document.getElementById('v4-bb-start'); if (s) s.remove(); if (document.activeElement) document.activeElement.blur(); });
  }
  await page.evaluate((y) => window.scrollTo(0, y), y);
  return o;
}

// 11. Section 1 and rule 3: every control and tab is at least 44 × 44 px (a tick box counts by its label).
async function targets(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate((min) => {
    const V = window.__v4, o = [];
    for (const n of document.querySelectorAll('a[href], button, input, select, textarea, summary, [role=button], [role=tab], [role=link], [tabindex]:not([tabindex="-1"])')) {
      let el = n;
      if (n.matches('input[type=checkbox], input[type=radio]')) el = n.closest('label') || n;
      if (!V.drawn(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < min - 0.01 || r.height < min - 0.01) o.push([V.desc(el), Math.round(r.width * 100) / 100 + ' × ' + Math.round(r.height * 100) / 100]);
    }
    return o;
  }, e.target);
  return out.map(([s, d]) => mk('targets')(s, d + ' px; at least ' + e.target));
}

// 12. Section 1: no text drawn under 11 px (text, the words of a chart as large as they are drawn, form controls, generated labels).
async function textSize(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate((min) => {
    const V = window.__v4, o = [], seen = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, el = t.parentElement;
      if (!t.textContent.trim() || !V.drawn(el) || seen.has(el)) continue;
      // the words of a picture (svg) grow and shrink with it: as drawn, not as written in its style
      const m = el instanceof SVGGraphicsElement ? el.getScreenCTM() : null, fs = Math.round(parseFloat(getComputedStyle(el).fontSize) * (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1) * 10) / 10;
      if (fs < min) { seen.add(el); o.push([V.desc(el), fs + ' px' + (m ? ' as drawn' : '')]); }
    }
    for (const el of document.querySelectorAll('input, select, textarea, button')) {
      if (!V.drawn(el) || seen.has(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < min && (el.value || el.textContent || '').trim()) o.push([V.desc(el), fs + ' px']);
    }
    for (const el of document.querySelectorAll('body *')) {
      if (!V.drawn(el)) continue;
      for (const p of ['::before', '::after']) {
        const cs = getComputedStyle(el, p);
        if (cs.display === 'none' || !cs.content || cs.content === 'none' || cs.content === 'normal') continue;
        const c = cs.content.startsWith('attr(') ? (el.getAttribute(cs.content.slice(5, -1)) || '') : cs.content.replace(/^"|"$/g, '');
        if (c.trim() && parseFloat(cs.fontSize) < min) o.push([V.desc(el) + p, parseFloat(cs.fontSize) + ' px']);
      }
    }
    return o;
  }, e.textMin);
  return out.map(([s, d]) => mk('textSize')(s, d + '; at least ' + e.textMin));
}

// 13. G21: frames have the sky border and the 3 px navy top rule; table heads are on mist; every second body row is on
// card, counted inside each body (head and total not counted), and every row of an opened body (exp.openBody); a total row (tfoot, or exp.totalRow inside tbody) sits
// over a 2 px navy rule. Fewer frames or tables drawn than exp.expect is a finding.
// The fill is the one painted (VIS-18 F2): for each drawn cell the first ground found from the cell up to the table
// (the cell's own, else its row's, its body's, the table's; none is white), so a cell painted white over a card row
// fails; in a folded block the row's own ground shows around its cells and is checked too. A hatched cell (the
// matrix's no-right state) is left out: its hatch is the intended fill. exp.totals: tables (selectors) that must show a
// total row, drawn, over its 2 px navy rule, whether the table is whole or folded (a hidden total fails).
async function contrast(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate(([e, C]) => {
    const V = window.__v4, o = [];
    for (const fr of document.querySelectorAll(e.frames)) {
      if (!V.drawn(fr)) continue;
      const cs = getComputedStyle(fr);
      const side = (s) => cs['border' + s + 'Width'] + ' ' + cs['border' + s + 'Style'] + ' ' + cs['border' + s + 'Color'];
      if (side('Top') !== '3px solid ' + C.navy) o.push([V.desc(fr), 'frame top rule is ' + side('Top') + '; expected 3px solid navy']);
      for (const s of ['Right', 'Bottom', 'Left']) if (side(s) !== '1px solid ' + C.sky) o.push([V.desc(fr), 'frame ' + s.toLowerCase() + ' is ' + side(s) + '; expected 1px solid sky']);
    }
    const clear = (bg) => bg === 'rgba(0, 0, 0, 0)' || bg === C.white;
    const none = (bg) => bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent';
    // the ground painted under n: the first set from n up to the table (inclusive); none set is white
    const ground = (n, stop) => { for (let a = n; a; a = a.parentElement) { const bg = getComputedStyle(a).backgroundColor; if (!none(bg)) return bg; if (a === stop) break; } return C.white; };
    const hatched = (n) => /repeating-linear-gradient/.test(getComputedStyle(n).backgroundImage);
    for (const sel of e.totals || []) {
      const ts = Array.from(document.querySelectorAll(sel));
      if (!ts.length) { o.push([sel, 'expected a table with a total row; not found']); continue; }
      for (const t of ts) {
        if (!V.drawn(t)) { o.push([sel, 'expected a table with a total row; not drawn']); continue; }
        const rows = Array.from(t.querySelectorAll(':scope > tfoot > tr')).concat(e.totalRow ? Array.from(t.querySelectorAll(':scope > tbody > tr')).filter(r => r.matches(e.totalRow)) : []);
        const shown = rows.filter(r => V.drawn(r) && Array.from(r.children).some(V.drawn));
        if (!shown.length) o.push([sel, rows.length ? 'the total row is not drawn' : 'no total row']);
      }
    }
    for (const t of document.querySelectorAll(e.tables)) {
      if (!V.drawn(t)) continue;
      for (const th of t.querySelectorAll('thead th, thead td')) {
        if (!V.drawn(th)) continue;
        const bg = ground(th, t);
        if (bg !== C.mist) o.push([V.desc(th), 'table head on ' + bg + '; expected mist']);
      }
      const rule = (n) => { const cs = getComputedStyle(n); return cs.borderTopWidth === '2px' && cs.borderTopStyle === 'solid' && cs.borderTopColor === C.navy; };
      const totals = Array.from(t.querySelectorAll(':scope > tfoot > tr')).concat(e.totalRow ? Array.from(t.querySelectorAll(':scope > tbody > tr')).filter(r => r.matches(e.totalRow)) : []);
      const isFolded = V.folded(t);
      for (const body of t.querySelectorAll(':scope > tbody')) {
        const opened = body.matches(e.openBody);
        Array.from(body.children).filter(r => r.tagName === 'TR' && V.drawn(r) && !(e.totalRow && r.matches(e.totalRow))).forEach((r, i) => {
          const want = opened || i % 2 === 1 ? 'card' : 'white';
          const ok = (bg) => (want === 'card' ? bg === C.card : clear(bg));
          const where = [];
          if (isFolded) { const bg = ground(r, t); if (!ok(bg)) where.push('the block on ' + bg); }
          const cells = Array.from(r.children).filter(c => V.drawn(c) && !hatched(c));
          const off = cells.filter(c => !ok(ground(c, t)));
          if (off.length) where.push(off.length + ' of ' + cells.length + ' cells on ' + Array.from(new Set(off.map(c => ground(c, t)))).join(', '));
          if (where.length) o.push([V.desc(r), 'row ' + (i + 1) + ' of its body shows ' + where.join(' and ') + '; expected ' + want]);
        });
      }
      for (const r of totals) {
        if (!V.drawn(r)) continue;
        const cells = Array.from(r.children).filter(V.drawn);
        if (!rule(r) && !(cells.length && cells.every(rule))) o.push([V.desc(r), 'total row has no 2 px navy rule over it']);
      }
    }
    return o;
  }, [e, COLORS]);
  return (await shortfall(page, e, 'contrast', ['frames', 'tables'])).concat(out.map(([s, d]) => mk('contrast')(s, d)));
}

// 14. G21 and section 2 (Matrix table): column lines in the whole table; a cell without the right is hatched, blank in
// the table and worded in the fold, with exactly one accessible label; a dash for "has the right, nothing happened";
// both states present, both on one tinted row; the key under the table shows the hatch and the dash.
async function matrix(page, exp) {
  const e = cfg(exp), m = e.matrix;
  if (!m) return [];
  await ensure(page);
  const out = await page.evaluate(([m, C, SLACK, totalRow]) => {
    const V = window.__v4, o = [];
    const t = document.querySelector(m.table);
    if (!t) return [[m.table, 'not found']];
    if (!V.drawn(t)) return [[m.table, 'not drawn']];
    const folded = V.folded(t);
    const hatched = (n) => { const bi = getComputedStyle(n).backgroundImage; return /repeating-linear-gradient/.test(bi) && bi.includes(C.card) && bi.includes(C.mist); };
    const shown = (n) => { let s = ''; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const x = w.currentNode; if (x.textContent.trim() && V.drawn(x.parentElement)) s += x.textContent.trim(); } return s; };
    const denied = Array.from(t.querySelectorAll(m.denied)).filter(V.drawn);
    for (const c of denied) {
      if (!hatched(c)) o.push([V.desc(c), 'no-right cell is not hatched']);
      const s = shown(c);
      if (!folded && s) o.push([V.desc(c), 'no-right cell shows "' + s + '" in the whole table; expected blank']);
      if (folded && !s) o.push([V.desc(c), 'no-right cell carries no words in the folded block']);
    }
    const dash = m.dash || '\u2014';
    const isDash = (c) => !c.matches(m.denied) && c.textContent.trim() === dash;
    const rows = Array.from(t.querySelectorAll('tbody > tr')).filter(V.drawn);
    if (!denied.length) o.push([m.table, 'no cell without the right (hatched state) in the matrix']);
    if (!rows.some(r => Array.from(r.cells).some(isDash))) o.push([m.table, 'no dash cell (has the right, nothing happened) in the matrix']);
    // the tinted rows: every second row counted inside each body (a total row not counted)
    const tinted = [];
    for (const b of t.querySelectorAll(':scope > tbody')) Array.from(b.children).filter(r => r.tagName === 'TR' && V.drawn(r) && !(totalRow && r.matches(totalRow))).forEach((r, i) => { if (i % 2 === 1) tinted.push(r); });
    if (!tinted.some(r => Array.from(r.cells).some(isDash) && Array.from(r.cells).some(c => c.matches(m.denied)))) o.push([m.table, 'no tinted row holds both states']);
    if (!folded) {
      for (const r of rows) Array.from(r.cells).slice(1).forEach(c => {
        const cs = getComputedStyle(c);
        if (V.drawn(c) && !(cs.borderLeftWidth === '1px' && cs.borderLeftStyle === 'solid' && cs.borderLeftColor === C.mist)) o.push([V.desc(c), 'no 1 px mist column line']);
      });
    }
    const key = m.key && document.querySelector(m.key);
    if (!key || !V.drawn(key)) o.push([m.key || '-', 'no key under the matrix']);
    else {
      if (key.getBoundingClientRect().top < t.getBoundingClientRect().bottom - SLACK) o.push([m.key, 'the key is not under the table']);
      if (!Array.from(key.querySelectorAll('*')).some(n => V.drawn(n) && hatched(n))) o.push([m.key, 'the key shows no hatch swatch']);
      if (!key.textContent.includes(dash)) o.push([m.key, 'the key shows no dash']);
    }
    return o;
  }, [m, COLORS, SLACK, e.totalRow]);
  return out.concat(await deniedNames(page, m)).map(([s, d]) => mk('matrix')(s, d));
}

// The accessible name of each drawn no-right cell, as the browser computes it (VIS-18 F3): Chromium's accessibility
// tree (DevTools protocol), so text hidden by display:none, visibility:hidden or aria-hidden does not count and a
// generated label (the folded block's ::before) does. Whole table: the name is exactly m.deniedName (localized, e.g.
// "no right" / "нет права"); folded: the column's label and m.deniedName, once each, nothing else. Without
// m.deniedName the name must not be empty and must hold the column label when folded.
const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
const count = (hay, needle) => (needle ? hay.split(needle).length - 1 : 0);
async function deniedNames(page, m) {
  const cells = await page.evaluate((m) => {
    const V = window.__v4, t = document.querySelector(m.table);
    document.querySelectorAll('[data-v4ax]').forEach(x => x.removeAttribute('data-v4ax'));
    if (!t || !V.drawn(t)) return [];
    const folded = V.folded(t), heads = Array.from(t.querySelectorAll('thead th, thead td'));
    return Array.from(t.querySelectorAll(m.denied)).filter(V.drawn).map((c, i) => {
      c.setAttribute('data-v4ax', String(i));
      return { d: V.desc(c), folded, label: c.getAttribute('data-label') || (heads[c.cellIndex] ? heads[c.cellIndex].textContent.trim() : '') };
    });
  }, m);
  if (!cells.length) return [];
  let cdp = null;
  const names = [];
  try {
    cdp = await page.context().newCDPSession(page);
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-v4ax]' });
    for (const id of nodeIds) {
      const r = await cdp.send('Accessibility.getPartialAXTree', { nodeId: id, fetchRelatives: false });
      const nd = r.nodes[0] || {};
      names.push(nd.ignored ? null : (nd.name && nd.name.value) || '');
    }
  } catch (err) {
    return [[m.table, 'accessible names could not be read (the check needs Chromium): ' + String(err.message).split('\n')[0]]];
  } finally {
    if (cdp) await cdp.detach().catch(() => {});
    await page.evaluate(() => document.querySelectorAll('[data-v4ax]').forEach(x => x.removeAttribute('data-v4ax')));
  }
  const o = [], word = norm(m.deniedName);
  cells.forEach((c, i) => {
    const raw = names[i];
    if (raw === null || raw === undefined) { o.push([c.d, 'no-right cell is hidden from screen readers']); return; }
    const n = norm(raw), lb = norm(c.label);
    if (!n) { o.push([c.d, 'no-right cell has no accessible name' + (word ? '; expected "' + m.deniedName + '"' : '')]); return; }
    if (c.folded && lb && !n.includes(lb)) o.push([c.d, 'folded no-right cell is named "' + raw + '"; expected its column label "' + c.label + '" in it']);
    if (!word) return;
    const k = count(n, word);
    if (k !== 1) o.push([c.d, 'no-right cell is named "' + raw + '": "' + m.deniedName + '" ' + k + ' times; expected once']);
    else {
      const rest = c.folded && lb ? n.replace(word, '').replace(lb, '').trim() : n.replace(word, '').trim();
      if (rest) o.push([c.d, 'no-right cell is named "' + raw + '"; expected ' + (c.folded ? 'its column label and ' : '') + '"' + m.deniedName + '" only']);
    }
  });
  return o;
}

// 15. Section 2 and section 8: ordinary table body rows are at least 48 px (whole tables; a folded block is not a row).
async function rowHeight(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate(([sel, min, totalRow]) => {
    const V = window.__v4, o = [];
    for (const t of document.querySelectorAll(sel)) {
      if (!V.drawn(t) || V.folded(t)) continue;
      for (const r of t.querySelectorAll(':scope > tbody > tr')) {
        if (!V.drawn(r) || (totalRow && r.matches(totalRow))) continue;
        const h = r.getBoundingClientRect().height;
        if (h < min - 0.01) o.push([V.desc(r), h + ' px high; at least ' + min]);
      }
    }
    return o;
  }, [e.tables, e.rowMin, e.totalRow]);
  return (await shortfall(page, e, 'rowHeight', ['tables'])).concat(out.map(([s, d]) => mk('rowHeight')(s, d)));
}

// 16. G22: in each folded block, the editable fields on one visual line start level and are equal in width (1 px, the
// guideline's own tolerance); the rightmost field ends with the block's full-width selector and with the trailing
// action; the action comes last in reading order on its own line (right-aligned under editable fields, left-aligned
// under read-only values); no value runs into its label. Tick boxes are left out of the line comparison.
// exp.folds: [{ table, frame?, selector (full-width selector in the block), action (the action's cell), editable,
//   fields: [selectors of the editable fields each body block must show, e.g. share and personal target] }]
// A spec whose table is not found (inside its frame when one is given) or not drawn is a finding; when folded, each body
// block that lacks the given action, selector or fields is a finding (a total row is not asked for them). The expected
// controls are asked for first, and must be visible (drawn, not hidden by display, visibility or opacity 0): a field
// that is hidden is never filtered out of the line comparison silently (VIS-18 F1).
async function folded(page, exp) {
  const e = cfg(exp);
  if (!e.folds.length) return [];
  await ensure(page);
  const out = await page.evaluate(([folds, totalRow]) => {
    const V = window.__v4, o = [], TOL = 1;
    // visible: drawn, and neither it nor a box around it is at opacity 0
    const seen = (n) => { if (!V.drawn(n)) return false; for (let a = n; a; a = a.parentElement) if (parseFloat(getComputedStyle(a).opacity) === 0) return false; return true; };
    for (const sp of folds) {
      const where = sp.frame ? sp.frame + ' ' + sp.table : sp.table;
      const found = Array.from(document.querySelectorAll(where));
      if (!found.length) { o.push([where, 'not found']); continue; }
      if (!found.some(V.drawn)) { o.push([where, 'not drawn']); continue; }
      for (const t of found) {
        if (!V.drawn(t) || !V.folded(t)) continue;
        for (const blk of t.querySelectorAll('tbody > tr, tfoot > tr')) {
          if (!V.drawn(blk)) continue;
          const tag = V.desc(blk);
          const isBody = blk.parentElement.tagName === 'TBODY' && !(totalRow && blk.matches(totalRow));
          const act = sp.action ? blk.querySelector(sp.action) : null;
          const actBtn = act ? V.focusables(act)[0] : null;
          const sel = sp.selector ? blk.querySelector(sp.selector) : null;
          if (isBody && sp.action && !act) o.push([tag, 'no action (' + sp.action + ') in the block']);
          else if (isBody && act && !actBtn) o.push([tag, 'the action (' + sp.action + ') holds no control']);
          if (isBody && sp.selector && !sel) o.push([tag, 'no full-width selector (' + sp.selector + ') in the block']);
          else if (isBody && sel && !seen(sel)) o.push([tag, 'the full-width selector (' + sp.selector + ') is not visible']);
          if (isBody) for (const fs of sp.fields || []) {
            const n = Array.from(blk.querySelectorAll(fs));
            if (!n.length) o.push([tag, 'no field ' + fs + ' in the block']);
            else if (!n.some(seen)) o.push([tag, 'the field ' + fs + ' is not visible']);
          }
          const fields = Array.from(blk.querySelectorAll('input:not([type=checkbox]):not([type=radio]), select, textarea'))
            .filter(n => V.drawn(n) && n !== sel && !(act && act.contains(n)));
          // visual lines: fields whose heights overlap
          const lines = [];
          fields.map(n => ({ n, r: n.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top).forEach(x => {
            const l = lines.find(L => L.some(y => x.r.top < y.r.bottom && y.r.top < x.r.bottom));
            if (l) l.push(x); else lines.push([x]);
          });
          let right = null;
          for (const L of lines) {
            const tops = L.map(x => x.r.top), ws = L.map(x => x.r.width);
            if (Math.max(...tops) - Math.min(...tops) > TOL) o.push([tag, 'fields on one line start at ' + tops.map(Math.round).join(', ') + ' (more than 1 px apart)']);
            if (Math.max(...ws) - Math.min(...ws) > TOL) o.push([tag, 'fields on one line are ' + ws.map(x => Math.round(x * 10) / 10).join(', ') + ' px wide (more than 1 px apart)']);
            const r = Math.max(...L.map(x => x.r.right));
            if (sel && V.drawn(sel) && Math.abs(r - sel.getBoundingClientRect().right) > TOL) o.push([tag, 'the last field ends at ' + r + ', the selector at ' + sel.getBoundingClientRect().right]);
            right = right === null ? r : Math.max(right, r);
          }
          if (actBtn && V.drawn(actBtn)) {
            const a = actBtn.getBoundingClientRect();
            const all = V.focusables(blk);
            if (all[all.length - 1] !== actBtn) o.push([tag, 'the action is not last in reading order']);
            const others = Array.from(blk.children).filter(c => c !== act && V.drawn(c));
            const lowest = Math.max(...others.map(c => c.getBoundingClientRect().bottom));
            if (a.top < lowest - 0.5) o.push([tag, 'the action is not on its own line (top ' + a.top + ', content ends ' + lowest + ')']);
            if (sp.editable) {
              if (right !== null && Math.abs(a.right - right) > TOL) o.push([tag, 'the action ends at ' + a.right + ', the fields at ' + right + ' (expected right-aligned under them)']);
            } else {
              const first = others.filter(c => c.tagName === 'TD').map(c => c.getBoundingClientRect().left);
              const left = first.length ? Math.min(...first) : V.contentBox(blk).left;
              if (Math.abs(a.left - left) > TOL) o.push([tag, 'the action starts at ' + a.left + ', the values at ' + left + ' (expected left-aligned under read-only values)']);
            }
          }
          // no value runs into its label (the generated ::before label, or an element given by sp.label)
          for (const td of blk.querySelectorAll('td')) {
            if (!V.drawn(td)) continue;
            let lb = null;
            if (sp.label) { const x = td.querySelector(sp.label); if (x && V.drawn(x)) lb = x.getBoundingClientRect(); }
            else {
              const cs = getComputedStyle(td, '::before');
              if (cs.display !== 'none' && cs.content && cs.content !== 'none' && cs.content !== 'normal') {
                const cb = V.contentBox(td), h = parseFloat(cs.height);
                if (h > 0) lb = { top: cb.top + (parseFloat(cs.marginTop) || 0), bottom: cb.top + (parseFloat(cs.marginTop) || 0) + h, left: cb.left, right: cb.right };
              }
            }
            if (!lb) continue;
            const vals = [];
            for (const c of td.childNodes) {
              if (c.nodeType === 1 && V.drawn(c) && !(sp.label && c.matches(sp.label))) vals.push(c.getBoundingClientRect());
              if (c.nodeType === 3 && c.textContent.trim()) {
                // a text's own box is its font's ascent and descent, which can stand out of a tight line; its line is
                // what is laid out under the label
                const rg = document.createRange(); rg.selectNodeContents(c);
                const r = V.textRect(c), first = rg.getClientRects()[0] || r, lh = parseFloat(getComputedStyle(td).lineHeight);
                const cut = lh > 0 && first.height > lh ? (first.height - lh) / 2 : 0;
                vals.push({ top: first.top + cut, bottom: r.bottom - cut, left: r.left, right: r.right, height: r.height - 2 * cut });
              }
            }
            for (const r of vals) if (r.height > 0 && r.top < lb.bottom - TOL && r.bottom > lb.top + TOL && r.left < lb.right && r.right > lb.left) {
              o.push([V.desc(td), 'the value runs into its label (value ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ', label ' + Math.round(lb.top) + '..' + Math.round(lb.bottom) + ')']);
              break;
            }
          }
        }
      }
    }
    return o;
  }, [e.folds, e.totalRow]);
  return out.map(([s, d]) => mk('folded')(s, d));
}

// 17. Section 2 and section 8: fold points on the frame's inner width. For each table the frame is set to the limit
// minus one, the limit and the limit plus one: folded, folded, whole, never clipped. Then, as the page stands: the
// table is folded exactly when its frame is at or under the limit, and a table beside an area is never folded while
// the area is beside it (the area moves below first).
// exp.folds: [{ table, frame, limit }]; exp.beside: [{ table (its frame), area }]
async function foldPoints(page, exp) {
  const e = cfg(exp);
  if (!e.folds.length && !e.beside.length) return [];
  await ensure(page);
  const out = await page.evaluate(([folds, beside, SLACK]) => {
    const V = window.__v4, o = [];
    const inner = (fr) => { const cs = getComputedStyle(fr); return fr.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    const clip = (fr, t) => {
      const box = V.contentBox(fr), bad = [];
      if (t.scrollWidth > t.clientWidth + SLACK) bad.push('the table scrolls (' + t.scrollWidth + ' in ' + t.clientWidth + ')');
      for (const s of V.spillOut(t, box, SLACK, false)) { bad.push((s.text ? 'text "' + s.text + '"' : V.desc(s.el)) + ' leaves the frame'); break; }
      const tr = t.getBoundingClientRect();
      if (tr.right > box.right + SLACK) bad.push('the table is ' + Math.round(tr.width) + ' px in ' + Math.round(box.right - box.left));
      return bad;
    };
    for (const sp of folds) {
      if (!sp.frame) { o.push([sp.table, 'no frame given for the fold point']); continue; }
      const fr = document.querySelector(sp.frame), t = fr && fr.querySelector(sp.table);
      if (!fr) { o.push([sp.frame, 'frame not found']); continue; }
      if (!t) { o.push([sp.frame, 'no ' + sp.table + ' in the frame']); continue; }
      if (!V.drawn(fr) || !V.drawn(t)) { o.push([sp.frame, 'frame or table not drawn']); continue; }
      // as the page stands
      const now = inner(fr), f0 = V.folded(t);
      if (f0 !== (now <= sp.limit)) o.push([sp.frame, 'at ' + now + ' px inside the frame the table is ' + (f0 ? 'folded' : 'whole') + '; limit ' + sp.limit]);
      const keep = fr.getAttribute('style');
      const cs = getComputedStyle(fr);
      const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      for (const d of [-1, 0, 1]) {
        const want = sp.limit + d;
        fr.style.setProperty('box-sizing', 'border-box', 'important');
        fr.style.setProperty('width', (want + extra) + 'px', 'important');
        fr.style.setProperty('max-width', 'none', 'important');
        fr.style.setProperty('min-width', '0', 'important');
        fr.style.setProperty('flex', 'none', 'important');
        const got = inner(fr);
        if (Math.abs(got - want) > 0.5) { o.push([sp.frame, 'could not set the inner width to ' + want + ' (got ' + got + ')']); continue; }
        const isF = V.folded(t);
        if (d <= 0 && !isF) o.push([sp.frame, 'whole at ' + want + ' px (limit ' + sp.limit + '); expected folded']);
        if (d > 0 && isF) o.push([sp.frame, 'folded at ' + want + ' px (limit ' + sp.limit + '); expected whole']);
        clip(fr, t).forEach(b => o.push([sp.frame, 'clipped at ' + want + ' px: ' + b]));
      }
      if (keep === null) fr.removeAttribute('style'); else fr.setAttribute('style', keep);
    }
    for (const b of beside) {
      const fr = document.querySelector(b.table), a = document.querySelector(b.area);
      if (!fr || !a) { o.push([b.table + ' / ' + b.area, (!fr ? b.table : b.area) + ' not found']); continue; }
      if (!V.drawn(fr) || !V.drawn(a)) { o.push([b.table + ' / ' + b.area, (!V.drawn(fr) ? b.table : b.area) + ' not drawn']); continue; }
      const t = fr.querySelector('table');
      const r = fr.getBoundingClientRect(), s = a.getBoundingClientRect();
      const side = s.top < r.bottom - SLACK && r.top < s.bottom - SLACK && (s.left >= r.right - SLACK || s.right <= r.left + SLACK);
      if (side && t && V.folded(t)) o.push([b.table, 'folded while ' + b.area + ' stands beside it (the area should move below first)']);
    }
    return o;
  }, [e.folds, e.beside, SLACK]);
  return out.map(([s, d]) => mk('foldPoints')(s, d));
}

// 18. Section 5 and 5a: keyboard order and screen-reader names. Menu closed: Tab from the top of the page reaches the
// bar's controls left to right, then the tabs in reading order; every one has a name; the burger says Menu, its
// state and what it controls. Menu open: focus starts in the panel, Tab walks it top to bottom and wraps (Shift+Tab
// too), every control has a name, the panel is a named modal dialog; Escape, the close button and a tap on the scrim
// each close it and give the focus back to the burger (the check opens it again after each). The burger's name says
// Menu (Меню) and its aria-controls names the menu element (checked open).
async function keyboard(page, exp) {
  const e = cfg(exp), f = mk('keyboard');
  await ensure(page);
  const open = await page.evaluate((sel) => { const p = document.querySelector(sel); return !!p && window.__v4.drawn(p); }, e.menuPanel);
  const o = [];
  if (!open) {
    const no = await page.evaluate(([barSel, rowSel, hasTabs]) => { const there = (s) => window.__v4.drawn(document.querySelector(s)); return { bar: !there(barSel), row: hasTabs && !there(rowSel) }; }, [e.bar, e.tabsRow, e.hasTabs]);
    if (no.bar) o.push(f(e.bar, 'no bar'));
    if (no.row) o.push(f(e.tabsRow, 'no tab row'));
    if (o.length) return o;
    const plan = await page.evaluate(([barSel, tabSel, burgerSel, hasTabs]) => {
      const V = window.__v4;
      const bar = V.focusables(document.querySelector(barSel));
      const visual = bar.slice().sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const tabs = hasTabs ? Array.from(document.querySelectorAll(tabSel)).filter(V.drawn) : [];
      const tabsVisual = tabs.slice().sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return Math.abs(x.top - y.top) > 4 ? x.top - y.top : x.left - y.left; });
      let i = 0;
      for (const n of bar.concat(tabs)) n.setAttribute('data-v4k', String(i++));
      const b = document.querySelector(burgerSel);
      const names = bar.concat(tabs).filter(n => !V.name(n)).map(V.desc);
      if (document.activeElement) document.activeElement.blur();
      window.scrollTo(0, 0);
      return { order: visual.concat(tabsVisual).map(n => n.getAttribute('data-v4k')), domBar: bar.map(n => n.getAttribute('data-v4k')), names,
        burger: b && { label: V.name(b), exp: b.getAttribute('aria-expanded'), ctl: b.getAttribute('aria-controls') }, nav: (() => { const t = tabs[0] && tabs[0].closest('nav'); return t ? V.name(t) || t.getAttribute('aria-label') || '' : null; })() };
    }, [e.bar, e.tab, e.burger, e.hasTabs]);
    const seen = [];
    await page.evaluate(() => { const s = document.createElement('div'); s.tabIndex = -1; s.id = 'v4-kbd-start'; document.body.prepend(s); s.focus(); });
    for (let i = 0; i < plan.order.length; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-v4k')));
    }
    await page.evaluate(() => { const s = document.getElementById('v4-kbd-start'); if (s) s.remove(); document.querySelectorAll('[data-v4k]').forEach(n => n.removeAttribute('data-v4k')); if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0); });
    // aria-controls names the menu element: open it by a script click, look it up, close it again
    const ctl = plan.burger && plan.burger.ctl ? await page.evaluate(([burgerSel, wrapSel, panelSel]) => {
      const b = document.querySelector(burgerSel);
      b.click();
      const id = b.getAttribute('aria-controls'), byId = document.getElementById(id), wrap = document.querySelector(wrapSel), p = document.querySelector(panelSel);
      const r = { open: !!p && window.__v4.drawn(p), ok: !!byId && !!wrap && byId === wrap, id };
      if (r.open) b.click();
      if (document.activeElement) document.activeElement.blur();
      window.scrollTo(0, 0);
      return r;
    }, [e.burger, e.menuWrap, e.menuPanel]) : null;
    if (JSON.stringify(seen) !== JSON.stringify(plan.order)) o.push(f(e.bar + ', ' + e.tabsRow, 'Tab order ' + seen.join(',') + '; expected the bar left to right then the tabs in reading order ' + plan.order.join(',')));
    plan.names.forEach(n => o.push(f(n, 'no accessible name')));
    if (!plan.burger) o.push(f(e.burger, 'no menu button'));
    else {
      if (!plan.burger.label) o.push(f(e.burger, 'the menu button has no name'));
      else if (!/menu|меню/i.test(plan.burger.label)) o.push(f(e.burger, 'the menu button is named "' + plan.burger.label + '"; expected Menu (Меню)'));
      if (plan.burger.exp !== 'false') o.push(f(e.burger, 'aria-expanded is ' + plan.burger.exp + ' with the menu closed'));
      if (!plan.burger.ctl) o.push(f(e.burger, 'no aria-controls'));
      else if (!ctl.open) o.push(f(e.burger, 'the menu does not open from the menu button'));
      else if (!ctl.ok) o.push(f(e.burger, 'aria-controls "' + ctl.id + '" does not name the menu element ' + e.menuWrap));
    }
    if (!e.hasTabs) { /* a page without the kit's tab row */ }
    else if (plan.nav === null) o.push(f(e.tabsRow, 'the tabs are not in a nav'));
    else if (!plan.nav) o.push(f(e.tabsRow, 'the tab row has no name'));
    return o;
  }
  const plan = await page.evaluate(([panelSel, wrapSel, burgerSel]) => {
    const V = window.__v4, p = document.querySelector(panelSel), w = document.querySelector(wrapSel), b = document.querySelector(burgerSel);
    const all = V.focusables(p);
    all.forEach((n, i) => n.setAttribute('data-v4k', String(i)));
    const visual = all.slice().sort((a, x) => { const r = a.getBoundingClientRect(), s = x.getBoundingClientRect(); return Math.abs(r.top - s.top) > 4 ? r.top - s.top : r.left - s.left; });
    return { n: all.length, order: visual.map(n => n.getAttribute('data-v4k')), dom: all.map(n => n.getAttribute('data-v4k')), names: all.filter(n => !V.name(n)).map(V.desc),
      inPanel: p.contains(document.activeElement), first: document.activeElement && document.activeElement.getAttribute('data-v4k'),
      dialog: w ? V.name(w) : '', exp: b && b.getAttribute('aria-expanded'),
      ctl: b && b.getAttribute('aria-controls'), ctlOk: !!b && !!w && document.getElementById(b.getAttribute('aria-controls') || '') === w };
  }, [e.menuPanel, e.menuWrap, e.burger]);
  if (!plan.ctlOk) o.push(f(e.burger, 'aria-controls "' + plan.ctl + '" does not name the open menu ' + e.menuWrap));
  if (JSON.stringify(plan.dom) !== JSON.stringify(plan.order)) o.push(f(e.menuPanel, 'reading order differs from the drawn order'));
  plan.names.forEach(n => o.push(f(n, 'no accessible name')));
  if (!plan.dialog) o.push(f(e.menuWrap, 'the menu dialog has no name'));
  if (plan.exp !== 'true') o.push(f(e.burger, 'aria-expanded is ' + plan.exp + ' with the menu open'));
  if (!plan.inPanel) o.push(f(e.menuPanel, 'focus is not in the menu when it is open'));
  else {
    // walk from the focused control to the end, then once more: it wraps to the first
    const start = Number(plan.first);
    const seen = [];
    for (let i = 0; i < plan.n; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-v4k'))); }
    const want = []; for (let i = 1; i <= plan.n; i++) want.push(String((start + i) % plan.n));
    if (JSON.stringify(seen) !== JSON.stringify(want)) o.push(f(e.menuPanel, 'Tab order in the menu ' + seen.join(',') + '; expected ' + want.join(',') + ' (top to bottom, wrapping)'));
    await page.keyboard.press('Shift+Tab');
    const back = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-v4k'));
    if (back !== String((start + plan.n - 1) % plan.n)) o.push(f(e.menuPanel, 'Shift+Tab does not step back inside the menu (at ' + back + ')'));
  }
  const closedState = () => page.evaluate(([panelSel, burgerSel]) => {
    const p = document.querySelector(panelSel), b = document.querySelector(burgerSel);
    return { closed: !p || !window.__v4.drawn(p), back: !!b && document.activeElement === b, exp: b && b.getAttribute('aria-expanded') };
  }, [e.menuPanel, e.burger]);
  const reopen = () => page.evaluate(([panelSel, burgerSel]) => {
    const p = document.querySelector(panelSel);
    if (!p || !window.__v4.drawn(p)) { const b = document.querySelector(burgerSel); if (b) b.click(); }
    const q = document.querySelector(panelSel);
    return !!q && window.__v4.drawn(q);
  }, [e.menuPanel, e.burger]);
  const closedBy = async (how) => {
    const after = await closedState();
    if (!after.closed) o.push(f(e.menuPanel, how + ' does not close the menu'));
    if (!after.back) o.push(f(e.burger, 'focus does not return to the menu button after ' + how));
    if (after.exp !== 'false') o.push(f(e.burger, 'aria-expanded is ' + after.exp + ' after ' + how));
  };
  await page.keyboard.press('Escape');
  await closedBy('Escape');
  // the close button, clicked
  if (!(await reopen())) o.push(f(e.menuPanel, 'the menu does not open again from the menu button'));
  else if (!(await page.evaluate((sel) => { const c = document.querySelector(sel); return !!c && window.__v4.drawn(c); }, e.menuClose))) o.push(f(e.menuClose, 'no close button in the menu'));
  else { await page.click(e.menuClose); await closedBy('the close button'); }
  // a tap on the scrim, beside the panel
  if (!(await reopen())) o.push(f(e.menuPanel, 'the menu does not open again from the menu button'));
  else {
    const pt = await page.evaluate(([panelSel, scrimSel]) => {
      const p = document.querySelector(panelSel).getBoundingClientRect(), s = document.querySelector(scrimSel);
      if (!s) return null;
      const r = s.getBoundingClientRect(), y = Math.round(innerHeight / 2);
      const x = p.left - r.left > 4 ? Math.round((r.left + p.left) / 2) : (r.right - p.right > 4 ? Math.round((p.right + r.right) / 2) : null);
      if (x === null) return null;
      const hit = document.elementFromPoint(x, y);
      return hit && (hit === s || s.contains(hit)) ? { x, y } : null;
    }, [e.menuPanel, e.menuScrim]);
    if (!pt) o.push(f(e.menuScrim, 'no part of the scrim to tap beside the panel'));
    else { await page.mouse.click(pt.x, pt.y); await closedBy('a tap on the scrim'); }
  }
  await page.evaluate(([panelSel, burgerSel]) => {
    document.querySelectorAll('[data-v4k]').forEach(n => n.removeAttribute('data-v4k'));
    const p = document.querySelector(panelSel);
    if (!p || !window.__v4.drawn(p)) { const b = document.querySelector(burgerSel); if (b) b.click(); }
  }, [e.menuPanel, e.burger]);
  return o;
}

const CHECKS = { pageScroll, boxScroll, spill, mixedFrame, bar, tabs, menu, currency, phoneTabs, pinning, bottomBar, targets, textSize, contrast, matrix, rowHeight, folded, foldPoints, keyboard };

// ---- two more, for the real pages only (qa/v4-shell.cjs, which also proves them): the model page has neither ----
// Section 2, "Error panel": every panel that says what could not be loaded or done, under whichever name its tool has for it, is drawn
// one way: white, 2 px of the alert red at its left and no other line, its first line the title (Palatino 17, navy-deep, not bold), the
// rest in slate or navy, at the left. Red inside it only for what is wrong with a field in it (.form-err). exp.expect.errors: at least
// so many are drawn.
const ERROR_PANEL = '.err-panel, .err-box, .start-err';
async function errorPanel(page, exp) {
  const e = cfg(exp);
  await ensure(page);
  const out = await page.evaluate(([sel, C, least]) => {
    const V = window.__v4, o = [], all = Array.from(document.querySelectorAll(sel)).filter(V.drawn);
    if (all.length < least) o.push([sel, all.length + ' drawn; expected at least ' + least]);
    for (const p of all) {
      const at = V.desc(p), cs = getComputedStyle(p), line = (s) => parseFloat(cs['border' + s + 'Width']) + ' ' + cs['border' + s + 'Style'] + ' ' + cs['border' + s + 'Color'];
      if (cs.backgroundColor !== C.white) o.push([at, 'on ' + cs.backgroundColor + '; expected white']);
      if (line('Left') !== '2 solid ' + C.alert) o.push([at, 'at its left ' + line('Left') + '; expected 2 px in the alert red']);
      const more = ['Top', 'Right', 'Bottom'].filter(s => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none');
      if (more.length) o.push([at, 'has a line at ' + more.join(', ').toLowerCase() + ' too']);
      if (!/^(left|start)$/.test(cs.textAlign)) o.push([at, 'its text is ' + cs.textAlign]);
      const words = Array.from(p.querySelectorAll('*')).filter(n => V.drawn(n) && !n.closest('button, a, .btn') && Array.from(n.childNodes).some(x => x.nodeType === 3 && x.data.trim()));
      if (!words.length) { o.push([at, 'says nothing']); continue; }
      const t = getComputedStyle(words[0]), title = [t.color, t.fontSize, t.fontWeight, /^"?Palatino/.test(t.fontFamily)].join(' ');
      if (title !== C.navyDeep + ' 17px 400 true') o.push([at, 'its first line is ' + title + '; expected navy-deep, Palatino 17, not bold']);
      const red = words.filter(n => getComputedStyle(n).color === C.alert && !n.closest('.form-err'));
      if (red.length) o.push([at, 'words in red: ' + red[0].textContent.trim().slice(0, 40)]);
    }
    return o;
  }, [ERROR_PANEL, COLORS, e.expect.errors || 0]);
  return out.map(([s, d]) => mk('errorPanel')(s, d));
}
// Section 4: an iPhone and an iPad zoom the page into a field whose text is under 16 px, so every field has 16 px up to the width of the
// widest tablet held sideways (iPad Pro 13: 1376 px), with a mouse as with a finger: one layout by width.
const FIELD_TEXT = { px: 16, to: 1376 };
async function fieldSize(page) {
  await ensure(page);
  const out = await page.evaluate(([least, to]) => (innerWidth > to ? [] : Array.from(document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=range], [type=hidden]), select, textarea'))
    .filter(n => window.__v4.drawn(n) && n.getBoundingClientRect().width > 2 && parseFloat(getComputedStyle(n).fontSize) < least).map(n => [window.__v4.desc(n), getComputedStyle(n).fontSize])), [FIELD_TEXT.px, FIELD_TEXT.to]);
  return out.map(([s, d]) => mk('fieldSize')(s, d + '; at least ' + FIELD_TEXT.px + ' px to ' + FIELD_TEXT.to));
}
const PAGE_CHECKS = { errorPanel, fieldSize };

// =====================================================================================================================
// Tool assertions (section 8, "Tool assertions"; task 6.1-5). One named set per tool page, each tagged with the step
// that switches it on (section 9: V2 Catalogue and Inventory, V3 Cash Registry, V4a CRM, V4b Performance, V5 Tasks,
// Access and Home). A set is switched off until its step: runToolSet refuses unless a step flag at or after the set's
// step is given (opts.step, or the environment's V4_STEP), so it cannot run early by mistake. In this slice (V0) only
// a proof on invented fixtures passes the flag (qa/v4-tools.cjs). From a tool's own step qa/v4-shell.cjs runs its sets on the
// real page (v4tools.cjs `set`) and proves there, on changed copies, what no fixture proves.
// Each assertion is data (the guideline's numbers, under `data`) and, once proved, a function (page, exp) → findings.
// An assertion without a function is "not proved yet": it is proved and switched on in its own step (none is left since V5).
const STEPS = ['V0', 'V1', 'V2', 'V3', 'V4a', 'V4b', 'V5', 'V6'];

// the width the page is laid out for (the media queries' width) and the document's width
const widths = (page) => page.evaluate(() => ({ w: innerWidth, cw: document.documentElement.clientWidth }));
// the value for width w in a list of [from, value] steps, sorted by from
const byWidth = (steps, w) => steps.reduce((v, [from, x]) => (w >= from ? x : v), undefined);

// Catalogue gallery (section 4, component widths): 2 columns below 1000; 3 from 1000; 4 from 1100; 5 from 1500;
// 6 from 1850. Counted as a person sees it: the cards of the first row (tops within 4 px) at distinct left edges;
// the grid's own track count must agree. There must be more cards than columns, so a full row shows.
// exp.catalogue: { grid, item }
const CATALOGUE_COLUMNS = [[0, 2], [1000, 3], [1100, 4], [1500, 5], [1850, 6]];
async function catalogueColumns(page, exp) {
  const c = Object.assign({ grid: '.grid', item: '.grid > .card' }, (exp && exp.catalogue) || {}), f = mk('catalogueColumns');
  await ensure(page);
  const { w } = await widths(page);
  const want = byWidth(CATALOGUE_COLUMNS, w);
  const g = await page.evaluate(([gs, is]) => {
    const V = window.__v4, grid = document.querySelector(gs);
    if (!grid || !V.drawn(grid)) return null;
    const items = Array.from(document.querySelectorAll(is)).filter(V.drawn).map(n => n.getBoundingClientRect());
    if (!items.length) return { n: 0 };
    const top = Math.min(...items.map(r => r.top));
    const lefts = new Set(items.filter(r => Math.abs(r.top - top) < 4).map(r => Math.round(r.left)));
    // Tracks are read only from a CSS grid; for any other layout (e.g. flex in the live tool at V2) the drawn columns count alone.
    const cs = getComputedStyle(grid);
    const tracks = /grid/.test(cs.display) ? cs.gridTemplateColumns.split(/\s+/).filter(Boolean).length : lefts.size;
    return { n: items.length, cols: lefts.size, tracks };
  }, [c.grid, c.item]);
  if (!g) return [f(c.grid, 'gallery not found or not drawn')];
  if (g.n <= want) return [f(c.item, g.n + ' cards drawn: too few to show ' + want + ' columns at ' + w + ' px')];
  const o = [];
  if (g.cols !== want) o.push(f(c.grid, g.cols + ' columns at ' + w + ' px; expected ' + want));
  if (g.tracks !== want) o.push(f(c.grid, 'the grid has ' + g.tracks + ' column tracks at ' + w + ' px; expected ' + want));
  return o;
}

// Catalogue scope row (section 2): under the bar and above the grid, in staff and client view: the search, the filters
// and how many designs are in the selection; the way into client view for staff only, once. It scrolls away: only the bar
// stays (section 4). exp.catalogue: { row, search, filters, picked, client, grid, view: 'staff' | 'client', selected }
async function catalogueScopeRow(page, exp) {
  const c = Object.assign({ grid: '.grid' }, (exp && exp.catalogue) || {}), f = mk('catalogueScopeRow');
  await ensure(page);
  const g = await page.evaluate((c) => {
    const V = window.__v4, row = document.querySelector(c.row);
    if (!row || !V.drawn(row)) return null;
    const inRow = (s) => Array.from(document.querySelectorAll(s)).filter(V.drawn).map(n => row.contains(n)), r = row.getBoundingClientRect(), grid = document.querySelector(c.grid);
    let stays = false; for (let n = row; n && n !== document.body; n = n.parentElement) if (/sticky|fixed/.test(getComputedStyle(n).position)) stays = true;
    const picked = Array.from(row.querySelectorAll(c.picked)).filter(V.drawn).map(n => n.textContent);
    return { search: inRow(c.search), filters: inRow(c.filters), client: inRow(c.client), picked, stays, above: !grid || r.bottom <= grid.getBoundingClientRect().top + 1 };
  }, c);
  if (!g) return [f(c.row, 'the scope row is not drawn')];
  const o = [], once = (x) => x.length === 1 && x[0];
  if (!g.above) o.push(f(c.row, 'the scope row is not above the grid'));
  if (g.stays) o.push(f(c.row, 'the scope row stays while the page scrolls; only the bar stays'));
  if (!once(g.search)) o.push(f(c.search, 'the search is not in the scope row, once'));
  if (!once(g.filters)) o.push(f(c.filters, 'Filters is not in the scope row, once'));
  if (g.picked.length !== 1 || !new RegExp('(^|\\D)' + c.selected + '(\\D|$)').test(g.picked[0])) o.push(f(c.picked, 'the selection count reads ' + JSON.stringify(g.picked) + '; expected ' + c.selected));
  if (c.view === 'client' ? g.client.length : !once(g.client)) o.push(f(c.client, c.view === 'client' ? 'the way into client view is offered in client view' : 'the way into client view is not in the scope row, once'));
  return o;
}
// Client view (section 3): what a client can read or hear on the page (the text, and the names, descriptions and hints of
// its elements) holds no brand, no reference, no number of pieces and no internal state; a stock word is one of the allowed.
// exp.catalogue: { client: the page's content, stock: a stock word, secrets: the brands and references }
const CLIENT_WORDS = ['In stock', 'In transit', 'To order', 'On request', 'В наличии', 'В пути', 'Под заказ', 'По запросу'];
const INTERNAL = '(^|[^\\p{L}])(Damaged|Reserved|Booked out|Marketing|Sold out|Not received|TBC|Check|Повреждено|В резерве|Выдано|Маркетинг|Нет в наличии|Уточняется|Проверить)(?![\\p{L}])';
const PIECES = '(\\d+\\s+(in stock|in transit|to order|pcs)|\\d+\\s+(в наличии|в пути|под заказ|шт))';
async function catalogueClientView(page, exp) {
  const c = Object.assign({ page: 'main', stock: '.stock', secrets: [] }, (exp && exp.catalogue) || {}), f = mk('catalogueClientView');
  if (!c.secrets.length) return [f('-', 'no brands and references given to look for')];
  await ensure(page);
  const out = await page.evaluate(([c, words, internal, pieces]) => {
    const V = window.__v4, box = document.querySelector(c.page), o = [], plain = (s) => s.toLowerCase().replace(/[\s\u00a0]+/g, ' ');
    if (!box || !V.drawn(box)) return [[c.page, 'the page is not drawn']];
    const said = [];
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType === 3) { if (n.data.trim()) said.push([n.parentElement, n.data]); } else for (const a of ['aria-label', 'alt', 'title', 'placeholder', 'value']) if (n.getAttribute(a)) said.push([n, n.getAttribute(a)]);
    }
    for (const n of box.querySelectorAll('a[href*="#/model/"]')) o.push([V.desc(n), 'a link whose address carries the reference']);
    if (/#\/model\//.test(location.href)) o.push(['the address bar', 'the address carries the reference']);
    const inside = new RegExp(internal, 'iu'), count = new RegExp(pieces, 'iu');
    for (const [n, text] of said) {
      const t = plain(text), hit = c.secrets.find(s => t.includes(plain(s)));
      if (hit) o.push([V.desc(n), 'a client reads "' + text.trim().slice(0, 60) + '": ' + hit]);
      else if (inside.test(text)) o.push([V.desc(n), 'a client reads the internal state "' + text.trim().slice(0, 60) + '"']);
      else if (count.test(t)) o.push([V.desc(n), 'a client reads a number of pieces: "' + text.trim().slice(0, 60) + '"']);
    }
    for (const n of box.querySelectorAll(c.stock)) if (V.drawn(n) && !words.includes(n.textContent.trim())) o.push([V.desc(n), 'the stock word "' + n.textContent.trim() + '" is not one for a client']);
    return o;
  }, [c, CLIENT_WORDS, INTERNAL, PIECES]);
  return out.map(([s, d]) => f(s, d));
}
// Inventory's rows (section 2, Inventory row): to 720 px three lines in these groups: the name; brand, reference, serial
// and size; the state at the left with the price at the right. From 721 px a table with its head.
// exp.inventory: { table, row, name, meta, state, price }
const ROW_GROUPS_TO = 720;
async function inventoryRowGroups(page, exp) {
  const c = (exp && exp.inventory) || {}, f = mk('inventoryRowGroups');
  await ensure(page);
  const { w } = await widths(page);
  const out = await page.evaluate(([c, folded]) => {
    const V = window.__v4, t = document.querySelector(c.table), o = [];
    if (!t || !V.drawn(t)) return [[c.table, 'the list is not drawn']];
    const head = t.tHead && V.drawn(t.tHead), rows = Array.from(t.querySelectorAll(c.row)).filter(V.drawn);
    if (!rows.length) return [[c.row, 'no rows']];
    if (!folded) return head ? [] : [[c.table, 'no table head from 721 px']];
    if (head) return [[c.table, 'still a table']];
    const box = (r, s) => { const n = Array.from(r.querySelectorAll(s)).find(V.drawn); return n ? n.getBoundingClientRect() : null; };
    for (const r of rows) {
      const n = box(r, c.name), m = box(r, c.meta), s = box(r, c.state), p = box(r, c.price), all = r.getBoundingClientRect();
      if (!n || !m || !s || !p) { o.push([V.desc(r), 'not drawn: ' + [!n && 'the name', !m && 'brand, reference, serial, size', !s && 'the state', !p && 'the price'].filter(Boolean).join(', ')]); continue; }
      if (!(n.bottom <= m.top + 2 && m.bottom <= Math.min(s.top, p.top) + 2)) o.push([V.desc(r), 'the three groups are not one under the other']);
      if (!(s.top < p.bottom && p.top < s.bottom && s.right <= p.left + 1)) o.push([V.desc(r), 'the state and the price are not on one line, the state first']);
      if (all.right - p.right > 24) o.push([V.desc(r), 'the price does not end at the right of the row']);
    }
    return o.slice(0, 6);
  }, [c, w <= ROW_GROUPS_TO]);
  return out.map(([s, d]) => f(s, d));
}

// Access fold points (section 2, Folding table): fold points on the frame's inner width (the shared foldPoints check
// at the limit minus one, the limit and the limit plus one, and as the page stands). Each set names the folds it
// expects, by id, with the guideline's limit (data.folds). exp.access.folds: [{ id, table, frame, limit? }]: a spec
// without a limit takes the guideline's; a limit that differs from the guideline's is a finding; an expected fold id
// with no spec (or a spec without table or frame) is a finding of missing configuration, so an empty configuration
// never passes on nothing (VIS-18 F7). exp.access.beside: [{ table, area }].
const ACCESS_FOLDS = { logins: 900, latest: 520, devices: 1000 };
const accessFolds = (expected) => async function accessFolds(page, exp) {
  const a = (exp && exp.access) || {}, f = mk('accessFolds');
  const given = Array.isArray(a.folds) ? a.folds : [];
  const o = [], specs = [];
  for (const x of expected) {
    const sp = given.find(g => g && g.id === x.id);
    if (!sp || !sp.table || !sp.frame) {
      o.push(f('exp.access.folds', 'missing configuration for fold "' + x.id + '" (guideline limit ' + x.limit + ' px): give { id: \'' + x.id + '\', table, frame }'));
      continue;
    }
    if (sp.limit !== undefined && sp.limit !== x.limit) o.push(f(sp.frame, 'fold "' + x.id + '" is configured at ' + sp.limit + ' px; the guideline says ' + x.limit));
    specs.push(Object.assign({}, sp, { limit: x.limit }));
  }
  given.filter(g => !g || !expected.some(x => x.id === g.id)).forEach(g => o.push(f('exp.access.folds', 'fold "' + (g && g.id) + '" is not one this set expects (' + expected.map(x => x.id).join(', ') + ')')));
  if (!specs.length && !(a.beside || []).length) return o;
  return o.concat((await foldPoints(page, { folds: specs, beside: a.beside || [] })).map(x => Object.assign(x, { check: 'accessFolds' })));
};
const DEVICES_FOLDS = [{ id: 'devices', limit: ACCESS_FOLDS.devices }];
const LOGINS_FOLDS = [{ id: 'matrix', limit: ACCESS_FOLDS.logins }, { id: 'latest', limit: ACCESS_FOLDS.latest }];

// Access Logins (section 4 and 8): Latest sign-ins sits below the matrix through 1799 px of screen width and beside
// it from 1800; the matrix stays whole at both (checked from 1799 up). exp.access: { matrixFrame, matrixTable, latest }
const LOGINS_BESIDE_FROM = 1800;
async function accessLoginsBeside(page, exp) {
  const a = Object.assign({ matrixFrame: '#f-logins', matrixTable: '.tbl.us', latest: '#f-latest' }, (exp && exp.access) || {}), f = mk('accessLoginsBeside');
  await ensure(page);
  const { w } = await widths(page);
  const g = await page.evaluate(([mf, mt, ls, SLACK]) => {
    const V = window.__v4, fr = document.querySelector(mf), l = document.querySelector(ls), t = fr && fr.querySelector(mt);
    if (!fr || !l || !t || !V.drawn(fr) || !V.drawn(l) || !V.drawn(t)) return null;
    const r = fr.getBoundingClientRect(), s = l.getBoundingClientRect();
    return { below: s.top >= r.bottom - SLACK, beside: s.left >= r.right - SLACK && s.top < r.bottom - SLACK && r.top < s.bottom - SLACK, folded: V.folded(t) };
  }, [a.matrixFrame, a.matrixTable, a.latest, SLACK]);
  if (!g) return [f(a.matrixFrame + ', ' + a.latest, 'the matrix, its table or Latest sign-ins is not drawn')];
  const o = [];
  if (w < LOGINS_BESIDE_FROM && !g.below) o.push(f(a.latest, 'not below the matrix at ' + w + ' px (below through ' + (LOGINS_BESIDE_FROM - 1) + ')'));
  if (w >= LOGINS_BESIDE_FROM && !g.beside) o.push(f(a.latest, 'not beside the matrix at ' + w + ' px (beside from ' + LOGINS_BESIDE_FROM + ')'));
  if (w >= LOGINS_BESIDE_FROM - 1 && g.folded) o.push(f(a.matrixTable, 'the matrix is folded at ' + w + ' px; it stays whole on both sides of ' + LOGINS_BESIDE_FROM));
  return o;
}

// Access Devices, a name being changed (section 2, Devices table, with Alex's ruling of 25 Dec 2026: Save and Cancel, and leaving
// the field does neither). In one row, and only there, the name and its Edit give way to a field with a name of its own; Save, the one
// filled button, and Cancel follow it in reading order, level with each other, beside the field or under it; all in the row's first
// cell and 44 px high. The rest of the row stays. exp.access.rename: { table, field, save, cancel, name, edit }
async function accessRename(page, exp) {
  const c = (exp && exp.access && exp.access.rename) || {}, f = mk('accessRename');
  if (!c.table || !c.field || !c.save || !c.cancel || !c.name || !c.edit) return [f('exp.access.rename', 'missing configuration: give { table, field, save, cancel, name, edit }')];
  await ensure(page);
  const out = await page.evaluate(async ([c, TARGET, SLACK, C]) => {
    const V = window.__v4, t = document.querySelector(c.table), o = [], all = (box, s) => Array.from(box.querySelectorAll(s)).filter(V.drawn), n1 = (x) => Math.round(x * 10) / 10;
    if (!t || !V.drawn(t)) return [[c.table, 'the devices are not drawn']];
    const fields = all(t, c.field), rows = all(t, 'tbody > tr');
    if (fields.length !== 1) return [[c.field, fields.length + ' fields for a name; expected one']];
    const i = fields[0], row = i.closest('tr'), cell = row.cells[0], save = all(row, c.save), cancel = all(row, c.cancel);
    if (!cell.contains(i)) o.push([c.field, 'is not where the name stood, in the first cell of its row']);
    if (!(i.getAttribute('aria-label') || (i.labels && i.labels.length))) o.push([c.field, 'has no name for a screen reader']);
    for (const s of [c.name, c.edit]) if (all(row, s).length) o.push([s, 'still stands in the row whose name is being changed']);
    for (const r of rows) if (r !== row && (all(r, c.name).length !== 1 || all(r, c.edit).length !== 1 || all(r, c.save).length)) o.push([V.desc(r), 'another row than the one being changed does not show its name and Edit']);
    if (save.length !== 1 || cancel.length !== 1) return o.concat([[c.save + ', ' + c.cancel, save.length + ' Save and ' + cancel.length + ' Cancel in the row; expected one of each']]);
    const [r, a, b] = [i, save[0], cancel[0]].map(n => n.getBoundingClientRect()), after = (x, y) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!cell.contains(save[0]) || !cell.contains(cancel[0])) o.push([c.save, 'Save and Cancel do not stand in the cell of the field']);
    if (!after(i, save[0]) || !after(save[0], cancel[0])) o.push([c.save, 'the keyboard does not go from the field to Save and then to Cancel']);
    for (const [s, x] of [[c.field, r], [c.save, a], [c.cancel, b]]) if (x.height < TARGET - 0.5 || x.width < TARGET - 0.5) o.push([s, n1(x.width) + ' × ' + n1(x.height) + ' px; at least ' + TARGET]);
    if (Math.abs(a.top - b.top) > 1 || b.left < a.right - 0.5) o.push([c.cancel, 'does not stand beside Save']);
    const beside = a.left >= r.right - 0.5 && Math.abs((a.top + a.bottom) - (r.top + r.bottom)) / 2 <= SLACK, under = a.top >= r.bottom - 0.5 && Math.abs(a.left - r.left) <= SLACK;
    if (!beside && !under) o.push([c.save, 'stands neither beside the field nor under its start']);
    const fill = (n) => getComputedStyle(n).backgroundColor;
    if (fill(save[0]) !== C.navy || fill(cancel[0]) === C.navy) o.push([c.save, 'Save is ' + fill(save[0]) + ', Cancel ' + fill(cancel[0]) + '; Save alone is the filled one']);
    // the field is left, for the page itself: what is typed is neither saved nor dropped
    const typed = i.value, on = document.activeElement === i;
    i.focus({ preventScroll: true }); i.blur();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const still = all(t, c.field)[0];
    if (!still || still.disabled || still.value !== typed) o.push([c.field, 'leaving the field ' + (still && still.disabled ? 'saves' : 'closes it') + '; only Save or Enter, Cancel or Escape may']);
    else if (on) still.focus({ preventScroll: true });
    return o;
  }, [c, DEFAULTS.target, SLACK, COLORS]);
  return out.map(([s, d]) => f(s, d));
}

// Access Notices (section 2, List row): an unread row is on card with a 3 px navy rule at its left and says "Unread"; a read one has
// none of the three; in either the whole row is one target, and nothing else in it can be pressed. Both kinds must be there.
// exp.access.notices: { list, unread: what marks an unread row, tag, word: { en, ru } }
async function accessUnreadRow(page, exp) {
  const c = (exp && exp.access && exp.access.notices) || {}, f = mk('accessUnreadRow');
  if (!c.list || !c.unread || !c.tag || !c.word) return [f('exp.access.notices', 'missing configuration: give { list, unread, tag, word }')];
  await ensure(page);
  const out = await page.evaluate(([c, TARGET, C]) => {
    const V = window.__v4, list = document.querySelector(c.list), o = [], word = c.word[document.documentElement.lang] || c.word.en;
    if (!list || !V.drawn(list)) return [[c.list, 'the notices are not drawn']];
    const rows = Array.from(list.children).filter(V.drawn), n = rows.filter(r => r.matches(c.unread)).length;
    if (!n || n === rows.length) return [[c.list, n + ' of ' + rows.length + ' rows unread; both kinds are needed to tell them apart']];
    const none = (bg) => bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent';
    for (const r of rows) {
      const unread = r.matches(c.unread), box = r.getBoundingClientRect(), hit = V.focusables(r), t = hit[0], what = unread ? 'an unread row ' : 'a read row ';
      if (hit.length !== 1) { o.push([V.desc(r), hit.length + ' things to press in the row; expected the row itself alone']); continue; }
      const b = t.getBoundingClientRect();
      if (b.left - box.left > 1 || box.right - b.right > 1 || b.top - box.top > 1 || box.bottom - b.bottom > 2 || b.height < TARGET - 0.5) o.push([V.desc(t), 'the target is ' + Math.round(b.width) + ' × ' + Math.round(b.height) + ' px in a row of ' + Math.round(box.width) + ' × ' + Math.round(box.height)]);
      let bg = 'rgba(0, 0, 0, 0)', rule = false;
      for (const x of [t, r]) { const cs = getComputedStyle(x); if (none(bg)) bg = cs.backgroundColor; if (cs.borderLeftWidth === '3px' && cs.borderLeftStyle === 'solid' && cs.borderLeftColor === C.navy) rule = true; }
      const tag = Array.from(r.querySelectorAll(c.tag)).filter(V.drawn).map(x => x.textContent.trim()).filter(x => x === word).length;
      if (unread ? bg !== C.card : !(none(bg) || bg === C.white)) o.push([V.desc(r), what + 'on ' + bg + '; expected ' + (unread ? 'card' : 'white')]);
      if (rule !== unread) o.push([V.desc(r), what + (rule ? 'with' : 'without') + ' the 3 px navy rule at its left']);
      if (tag !== (unread ? 1 : 0)) o.push([V.desc(r), what + 'says "' + word + '" ' + tag + ' times']);
    }
    return o.slice(0, 8);
  }, [c, DEFAULTS.target, COLORS]);
  return out.map(([s, d]) => f(s, d));
}

// Access Logins, the cells of a tool a person has no right to: the shared matrix check with the page's own selectors and words.
// exp.access.matrix: { table, denied, key, deniedName: { en, ru } }
async function accessDenied(page, exp) {
  const m = exp && exp.access && exp.access.matrix, f = mk('accessDenied');
  if (!m || !m.table || !m.denied || !m.key || !m.deniedName) return [f('exp.access.matrix', 'missing configuration: give { table, denied, key, deniedName }')];
  const lang = await page.evaluate(() => document.documentElement.lang);
  return (await matrix(page, { matrix: Object.assign({}, m, { deniedName: m.deniedName[lang] || m.deniedName.en }) })).map(x => f(x.selector, x.detail));
}

// The CRM's client page (section 4, "CRM client page"): the Overview in one column to 720 px, two framed columns from 721,
// three from 1024; every column holds a frame and is drawn beside the one before it. The bar of contact actions at the foot
// of the window to 720 px and not beyond (the shared bottomBar check, with the focus walked through the page).
// exp.crm: { grid, col, foot, body }
const CRM_COLUMNS = [[0, 1], [721, 2], [1024, 3]], CRM_BAR = { upTo: 720, rows: 1, maxH: 80, safeArea: true };
async function crmColumns(page, exp) {
  const c = (exp && exp.crm) || {}, f = mk('columns');
  await ensure(page);
  const { w } = await widths(page), want = byWidth(CRM_COLUMNS, w);
  const g = await page.evaluate(([gs, cs]) => {
    const V = window.__v4, grid = document.querySelector(gs);
    if (!grid || !V.drawn(grid)) return null;
    const cols = Array.from(grid.querySelectorAll(cs)).filter(V.drawn), top = grid.getBoundingClientRect().top;
    return { beside: new Set(cols.filter(n => Math.abs(n.getBoundingClientRect().top - top) < 4).map(n => Math.round(n.getBoundingClientRect().left))).size,
      empty: cols.filter(n => !Array.from(n.querySelectorAll('.frame')).some(V.drawn)).length, tracks: getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length };
  }, [c.grid, c.col]);
  if (!g) return [f(c.grid, 'the Overview is not drawn')];
  const o = [];
  if (g.beside !== want) o.push(f(c.grid, g.beside + ' columns at ' + w + ' px; expected ' + want));
  if (g.tracks !== want) o.push(f(c.grid, 'the grid has ' + g.tracks + ' column tracks at ' + w + ' px; expected ' + want));
  if (g.empty) o.push(f(c.col, g.empty + ' columns without a frame'));
  return o;
}
async function crmBottomBar(page, exp) {
  const c = (exp && exp.crm) || {}, f = mk('bottomBar');
  return (await bottomBar(page, Object.assign({}, exp, { main: c.body, bottomBar: Object.assign({ sel: c.foot }, CRM_BAR) }))).map(x => f(x.selector, x.detail));
}

// Access People and Rights (section 4, List + one item, 720): below 720 px a picker replaces the list; from 720 the
// list and one person side by side. exp.access: { picker, list, detail }
const PEOPLE_LIST_FROM = 720;
async function accessPeoplePicker(page, exp) {
  const a = Object.assign({ picker: '.pick', list: '.who', detail: '.one' }, (exp && exp.access) || {}), f = mk('accessPeoplePicker');
  await ensure(page);
  const { w } = await widths(page);
  const g = await page.evaluate(([p, l, d]) => {
    const V = window.__v4, q = (s) => document.querySelector(s);
    const L = q(l), D = q(d);
    const side = L && D && V.drawn(L) && V.drawn(D) && D.getBoundingClientRect().left >= L.getBoundingClientRect().right - 2;
    return { picker: V.drawn(q(p)), list: V.drawn(L), detail: V.drawn(D), side: !!side };
  }, [a.picker, a.list, a.detail]);
  const o = [];
  if (!g.detail) o.push(f(a.detail, 'the person is not drawn'));
  if (w < PEOPLE_LIST_FROM) {
    if (!g.picker) o.push(f(a.picker, 'no picker at ' + w + ' px (below ' + PEOPLE_LIST_FROM + ')'));
    if (g.list) o.push(f(a.list, 'the list is drawn at ' + w + ' px; the picker replaces it below ' + PEOPLE_LIST_FROM));
  } else {
    if (g.picker) o.push(f(a.picker, 'the picker is drawn at ' + w + ' px; the list is shown from ' + PEOPLE_LIST_FROM));
    if (!g.list) o.push(f(a.list, 'no list at ' + w + ' px (from ' + PEOPLE_LIST_FROM + ')'));
    else if (!g.side) o.push(f(a.detail, 'the person is not beside the list at ' + w + ' px'));
  }
  return o;
}

// Cash Registry, the sale (section 4): from 900 px two frames side by side, the lines about 60% and the client, the summary
// and the total 40%, with the total, Suspend and Payment inside the right one; to 899 one column over the bottom bar, two
// rows of at most 120 px and the device's safe area (the shared bottomBar check, with the focus walked through the sale).
// exp.cashRegistry: { body, lines, side, foot, main (the main action of the state), inSight, panel, refused }
const SALE_TWO_FROM = 900, SALE_LEFT = [0.57, 0.63];
const till = (exp) => Object.assign({ body: '#sale-body', lines: '#sale-lines', side: '#sale-side', foot: '#sale-foot', screen: '#screen-review', layout: '.rv-layout', panel: '#post-outcome' }, (exp && exp.cashRegistry) || {});
async function tillSaleColumns(page, exp) {
  const c = till(exp), f = mk('saleColumns');
  await ensure(page);
  const { w } = await widths(page), two = w >= SALE_TWO_FROM;
  const out = await page.evaluate(([c, two, [lo, hi], w]) => {
    const V = window.__v4, q = (s) => document.querySelector(s), l = q(c.lines), s = q(c.side), foot = q(c.foot), o = [];
    for (const [n, k] of [[l, c.lines], [s, c.side]]) if (!V.drawn(n)) return [[k, 'not drawn']]; else if (!n.matches('.frame')) o.push([k, 'is not a frame']);
    if (!V.drawn(foot)) return o.concat([[c.foot, 'the total, Suspend and Payment are not drawn']]);
    const a = l.getBoundingClientRect(), b = s.getBoundingClientRect(), share = a.width / (a.width + b.width);
    if (two) {
      if (!(b.left >= a.right && a.top < b.bottom && b.top < a.bottom)) o.push([c.side, 'not beside the lines at ' + w + ' px (two frames from 900)']);
      else if (share < lo || share > hi) o.push([c.lines, 'takes ' + Math.round(share * 100) + '% of the two frames at ' + w + ' px; expected about 60%']);
      if (!s.contains(foot)) o.push([c.foot, 'the total and Payment are not in the right frame at ' + w + ' px']);
    } else {
      if (b.top < a.bottom) o.push([c.side, 'not under the lines at ' + w + ' px (one column to 899)']);
      if (s.contains(foot)) o.push([c.foot, 'the total and Payment are in the frame at ' + w + ' px; they are the bottom bar to 899']);
    }
    return o;
  }, [c, two, SALE_LEFT, w]);
  const o = out.map(([s, d]) => f(s, d));
  if (two || out.length) return o;
  return o.concat((await bottomBar(page, Object.assign({}, exp, { main: c.body, undoShown: false, bottomBar: { sel: c.foot, rows: 2, maxH: 120, safeArea: true, upTo: SALE_TWO_FROM - 1 } })))
    .map(x => Object.assign(x, { check: 'saleColumns' })));
}
// The till's one main action (section 3): a primary button of 52 px, the only primary button of the page, and the one the
// state is about; inSight: it is in the window before anybody scrolls (the sale, and Back to the sale after a refusal).
const MAIN_ACTION = 52;
async function tillMainAction(page, exp) {
  const c = till(exp), f = mk('mainAction');
  if (!c.main) return [f('exp.cashRegistry.main', 'the state does not say which button is its main action')];
  await ensure(page);
  const out = await page.evaluate(([c, H]) => {
    const V = window.__v4, y = scrollY, o = [], all = Array.from(document.querySelectorAll('main .btn.primary')).filter(V.drawn), m = all.find(n => n.matches(c.main));
    if (!m) return [[c.main, 'the main action is not drawn as a primary button']];
    all.filter(n => n !== m).forEach(n => o.push([V.desc(n), 'a second primary button beside the main action']));
    const h = Math.round(m.getBoundingClientRect().height * 100) / 100;
    if (Math.abs(h - H) > 0.5) o.push([V.desc(m), 'the main action is ' + h + ' px high; expected ' + H]);
    if (c.inSight) {
      window.scrollTo(0, 0);
      const r = m.getBoundingClientRect();
      if (r.bottom > innerHeight + 0.5 || r.top < V.pinnedTop('.kit-tabs', '.kit-head') - 0.5) o.push([V.desc(m), 'out of sight at the top of the page (' + Math.round(r.top) + '..' + Math.round(r.bottom) + ' of ' + innerHeight + ')']);
      window.scrollTo(0, y);
    }
    return o;
  }, [c, MAIN_ACTION]);
  return out.map(([s, d]) => f(s, d));
}
// What stands across the top of the review after a post that did not go through (section 7, "The refused post"), in the
// words of the guideline, and what can be done then. exp.cashRegistry.refused:
//   price   the piece's price changed: only Back to the sale; the line shows the price in the sale and in Inventory
//   stock   a piece no longer in stock: only Back to the sale
//   other   any other refusal: Post, Back to the sale and Change the payment stay
//   unknown not a refusal: its own words, never "not posted", and no way to post, change or suspend the sale
const REFUSED_TITLE = { en: 'Not posted. No payment was recorded.', ru: 'Не проведено. Оплата не записана.' };
const UNKNOWN_TITLE = { en: 'Sale status unknown.', ru: 'Статус продажи неизвестен.' };
async function tillRefusedPanel(page, exp) {
  const c = till(exp), f = mk('refusedPanel');
  if (!['price', 'stock', 'other', 'unknown'].includes(c.refused)) return [f('exp.cashRegistry.refused', 'the state does not say what the panel is about')];
  await ensure(page);
  const out = await page.evaluate(([c, titles]) => {
    const V = window.__v4, o = [], words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : ''), ru = document.documentElement.lang === 'ru';
    const s = document.querySelector(c.screen), p = s && s.querySelector(c.panel), l = s && s.querySelector(c.layout);
    if (!V.drawn(p) || !V.drawn(l)) return [[c.panel, 'the panel or the sale under it is not drawn']];
    const a = p.getBoundingClientRect(), b = l.getBoundingClientRect(), text = words(p.querySelector('.err-t'));
    if (p.getAttribute('role') !== 'alert') o.push([c.panel, 'is not an alert']);
    if (words(p.querySelector('.err-h')) !== titles[ru ? 'ru' : 'en']) o.push([c.panel, 'says "' + words(p.querySelector('.err-h')) + '"; expected "' + titles[ru ? 'ru' : 'en'] + '"']);
    if (!text || (ru && !/[а-яё]/i.test(text))) o.push([c.panel, 'gives no reason in the language of the page: "' + text + '"']);
    if (Math.abs(a.left - b.left) > 1 || Math.abs(a.right - b.right) > 1 || a.bottom > b.top) o.push([c.panel, 'does not stand across the top of the sale']);
    const btns = Array.from(s.querySelectorAll('button')).filter(V.drawn).map(n => n.id), has = (id) => btns.includes(id);
    if (c.refused === 'unknown') {
      const bad = ['post', 'back', 'back-pay', 'back-foot'].filter(has);
      if (bad.length) o.push([c.panel, 'a sale with unknown status offers ' + bad.join(', ')]);
      if (/Not posted|Не проведено/.test(words(p))) o.push([c.panel, 'says that the sale was not posted; nobody knows that yet']);
      return o;
    }
    if (!words(p.querySelector('.oc-still'))) o.push([c.panel, 'does not say what stays on the sale']);
    const got = btns.join(' ');
    if (c.refused === 'other' ? got !== 'post back back-pay' : got !== 'back' && got !== 'back-foot') o.push([c.panel, 'offers "' + got + '"; expected ' + (c.refused === 'other' ? 'Post, Back to the sale, Change the payment' : 'Back to the sale alone')]);
    if (c.refused === 'price') { const n = Array.from(s.querySelectorAll('.rv-pair .money')).filter(V.drawn).map(words); if (n.length !== 2 || n[0] === n[1]) o.push(['.rv-pair', 'the line does not show the price in the sale and in Inventory (' + n.join(' / ') + ')']); }
    return o;
  }, [c, c.refused === 'unknown' ? UNKNOWN_TITLE : REFUSED_TITLE]);
  return out.map(([s, d]) => f(s, d));
}

// Performance (section 8): every value a chart shows stands in a table of the page at this width, and the chart leaves nothing out but
// what it names. The values are read as a person gets them: the chart is walked with the arrow keys, mark by mark, and what it says of
// each is looked up in that mark's row, under the heading of the same words (the bars of the period itself: the first figure). So a chart
// may not show a figure the table lacks at this width, nor another one; a row without a mark must be told by the sentence under the chart
// ("Showing 6 of 17 brands..."); and every bar, dot and lying bar is as long as the table's figure, from the zero line, on one scale.
// CHART_TABLES: the page's tables that hold a chart's figures; every other chart has its own under it (#<chart>-values). A closed part is
// opened for the look and closed again. exp.performance: { plot, tables }
const CHART_TABLES = { 'trend-chart': ['#months', '#trend'], 'yr-chart-net': ['#yr-months'], 'br-chart': ['#br-table'] };
async function chartTableParity(page, exp) {
  const c = Object.assign({ plot: 'main .chart-plot', tables: CHART_TABLES }, (exp && exp.performance) || {}), f = mk('chartTableParity');
  await ensure(page);
  const out = await page.evaluate(([plotSel, named]) => {
    const V = window.__v4, o = [], words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : ''), figure = (s) => s.replace(/[^\d.,%\u2014\u2212-]/g, '');
    const value = (s) => { const x = Number(s.replace('\u2212', '-').replace(',', '.')); return s && Number.isFinite(x) ? x : null; };
    const plots = Array.from(document.querySelectorAll(plotSel)).filter(V.drawn);
    if (!plots.length) return [[plotSel, 'no chart is drawn']];
    for (const p of plots) {
      const bad = (d) => { if (mine.length < 4) mine.push([V.desc(p), d]); }, mine = [], shut = [], tables = [], press = (key) => p.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      for (const sel of named[p.id] || ['#' + p.id + '-values table']) {
        const t = document.querySelector(sel);
        for (let d = t && t.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) { d.open = true; shut.push(d); }
        if (!V.drawn(t)) { bad('its figures are in no table: ' + sel + ' is not on the page'); continue; }
        const rows = new Map(Array.from(t.tBodies).flatMap(b => Array.from(b.rows)).map(r => [Object.values(r.dataset)[0], r]));
        tables.push({ sel, rows, heads: Array.from(t.tHead.rows[t.tHead.rows.length - 1].cells).map(words) });
      }
      // every mark, by the keys, from the first to the last; then back to where it was
      const was = Number(p.getAttribute('aria-valuenow')), marks = [];
      press('Home');
      for (let i = 0; i < Number(p.getAttribute('aria-valuemax')); i++) {
        const tip = p.querySelector('.chart-tip'), at = p.querySelector('.picked');
        marks.push({ key: at && at.dataset.key, node: at, name: words(tip.querySelector('strong')), lines: Array.from(tip.children).slice(1).map(n => { const k = n.querySelector('.key');
          return { kind: !k ? null : /second/.test(k.className) ? 'second' : /plan/.test(k.className) ? 'plan' : 'main', words: words(n.querySelector('.tip-w')), says: figure(words(n.querySelector('.num'))) }; }) });
        press('ArrowRight');
      }
      press('Home'); for (let i = 1; i < was; i++) press('ArrowRight');
      press('Escape');
      if (!marks.length || new Set(marks.map(m => m.key)).size !== marks.length) bad('its marks are not told apart by the keys');
      const cell = (t, m, l) => { const r = t.rows.get(m.key), k = t.heads.indexOf(l.words); return r && (r.cells[k > 0 ? k : l.kind === 'main' ? 1 : -1] || null); };
      for (const m of marks) for (const l of m.lines) {
        const found = tables.map(t => [t, cell(t, m, l)]), where = m.name + ', ' + l.words + ' ' + l.says;
        // a series stands in each of its tables; a further line of a mark (its tickets, its share) in one of them
        for (const [t, n] of l.kind ? found : [found.find(x => x[1]) || [tables[0], null]]) {
          if (!t) continue;
          if (!n) { bad(where + ': not in ' + t.sel); continue; }
          const has = figure(words(n)), drawn = V.drawn(n);
          if (has !== l.says) bad(where + ': ' + t.sel + ' says ' + has);
          else if (!drawn && has !== '\u2014') bad(where + ': in ' + t.sel + ' at this width it is not drawn');
        }
        l.value = l.kind ? value(l.says) : null;
      }
      // what is in the table and not in the chart
      const keys = new Set(marks.map(m => m.key)), note = p.nextElementSibling, said = V.drawn(note) && note.matches('.note') ? words(note) : '';
      for (const t of tables.slice(0, 1)) {
        const left = Array.from(t.rows.keys()).filter(k => !keys.has(k)), n = (said.match(/\d+/g) || []).map(Number);
        if (left.length && !(n[0] === marks.length && n[1] === t.rows.size)) bad('shows ' + marks.length + ' of the ' + t.rows.size + ' rows of ' + t.sel + ' and says ' + (said ? '"' + said + '"' : 'nothing of it') + ' (left out: ' + left.slice(0, 3).join(', ') + ')');
        if (!left.length && said) bad('leaves nothing out and says "' + said + '"');
      }
      // the drawing: each mark's length from the zero line, against the figure
      const line = p.querySelector('.axis.zero line'), zero = line && Number(line.getAttribute('y1')), sizes = [];
      for (const m of marks) for (const l of m.lines) {
        if (!l.kind || !m.node) continue;
        const n = m.node.querySelector('rect.' + l.kind + ', circle.' + l.kind + ', .ly-bar.' + l.kind);
        if (l.value === null || !n) { if ((l.value === null) !== !n) bad(m.name + ', ' + l.words + ': ' + (n ? 'drawn, and there is no figure' : l.says + ' is not drawn')); continue; }
        const a = (k) => Number(n.getAttribute(k)); let up;
        if (n.matches('circle')) up = zero - a('cy');
        else if (n.matches('rect')) up = l.value < 0 ? zero - a('y') - a('height') : l.value === 0 ? (a('height') > 2.5 ? a('height') : 0) : zero - a('y');
        else { const box = n.parentElement.getBoundingClientRect(), r = n.getBoundingClientRect(), z = box.left + box.width * parseFloat(n.parentElement.style.getPropertyValue('--zero')) / 100; up = l.value < 0 ? r.left - z : l.value === 0 ? (r.width > 2.5 ? r.width : 0) : r.right - z; }
        sizes.push({ m, l, up });
      }
      const top = sizes.reduce((x, y) => (Math.abs(y.l.value) > Math.abs(x ? x.l.value : 0) ? y : x), null);
      if (top && !(top.up * top.l.value > 0)) bad(top.m.name + ', ' + top.l.words + ' ' + top.l.says + ': drawn on the wrong side of zero');
      else if (top) for (const s of sizes) { const want = s.l.value * top.up / top.l.value; if (Math.abs(s.up - want) > 2.5) bad(s.m.name + ', ' + s.l.words + ' ' + s.l.says + ': drawn ' + Math.round(s.up) + ' px from zero; the figure asks for ' + Math.round(want)); }
      shut.forEach(d => { d.open = false; });
      o.push(...mine);
    }
    return o;
  }, [c.plot, c.tables]);
  return out.map(([s, d]) => f(s, d));
}

// Performance (section 2, "Folding table"): the target split of Inputs folds at 800 px inside its frame, a manager's lines at 900: the
// shared foldPoints check, at the limit minus one, the limit and the limit plus one, and as the page stands. The state names which of
// them it shows: exp.performance.folds: ['inputs'] or ['managers']; a state that names none, or one that is not here, is a finding.
const PERF_FOLDS = { inputs: { table: '.tbl.in-split', frame: '.frame:has(.tbl.in-split)', limit: 800 }, managers: { table: '.tbl.mgr-lines', frame: '.frame:has(.tbl.mgr-lines)', limit: 900 } };
async function performanceFolds(page, exp) {
  const ids = (exp && exp.performance && exp.performance.folds) || [], f = mk('performanceFolds');
  const o = ids.length ? ids.filter(x => !PERF_FOLDS[x]).map(x => f('exp.performance.folds', 'no fold "' + x + '" here (' + Object.keys(PERF_FOLDS).join(', ') + ')')) : [f('exp.performance.folds', 'the state does not say which table folds')];
  return o.concat((await foldPoints(page, { folds: ids.filter(x => PERF_FOLDS[x]).map(x => PERF_FOLDS[x]) })).map(x => Object.assign(x, { check: 'performanceFolds' })));
}

// Performance Managers (section 2, "Sums box", and section 8): under the lines of every card stands the box of its sums, on card with a
// 3 px navy rule over it; one of its lines, the estimate, is in Bold with its figure, and no other is. While the month runs the line is
// called an estimate; once it is over it is the total. exp.performance: { card, sums, over (the month is over) }
const ESTIMATE = { running: { en: 'Estimate so far', ru: 'Оценка на сегодня' }, over: { en: 'Total', ru: 'Итого' } };
async function managersEstimate(page, exp) {
  const c = Object.assign({ card: '.mgr-card', lines: '.mgr-lines', sums: '.sums', over: false }, (exp && exp.performance) || {}), f = mk('managersEstimate');
  await ensure(page);
  const out = await page.evaluate(([c, names, C]) => {
    const V = window.__v4, o = [], words = (n) => n.textContent.replace(/\s+/g, ' ').trim(), want = names[document.documentElement.lang === 'ru' ? 'ru' : 'en'];
    const cards = Array.from(document.querySelectorAll(c.card)).filter(n => V.drawn(n) && Array.from(n.querySelectorAll(c.lines)).some(V.drawn));
    if (!cards.length) return [[c.card, 'no card with lines is drawn']];
    for (const card of cards) {
      const box = card.querySelector(c.sums), at = V.desc(card);
      if (!V.drawn(box)) { o.push([at, 'no box of sums under its lines']); continue; }
      const cs = getComputedStyle(box), rule = cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor;
      if (cs.backgroundColor !== C.card || rule !== '3px solid ' + C.navy) o.push([V.desc(box), 'on ' + cs.backgroundColor + ' under ' + rule + '; expected card under 3px solid navy']);
      if (box.getBoundingClientRect().top < card.querySelector(c.lines).getBoundingClientRect().bottom - 1) o.push([V.desc(box), 'not under the lines']);
      const bold = [];
      for (const line of Array.from(box.children).filter(V.drawn)) {
        const [dt, dd] = ['dt', 'dd'].map(k => line.querySelector(k));
        if (!dt || !dd || !words(dd)) { o.push([V.desc(line), 'a line without its name or its figure']); continue; }
        const w = [dt, dd].map(n => Number(getComputedStyle(n).fontWeight));
        if (w.every(x => x >= 700)) bold.push([line, words(dt)]); else if (w.some(x => x >= 600)) o.push([V.desc(line), 'half in Bold (' + w.join(' and ') + ')']);
      }
      if (bold.length !== 1) o.push([V.desc(box), bold.length + ' lines in Bold' + (bold.length ? ' (' + bold.map(x => x[1]).join(', ') + ')' : '') + '; expected the estimate alone']);
      else if (bold[0][1] !== want) o.push([V.desc(bold[0][0]), 'the line in Bold is "' + bold[0][1] + '"; expected "' + want + '"']);
    }
    return o;
  }, [c, c.over ? ESTIMATE.over : ESTIMATE.running, COLORS]);
  return out.map(([s, d]) => f(s, d));
}

// Home's tiles (section 2, Home): one tile for every tool of the registry in its order, then the tools still to come under a
// heading of their own; two columns to 599 px, three to 1099, four from 1100. In each tile the picture whole at the ratio of
// the width, the name on at most two lines, the description whole; the sky line on all four sides. A tile that opens is a
// link; one that does not is no link, is marked disabled and has the reason written by its name.
// exp.home: { tools: [{ id, name: { en, ru }, href, open }], planned: how many are still to come, words: { no, soon } }, each in both languages
const HOME_COLUMNS = [[0, 2], [600, 3], [1100, 4]], HOME_RATIO = [[0, '5:2'], [900, '4:1'], [1100, '5:2']], HOME_NAME_LINES = 2, HOME_NAME = [[0, 18], [600, 22]];
async function homeTiles(page, exp) {
  const c = Object.assign({ list: '#tools', tile: '#tools .tool', tools: [], planned: 0, words: {} }, (exp && exp.home) || {}), f = mk('homeTiles');
  await ensure(page);
  const { w } = await widths(page), cols = byWidth(HOME_COLUMNS, w), want = byWidth(HOME_RATIO, w), size = byWidth(HOME_NAME, w), [a, b] = want.split(':').map(Number);
  if (!c.tools.length) return [f(c.list, 'missing configuration: the tools this person should see')];
  const out = await page.evaluate(([c, cols, want, ratio, size, lines, C]) => {
    const V = window.__v4, o = [], list = document.querySelector(c.list), words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    if (!list || !V.drawn(list)) return [[c.list, 'the tiles are not drawn']];
    const all = Array.from(document.querySelectorAll(c.tile)).filter(V.drawn), n = c.tools.length + c.planned, lang = document.documentElement.lang === 'ru' ? 'ru' : 'en', no = c.words.no[lang], soon = c.words.soon[lang];
    if (all.length !== n) o.push([c.tile, all.length + ' tiles drawn; expected ' + n + ' (' + c.tools.length + ' tools and ' + c.planned + ' still to come)']);
    const names = all.map(t => words(t.querySelector('.tool-name'))), wanted = c.tools.map(t => t.name[lang]);
    if (names.slice(0, wanted.length).join('|') !== wanted.join('|')) o.push([c.tile, 'the tiles are ' + names.join(', ') + '; expected first ' + wanted.join(', ')]);
    if (!all.length) return o;
    const rows = []; for (const t of all) { const r = t.getBoundingClientRect(), row = rows.find(x => Math.abs(x.top - r.top) < 4); if (row) row.lefts.push(Math.round(r.left)); else rows.push({ top: r.top, lefts: [Math.round(r.left)] }); }
    const most = Math.max(...rows.map(r => new Set(r.lefts).size));
    if (rows[0].lefts.length !== cols || most !== cols) o.push([c.list, rows[0].lefts.length + ' tiles in the first row, ' + most + ' at most, at ' + innerWidth + ' px; expected ' + cols]);
    all.forEach((t, i) => {
      const at = V.desc(t), it = c.tools[i], pic = t.querySelector('img'), name = t.querySelector('.tool-name'), desc = t.querySelector('.tool-desc'), why = t.querySelector('.status'), cs = getComputedStyle(t);
      if (!pic || !V.drawn(pic) || !pic.naturalWidth) o.push([at, 'no picture']);
      else {
        const r = pic.getBoundingClientRect(), p = getComputedStyle(pic), got = r.width / r.height, own = pic.naturalWidth / pic.naturalHeight;
        if (Math.abs(got - ratio) > 0.05) o.push([at, 'the picture is ' + got.toFixed(2) + ':1 at ' + innerWidth + ' px; expected ' + want]);
        if (Math.abs(own - got) > 0.05 && p.objectFit !== 'contain' && p.objectFit !== 'scale-down') o.push([at, 'the picture is cut or stretched (object-fit ' + p.objectFit + ')']);
      }
      if (!name || !V.drawn(name) || !words(name)) o.push([at, 'no name']);
      else {
        const ns = getComputedStyle(name), range = document.createRange(); range.selectNodeContents(name);
        const tops = new Set(Array.from(range.getClientRects()).filter(r => r.width > 0).map(r => Math.round(r.top)));
        if (tops.size > lines) o.push([at, 'the name takes ' + tops.size + ' lines; expected at most ' + lines]);
        if (ns.fontSize !== size + 'px') o.push([at, 'the name is ' + ns.fontSize + ' at ' + innerWidth + ' px; expected ' + size]);
        if (name.scrollWidth > name.clientWidth + 1 || ns.textOverflow === 'ellipsis') o.push([at, 'the name is cut']);
      }
      if (!desc || !V.drawn(desc) || !words(desc)) o.push([at, 'no description']);
      else { const ds = getComputedStyle(desc); if (desc.scrollHeight > desc.clientHeight + 1 || desc.scrollWidth > desc.clientWidth + 1 || ds.webkitLineClamp !== 'none' || ds.textOverflow === 'ellipsis') o.push([at, 'the description is cut']); }
      const sides = ['Top', 'Right', 'Bottom', 'Left'].map(k => [cs['border' + k + 'Width'], cs['border' + k + 'Style'], cs['border' + k + 'Color']].join(' '));
      if (sides.some(x => x !== '1px solid ' + C.sky)) o.push([at, 'framed by ' + Array.from(new Set(sides)).join(' and ') + '; expected the sky line on all four sides']);
      const open = !!(it && it.open), href = t.getAttribute('href'), off = t.getAttribute('aria-disabled') === 'true', box = why && why.getBoundingClientRect(), seen = !!box && box.width > 2 && box.height > 2;
      if (open) { if (t.tagName !== 'A' || href !== it.href || off) o.push([at, 'should open ' + it.href + ': ' + t.tagName.toLowerCase() + ', ' + href + (off ? ', marked disabled' : '')]); if (seen) o.push([at, 'opens, and "' + words(why) + '" is written by its name']); }
      else {
        const say = it ? no : soon, nr = name && name.getBoundingClientRect();
        if (t.tagName === 'A' || href !== null || !off) o.push([at, 'does not open, and is ' + t.tagName.toLowerCase() + ', ' + (href === null ? 'no address' : href) + ', ' + (off ? 'marked disabled' : 'not marked disabled')]);
        if (!seen || words(why) !== say) o.push([at, 'does not open, and by its name stands "' + (seen ? words(why) : '') + '"; expected "' + say + '"']);
        else if (nr && (box.bottom < nr.top || box.top > nr.bottom + 8)) o.push([at, '"' + say + '" does not stand by the name']);
        if (cs.backgroundColor === C.white) o.push([at, 'does not open, and is as white as one that does']);
      }
    });
    if (c.planned) {
      const late = all.slice(c.tools.length), h = Array.from(list.querySelectorAll('h2')).filter(V.drawn), top = Math.min(...late.map(t => t.getBoundingClientRect().top));
      if (h.length !== 1 || words(h[0]) !== soon) o.push([c.list, h.length + ' headings in the tiles' + (h.length ? ' ("' + h.map(words).join('", "') + '")' : '') + '; expected "' + soon + '" alone']);
      else if (h[0].getBoundingClientRect().bottom > top + 1 || late.some(t => !h[0].parentElement.contains(t)) || all.slice(0, c.tools.length).some(t => h[0].parentElement.contains(t))) o.push([V.desc(h[0]), 'does not stand over the tools still to come alone']);
    }
    return o;
  }, [c, cols, want, a / b, size, HOME_NAME_LINES, COLORS]);
  return out.map(([s, d]) => f(s, d));
}

// Home's badge (section 2, Home): how many notices wait in Access, on the Access tile alone and only for a person who may
// open Access, whatever the service answers; nothing when none wait; "99+" over 99. It lies on the tile, white on navy, and
// a screen reader hears the number in words. exp.home: { unread, mayAccess }
async function homeAccessBadge(page, exp) {
  const c = Object.assign({ list: '#tools', tile: '#tools .tool[data-tool="access"]', badge: '#tools .badge' }, (exp && exp.home) || {}), f = mk('homeAccessBadge');
  await ensure(page);
  if (typeof c.unread !== 'number' || typeof c.mayAccess !== 'boolean') return [f(c.badge, 'missing configuration: how many notices wait, and whether this person may open Access')];
  const out = await page.evaluate(([c, C]) => {
    const V = window.__v4, o = [], tile = document.querySelector(c.tile), drawn = Array.from(document.querySelectorAll(c.badge)).filter(V.drawn), words = (n) => n.textContent.replace(/\s+/g, ' ').trim();
    if (!tile || !V.drawn(tile)) return [[c.tile, 'the Access tile is not drawn']];
    const want = c.mayAccess && c.unread > 0 ? (c.unread > 99 ? '99+' : String(c.unread)) : null;
    if (want === null) return drawn.map(n => [V.desc(n), 'a badge "' + words(n) + '" is drawn' + (c.mayAccess ? ' and no notice waits' : ' for a person who may not open Access')]);
    if (drawn.length !== 1) return [[c.badge, drawn.length + ' badges drawn; expected one, on Access']];
    const n = drawn[0], r = n.getBoundingClientRect(), t = tile.getBoundingClientRect(), cs = getComputedStyle(n), say = n.getAttribute('aria-label') || '';
    if (!tile.contains(n) || r.left < t.left || r.right > t.right || r.top < t.top || r.bottom > t.bottom) o.push([V.desc(n), 'does not lie on the Access tile']);
    if (words(n) !== want) o.push([V.desc(n), 'says "' + words(n) + '"; expected "' + want + '"']);
    if (cs.backgroundColor !== C.navy || cs.color !== C.white) o.push([V.desc(n), cs.color + ' on ' + cs.backgroundColor + '; expected white on navy']);
    if (!say.includes(want.replace('+', '')) || !/[A-Za-zА-Яа-я]{4}/.test(say)) o.push([V.desc(n), 'a screen reader hears "' + say + '"; expected the number of notices in words']);
    return o;
  }, [c, COLORS]);
  return out.map(([s, d]) => f(s, d));
}

// Tasks, the open task (section 4, "Tasks detail"; section 2, Detail panel). To 900 px a view of its own: it covers the whole window, the
// bar and the list behind it. From 901 px a column beside its list, 480 px wide, 560 from 1101: the list whole at its left, the first
// frames of both level at the top of the page, and the same margin at both sides of the page.
// exp.tasks: { panel, list, facts, fact }
const TASK_WIDTH = [[0, 'full'], [901, 480], [1101, 560]], TASK_FACTS = [[0, 2], [1101, 4]];
const tasksOf = (exp) => Object.assign({ panel: '#task-panel', list: '#list', facts: '#t-facts', fact: '.fact' }, (exp && exp.tasks) || {});
async function tasksPanelWidths(page, exp) {
  const c = tasksOf(exp), f = mk('panelWidths');
  await ensure(page);
  const { w } = await widths(page), want = byWidth(TASK_WIDTH, w);
  const out = await page.evaluate(([c, want, SLACK]) => {
    const V = window.__v4, p = document.querySelector(c.panel), l = document.querySelector(c.list), o = [], n1 = (x) => Math.round(x * 10) / 10;
    if (!p || !V.drawn(p)) return [[c.panel, 'the open task is not drawn']];
    window.scrollTo(0, 0);
    const r = p.getBoundingClientRect(), W = document.documentElement.clientWidth;
    if (want === 'full') {
      if (r.left > 0.5 || r.top > 0.5 || r.right < W - 0.5 || r.bottom < innerHeight - 0.5) o.push([c.panel, 'covers ' + [r.left, r.top, r.right, r.bottom].map(n1).join(', ') + ' of a window of ' + W + ' × ' + innerHeight + '; expected all of it']);
      const over = [[W / 2, 4], [4, innerHeight / 2], [W - 4, innerHeight / 2]].map(([x, y]) => document.elementFromPoint(x, y)).filter(n => n && !p.contains(n));
      if (over.length) o.push([V.desc(over[0]), 'lies over the open task']);
      return o;
    }
    if (Math.abs(r.width - want) > 0.5) o.push([c.panel, 'is ' + n1(r.width) + ' px wide at ' + innerWidth + ' px; expected ' + want]);
    if (!l || !V.drawn(l)) return o.concat([[c.list, 'the list beside the open task is not drawn']]);
    const s = l.getBoundingClientRect(), top = (b) => { const k = Array.from(b.querySelectorAll('.frame')).find(V.drawn); return k ? k.getBoundingClientRect().top : NaN; };
    if (s.right > r.left + 0.5) o.push([c.panel, 'lies over its list (' + n1(r.left) + ' and ' + n1(s.right) + ')']);
    if (!(Math.abs(top(l) - top(p) - p.scrollTop) <= SLACK)) o.push([c.panel, 'its first frame starts at ' + n1(top(p) + p.scrollTop) + ', the list at ' + n1(top(l)) + '; expected level']);
    if (Math.abs(s.left - (W - r.right)) > SLACK) o.push([c.panel, 'the margin of the page is ' + n1(s.left) + ' at the left and ' + n1(W - r.right) + ' at the right']);
    return o;
  }, [c, want, SLACK]);
  return out.map(([s, d]) => f(s, d));
}
// Its facts (owner, due, priority, status): two beside each other to 1100 px, in the view of its own too, all four from 1101; each its
// name over its value.
async function tasksFactsColumns(page, exp) {
  const c = tasksOf(exp), f = mk('factsColumns');
  await ensure(page);
  const { w } = await widths(page), want = byWidth(TASK_FACTS, w);
  const out = await page.evaluate(([c, want]) => {
    const V = window.__v4, box = document.querySelector(c.panel + ' ' + c.facts), o = [], words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    if (!box || !V.drawn(box)) return [[c.facts, 'the facts are not drawn']];
    const all = Array.from(box.querySelectorAll(c.fact)).filter(V.drawn), rows = [];
    if (all.length !== 4) o.push([c.facts, all.length + ' facts drawn; expected 4 (owner, due, priority, status)']);
    for (const n of all) { const r = n.getBoundingClientRect(), row = rows.find(x => Math.abs(x.top - r.top) < 4); if (row) row.lefts.push(Math.round(r.left)); else rows.push({ top: r.top, lefts: [Math.round(r.left)] }); }
    const got = rows.map(r => new Set(r.lefts).size);
    if (!got.length || got.some(n => n !== want)) o.push([c.facts, (got.join(' and ') || 'none') + ' beside each other at ' + innerWidth + ' px; expected ' + want]);
    for (const n of all) {
      const dt = n.querySelector('dt'), dd = n.querySelector('dd');
      if (!words(dt) || !words(dd)) o.push([V.desc(n), 'a fact without its name or its value']);
      else if (dt.getBoundingClientRect().bottom > dd.getBoundingClientRect().top + 1) o.push([V.desc(n), 'the name does not stand over the value']);
    }
    return o;
  }, [c, want]);
  return out.map(([s, d]) => f(s, d));
}

const TOOL_SETS = {
  home: { title: 'Home', step: 'V5', screens: ['home'], assertions: [
    { id: 'tiles', text: 'Home tile counts and picture ratios', status: 'proved', data: { columns: HOME_COLUMNS, ratio: HOME_RATIO, namesWrapTo: HOME_NAME_LINES, name: HOME_NAME }, run: homeTiles },
    { id: 'accessBadge', text: 'Access badge (unread notices) only with the right to open Access', status: 'proved', run: homeAccessBadge }] },
  catalogue: { title: 'Catalogue', step: 'V2', screens: ['catalogue', 'catalogue-design'], assertions: [
    { id: 'columns', text: 'Catalogue column counts: 2 below 1000; 3 from 1000; 4 from 1100; 5 from 1500; 6 from 1850', status: 'proved', data: { columns: CATALOGUE_COLUMNS }, run: catalogueColumns },
    { id: 'scopeRow', text: 'Scope row under the bar in staff and client view (count, filters; Client view action for staff only)', status: 'proved', run: catalogueScopeRow },
    { id: 'clientView', text: 'No brand, reference, piece count or internal state in client view (availability words of section 3 allowed)', status: 'proved', data: { allowed: CLIENT_WORDS }, run: catalogueClientView }] },
  inventory: { title: 'Inventory', step: 'V2', screens: ['inventory', 'inventory-review'], assertions: [
    { id: 'phoneRowGroups', text: 'Inventory phone row groups: three lines to 720 px, a table from 721', status: 'proved', data: { upTo: ROW_GROUPS_TO }, run: inventoryRowGroups }] },
  cashRegistry: { title: 'Cash Registry', step: 'V3', screens: ['registry'], assertions: [
    { id: 'saleColumns', text: 'Sale columns: about 60/40 from 900 px; one column with the bottom bar to 899', status: 'proved', data: { twoFrom: SALE_TWO_FROM, bar: { rows: 2, maxH: 120 } }, run: tillSaleColumns },
    { id: 'mainAction', text: '52 px main action', status: 'proved', data: { height: MAIN_ACTION }, run: tillMainAction },
    { id: 'refusedPanel', text: 'Refused-post panel text, and what can be done after each kind of refusal', status: 'proved', data: { title: REFUSED_TITLE }, run: tillRefusedPanel }] },
  crm: { title: 'CRM', step: 'V4a', screens: ['crm', 'crm-list'], assertions: [
    { id: 'columns', text: 'CRM client page column counts: one to 720, two from 721, three from 1024', status: 'proved', data: { columns: CRM_COLUMNS }, run: crmColumns },
    { id: 'bottomBar', text: 'Bottom bar to 720', status: 'proved', data: CRM_BAR, run: crmBottomBar }] },
  performance: { title: 'Performance', step: 'V4b', screens: ['performance', 'perf-year', 'perf-brands', 'perf-incentive', 'perf-inputs', 'perf-managers', 'perf-my'], assertions: [
    { id: 'chartTableParity', text: 'Chart/table parity: every chart value in the table at its width, named omissions only, drawn as long as the figure', status: 'proved', data: { tables: CHART_TABLES }, run: chartTableParity },
    { id: 'managersEstimate', text: 'Managers: the estimate alone in Bold in the sums box', status: 'proved', data: { words: ESTIMATE }, run: managersEstimate },
    { id: 'folds', text: 'Fold points on the frame\'s inner width: the target split of Inputs 800, a manager\'s lines 900', status: 'proved', data: { folds: PERF_FOLDS }, run: performanceFolds }] },
  tasks: { title: 'Tasks', step: 'V5', screens: ['tasks'], assertions: [
    { id: 'panelWidths', text: 'The open task: a view over the whole window to 900; beside its list 480 px from 901, 560 px from 1101', status: 'proved', data: { width: TASK_WIDTH }, run: tasksPanelWidths },
    { id: 'factsColumns', text: 'Facts columns: two at 1100 and under, four from 1101', status: 'proved', data: { columns: TASK_FACTS }, run: tasksFactsColumns }] },
  accessPeople: { title: 'Access People and Rights', step: 'V5', screens: ['access'], assertions: [
    { id: 'picker', text: 'Picker below 720, list + one person from 720', status: 'proved', data: { listFrom: PEOPLE_LIST_FROM }, run: accessPeoplePicker }] },
  accessDevices: { title: 'Access Devices', step: 'V5', screens: ['access-devices'], assertions: [
    { id: 'folds', text: 'Table and folded blocks: folds at 1000 px of frame width', status: 'proved', data: { limit: ACCESS_FOLDS.devices, folds: DEVICES_FOLDS }, run: accessFolds(DEVICES_FOLDS) },
    { id: 'rename', text: 'The rename state: the name becomes a field in the row, with Save and Cancel; leaving it does neither', status: 'proved', run: accessRename }] },
  accessNotices: { title: 'Access Notices', step: 'V5', screens: ['access-notices'], assertions: [
    { id: 'unreadRow', text: 'Unread tag, fill and rule, one target per row', status: 'proved', run: accessUnreadRow }] },
  accessLogins: { title: 'Access Logins', step: 'V5', screens: ['access-logins'], assertions: [
    { id: 'folds', text: 'Fold points on the frame\'s inner width: matrix 900, Latest sign-ins 520', status: 'proved', data: { matrix: ACCESS_FOLDS.logins, latest: ACCESS_FOLDS.latest, folds: LOGINS_FOLDS }, run: accessFolds(LOGINS_FOLDS) },
    { id: 'beside', text: 'Latest sign-ins below the matrix through 1799 px of screen width, beside it from 1800; the matrix whole at both', status: 'proved', data: { besideFrom: LOGINS_BESIDE_FROM }, run: accessLoginsBeside },
    { id: 'denied', text: 'Denied state blank and hatched in the table, worded in the fold, one accessible label, both states on one tinted row, key visible (the shared matrix check)', status: 'proved', uses: 'matrix', run: accessDenied }] }
};

// The step flag: opts.step, else the environment's V4_STEP. Unset means the slice's own step, V0, where every tool set
// is off.
function stepGiven(opts) { return (opts && opts.step) || process.env.V4_STEP || null; }
// The set, if its step is switched on by the flag; otherwise an error that says why (it never runs early by mistake).
function toolSet(name, opts) {
  const set = TOOL_SETS[name];
  if (!set) throw new Error('unknown tool set ' + name + '; known: ' + Object.keys(TOOL_SETS).join(', '));
  const given = stepGiven(opts);
  if (given !== null && !STEPS.includes(given)) throw new Error('unknown step ' + given + '; steps: ' + STEPS.join(', '));
  if (given === null || STEPS.indexOf(given) < STEPS.indexOf(set.step)) {
    throw new Error('tool set ' + name + ' is switched off until step ' + set.step + ' (step flag: ' + (given || 'none') + '); give { step: \'' + set.step + '\' } or V4_STEP=' + set.step + ' only when that step is built or for a proof on fixtures');
  }
  return set;
}
// Runs a set's proved assertions (opts.only: their ids) and returns { findings, notProved: [ids] }; refuses an off set.
// Once its step is on, an assertion that is not proved yet is itself a finding, so a step cannot pass half-checked;
// only a proof on fixtures (opts.allowNotProved) may leave them out.
async function runToolSet(name, page, exp, opts) {
  const set = toolSet(name, opts);
  const only = (opts && opts.only) || null;
  const findings = [], notProved = [];
  for (const a of set.assertions) {
    if (only && !only.includes(a.id)) continue;
    if (!a.run) {
      notProved.push(a.id);
      if (!(opts && opts.allowNotProved)) findings.push({ check: name + '.' + a.id, selector: '-', detail: 'not proved yet; it must be proved in step ' + set.step });
      continue;
    }
    (await a.run(page, exp)).forEach(x => findings.push(Object.assign(x, { check: name + '.' + a.id })));
  }
  return { findings, notProved };
}

module.exports = Object.assign({ CHECKS, PAGE_CHECKS, DEFAULTS, COLORS, SLACK, barList, ensure, STEPS, TOOL_SETS, toolSet, runToolSet }, CHECKS);
