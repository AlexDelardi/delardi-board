/* ===========================================================================
   The client's page, recomposed (13 Dec 2026)
   The page of 12 Dec was the old side sheet at full width: one long column. This is the same record laid out for the
   width it has.
   - The head is one band: Back and the number, the name and its chips, the figures that matter in the display face
     (lifetime spend, visits, last visit, birthday), and the actions (Call, Telegram, WhatsApp, Log contact, Add note).
     From 721 px there is no bar at the bottom; a phone keeps it for Log contact and Add note.
   - The Overview is a composition: Client (with Telegram in brief), Purchases, Notes and contacts in three columns
     from 1100 px (who · what they bought · what was said) with Personal data as one band under them, its groups
     side by side; two columns from 721 px (Client and Personal data: who · Purchases and the notes: what they bought,
     what was said), which end close to each other; one on a phone.
   - Nothing empty takes a row of its own: the personal groups that are not filled in fold into one row of "+" buttons.
   - What the old page listed at length (commercial figures, contact preferences, the questionnaire, the Telegram
     summary in full) is behind "Full record", a button beside the Client block's heading, closed until asked for.
   - A client marked do-not-contact has no Call / Telegram / WhatsApp on the page (mayReachOut): the banner says why.
   The forms are the ones the page had (personal.js, app.js): from 721 px they open in their block, on a phone as a
   panel from the bottom.
   ========================================================================= */
Object.assign(RU, {
  "since {y}": "с {y} года",
  "Visits": "Визиты",
  "On file since": "В базе с",
  "Notes and contacts": "Заметки и контакты",
  "No notes or contacts yet.": "Заметок и контактов пока нет.",
  "All history": "Вся история",
  "All {n} purchases": "Все покупки ({n})",
  "Latest purchases": "Последние покупки",
  "{n} more brands": "ещё брендов: {n}",
  "Full record": "Вся запись",
  "Commercial, contact, questionnaire, Telegram": "Коммерция, контакт, анкета, Telegram",
  "Commercial, contact, questionnaire": "Коммерция, контакт, анкета",
  "Likes": "Нравится",
  "Ring": "Кольцо",
  "Important date": "Важная дата",
  "Add: {what}": "Добавить: {what}",
  "Edit: {what}": "Изменить: {what}",
  "Missed requests": "Упущенные запросы",
  "{c} in · {b} out": "вх. {c} · исх. {b}",
  "since {d}": "с {d}",
  "last wrote {d}": "писал(а) {d}",
  "No purchases": "Покупок нет",
});

const MQ_WIDE = window.matchMedia("(min-width: 1100px)");
// Crossing 1100 px draws the page again in its other composition: the field being typed in keeps the focus and the caret.
function redrawKeepingFocus() {
  const d = $("#drawer"), a = document.activeElement;
  const held = a && d && d.contains(a) && a !== document.body ? a : null;
  const id = held && held.id, name = held && held.getAttribute("name"), value = held && held.value;
  let sel = null;
  try { if (held && typeof held.selectionStart === "number") sel = [held.selectionStart, held.selectionEnd]; } catch (e) { sel = null; }
  renderDrawer();
  if (!held || (document.activeElement && document.activeElement !== document.body && document.activeElement.id !== "drawer-title")) return;
  const again = (id && document.getElementById(id)) || (name ? [...d.querySelectorAll("[name]")].find((n) => n.getAttribute("name") === name && n.value === value) : null);
  if (!again || !d.contains(again)) return;
  again.focus({ preventScroll: true });
  try { if (sel && typeof again.setSelectionRange === "function") again.setSelectionRange(sel[0], sel[1]); } catch (e) { /* a field with no caret */ }
}
MQ_WIDE.addEventListener("change", () => { if (S.cardId) redrawKeepingFocus(); });

