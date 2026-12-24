/* ===========================================================================
   A client's page: its head and the Overview (24 Dec 2026, mockup crm.html, guideline v4)
   - The head: Back and the number; the name with ONE state (headState); the figures, their unit in the label; the
     buttons. Log contact is the main one; Call, Telegram and WhatsApp act on the first number that can be dialled. A
     phone has Call, Telegram and Log contact in its bar at the bottom (cardFoot, record.js), WhatsApp and Add note here.
   - The Overview: Client, Purchases, Notes and contacts, each a frame: one column to 720 px, two to 1023 (Purchases over
     the notes), three from 1024. A note or a contact being written takes the whole width over them. Under them Personal
     data, a band filled with the card tint, its empty groups one row of "+" buttons, and the Full record, a frame that
     stays closed until asked for.
   - A client marked do-not-contact has no Call, Telegram or WhatsApp on the page (mayReachOut): the band says why.
   The forms are personal.js's and record.js's: from 721 px they open in their block, on a phone as a panel from the bottom.
   ========================================================================= */
Object.assign(RU, {
  "Visits · segment": "Визиты · сегмент",
  "Visits": "Визиты",
  "Class and stage": "Класс и цикл",
  "Preferred contact": "Способ связи",
  "Brands": "Бренды",
  "Latest": "Последние",
  "On file since": "В базе с",
  "Notes and contacts": "Заметки и контакты",
  "No notes or contacts yet.": "Заметок и контактов пока нет.",
  "All history": "Вся история",
  "All {n} purchases": "Все покупки ({n})",
  "{n} more brands": "ещё брендов: {n}",
  "Full record": "Вся запись",
  "Commercial, contact, questionnaire, Telegram": "Покупки, контакт, анкета, Telegram",
  "Commercial, contact, questionnaire": "Покупки, контакт, анкета",
  "Likes": "Нравится",
  "Important date": "Важная дата",
  "Add: {what}": "Добавить: {what}",
  "Edit: {what}": "Изменить: {what}",
  "{c} in · {b} out": "вх. {c} · исх. {b}",
  "since {d}": "с {d}",
  "last wrote {d}": "писал(а) {d}",
});

const MQ_WIDE = window.matchMedia("(min-width: 1024px)");
// Crossing 1024 px draws the page again in its other composition; what had the cursor keeps it (renderDrawer).
MQ_WIDE.addEventListener("change", () => { if (S.cardId) renderDrawer(); });

/* ------------------------------------------------------------------ the head */
// A client marked do-not-contact is not offered Call, Telegram or WhatsApp: not in the head, not in a phone's bar, not
// beside a second number, and no number is a link. The band under the tabs says why (dncBand); Log contact and Add note stay. (One place, so it can be taken back.)
// Nor is a record that is merged or deleted: its number and its wishes may be old. A merged one leads to the record that is kept (keptBtn).
const isClosed = (c) => ["merged", "deleted", "to_delete"].includes(c.record_state);
const mayReachOut = (c) => !(c && (c.do_not_contact || isClosed(c)));
const keptBtn = (c) => (c.record_state === "merged" && c.merged_into ? el("a", { class: "btn primary kept", href: "#" + c.merged_into, text: tr("Open {id}", { id: c.merged_into }) }) : null);
function canNoteOn(c) { return editable(c) || (canEdit() && c.record_state !== "merged"); }
function headPhone(data) {
  const p = cardPhones(data).find((x) => x.p.callable);
  return p ? p.p : null;
}
const dncBand = (c) => (c.do_not_contact ? el("div", { class: "dnc-banner", role: "note" }, [
  el("b", { text: tr("Do not contact") }), c.contact_note ? el("span", { text: c.contact_note }) : null]) : null);
