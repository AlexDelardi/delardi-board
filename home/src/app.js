/* Delardi — the home page: the one place to sign in (ui/hub.js, hub-api) and the tiles of the tools (ui/registry.js).
   It holds no key and shows no data. The bar and the menu are the kit's (ui/shell.js kitHeader, tool null), the
   sign-in notice is the kit's dialog (ui/dialog.js kitDialog) with the kit's list (kitNewsBody). Built by
   home/src/build.py into the site's index.html. */
/* -------------------------------------------------------------------- init */
(function () {
  "use strict";
  var LANG_KEY = "delardi_lang";   // shared with every tool

  var T = {
    en: {
      doc: "Delardi · Internal tools",
      title: "Internal tools",
      lede_out: "For the Delardi team. Sign in to open your tools.",
      lede_in: "Your tools. A greyed card is a tool you do not have access to, or one still to come.",
      passcode: "Passcode", sign_in: "Sign in", checking: "Checking…",
      one_code: "One passcode opens every tool you have access to.",
      enter: "Enter your passcode.",
      wrong: "That passcode is not right.",
      too_many: "Too many wrong passcodes. Try again in 15 minutes.",
      paused: "Sign-in is paused for 15 minutes. Try again later.",
      new_passcode: "Sign in with your new passcode.",
      offline: "No connection. Check the Wi-Fi and try again.",
      failed: "Something went wrong. Try again.",
      unanswered: "The server did not answer.", slow: "The server did not answer. Try again.", again: "Try again",
      no_access: "You do not have access to this tool. Ask the administrator.",
      idle: "Locked after 15 minutes without use.",
      idle30: "Locked after 30 minutes without use.",
      ended: "Your session has ended. Sign in again.",
      lock_unheard: "You are signed out here. The server did not hear it and ends the session within 30 minutes.",
      can_open: "You have access", cannot_open: "No access",
      soon: "This tool is coming soon.", soon_badge: "Coming soon",
      unread_one: "1 unread notice", unread_n: "{n} unread notices", unread_more: "More than 99 unread notices",
      tools: "Tools",
      news_title: "What's new", news_ok: "Got it", close: "Close",
      footer: "Watches & Jewellery"
    },
    ru: {
      doc: "Delardi · Внутренние инструменты",
      title: "Внутренние инструменты",
      lede_out: "Для команды Delardi. Войдите, чтобы открыть свои инструменты.",
      lede_in: "Ваши инструменты. Серым показаны те, к которым у вас нет доступа, и те, что скоро появятся.",
      passcode: "Код доступа", sign_in: "Войти", checking: "Проверяю…",
      one_code: "Один код открывает все инструменты, к которым у вас есть доступ.",
      enter: "Введите код доступа.",
      wrong: "Код доступа неверный.",
      too_many: "Слишком много неверных кодов. Попробуйте через 15 минут.",
      paused: "Вход приостановлен на 15 минут. Попробуйте позже.",
      new_passcode: "Войдите с новым кодом доступа.",
      offline: "Нет соединения. Проверьте Wi-Fi и попробуйте ещё раз.",
      failed: "Что-то пошло не так. Попробуйте ещё раз.",
      unanswered: "Сервер не ответил.", slow: "Сервер не ответил. Попробуйте ещё раз.", again: "Повторить",
      no_access: "У вас нет доступа к этому инструменту. Обратитесь к администратору.",
      idle: "Заблокировано: 15 минут без действий.",
      idle30: "Заблокировано: 30 минут без действий.",
      ended: "Сеанс завершён. Войдите снова.",
      lock_unheard: "Здесь вы вышли. Сервер об этом не узнал и завершит сеанс в течение 30 минут.",
      can_open: "Доступ есть", cannot_open: "Нет доступа",
      soon: "Этот инструмент скоро появится.", soon_badge: "Скоро",
      unread_one: "Непрочитанных уведомлений: 1", unread_n: "Непрочитанных уведомлений: {n}", unread_more: "Непрочитанных уведомлений: больше 99",
      tools: "Инструменты",
      news_title: "Что нового", news_ok: "Понятно", close: "Закрыть",
      footer: "Часы и ювелирные украшения"
    }
  };

  function get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* private mode */ } }

  function currentLang() {
    var stored = get(LANG_KEY);
    if (stored === "en" || stored === "ru") return stored;
    return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
  }

  /* -------------------------------------------------------------- sign-in
     One passcode here opens every tool the person has access to (ui/hub.js, hub-api). Nothing but the sign-in card is
     shown until then. Afterwards every card is shown; one the person has no access to is greyed and says so. The cards,
     their names and pictures come from the registry (ui/registry.js); this page keeps no list of tools of its own, only
     the short list of tools still to come (PLANNED, below). */
  var me = null;        // { token, name, expires_at, tools } while signed in
  var notice = null;    // a key of T, shown above the cards or the sign-in card
  var trouble = null;   // "offline" or "unanswered" while the server has not said who this is: shown in place of the notice, with Try again
  var signErr = null;   // a key of T, under the passcode field
  var LINE_ERR = ["offline", "slow", "failed"];   // those of them that say the line or the server failed
  var busy = false;
  var unread = 0;       // unread notices for the Access tile, from the last unlock / me answer (0: no badge)
  function param(name) {
    var m = new RegExp("[?&]" + name + "=([a-z]+)(?:&|$)").exec(location.search);
    return m ? m[1] : null;
  }
  // ?next=<tool>: a tool sent the person here to sign in and wants them back (its id or an older label; the registry says
  // which tool that is once it is known, an unknown one goes nowhere). ?denied=<tool>: no access there.
  var next = param("next");
  // #at=<hash>: the place in that tool the person was at (its address hash). It travels in the fragment, never in the
  // query: the web host logs query strings, and the place can hold a client id. Followed only when it is a hash and short.
  var at = "";
  (function () {
    var m = /^#at=([^&]*)/.exec(location.hash), v = "";
    try { v = m ? decodeURIComponent(m[1]) : ""; } catch (e) { v = ""; }
    if (v.charAt(0) === "#" && v.length < 200) at = v;
  })();
  if (kitTool(param("denied"))) notice = "no_access";
  // &why=<flag>: the tool says why the session ended, as one word from this fixed list; anything else shows nothing.
  // idle: the page ended the session for idleness (30 minutes, 15 on a touch device); ended: the server said it was over.
  var WHY = { passcode: "new_passcode", idle: "idle", ended: "ended" };
  (function () {
    var m = /[?&]why=([a-z]+)(?:&|$)/.exec(location.search);   // the whole value, so "idle30" is not "idle"
    if (!m || !Object.prototype.hasOwnProperty.call(WHY, m[1])) return;
    notice = WHY[m[1]];
    if (notice === "idle" && !kitHubTouch()) notice = "idle30";
  })();
  if (location.search || location.hash) { try { history.replaceState(null, "", location.pathname); } catch (e) { /* ignore */ } }
  function $(id) { return document.getElementById(id); }
  // The browser's marker (key delardi_device): sent only with the passcode, kept only when it is exactly 64 hex characters.
  // It names the browser, not the person: Lock and sign-out leave it in place, and it never goes into an address, the
  // session object, sessionStorage or a log. Storage that refuses (private mode) simply means no marker.
  var DEVICE_KEY = "delardi_device", DEVICE_RE = /^[0-9a-f]{64}$/i;
  function unlockWith(passcode) {
    var body = { passcode: passcode }, d = get(DEVICE_KEY);
    if (typeof d === "string" && DEVICE_RE.test(d)) body.device = d;
    return kitHubCall("unlock", body).then(function (r) {
      if (r.status === 200 && r.data && typeof r.data.device === "string" && DEVICE_RE.test(r.data.device)) set(DEVICE_KEY, r.data.device);
      return r;
    });
  }
  // The answer of a call, or { status: SLOW } when none has come in 20 seconds. What comes after that goes to late().
  var SLOW = -1, WAIT_MS = 20000;
  function inTime(call, late) {
    return new Promise(function (done) {
      var over = false, clock = setTimeout(function () { over = true; done({ status: SLOW, data: {} }); }, WAIT_MS);
      call.then(function (r) {
        if (over) { if (late) late(r); return; }
        clearTimeout(clock);
        done(r);
      });
    });
  }
  // A yes that is the service's own: who, until when, and what they may open. Any other 200 (the sign-in page of a public Wi-Fi,
  // an empty body) counts as no answer.
  function usable(r) {
    var d = r.status === 200 ? r.data : null;
    return !!d && !!d.tools && typeof d.tools === "object" && !isNaN(Date.parse(d.expires_at));
  }
  // The unread-notices count of an unlock or me answer: a whole number from 1 up, else 0 (no badge).
  function unreadOf(data) {
    var n = data ? data.notices_unread : 0;
    return typeof n === "number" && isFinite(n) && n >= 1 && Math.floor(n) === n ? n : 0;
  }

  // May the person open this tool? Its id first; a session stored before go-live has only the older labels, so when the
  // id is absent the alias entries are read.
  function mayOpen(tools, t) {
    var keys = [t.id].concat(Array.isArray(t.aliases) ? t.aliases : []);
    for (var i = 0; i < keys.length; i++) { if (typeof tools[keys[i]] === "boolean") return tools[keys[i]]; }
    return false;
  }
  function pickText(o, lang) {
    var other = lang === "ru" ? "en" : "ru", v = o && typeof o === "object" ? o : {};
    if (typeof v[lang] === "string" && v[lang].trim()) return v[lang];
    return typeof v[other] === "string" ? v[other] : "";
  }
  // The tiles, one per registry entry in its order: picture, short name, one description line. A picture is a file of
  // this site named by the registry; anything else is not drawn. A tool without the right is greyed, never left out (nor
  // would one be whose row says no_right "hide": that word is for the menu). Redrawn only when the list or the rights change.
  var tilesKey = null;
  // The tools still to come, drawn greyed after the real tiles, under a heading of their own, for everyone signed in. They
  // are kept here, in this page only: a tool not yet built is not in the tool table (app_tools), so it appears in no
  // menu and no rights screen. When one is built it gets its row in app_tools and its entry here is removed.
  var PLANNED = [
    { id: "labels", art: "labels.webp",
      short: { en: "Labels", ru: "Бирки" }, name: { en: "Label Printing", ru: "Печать бирок" },
      desc: { en: "Print the barcode tag for any piece, one by one or a whole delivery.", ru: "Напечатать бирку со штрихкодом: по одной или на всю поставку." } },
    { id: "website", art: "website.webp",
      short: { en: "Website", ru: "Сайт" }, name: { en: "Website Manager", ru: "Управление сайтом" },
      desc: { en: "What delardi.uz shows: pieces, prices, photos and stock.", ru: "Что показывает delardi.uz: изделия, цены, фото и наличие." } }
  ];
  function plannedOf(id) {
    for (var i = 0; i < PLANNED.length; i++) { if (PLANNED[i].id === id) return PLANNED[i]; }
    return null;
  }
  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }
  // One tile: a link to its tool; without href (no right, or a tool still to come) the same card greyed and no link. That one
  // can take the focus, so a keyboard reaches it, and a tap, Enter or Space says why it does not open.
  function tile(art, href) {
    var n = el(href ? "a" : "div", href ? "tool" : "tool off");
    if (href) n.setAttribute("href", href);
    else { n.setAttribute("role", "button"); n.setAttribute("aria-disabled", "true"); n.setAttribute("tabindex", "0"); }
    var img = el("img", "tool-art");
    img.setAttribute("src", "ui/cards/" + art); img.setAttribute("alt", "");
    img.setAttribute("width", "900"); img.setAttribute("height", "360"); img.setAttribute("decoding", "async");
    n.appendChild(img);
    var head = el("span", "tool-head"), st = el("span", "status");
    st.appendChild(el("span", "status-text"));
    head.appendChild(el("span", "tool-name"));
    head.appendChild(st);
    n.appendChild(head);
    n.appendChild(el("span", "tool-desc"));
    return n;
  }
  // How to find a tile again after the tiles were drawn anew.
  function tileSel(n) {
    var k = n.hasAttribute("data-planned") ? "data-planned" : "data-tool";
    return ".tool[" + k + '="' + n.getAttribute(k) + '"]';
  }
  function drawTiles(tools) {
    var list = [];
    kitTools().forEach(function (t) {
      var href = kitToolHref(t.id, "", ""), open = mayOpen(tools, t);
      if (!href || typeof t.art !== "string" || !/^[a-z0-9-]{1,40}\.(webp|svg)$/.test(t.art)) return;
      list.push({ t: t, href: href, open: open });
    });
    var key = list.map(function (x) { return x.t.id + "|" + x.t.art + "|" + x.open; }).concat(PLANNED.map(function (p) { return "planned:" + p.id + "|" + p.art; })).join(",");
    if (key === tilesKey) return;
    tilesKey = key;
    var nav = $("tools"), on = document.activeElement, had = nav.contains(on) && on.classList.contains("tool") ? tileSel(on) : null;
    nav.textContent = "";
    list.forEach(function (x) {
      var n = tile(x.t.art, x.open ? x.href : null);
      n.setAttribute("data-tool", x.t.id);
      if (x.t.id === "access") { var b = el("span", "badge"); b.id = "unread"; b.setAttribute("role", "img"); b.hidden = true; n.insertBefore(b, n.firstChild); }
      nav.appendChild(n);
    });
    // The tools still to come, after the real ones: a heading and their tiles. In three columns they stand at the end of the
    // last row when they fit there exactly (home.css, .beside); the tiles left of them (.by-soon) keep level with them.
    var soon = el("section", "coming"), h = el("h2", "lbl"), rest = list.length % 3, beside = rest > 0 && PLANNED.length === 3 - rest;
    h.id = "soon-h"; h.setAttribute("data-i18n", "soon_badge");
    soon.setAttribute("aria-labelledby", h.id);
    soon.appendChild(h);
    nav.style.setProperty("--soon", String(PLANNED.length));
    nav.classList.toggle("beside", beside);
    if (beside) for (var i = nav.children.length - rest; i < nav.children.length; i++) nav.children[i].classList.add("by-soon");
    nav.appendChild(soon);
    PLANNED.forEach(function (p) {
      var d = tile(p.art, null);
      d.setAttribute("data-planned", p.id);
      soon.appendChild(d);
    });
    // a right given or taken while the page is open: the keyboard stays on its tile
    if (had) { var again = nav.querySelector(had); if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
  }

  // The kit's bar: signed out, the wordmark, the title and the language; signed in, the person, Lock and the menu.
  // Drawn again only when what it shows changes; the control that had focus keeps it.
  var barKey = null;
  function drawBar(lang) {
    var name = me ? String(me.name || "").slice(0, 40) : "";
    var key = lang + "|" + (me ? "in|" + name : "out");
    var top = $("top");
    if (key === barKey && top.firstChild) return;
    barKey = key;
    var act = document.activeElement, part = null, actLang = null;
    if (act && top.contains(act)) {
      var p = act.closest("[data-part]");
      part = p ? p.getAttribute("data-part") : null;
      actLang = act.getAttribute("lang");
    }
    var head = kitHeader({ tool: null, title: { en: T.en.tools, ru: T.ru.tools }, lang: lang, person: me ? name : null,
      mode: me ? "normal" : "signedout", onLang: function (l) { set(LANG_KEY, l); render(); }, onLock: lockNow });
    top.replaceChildren(head);
    if (part) {
      var n = head.querySelector('[data-part="' + part + '"]');
      if (n && actLang) n = n.querySelector('button[lang="' + actLang + '"]') || n;
      if (n && n.focus && n.getClientRects().length) { try { n.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }

  function render() {
    var lang = currentLang(), t = T[lang];
    var signed = !!me, tools = signed ? (me.tools || {}) : {};
    drawTiles(tools);
    document.documentElement.lang = lang;
    document.title = t.doc;
    drawBar(lang);
    Array.prototype.forEach.call(document.querySelectorAll("main [data-i18n], footer [data-i18n]"), function (n) {
      var v = t[n.getAttribute("data-i18n")];
      if (typeof v === "string") n.textContent = v;
    });
    Array.prototype.forEach.call(document.querySelectorAll("main [data-i18n-label]"), function (n) {
      n.setAttribute("aria-label", t[n.getAttribute("data-i18n-label")]);
    });
    $("main").classList.toggle("out", !signed);
    $("top").classList.toggle("in", signed);
    $("lede").textContent = signed ? t.lede_in : t.lede_out;
    $("signin").hidden = signed;
    if (signed) dropPass();                                      // signed in from another tab: nothing waits behind the tiles
    $("tools").hidden = !signed;
    $("signed").hidden = !signed;
    $("signed").textContent = signed ? String(me.name || "").slice(0, 40) : "";
    var says = trouble || notice;
    $("notice-box").hidden = !says;
    $("notice-box").className = trouble ? "err-panel" : "notice frame";      // the server did not say who this is: the kit's error panel; what else is said stands in a frame
    $("notice").hidden = !says;
    $("notice").textContent = says ? t[says] : "";
    $("again").hidden = !trouble;
    $("again").textContent = asking ? t.checking : t.again;
    if (asking) $("again").setAttribute("aria-disabled", "true"); else $("again").removeAttribute("aria-disabled");
    $("notice-x").hidden = !signed || !!trouble;
    $("notice-x").setAttribute("aria-label", t.close);
    if (told) { $("say").querySelector("p").textContent = t[told.key]; $("say").querySelector("button").setAttribute("aria-label", t.close); }
    $("signin-err").hidden = !signErr;
    $("signin-err").textContent = signErr ? t[signErr] : "";
    // red is for the passcode itself: missing, wrong or refused. The line and the server are no fault of what was typed.
    if (signErr && LINE_ERR.indexOf(signErr) < 0) $("pass").setAttribute("aria-invalid", "true"); else $("pass").removeAttribute("aria-invalid");
    $("signin-btn").disabled = busy;
    $("signin-btn").textContent = busy ? t.checking : t.sign_in;
    var accessOk = false;
    // the real tiles only: a tool still to come has no rights and stays greyed
    Array.prototype.forEach.call(document.querySelectorAll(".tool[data-tool]"), function (a) {
      var id = a.getAttribute("data-tool"), tool = kitTool(id), ok = !!tool && mayOpen(tools, tool);
      if (id === "access") accessOk = ok;
      a.querySelector(".tool-name").textContent = kitToolName(id, lang);
      a.querySelector(".tool-desc").textContent = tool ? pickText(tool.desc, lang) : "";
      a.querySelector(".status-text").textContent = ok ? t.can_open : t.cannot_open;
    });
    Array.prototype.forEach.call(document.querySelectorAll(".tool[data-planned]"), function (d) {
      var p = plannedOf(d.getAttribute("data-planned"));
      d.querySelector(".tool-name").textContent = p ? pickText(p.short, lang) : "";
      d.querySelector(".tool-desc").textContent = p ? pickText(p.desc, lang) : "";
      d.querySelector(".status-text").textContent = t.soon_badge;
    });
    var bd = $("unread"), shownN = signed && accessOk && unread > 0;
    if (bd) {
      bd.hidden = !shownN;
      if (shownN) {
        bd.textContent = unread > 99 ? "99+" : String(unread);
        bd.setAttribute("aria-label", unread > 99 ? t.unread_more : unread === 1 ? t.unread_one : t.unread_n.replace("{n}", String(unread)));
      } else { bd.textContent = ""; bd.removeAttribute("aria-label"); }
    }
  }
  // Why a tile does not open, in the kit's short message at the foot of the window: the page does not move and the keyboard
  // stays on the tile. It stays until it is closed (its x, Escape), or the next tap anywhere.
  var told = null;      // { key, tile } while it is shown; tile: how to find the tile again
  function say(key, tile) {
    var box = el("div", "toast"), x = el("button", "x");
    x.type = "button"; x.textContent = "\u00D7";
    x.addEventListener("click", hush);
    box.appendChild(el("p")); box.appendChild(x);
    told = { key: key, tile: tile };
    $("say").replaceChildren(box);
    render();
  }
  function hush() {
    if (!told) return;
    var back = $("say").contains(document.activeElement) ? document.querySelector(told.tile) : null;
    told = null;
    $("say").replaceChildren();
    if (back) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function sayTile(a) { say(a.hasAttribute("data-planned") ? "soon" : "no_access", tileSel(a)); }
  document.addEventListener("pointerdown", function (ev) { if (!$("say").contains(ev.target)) hush(); }, true);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") hush(); });
  $("notice-x").addEventListener("click", function () { notice = null; render(); toTiles(); });

  /* ------------------------------------------------------------ what's new
     The announcements the sign-in service brings (news), in the kit's dialog with the kit's list, before the person goes
     on. Their text reaches the page with textContent only. Closing it (the button, Escape or a tap beside it) counts as
     seen: "seen" calls with every id shown (at most 20 per call, one after another), and the person goes on when they
     have answered, failed, or 3 seconds have passed. Closed by the page (Lock, another person) it counts for nothing. */
  var dlg = null;   // { token, ids, onDone, close, quiet, done } while the dialog is open
  function newsOf(s) {
    var out = [];
    if (!s || !Array.isArray(s.news)) return out;
    var lang = currentLang();
    s.news.forEach(function (n) {
      if (!n || typeof n !== "object" || !(typeof n.id === "string" || typeof n.id === "number") || n.id === "") return;
      if (!pickText(n.title, lang).trim() && !pickText(n.body, lang).trim()) return;
      out.push(n);
    });
    return out;
  }
  function closeNews(seen) {
    if (!dlg) return;
    var d = dlg;
    if (!seen) d.quiet = true;
    d.close();
  }
  function newsClosed(d) {
    if (d.done) return;
    d.done = true;
    if (dlg === d) dlg = null;
    if (d.quiet) return;
    var finished = false, go = function () { if (finished) return; finished = true; d.onDone(); };
    setTimeout(go, 3000);
    // The service takes at most 20 ids per call: batches of 20, one after another; a failed batch does not stop the rest.
    var batches = [];
    for (var i = 0; i < d.ids.length; i += 20) batches.push(d.ids.slice(i, i + 20));
    var step = function () {
      if (!batches.length) { go(); return; }
      kitHubCall("seen", { token: d.token, ids: batches.shift() }).then(step, step);
    };
    step();
  }
  function showNews(items, onDone) {
    var lang = currentLang(), t = T[lang];
    var d = { token: me.token, ids: items.map(function (it) { return it.id; }), onDone: onDone, quiet: false, done: false, close: null };
    var k = kitDialog({ title: t.news_title, body: kitNewsBody(items, lang), lang: lang,
      actions: [{ label: t.news_ok, primary: true }], onClose: function () { newsClosed(d); } });
    // a long list scrolls inside the dialog; it can take focus, so the keys scroll it too
    var scroller = k.el.querySelector(".kit-dlg-body");
    if (scroller) scroller.tabIndex = 0;
    d.close = k.close;
    dlg = d;
  }

  // The keyboard's place when what it stood on is gone: the first tile.
  function toTiles() {
    var first = document.querySelector("#tools .tool") || $("tools");
    if (first === $("tools")) first.tabIndex = -1;
    try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  // Signed in, with the tools and the registry as the server gives them now. Back to the tool that asked, if the person
  // may open it, at the place they were at; the announcements first, if there are any.
  function signedIn(s) {
    me = { token: s.token, name: s.name, expires_at: s.expires_at, tools: s.tools || {}, registry: s.registry };
    unread = unreadOf(s);
    askedAt = Date.now();
    kitHubWrite(me);
    kitHubTouched();                                             // the server has just answered for this session
    if (!get(KIT_HUB_ACTIVE)) set(KIT_HUB_ACTIVE, String(Date.now()));   // an open page with no stamp is still counted
    var to = next, place = at; next = null;
    var target = null, tool = to ? kitTool(to) : null;
    if (tool) {
      if (mayOpen(me.tools, tool)) target = kitToolHref(tool.id, place, "");
      else notice = "no_access";
    }
    var items = newsOf(s);
    if (!items.length && target) { location.replace(target); return; }
    render();
    if (items.length) showNews(items, function () {
      if (!me || me.token !== s.token) return;                   // locked, ended or replaced meanwhile: nothing is followed
      if (target) { location.replace(target); return; }
      toTiles();
    });
  }
  function signedOut(why) {
    closeNews(false);
    kitMenuClose();
    hush();
    me = null; unread = 0; busy = false; signErr = null; notice = why || null; trouble = null; missed = false;
    render();
    dropPass();
    try { $("pass").focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  // A passcode in the field is for the person who typed it, not for the next one at a shared iPad: 60 seconds after the last
  // key or a failed answer it is taken out, and at once when the page is hidden or left. Nothing is said about it. passWaits:
  // it stayed after a failed answer; then coming back to the field selects it, so that typing replaces it.
  var PASS_MS = 60000, passClock = 0, passAt = 0, passWaits = false;
  function keepPass() { clearTimeout(passClock); passAt = Date.now(); passClock = setTimeout(dropPass, PASS_MS); }
  function dropPass() { clearTimeout(passClock); passAt = 0; passWaits = false; $("pass").value = ""; }
  function pickPass() { if (passWaits) $("pass").select(); }
  $("pass").addEventListener("input", function () { passWaits = false; keepPass(); });
  $("pass").addEventListener("focus", pickPass);
  $("pass").addEventListener("click", pickPass);                 // a tap puts the caret in after the focus
  document.addEventListener("visibilitychange", function () { if (document.hidden) dropPass(); });
  window.addEventListener("pagehide", dropPass);
  // Lock, from the bar or the menu: the session ends here and on the server. When the server did not hear it, it ends the
  // session itself after 30 minutes without use, and the sign-in card says so. A tool that was still waiting for this person
  // does not get the next one.
  function lockNow() {
    next = null; at = "";
    if (me) inTime(kitHubCall("lock", { token: me.token })).then(function (r) {
      if ((r.status === 200 && r.data && r.data.ok === true) || r.status === 401 || me || notice || busy) return;
      notice = "lock_unheard"; render();
    });
    kitHubClear();
    signedOut(null);
  }
  // The token of the session as the browser holds it now, whichever tab put it there; null for none.
  function heldToken() { try { return (JSON.parse(get(KIT_HUB_KEY) || "null") || {}).token || null; } catch (e) { return null; } }
  // Asks the server who this is and what they may open. Only its 401 says that the session is over. Any other answer, or
  // none, says nothing about the person: they stay signed in with the tiles as they are, and may ask again.
  // quiet: nobody pressed anything (coming back to the page), so a failure is not said; the line's return asks again.
  var asking = false, askNo = 0, askedAt = 0, missed = false;
  function ask(quiet) {
    if (!me) return;
    var token = me.token, no = ++askNo;
    asking = true; askedAt = Date.now(); render();
    inTime(kitHubCall("me", { token: token })).then(function (r) {
      if (no !== askNo) return;                                  // asked again meanwhile: that answer counts
      asking = false;
      if (!me || me.token !== token) return;                     // locked or signed in afresh meanwhile
      // Another tab did so and this one has not heard of it yet: the answer is about a session this browser holds no more.
      if (heldToken() !== token) { trouble = null; notice = null; check(); return; }
      var d = r.data;
      if (usable(r)) {
        var here = document.activeElement === $("again");        // the button goes with the trouble
        trouble = null; missed = false;
        signedIn({ token: token, name: d.name, expires_at: d.expires_at, tools: d.tools, notices_unread: d.notices_unread, registry: d.registry });
        if (here && !dlg) toTiles();
      } else if (r.status === 401) { kitHubClear(); signedOut("ended"); }
      else { missed = true; if (!quiet) trouble = r.status === 0 ? "offline" : "unanswered"; render(); }
    });
  }
  // What this browser holds, shown at once; then the server's word on it.
  function start() {
    var idle = kitHubIdle(), had = !!get(KIT_HUB_KEY), s = kitHubRead();
    if (!s) { if (had) kitHubClear(); signedOut(had ? (idle ? "idle" : "ended") : notice); return; }
    me = s;
    ask(false);
  }
  $("again").addEventListener("click", function () { if (!asking) ask(false); });
  $("signin").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (busy) return;
    var p = $("pass");
    if (passAt && Date.now() - passAt >= PASS_MS) dropPass();    // the device slept, so the clock above has not run
    if (!p.value.trim()) { signErr = "enter"; render(); p.focus(); return; }
    busy = true; signErr = null; render();
    clearTimeout(passClock);                                     // the minute starts again with the answer
    // A yes that comes too late is not followed. The session it opened is ended, so that nobody is left half signed in.
    inTime(unlockWith(p.value), function (r) { if (r.status === 200 && r.data && r.data.token) kitHubCall("lock", { token: r.data.token }); }).then(function (r) {
      busy = false;
      if (usable(r) && r.data.token) {
        dropPass(); notice = null;
        kitHubSet(KIT_HUB_ACTIVE, String(Date.now()));
        signedIn(r.data);
        return;
      }
      signErr = r.status === 0 ? "offline" : r.status === SLOW || r.status === 200 ? "slow" : r.status === 401 ? "wrong" : r.status === 429 ? (r.data && /paused/i.test(String(r.data.error || "")) ? "paused" : "too_many") : "failed";
      render();
      if (r.status === 401 || r.status === 429) dropPass();       // refused; when only the line or the server failed the passcode stays, and one press tries again
      else { passWaits = true; keepPass(); }
      p.focus(); pickPass();
    });
  });
  // A greyed tile says why and goes nowhere: no access, or a tool still to come.
  $("tools").addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest(".tool") : null;
    if (a && a.classList.contains("off")) { ev.preventDefault(); sayTile(a); }
  });
  // A greyed tile is not a link, so Enter and Space are its own: they say the same as a tap.
  $("tools").addEventListener("keydown", function (ev) {
    var a = ev.target.closest ? ev.target.closest(".tool.off") : null;
    if (a && (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar")) { ev.preventDefault(); sayTile(a); }
  });
  // Left idle on a touch device, or the 8 hours are up: back to the sign-in card without a reload.
  function check() {
    if (!me) return;
    var idle = kitHubIdle();
    var s = kitHubRead();
    if (!s || s.token !== me.token) {
      closeNews(false);                                          // the announcements belong to the person who was signed in
      next = null; at = "";
      if (!s) kitHubClear();
      if (s) { me = s; unread = 0; askedAt = 0; render(); } else signedOut(idle ? "idle" : "ended");
    }
  }
  setInterval(check, 30000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });

  // The line is back: what failed for want of it is asked again, and "No connection" is not true any more.
  window.addEventListener("online", function () {
    if (me && missed) ask(!trouble);
    else if (!me && signErr === "offline") { signErr = null; render(); }
  });

  // Coming back with the Back button (the page may be shown from the browser's memory), or after locking or
  // signing in from another tab.
  window.addEventListener("pageshow", function (e) { if (e.persisted) start(); });
  window.addEventListener("storage", function (e) {
    if (e.key === KIT_HUB_KEY) {
      // Another tab signed in or out: whoever is here now, this tab no longer has a place to take them back to.
      next = null; at = "";
      var s = kitHubRead();
      if (dlg && (!s || !me || me.token !== s.token)) closeNews(false);   // the announcements belong to the person who was signed in
      if (s) { if (!me || me.token !== s.token) { unread = 0; askedAt = 0; } me = s; notice = null; trouble = null; render(); } else if (me) signedOut(null);
    }
    else render();
  });

  start();
  // Counts as activity and signs out after the idle limit, like the tools (the timing is in ui/hub.js).
  kitHubHomePage({ ended: function (why) { signedOut(why === "idle" && !kitHubTouch() ? "idle30" : why); } });
  // Coming back to the page from another tab or another program: the rights and the unread notices as they are now, asked
  // at most once a minute. After the idle limit above, which may just have ended the session.
  function comeBack() { if (me && !asking && !document.hidden && Math.abs(Date.now() - askedAt) >= 60000) ask(!trouble); }
  document.addEventListener("visibilitychange", comeBack);
  window.addEventListener("focus", comeBack);
})();