/* ------------------------------------------------------------------ the head */
// The contact buttons act on the first number that can be dialled; Log contact and Add note sit beside them from
// 721 px (a phone has them in its bar at the bottom: cardFoot).
// A client marked do-not-contact is not offered Call, Telegram or WhatsApp: not in the head, not beside a second
// number, and no number is a link. The banner on the Overview says why; Log contact and Add note stay. (One place, so it can be taken back.)
const mayReachOut = (c) => !(c && c.do_not_contact);
function canNoteOn(c) { return editable(c) || (canEdit() && c.record_state !== "merged"); }
function headPhone(data) {
  const p = cardPhones(data).find((x) => x.p.callable);
  return p ? p.p : null;
}
// short: "+ Contact", "+ Note" (an iPad's head, where the Russian for the full words would take a third row)
function noteButtons(c, short) {
  if (!canNoteOn(c)) return [];
  return [
    editable(c) ? el("button", { class: "btn log-contact", type: "button", disabled: S.busy ? true : null, onclick: logContactFromFoot,
      "aria-label": tr("Log contact") }, [el("span", { "aria-hidden": "true", text: "+" }), tr(short ? "Contact" : "Log contact")]) : null,
    el("button", { class: "btn primary add-note", type: "button", disabled: S.busy ? true : null, onclick: addNoteFromFoot,
      "aria-label": tr("Add note") }, [el("span", { "aria-hidden": "true", text: "+" }), tr(short ? "Note" : "Add note")]),
  ];
}
function headActions(data) {
  const p = headPhone(data);
  const notes = isPhone() ? [] : noteButtons(data.client, !MQ_WIDE.matches).filter(Boolean);
  const kids = [p && mayReachOut(data.client) ? phoneActions(p) : null, notes.length ? el("div", { class: "note-acts" }, notes) : null].filter(Boolean);
  return kids.length ? el("div", { class: "head-acts" }, kids) : null;
}
// A date in the display face: "21 Nov 2026"; the Russian form without its "г." and the month's full stop.
const figDate = (iso) => fmtDate(iso).replace(/\s*г\.$/, "").replace(".", "");
function figure(label, value, sub, title) {
  return el("div", { class: "fig" }, [
    el("dt", { text: label }),
    el("dd", { title: title || null }, [
      typeof value === "string" ? el("span", { class: "fig-n", text: value }) : value,
      sub ? el("span", { class: "fig-sub" }, [sub]) : null]),
  ]);
}
function birthdayFigure(c) {
  const conf = c.dob_confirmed;
  const val = conf || c.dob_colibri || c.dob_marketing;
  if (!val) return figure(tr("Birthday"), "—", tr("not on file"));
  const d = new Date(String(val).slice(0, 10) + "T00:00:00Z");
  const day = d.toLocaleDateString(LOC(), { day: "numeric", month: "long", timeZone: "UTC" });
  const n = nextBirthday(val);
  const when = n === 0 ? tr("today") : n === 1 ? tr("tomorrow") : n !== null && n <= 60 ? tr("in {n} days", { n }) : "";
  const sub = [when ? el("b", { class: "soon", text: when }) : null, when && !conf ? " · " : null, conf ? null : tr("not confirmed")].filter(Boolean);
  return figure(tr("Birthday"), day, sub.length ? el("span", {}, sub) : null);
}
function lastContactText(data) {
  const x = cardContacts(data)[0];
  return x ? { d: fmtDate(x.contacted_on), how: channelLabel(x.channel) + " · " + (who(x.by) || "—") } : null;
}
function headFigures(data) {
  const c = data.client, lines = data.transactions || [], figs = [];
  if (c.record_type !== "prospect" && lines.length) {
    const year = c.first_purchase_at ? String(c.first_purchase_at).slice(0, 4) : "";
    figs.push(figure(tr("Lifetime spend"), el("span", { class: "fig-n" }, [fmtUZS(c.lifetime_spend_uzs), S.discreet ? null : el("small", { text: " UZS" })]),
      year ? tr("since {y}", { y: year }) : null, fullUZS(c.lifetime_spend_uzs)));
    figs.push(figure(tr("Visits"), String(Number(c.purchase_occasions || 0)), c.rfm_segment ? trv(c.rfm_segment) : null));
    const lastDate = lines[0].sold_at;
    const same = lines.filter((l) => l.sold_at === lastDate && Number(l.qty) >= 0);
    const top = same.slice().sort((a, b) => Number(b.net_uzs || 0) - Number(a.net_uzs || 0))[0] || lines[0];
    figs.push(figure(tr("Last visit"), figDate(lastDate), [brandLabel(top.brand || "Unassigned"), catLabel(top.category || "Unassigned")].join(" · ") +
      (same.length > 1 ? " · " + tr("+{n} more", { n: same.length - 1 }) : "")));
  } else {
    figs.push(figure(tr("On file since"), c.created_at ? figDate(c.created_at) : "—", c.record_type === "prospect" ? tr("Prospect") : tr("No purchases")));
    const lc = lastContactText(data);
    figs.push(figure(tr("Last contact"), lc ? figDate(cardContacts(data)[0].contacted_on) : "—", lc ? lc.how : tr("none logged yet")));
  }
  figs.push(birthdayFigure(c));
  return el("dl", { class: "head-figs n" + figs.length }, figs);
}