// The one state beside the name: closed for good, set aside (in its own words), do not contact, else what kind of client.
function headState(data) {
  const c = data.client, why = blank(c.state_reason) ? "" : " · " + c.state_reason;
  if (c.record_state === "merged") return el("a", { class: "state-link", href: "#" + c.merged_into }, [chip(tr("Merged into {id}", { id: c.merged_into }))]);
  if (c.record_state === "deleted" || c.record_state === "to_delete") return chip(STATUS.deleted.label, tr("Deleted") + why);
  if (c.record_state === "parked") return chip(STATUS.set_aside.label, tr("Set aside") + why);
  if (c.do_not_contact) return chip("Do not contact", null, "dnc");
  if (isTgLead(data)) return chip(STATUS.lead.label);
  return blank(c.rfm_segment) ? null : chip(c.rfm_segment, trv(c.rfm_segment));
}
const contactBtn = (c) => (editable(c) ? el("button", { class: "btn primary log-contact", type: "button", disabled: S.busy ? true : null, onclick: logContactFromFoot, text: tr("Log contact") }) : null);
const noteBtn = (c) => (canNoteOn(c) ? el("button", { class: "btn quiet add-note", type: "button", disabled: S.busy ? true : null, onclick: addNoteFromFoot, text: tr("Add note") }) : null);
function headActions(data) {
  const c = data.client, p = headPhone(data), reach = p && mayReachOut(c) ? contactLinks(p) : [];
  // Call and Telegram are in a phone's bar
  const links = isPhone() ? reach.slice(2) : reach, own = [noteBtn(c), isPhone() ? null : contactBtn(c) || keptBtn(c)].filter(Boolean);
  if (!links.length && !own.length) return null;
  return el("div", { class: "head-acts" }, [links.length ? el("div", { class: "ph-acts" }, links) : null, own.length ? el("div", { class: "note-acts" }, own) : null]);
}
const figure = (label, value) => el("div", { class: "fig" }, [el("dt", { text: label }), el("dd", { class: "fig-n", text: value })]);
const birthdayOf = (c) => c.dob_confirmed || c.dob_colibri || c.dob_marketing;
function headFigures(data) {
  const c = data.client, lines = data.transactions || [], figs = [], born = birthdayOf(c);
  if (c.record_type !== "prospect" && lines.length) {
    figs.push(figure(tr("Lifetime spend") + ", " + SUM_UNIT(), fmtSum(c.lifetime_spend_uzs, false)));
    const n = String(Number(c.purchase_occasions || 0));
    figs.push(c.rfm_segment ? figure(tr("Visits · segment"), n + " · " + trv(c.rfm_segment)) : figure(tr("Visits"), n));
    figs.push(figure(tr("Last visit"), fmtDate(lines[0].sold_at)));
  } else {
    const last = cardContacts(data)[0];
    figs.push(figure(tr("On file since"), fmtDate(c.created_at)));
    figs.push(figure(tr("Last contact"), last ? fmtDate(last.contacted_on) : "—"));
  }
  figs.push(figure(tr("Birthday"), born ? dayText(Number(String(born).slice(8, 10)), Number(String(born).slice(5, 7))) : "—"));
  return el("dl", { class: "head-figs n" + figs.length }, figs);
}

