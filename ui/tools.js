// Delardi UI kit: tool switcher. Needs ui/registry.js (and ui/hub.js) ahead of it. Inlined ahead of each tool's own modules.
// The tools come from ui/registry.js (kitTools), which is inlined ahead of this file.

// Close functions of the menus that are open right now.
const kitOpenMenus = [];

// A tool calls this on lock: closes every open kit menu and detaches its listeners.
function kitCloseMenus() {
  for (const close of kitOpenMenus.slice()) close();
}

// A link that leaves the page can ask first. beforeLeave(href) returns a Promise:
// true follows the link, false stays. A modified click (new tab) is left alone.
function kitGuardLink(a, beforeLeave) {
  if (typeof beforeLeave !== 'function') return a;
  a.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const href = a.href;
    Promise.resolve(beforeLeave(href)).then(go => { if (go) window.location.assign(href); });
  });
  return a;
}

// opts.beforeLeave: see kitGuardLink; asked before any tool link is followed.
function kitToolsMenu(currentId, lang, opts) {  // currentId: the tool's id or an older label
  const beforeLeave = opts && opts.beforeLeave;
  const ru = lang === 'ru';
  const wrap = document.createElement('span');
  wrap.className = 'kit-tool-wrap';
  wrap.setAttribute('data-kit-menu', '');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'kit-hbtn';
  btn.textContent = ru ? 'Инструменты' : 'Tools';
  btn.setAttribute('aria-expanded', 'false');
  const list = document.createElement('ul');
  list.className = 'kit-menu';
  list.hidden = true;
  const here = kitTool(currentId);
  for (const t of kitTools()) {
    const allowed = typeof kitHubAllowed !== 'function' || kitHubAllowed(t.id);
    const isHere = here ? here.id === t.id : t.id === currentId;
    // an entry the person has no right to: skipped when the tool asks to be hidden, else listed greyed
    if (!isHere && !allowed && t.no_right === 'hide') continue;
    const li = document.createElement('li');
    let item;
    if (isHere) {
      item = document.createElement('span');
      item.setAttribute('aria-current', 'page');
    } else if (!allowed) {
      // signed in on the home page without access to this tool (ui/hub.js): listed, greyed, not a link
      item = document.createElement('span');
      item.setAttribute('aria-disabled', 'true');
      item.title = ru ? 'Нет доступа' : 'No access';
    } else {
      item = document.createElement('a');
      item.setAttribute('href', kitToolHref(t.id));
      kitGuardLink(item, beforeLeave);
    }
    item.textContent = kitToolName(t.id, ru ? 'ru' : 'en');
    li.appendChild(item);
    list.appendChild(li);
  }
  function close(refocus) {
    list.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onDoc);
    const i = kitOpenMenus.indexOf(close);
    if (i >= 0) kitOpenMenus.splice(i, 1);
    if (refocus === true && btn.isConnected) btn.focus();
  }
  function open() {
    list.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onDoc);
    kitOpenMenus.push(close);
  }
  function onKey(e) { if (e.key === 'Escape') close(true); }
  function onDoc(e) { if (!wrap.contains(e.target)) close(); }
  btn.addEventListener('click', e => { e.stopPropagation(); if (list.hidden) open(); else close(); });
  list.addEventListener('click', e => { if (e.target.closest && e.target.closest('a')) close(); });
  wrap.addEventListener('focusout', e => {
    if (!list.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) close();
  });
  wrap.appendChild(btn);
  wrap.appendChild(list);
  return wrap;
}

// The phone menu: a panel that slides in from the right over a dimmed page, so the header and the tabs under it do not
// move. items: the tool's own controls, in order (the person, kitToolsMenu(...), the language switch, Lock ...).
// onClose: called for the close button and for a tap beside the panel; the tool closes the menu and redraws its header.
function kitPhoneMenu(items, lang, onClose) {
  const ru = lang === 'ru';
  const wrap = document.createElement('div');
  wrap.className = 'head-menu';
  wrap.id = 'head-menu';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', ru ? 'Меню' : 'Menu');
  const scrim = document.createElement('div');
  scrim.className = 'head-scrim';
  scrim.addEventListener('click', () => onClose());
  const panel = document.createElement('div');
  panel.className = 'head-panel';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'kit-hbtn head-close';
  close.id = 'head-close';
  close.setAttribute('aria-label', ru ? 'Закрыть меню' : 'Close the menu');
  close.textContent = '\u00D7';
  close.addEventListener('click', e => { e.stopPropagation(); onClose(); });
  panel.appendChild(close);
  const add = kid => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(add); return; }
    panel.appendChild(kid);
  };
  add(items);
  wrap.appendChild(scrim);
  wrap.appendChild(panel);
  // Keyboard focus stays in the panel while it is open: Tab and Shift+Tab wrap around its controls
  // (read at each key press, since items such as the tools list open and close inside it); Escape closes.
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const all = Array.from(panel.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
      .filter(n => !n.disabled && n.getAttribute('tabindex') !== '-1' && n.getClientRects().length > 0);
    if (!all.length) { e.preventDefault(); return; }
    const first = all[0], last = all[all.length - 1];
    const inside = panel.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
  });
  // once it is in the page, focus goes into it
  requestAnimationFrame(() => { if (close.isConnected) close.focus(); });
  return wrap;
}