/* ------------------------------------------------------------ the overview */
const ovCols = () => (MQ_WIDE.matches ? 3 : isPhone() ? 1 : 2);
Object.assign(S, { moreOpen: false });
// The heading reads only its name; what sits beside it (a count, the "Full record" button) is its neighbour, not its child.
function ovBlock(cls, title, aside, kids) {
  return el("section", { class: "drawer-section ov-block " + cls }, [
    el("div", { class: "ov-head" }, [el("h3", { text: title }), typeof aside === "string" ? el("span", { class: "aside", text: aside }) : aside || null]),
    ...kids.filter(Boolean)]);
}
const ovRow = (label, kids, cls) => el("div", { class: "ov-row" + (cls ? " " + cls : "") }, [el("dt", { text: label }), el("dd", {}, kids)]);

// Client: how to reach them and who looks after them.
function phoneRows(data) {
  const list = cardPhones(data).slice(0, 4), head = headPhone(data);
  if (!list.length) return [el("span", { class: "muted", text: tr("No number on file") })];
  return list.map(({ p, src }) => {
    const shown = phoneShown(p);
    // the first number's buttons are in the head; any other number keeps its own two, as quiet links
    const own = p.callable && head && p.digits !== head.digits && mayReachOut(data.client) ? el("span", { class: "ph-acts" }, [
      el("a", { class: "linkish", href: "https://t.me/" + p.e164, target: "_blank", rel: "noopener", "aria-label": tr("Write to {p} in Telegram", { p: shown }), text: "Telegram" }),
      el("a", { class: "linkish", href: "https://wa.me/" + p.digits, target: "_blank", rel: "noopener", "aria-label": tr("Write to {p} in WhatsApp", { p: shown }), text: "WhatsApp" }),
    ]) : null;
    return el("div", { class: "ph-row", "data-phone": p.digits }, [
      el("div", { class: "ph-line" }, [
        // do not contact: the number is there to read, not to tap
        p.callable && mayReachOut(data.client) ? el("a", { class: "ph-num", href: "tel:" + p.e164, "aria-label": tr("Call {p}", { p: shown }), text: shown }) : el("span", { class: "ph-num", text: shown }),
        own,
        el("span", { class: "ph-src", text: src.map((s) => tr(PHONE_SRC[s] || s)).join(" · ") }),
      ]),
      p.callable ? null : el("span", { class: "fsub", text: tr("Check this number: it looks like several run together.") }),
    ]);
  });
}
function ovClient(data, more) {
  const c = data.client;
  const owner = blank(c.client_owner) ? "—" : who(c.client_owner) + (ownerHasLeft(c.client_owner, c.owner_active) ? " (" + tr("has left") + ")" : "");
  const lc = lastContactText(data);
  const rows = [
    ovRow(tr("Phone"), phoneRows(data), "phones"),
    ovRow(tr("Owner"), [owner]),
    ovRow(tr("Last contact"), lc ? [lc.d + " ", el("span", { class: "sub", text: "· " + lc.how })] : [el("span", { class: "muted", text: tr("none logged yet") })]),
    !blank(c.brand_preference_raw) ? ovRow(tr("Brand preference"), [c.brand_preference_raw]) : null,
    !blank(c.contact_note) && !c.do_not_contact ? ovRow(tr("Contact note"), [c.contact_note]) : null,
    !blank(c.referred_by) ? ovRow(tr("Referred by"), [c.referred_by]) : null,
    c.added_by_hand && !blank(c.how_met) ? ovRow(tr("How we met"), [tr(c.how_met)]) : null,
    ...telegramRows(data),
  ];
  return ovBlock("ov-client", tr("Client"), more, [el("dl", { class: "ov-rows" }, rows.filter(Boolean))]);
}