/* ------------------------------------------------------------ the overview */
const ovCols = () => (MQ_WIDE.matches ? 3 : isPhone() ? 1 : 2);
Object.assign(S, { moreOpen: false });
// A frame of the client's page: its heading reads only its name; what sits beside it (a count, a button) is its neighbour.
const cardBlock = (cls, title, aside, kids) => frame(title ? el("h3", { class: "h2", text: title }) : null, aside, kids.filter(Boolean), cls);
const ovBlock = (cls, title, aside, kids) => cardBlock("ov-block " + cls, title, aside, kids);
// wide: takes the frame's whole width where it has two columns of facts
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
      ]),
      el("div", { class: "ph-src", text: src.map((s) => tr(PHONE_SRC[s] || s)).join(" · ") }),
      own,
      p.callable ? null : el("span", { class: "fsub", text: tr("Check this number: it looks like several run together.") }),
    ]);
  });
}
function lastContactKids(data) {
  const x = cardContacts(data)[0];
  if (!x) return [el("span", { class: "muted", text: tr("none logged yet") })];
  return [fmtDate(x.contacted_on), el("span", { class: "fsub", text: channelLabel(x.channel) + " · " + (who(x.by) || "—") })];
}
// The birthday itself is in the head; here what is to be known about it: that it is near, or that nobody has confirmed it.
function birthdayKids(c) {
  const born = birthdayOf(c), when = born ? soonText(nextBirthday(born)) : "";
  return [when ? el("b", { class: "soon", text: when }) : null, born && !c.dob_confirmed ? el("span", { class: when ? "fsub" : null, text: tr("not confirmed") }) : null].filter(Boolean);
}
function ovClient(data) {
  const c = data.client, born = birthdayKids(c);
  const owner = blank(c.client_owner) ? "—" : who(c.client_owner) + (ownerHasLeft(c.client_owner, c.owner_active) ? " (" + tr("has left") + ")" : "");
  const kind = [c.abc_class, blank(c.lifecycle_status) ? null : trv(c.lifecycle_status)].filter(Boolean).join(" · ");
  const row = (label, v, cls) => (blank(v) ? null : ovRow(tr(label), [v], cls));
  const rows = [
    ovRow(tr("Phone"), phoneRows(data), "phones wide"),
    ovRow(tr("Owner"), [owner]),
    ovRow(tr("Last contact"), lastContactKids(data)),
    row("Class and stage", kind),
    born.length ? ovRow(tr("Birthday"), born) : null,
    row("Brand preference", c.brand_preference_raw),
    c.do_not_contact ? null : row("Contact note", c.contact_note, "wide"),
    row("Referred by", c.referred_by),
    c.added_by_hand && !blank(c.how_met) ? ovRow(tr("How we met"), [tr(c.how_met)]) : null,
    ...telegramRows(data),
    mayReachOut(c) ? row("Preferred contact", c.channel_raw) : null,      // the questionnaire's own answer stays in the full record
    c.related_party ? ovRow(tr("Related party"), [tr("Yes — kept out of retail figures")]) : null,
  ];
  // where the frame has two columns, a short fact with no short one beside it takes the whole line
  const shown = rows.filter(Boolean), wide = (n) => !n || n.classList.contains("wide");
  for (let i = 0; i < shown.length; i++) {
    if (wide(shown[i])) continue;
    if (wide(shown[i + 1])) shown[i].classList.add("wide"); else i++;
  }
  return ovBlock("ov-client", tr("Client"), el("button", { type: "button", class: "linkish", "data-act": "full-record", onclick: () => openMore(true), text: tr("Full record") }),
    [el("dl", { class: "ov-rows" }, shown)]);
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
  return el("section", { class: "personal" }, [el("h3", { class: "h2", text: tr("Personal data") }), ...kids.filter(Boolean)]);
}

