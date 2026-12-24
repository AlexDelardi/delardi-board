/* ===========================================================================
   The Telegram part of Insights: the leads by when they last wrote, and the missed demand by kind, by brand we don't carry
   and by year. The chats on a client's page are in telegram.js.
   ========================================================================= */
Object.assign(RU, {
  "Telegram: leads and missed demand": "Telegram: лиды и упущенный спрос",
  "Chats in the summary": "Чатов в сводке",
  "{n} linked to a record": "связано с записями: {n}",
  "Chats to confirm": "Чаты на подтверждение",
  "may be a client in the file": "возможно, клиент из базы",
  "Open missed requests": "Открытые упущенные запросы",
  "{n} people · {f} in the file": "людей: {n} · в базе: {f}",
  "Leads from Telegram": "Лиды из Telegram",
  "{total} people wrote to the boutique on Telegram but are in neither Colibri nor the questionnaire. By the chat, {buyers} of them have bought before.": "{total} человек писали бутику в Telegram, но их нет ни в Colibri, ни в анкете. По переписке {buyers} из них уже покупали.",
  "Bought before, by the chat": "Уже покупали, по переписке",
  "Wrote in the last 30 days": "Писали за последние 30 дней",
  "Wrote 31–180 days ago": "Писали 31–180 дней назад",
  "Wrote more than 180 days ago": "Писали более 180 дней назад",
  "Open the {n} leads": "Открыть лиды ({n})",
  "What clients asked for and did not get": "Что клиенты просили и не получили",
  "{total} times between {a} and {b} a client asked for something the boutique could not offer, or waited more than a day for a reply: {clients} people, {in_file} of them in the client file.": "{total} раз с {a} по {b} клиент просил то, чего бутик не мог предложить, или ждал ответа больше суток: {clients} человек, из них в базе — {in_file}.",
  "{n} · {c} people": "{n} · людей: {c}",
  "Click a bar to open the records in the file.": "Нажмите на полосу, чтобы открыть записи из базы.",
  "Brands asked for that we don't carry": "Бренды, которых у нас нет, но их спрашивали",
  "Bvlgari watches are carried; the jewellery is not.": "Часы Bvlgari у нас есть, украшений — нет.",
  "Requests and slow replies by year": "Запросы и медленные ответы по годам",
  "Requests we could not meet": "Запросы, которые не смогли выполнить",
  "Replies after more than a day": "Ответы позже чем через сутки",
  "Kind": "Тип",
  "Requests": "Запросы",
  "People": "Люди",
  "In the file": "В базе",
  "Year": "Год",
  "Brand": "Бренд",
  "Telegram chats to confirm": "Чаты Telegram на подтверждение",
});
const MISSED_KIND_SHORT = { ...MISSED_KIND, not_carried: "Brand we don't carry" };
function telegramInsights(t) {
  if (!t || !t.chats) return [];
  const L = t.leads || {}, M = t.missed || {};
  const leadDrill = () => drill({ status: "lead" }, "", "");
  const scoreboard = el("div", { class: "scoreboard tg-kpis" }, [
    tile({ label: tr("Chats in the summary"), val: String(num(t.chats)), sub: tr("{n} linked to a record", { n: num(t.linked) }) }),
    tile({ label: tr("Telegram leads"), val: String(num(L.total)), sub: tr("Bought before, by the chat") + ": " + num(L.buyers), onclick: leadDrill }),
    tile({ label: tr("Chats to confirm"), tone: num(t.to_confirm) ? "warning" : null, val: String(num(t.to_confirm)), sub: tr("may be a client in the file"),
      onclick: () => drill({ attention: "telegram_to_confirm" }, tr("Telegram chats to confirm"), "") }),
    tile({ label: tr("Open missed requests"), tone: num(M.open) ? "serious" : null, val: String(num(M.open)),
      sub: tr("{n} people · {f} in the file", { n: num(M.clients), f: num(M.in_file) }),
      onclick: () => drill({ missed: "any" }, tr("Missed requests"), "") }),
  ]);
  const leadItems = [
    ["buyers", "Bought before, by the chat"], ["hot", "Wrote in the last 30 days"],
    ["warm", "Wrote 31–180 days ago"], ["cold", "Wrote more than 180 days ago"],
  ].map(([k, l]) => ({ label: tr(l), value: num(L[k]), valueText: String(num(L[k])), tip: String(num(L[k])), tipLabel: tr(l), aria: tr(l) + ": " + num(L[k]) }));
  const leads = card(tr("Leads from Telegram"), null, [
    lede(tr("{total} people wrote to the boutique on Telegram but are in neither Colibri nor the questionnaire. By the chat, {buyers} of them have bought before.",
      { total: num(L.total), buyers: num(L.buyers) })),
    barList(leadItems),
    el("p", { class: "note", text: tr("Each lead is counted once: those who bought first, the rest by when they last wrote.") + " " +
      tr("{n} have a phone number. Days are counted to today; the summary is as of {d}.", { n: num(L.with_phone), d: fmtDate(t.as_of) }) }),
    el("div", { class: "actions" }, [el("button", { class: "btn sm", type: "button", onclick: leadDrill, text: tr("Open the {n} leads", { n: num(L.total) }) })]),
  ]);
  const kinds = (t.by_kind || []).slice();
  const missed = card(tr("What clients asked for and did not get"), tr("Click a bar to open the records in the file."), [
    lede(tr("{total} times between {a} and {b} a client asked for something the boutique could not offer, or waited more than a day for a reply: {clients} people, {in_file} of them in the client file.",
      { total: num(M.total), a: fmtDate(M.first), b: fmtDate(M.last), clients: num(M.clients), in_file: num(M.in_file) })),
    barList(kinds.map((k) => ({ label: tr(MISSED_KIND_SHORT[k.kind] || k.kind), value: num(k.requests),
      valueText: tr("{n} · {c} people", { n: num(k.requests), c: num(k.clients) }), tip: String(num(k.requests)), tipLabel: tr(MISSED_KIND[k.kind] || k.kind),
      aria: tr(MISSED_KIND[k.kind] || k.kind) + ": " + num(k.requests),
      onclick: num(k.in_file) ? () => drill({ missed: k.kind }, tr(MISSED_KIND[k.kind] || k.kind), "") : null }))),
    numbers([tr("Kind"), tr("Requests"), tr("People"), tr("In the file")], kinds.map((k) => [tr(MISSED_KIND_SHORT[k.kind] || k.kind), String(num(k.requests)), String(num(k.clients)), String(num(k.in_file))])),
  ]);
  const nc = t.not_carried || [];
  const brands = card(tr("Brands asked for that we don't carry"), null, [
    barList(nc.map((b) => ({ label: b.brand, value: num(b.requests), valueText: tr("{n} · {c} people", { n: num(b.requests), c: num(b.clients) }),
      tip: String(num(b.requests)), tipLabel: b.brand, aria: b.brand + ": " + num(b.requests),
      onclick: num(b.in_file) ? () => drill({ missed: "not_carried", missed_brand: b.brand }, b.brand, "") : null }))),
    nc.some((b) => /Bvlgari/.test(b.brand)) ? el("p", { class: "note", text: tr("Bvlgari watches are carried; the jewellery is not.") }) : null,
    numbers([tr("Brand"), tr("Requests"), tr("People"), tr("In the file")], nc.map((b) => [b.brand, String(num(b.requests)), String(num(b.clients)), String(num(b.in_file))])),
  ]);
  const years = t.by_year || [];
  const byYear = card(tr("Requests and slow replies by year"), null, [
    stackedColumns(years.map((y) => ({ label: String(y.year), parts: [num(y.requests), num(y.late)], cap: String(num(y.requests) + num(y.late)),
      tip: num(y.requests) + " · " + num(y.late), tipLabel: String(y.year), aria: y.year + ": " + num(y.requests) + ", " + num(y.late) })),
      [tr("Requests we could not meet"), tr("Replies after more than a day")]),
    numbers([tr("Year"), tr("Requests we could not meet"), tr("Replies after more than a day")], years.map((y) => [String(y.year), String(num(y.requests)), String(num(y.late))])),
  ]);
  return [scoreboard, el("div", { class: "ins-grid" }, [leads, missed, brands, byYear])];
}