// Personal data: one band under the columns, a cell for each group that is filled in, side by side; the groups that
// are empty are one row of "+" buttons.
function personalCells(data) {
  const c = data.client, p = personalOf(data), out = {};
  const line = (text, cls) => el("span", { class: cls || "pv", text });
  const sizes = [
    (p.ring_sizes || []).length ? tr("Ring") + " " + p.ring_sizes.map(numText).join(" · ") : null,
    p.wrist_cm != null ? tr("Wrist") + " " + tr("{n} cm", { n: numText(p.wrist_cm) }) : null,
    p.necklace_cm != null ? tr("Necklace") + " " + tr("{n} cm", { n: numText(p.necklace_cm) }) : null,
  ].filter(Boolean);
  if (sizes.length || !blank(p.sizes_note)) out.sizes = [...sizes.map((x) => line(x)), !blank(p.sizes_note) ? line(p.sizes_note, "fsub") : null];
  const picks = [pickLabels(METALS, p.metals), pickLabels(STONES, p.stones), pickLabels(STYLES, p.styles)].filter((x) => x.length).map((x) => x.join(", "));
  if (picks.length || !blank(p.fav_brands) || !blank(p.dislikes) || !blank(p.prefs_note)) out.prefs = [
    picks.length ? line(picks.join(" · ")) : null,
    !blank(p.fav_brands) ? line(tr("Likes") + ": " + p.fav_brands, "fsub") : null,
    !blank(p.dislikes) ? line(tr("Dislikes") + ": " + p.dislikes, "fsub") : null,
    !blank(p.prefs_note) ? line(p.prefs_note, "fsub") : null];
  const dl = datesOf(data);
  if (dl.length) out.dates = [el("ul", { class: "pdates" }, dl.map((d) => {
    const n = daysUntil(d), soon = n !== null && n <= 60 ? soonText(n) : "";
    return el("li", { "data-date": String(d.id) }, [
      el("div", { class: "pd1" }, [line(dateWhat(d)), el("span", { class: "fsub" }, [dateText(d), soon ? el("b", { class: "soon", text: " · " + soon }) : null])]),
      editable(c) ? el("button", { class: "btn sm subtle icon-btn dt-x", type: "button", "data-act": "dt-remove", "aria-label": tr("Remove") + ": " + dateWhat(d),
        title: tr("Remove"), disabled: S.busy ? true : null, onclick: () => removeDateAsk(d), text: "×" }) : null,
    ]);
  }))];
  if (!blank(p.address)) out.address = longText(p.address, "address");
  if (!blank(p.about)) out.about = longText(p.about, "about");
  return out;
}
const PERSONAL_ADD = { sizes: "Sizes", prefs: "Preferences", dates: "Important date", address: "Address", about: "About the client" };
function ovPersonal(data) {
  const c = data.client, p = personalOf(data), e = S.edit, can = editable(c);
  const editing = e && !sheetMode() ? (e.kind === "personal" ? e.group : e.kind === "impdate" ? "dates" : "") : "";
  const filled = personalCells(data);
  const start = (key) => (key === "dates" ? startEdit({ kind: "impdate", dkind: "", label: "", text: "" }) : startPersonal(key, data));
  const meta = { sizes: [p.sizes_by, p.sizes_at], prefs: [p.prefs_by, p.prefs_at], address: [p.address_by, p.address_at], about: [p.about_by, p.about_at] };
  const moreDates = datesOf(data).length < 12;
  const cells = PERSONAL_GROUPS.filter(([key]) => filled[key] && !(editing === key && key !== "dates")).map(([key, label]) => {
    const m = meta[key], by = m && m[0] ? tr("{by}, {d}", { by: who(m[0]), d: fmtDate(m[1]) }) : null;
    const add = key === "dates";                    // a date is added, the other groups are edited
    return el("div", { class: "pgroup", "data-group": key }, [
      el("dt", {}, [tr(label),
        can && !editing && (!add || moreDates) ? el("button", { class: "btn sm subtle row-edit", type: "button", "data-act": "edit-" + key, disabled: S.busy ? true : null,
          "aria-label": tr(add ? "Add: {what}" : "Edit: {what}", { what: tr(add ? PERSONAL_ADD[key] : label) }), onclick: () => start(key), text: tr(add ? "Add" : "Edit") }) : null]),
      el("dd", { title: by }, filled[key].filter(Boolean)),
    ]);
  });
  const adds = can && !editing ? PERSONAL_GROUPS.filter(([key]) => !filled[key]) : [];
  const kids = [
    editing ? personalFormFor(c) : null,
    cells.length ? el("dl", { class: "pgrid n" + cells.length }, cells) : null,
    adds.length ? el("div", { class: "ov-add", role: "group", "aria-label": tr("Personal data") }, adds.map(([key]) =>
      el("button", { class: "btn sm add-chip", type: "button", "data-act": "edit-" + key, disabled: S.busy ? true : null,
        "aria-label": tr("Add: {what}", { what: tr(PERSONAL_ADD[key]) }), onclick: () => start(key) },
        [el("span", { "aria-hidden": "true", text: "+" }), tr(PERSONAL_ADD[key])]))) : null,
  ];
  // nothing on file and nobody here who may add it (a viewer, a closed record): no block at all, not an empty one
  if (!kids.some(Boolean)) return null;
  return ovBlock("personal", tr("Personal data"), null, kids);
}