// Purchases: the brands as a ranked list with a thin bar each, then the latest lines. The bars and the order follow
// the amounts written beside them (net); the number of lines is text. With the amounts hidden the bars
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
// A purchase's piece: the Catalogue's name in the page's language where the line is matched, else Colibri's text.
const pieceName = (l) => (LANG === "ru" ? l.cat_name_ru || l.cat_name_en : l.cat_name_en || l.cat_name_ru) || (blank(l.item) ? tr("No description in Colibri") : l.item);
const pieceThumb = (l) => (l.cat_thumb_url ? el("img", { class: "thumb", src: l.cat_thumb_url, alt: "", loading: "lazy", decoding: "async" }) : el("span", { class: "thumb none", "aria-hidden": "true" }));
function ovPurchases(data) {
  const lines = data.transactions || [];
  if (!lines.length) return ovBlock("ov-purchases", tr("Purchases"), null, [el("p", { class: "muted glance-note", text: purchaseNote(data) })]);
  const r = data.rollup || { by_brand: {}, net: 0 };
  const byCount = !!S.discreet, size = ([, v]) => Math.max(0, Number(byCount ? v.lines : v.net) || 0);
  const brands = Object.entries(r.by_brand || {}).filter(([b]) => b !== "Unassigned")
    .sort((a, b) => size(b) - size(a) || b[1].net - a[1].net || b[1].lines - a[1].lines);
  const max = brands.reduce((m, x) => Math.max(m, size(x)), 0) || 1;
  const sub = (text, unit) => el("h4", { class: "ov-sub" }, [tr(text), unit ? el("span", { text: SUM_UNIT() }) : null]);
  const bars = brands.length ? el("ol", { class: "brand-bars" + (byCount ? " by-count" : ""), "aria-label": tr("Brands bought") }, brands.slice(0, OV_BRANDS).map(([b, v]) =>
    el("li", {}, [
      el("span", { class: "bn", text: brandLabel(b) }),
      byCount ? el("span", { class: "n", text: "×" + v.lines }) : null,
      el("span", { class: "amt", text: fmtSum(v.net, false) }),
      el("span", { class: "bar", "aria-hidden": "true" }, [el("i", { style: "width:" + Math.max(4, Math.round(size([b, v]) / max * 100)) + "%" })]),
    ])).concat(brands.length > OV_BRANDS ? [el("li", { class: "more muted", text: tr("{n} more brands", { n: brands.length - OV_BRANDS }) })] : [])) : null;
  const shown = lines.slice(0, OV_LINES), tickets = shown.map((l) => ticketLink(l, true));
  const latest = el("ul", { class: "ov-lines" + (tickets.some(Boolean) ? " with-tickets" : "") }, shown.map((l, i) => el("li", { class: tickets[i] ? "tk" : null }, [
    pieceThumb(l),
    el("div", { class: "item", text: pieceName(l) }),
    el("div", { class: "fsub", text: [brandLabel(l.brand || "Unassigned"), catLabel(l.category || "Unassigned"), fmtDate(l.sold_at)].join(" · ") }),
    el("div", { class: "amt", text: fmtSum(l.net_uzs, false) }),
    tickets[i],
  ])));
  return ovBlock("ov-purchases", tr("Purchases"), pl(lines.length, "line") + " · " + fmtSum(r.net), [
    bars ? sub("Brands", true) : null, bars, sub("Latest", !bars), latest,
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
      el("div", { class: "cl1" }, [el("span", { class: "on", text: fmtDate(t.on) }), " · ", el("b", { text: x ? channelLabel(x.channel) : tr("Note") }), " · " + t.by]),
      ...(blank(t.text) ? [] : S.ctAll ? [el("div", { class: "cnote", text: t.text })] : longText(t.text, x ? "contact-" + x.id : "note-" + t.at, "cnote")),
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
  return ovBlock("contact-log" + (form ? " writing" : ""), tr("Notes and contacts"), null, [form, el("div", {}, [list, links])]);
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
      el("span", { class: "fsub", text: [ch.first_contact ? tr("since {d}", { d: fmtDate(ch.first_contact) }) : null, last ? tr("last wrote {d}", { d: fmtDate(last) }) : null,
        tr("{c} in · {b} out", { c: n(ch.messages_from_client), b: n(ch.messages_from_boutique) })].filter(Boolean).join(" · ") }),
    ], "tg-brief wide");
    row.title = tr("{c} from the client · {b} from the boutique", { c: n(ch.messages_from_client), b: n(ch.messages_from_boutique) }) + " · " + tr("summary of {d}", { d: fmtDate(ch.as_of) });
    out.push(row);
  } else if (t.suggested.length && !recordClosed(c)) {
    out.push(ovRow(tr("Telegram"), [tr("A Telegram chat may belong to this client: see Details.") + " ",
      el("button", { type: "button", class: "linkish", onclick: () => setCardTab("cleanup"), text: tr("Details") })], "tg-brief wide"));
  }
  if (open.length) out.push(ovRow(tr("Missed requests"), [el("span", { text: tr("{n} open", { n: open.length }) }),
    el("button", { type: "button", class: "linkish", onclick: () => setCardTab("purchases"), text: tr("Show") })], "tg-missed wide"));
  return out;
}