// Purchases: the brands as a ranked list with a thin bar each, then the latest lines. The bars and the order follow
// the amounts written beside them (net); the number of lines is text. With the amounts hidden (the eye) the bars
// would give them away, so they and the order follow the number of lines.
function purchaseNote(data) {
  const c = data.client, ch = tgChat(data);
  if (isTgLead(data)) return tr("A lead from the boutique's Telegram: in neither Colibri nor the questionnaire yet.") +
    (ch && ch.purchase_signal ? " " + tr("The chat suggests they have bought before, but no purchase matches in Colibri.") : "");
  if (c.added_by_hand) return tr("Added by the team: a prospect until Colibri brings a purchase.") + (c.how_met ? " " + tr("How we met") + ": " + tr(c.how_met) + "." : "");
  if (c.record_type === "prospect") return tr("A prospect: filled in the questionnaire, no purchase in Colibri yet.");
  return tr("No purchases on record.");
}
const OV_BRANDS = 5, OV_LINES = 5;
function ovPurchases(data) {
  const lines = data.transactions || [];
  if (!lines.length) return ovBlock("ov-purchases", tr("Purchases"), null, [el("p", { class: "muted glance-note", text: purchaseNote(data) })]);
  const r = data.rollup || { by_brand: {}, net: 0 };
  const byCount = !!S.discreet, size = ([, v]) => Math.max(0, Number(byCount ? v.lines : v.net) || 0);
  const brands = Object.entries(r.by_brand || {}).filter(([b]) => b !== "Unassigned")
    .sort((a, b) => size(b) - size(a) || b[1].net - a[1].net || b[1].lines - a[1].lines);
  const max = brands.reduce((m, x) => Math.max(m, size(x)), 0) || 1;
  const bars = brands.length ? el("ol", { class: "brand-bars" + (byCount ? " by-count" : ""), "aria-label": tr("Brands bought") }, brands.slice(0, OV_BRANDS).map(([b, v]) =>
    el("li", {}, [
      el("span", { class: "bn", text: brandLabel(b) }),
      el("span", { class: "bar", "aria-hidden": "true" }, [el("i", { style: "width:" + Math.max(4, Math.round(size([b, v]) / max * 100)) + "%" })]),
      el("span", { class: "amt", title: fullUZS(v.net), text: fmtUZS(v.net) }),
      el("span", { class: "n", text: "×" + v.lines }),
    ])).concat(brands.length > OV_BRANDS ? [el("li", { class: "more muted", text: tr("{n} more brands", { n: brands.length - OV_BRANDS }) })] : [])) : null;
  const latest = el("ul", { class: "ov-lines", "aria-label": tr("Latest purchases") }, lines.slice(0, OV_LINES).map((l) => {
    const ret = Number(l.qty) < 0;
    const catName = LANG === "ru" ? (l.cat_name_ru || l.cat_name_en) : (l.cat_name_en || l.cat_name_ru);
    return el("li", {}, [
      l.cat_thumb_url ? el("img", { class: "thumb", src: l.cat_thumb_url, alt: "", loading: "lazy", decoding: "async" }) : el("span", { class: "thumb none", "aria-hidden": "true" }),
      el("div", { class: "what" }, [
        el("span", { class: "item", text: catName || (blank(l.item) ? tr("No description in Colibri") : l.item) }),
        el("span", { class: "fsub", text: [brandLabel(l.brand || "Unassigned"), catLabel(l.category || "Unassigned"), fmtDate(l.sold_at)].join(" · ") })]),
      el("span", { class: "amt" + (ret ? " ret" : ""), title: fullUZS(l.net_uzs), text: fmtUZS(l.net_uzs) }),
    ]);
  }));
  return ovBlock("ov-purchases", tr("Purchases"), pl(lines.length, "line") + " · " + fmtUZS(r.net) + (S.discreet ? "" : " UZS"), [
    bars, latest,
    el("button", { type: "button", class: "linkish ov-link", "data-act": "all-purchases", onclick: () => setCardTab("purchases") },
      [tr("All {n} purchases", { n: lines.length }), el("span", { "aria-hidden": "true", text: "→" })]),
  ]);
}

// Notes and contacts: one line of time, the newest first. Five until asked for all.
const OV_TIMELINE = 5;
function timelineItems(data) {
  const notes = (data.events || []).filter((e) => e.client_id && e.action === "note" && !blank(e.note))
    .map((e) => ({ kind: "note", on: String(e.at).slice(0, 10), at: e.at, text: e.note, by: who(e.actor) }));
  const contacts = cardContacts(data).map((x) => ({ kind: "contact", on: x.contacted_on, at: x.contacted_on, text: x.note, by: who(x.by) || "—", x }));
  return notes.concat(contacts).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : a.kind === b.kind ? (a.at < b.at ? 1 : -1) : a.kind === "note" ? -1 : 1));
}
function ovTimeline(data) {
  const c = data.client, e = S.edit, all = timelineItems(data);
  const form = e && !sheetMode() ? (e.kind === "logcontact" ? contactLogForm(c, e) : e.kind === "note" ? noteForm(e) : null) : null;
  const shown = S.ctAll ? all : all.slice(0, OV_TIMELINE);
  const list = shown.length ? el("ul", { class: "timeline clog" + (S.ctAll ? " all" : "") }, shown.map((t) => {
    const x = t.x;
    return el("li", { class: t.kind, "data-contact": x ? String(x.id) : null }, [
      el("div", { class: "cl1" }, [el("b", { text: fmtDate(t.on) }), " · " + (x ? channelLabel(x.channel) : tr("Note")) + " · " + t.by]),
      !blank(t.text) ? el("div", { class: "cnote", text: t.text }) : null,
      x && x.logged_by && x.logged_by !== x.by ? el("div", { class: "cmeta muted", text: tr("logged by {by}", { by: who(x.logged_by) }) }) : null,
      x && x.can_remove && editable(c) ? el("div", { class: "actions" }, [el("button", { class: "btn sm subtle", type: "button", "data-act": "ct-remove", disabled: S.busy ? true : null,
        onclick: () => removeContactAsk(x), text: tr("Remove") })]) : null,
    ]);
  })) : (form ? null : el("p", { class: "muted ov-none", text: tr("No notes or contacts yet.") }));
  const links = all.length ? el("div", { class: "ov-links" }, [
    all.length > OV_TIMELINE ? el("button", { type: "button", class: "linkish show-all", onclick: () => { S.ctAll = !S.ctAll; renderDrawer(); },
      text: S.ctAll ? tr("Show fewer") : tr("Show all {n}", { n: all.length }) }) : null,
    el("button", { type: "button", class: "linkish ov-link", "data-act": "all-history", onclick: () => setCardTab("history") },
      [tr("All history"), el("span", { "aria-hidden": "true", text: "→" })]),
  ]) : null;
  return ovBlock("contact-log", tr("Notes and contacts"), null, [form, list, links]);
}