// The full record: the commercial figures, the contact preferences, the questionnaire, the Telegram summary, in a frame
// closed until asked for. Its heading is its switch, which keeps the focus; "Full record" beside Client opens it too. A form that lives in it (the owner, the contact preferences) opens it.
const moreIsOpen = () => S.moreOpen || !!(S.edit && (S.edit.kind === "owner" || S.edit.kind === "contact"));
function openMore(on) {
  S.moreOpen = on; renderDrawer();
  const sw = $("#drawer .ov-more-btn"); if (sw) sw.focus({ preventScroll: true });
  if (on && sw) sw.closest(".frame").scrollIntoView({ block: "start" });
}
function ovMore(data) {
  const c = data.client, open = moreIsOpen();
  const sw = el("h3", {}, [el("button", { type: "button", class: "ov-more-btn", "aria-expanded": open ? "true" : "false", "aria-controls": open ? "ov-more" : null, onclick: () => openMore(!open) }, [
    el("span", { class: "h2 t", text: tr("Full record") }),
    el("span", { class: "aside", text: tr(tgChat(data) ? "Commercial, contact, questionnaire, Telegram" : "Commercial, contact, questionnaire") }),
    el("span", { class: "car", "aria-hidden": "true", text: open ? "▴" : "▾" })])]);
  const col = (...kids) => el("div", {}, kids.filter(Boolean));
  return cardBlock("ov-more" + (open ? " open" : ""), null, null, [sw,
    open ? el("div", { class: "ov-more-body" + (S.edit && ["owner", "contact"].includes(S.edit.kind) ? " writing" : ""), id: "ov-more" }, [col(sectionCommercial(c), sectionContact(c)), col(sectionQuestionnaire(c), sectionTelegram(data))]) : null]);
}
function sectionOverview(data) {
  const c = data.client, n = ovCols(), notes = ovTimeline(data), lift = notes.classList.contains("writing");
  const b = [ovClient(data), ovPurchases(data)].concat(lift ? [] : [notes]);
  const cols = n === 3 || lift ? b.map((x) => [x]) : n === 2 ? [[b[0]], b.slice(1)] : [b];
  return [
    lift ? notes : null,
    el("div", { class: "ov cols-" + n + (lift ? " two" : ""), role: "group", "aria-label": tr("At a glance") }, cols.map((col) => el("div", { class: "ov-col" }, col))),
    ovPersonal(data),
    ovMore(data),
  ].filter(Boolean);
}

// A long address, "About the client" or a note shows four lines and a "Show all" under it (everyone can read the rest, a viewer
// too); which ones are open is kept for the client on screen. The button appears only when the text is cut (markCut).
function longText(text, key, cls) {
  S.ptOpen = S.ptOpen && S.ptOpen.id === S.cardId ? S.ptOpen : { id: S.cardId, keys: {} };
  const open = !!S.ptOpen.keys[key];
  const body = el("span", { class: (cls || "pv ptext") + (open ? " open" : ""), text });
  const btn = el("button", { class: "btn sm subtle pt-more", type: "button", "data-more": key, "aria-expanded": open ? "true" : "false",
    hidden: open ? null : true, text: open ? tr("Show fewer") : tr("Show all"),
    onclick: () => { S.ptOpen.keys[key] = !open; renderDrawer(); const b = document.querySelector('.pt-more[data-more="' + key + '"]'); if (b) b.focus(); } });
  if (!open) requestAnimationFrame(markCut);
  return [body, btn];
}
function markCut() {
  document.querySelectorAll('#drawer .pt-more[aria-expanded="false"]').forEach((b) => { const n = b.previousElementSibling; b.hidden = n.scrollHeight <= n.clientHeight + 1; });
}
window.addEventListener("resize", markCut);