// Telegram in brief, as rows of the Client block; the summary in full is in "Full record".
function telegramRows(data) {
  const t = tgData(data), ch = t.chats[0], c = data.client, open = openMissed(data), out = [];
  const n = (v) => Number(v || 0);
  if (ch) {
    const top = [blank(ch.segment) ? null : tr(ch.segment), blank(ch.language) ? null : tr(ch.language)].filter(Boolean).join(" · ");
    const last = ch.last_client_message || ch.last_contact;
    const row = ovRow(tr("Telegram"), [
      top || tr("In Telegram"),
      ch.first_contact ? el("span", { class: "fsub", text: tr("since {d}", { d: fmtDate(ch.first_contact) }) }) : null,
      last ? el("span", { class: "fsub", text: tr("last wrote {d}", { d: fmtDate(last) }) }) : null,
      el("span", { class: "fsub", text: tr("{c} in · {b} out", { c: n(ch.messages_from_client), b: n(ch.messages_from_boutique) }) }),
    ], "tg-brief");
    row.title = tr("{c} from the client · {b} from the boutique", { c: n(ch.messages_from_client), b: n(ch.messages_from_boutique) }) + " · " + tr("summary of {d}", { d: fmtDate(ch.as_of) });
    out.push(row);
  } else if (t.suggested.length && !recordClosed(c)) {
    out.push(ovRow(tr("Telegram"), [tr("A Telegram chat may belong to this client. See Clean-up.") + " ",
      el("button", { type: "button", class: "linkish", onclick: () => setCardTab("cleanup"), text: tr("Clean-up") })], "tg-brief"));
  }
  if (open.length) out.push(ovRow(tr("Missed requests"), [tr("{n} open", { n: open.length }) + " ",
    el("button", { type: "button", class: "linkish", onclick: () => setCardTab("purchases"), text: tr("Show") })], "tg-missed"));
  return out;
}

// What the old page listed at length, closed until asked for: the commercial figures, the contact preferences, the
// questionnaire, the Telegram summary in full. Its switch is a button beside the Client block's heading (on a phone,
// the page's last line); what it opens is a band under everything. The switch keeps the focus when it is pressed. A form that lives in it (the owner, the contact preferences) opens it.
const moreIsOpen = () => S.moreOpen || !!(S.edit && (S.edit.kind === "owner" || S.edit.kind === "contact"));
function ovMoreBtn(data) {
  const open = moreIsOpen();
  return el("button", { type: "button", class: "ov-more-btn" + (open ? " open" : ""), "aria-expanded": open ? "true" : "false", "aria-controls": open ? "ov-more" : null,
    title: tr(tgChat(data) ? "Commercial, contact, questionnaire, Telegram" : "Commercial, contact, questionnaire"),
    onclick: () => {
      S.moreOpen = !open; renderDrawer();
      const sw = $("#drawer .ov-more-btn"); if (sw) sw.focus({ preventScroll: true });
      const b = $("#ov-more"); if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest" });
    } }, [
    el("span", { class: "t", text: tr("Full record") }),
    el("span", { class: "car", "aria-hidden": "true", text: open ? "▴" : "▾" }),
  ]);
}
function ovMoreBody(data) {
  const c = data.client;
  if (!moreIsOpen()) return null;
  return el("div", { class: "ov-more-body", id: "ov-more" }, [sectionCommercial(c), sectionContact(c), sectionQuestionnaire(c), sectionTelegram(data)].filter(Boolean));
}
function sectionOverview(data) {
  const c = data.client, n = ovCols();
  const more = ovMoreBtn(data);
  const b = { client: ovClient(data, n > 1 ? more : null), purchases: ovPurchases(data), notes: ovTimeline(data), personal: ovPersonal(data) };
  // three columns with Personal data as a band under them; two columns with it under Client (who · what they bought
  // and what was said: the two end close to each other); one column
  const cols = n === 3 ? [[b.client], [b.purchases], [b.notes]]
    : n === 2 ? [[b.client, b.personal], [b.purchases, b.notes]]
    : [[b.client, b.notes, b.purchases, b.personal]];
  return [
    c.do_not_contact ? el("div", { class: "banner critical dnc-banner", role: "note" }, [
      el("b", { text: tr("Do not contact") }), c.contact_note ? el("span", { text: " — " + c.contact_note }) : null]) : null,
    el("div", { class: "ov cols-" + n, "aria-label": tr("At a glance") }, cols.map((col) => el("div", { class: "ov-col" }, col.filter(Boolean)))),
    n === 3 ? b.personal : null,
    n === 1 ? el("div", { class: "ov-more" }, [more]) : null,
    ovMoreBody(data),
  ].filter(Boolean);
}

// A long address or "About the client" shows four lines and a "Show all" under it (everyone can read the rest, a viewer
// too); which ones are open is kept for the client on screen. The button appears only when the text is cut.
function longText(text, key) {
  S.ptOpen = S.ptOpen && S.ptOpen.id === S.cardId ? S.ptOpen : { id: S.cardId, keys: {} };
  const open = !!S.ptOpen.keys[key];
  const body = el("span", { class: "pv ptext" + (open ? " open" : ""), text });
  const btn = el("button", { class: "btn sm subtle pt-more", type: "button", "data-more": key, "aria-expanded": open ? "true" : "false",
    hidden: open ? null : true, text: open ? tr("Show fewer") : tr("Show all"),
    onclick: () => { S.ptOpen.keys[key] = !open; renderDrawer(); const b = document.querySelector('.pt-more[data-more="' + key + '"]'); if (b) b.focus(); } });
  if (!open) requestAnimationFrame(() => { if (body.scrollHeight > body.clientHeight + 1) btn.hidden = false; });
  return [body, btn];
}
