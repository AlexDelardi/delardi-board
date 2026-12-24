/* ===========================================================================
   The purchases on a client's page, and a line's links to the Catalogue and to its ticket in the Cash Registry.
   ========================================================================= */
Object.assign(RU, {
  "No purchases on record.": "Покупок нет.",
  "Piece": "Изделие",
  "Sold by": "Продавец",
  "Price": "Цена",
  "Links": "Ссылки",
  "By brand": "По брендам",
  "By category": "По категориям",
  "Category": "Категория",
  "All": "Все",
  "Show purchases of": "Показать покупки",
  "Brands bought": "Купленные бренды",
});

/* ----------------------------------------------------------- a line's links */
// v15 (25 Oct 2026): a purchase line whose article is in the Delardi Catalogue
// opens that model, in the colour sold (in the same tab since wave 3.4, as the ticket's button and the other tools'
// links to each other open; the browser's Back returns to the card). The match is made in the
// database (crm_transactions.cat_model_id / cat_variant_id). The link is there only for a person who may use the
// Catalogue, as the ticket's button below for the Registry.
Object.assign(RU, { "Open in the catalogue": "Открыть в каталоге", "Catalogue": "Каталог" });
// A link from the client's page to another tool's page (the model in the Catalogue, the ticket in the Cash Registry):
// the page it opens offers "Back to client" (ui/back.js), and Back opens this client's page on the same tab, at the
// same place (openFromHash reads what keep() put aside). Typing that is not saved asks first; on Leave it no longer counts.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "client", lang: () => LANG,
  before: () => { forgetTyping(true, true); return true; },
  keep: () => (S.cardId ? { id: S.cardId, tab: S.cardTab, y: Math.round(window.scrollY) } : null) });
function catalogueLink(l) {
  if (!l.cat_model_id || typeof kitHubAllowed !== "function" || !kitHubAllowed("catalogue")) return null;
  const href = "../catalogue/#/model/" + encodeURIComponent(l.cat_model_id) + (l.cat_variant_id ? "?v=" + encodeURIComponent(l.cat_variant_id) : "");
  return xtLink(el("a", { class: "cat-link", href, title: tr("Open in the catalogue"),
    "aria-label": tr("Open in the catalogue") + ": " + (l.article || l.cat_model_id), text: tr("Catalogue") }));
}
// Wave 3.4 (12 Dec 2026): a line sold through the Cash Registry (ticket_line_id; the server gives its ticket_id) has a
// button that opens the ticket there, for a person who may use the Registry (the tools map of the shared sign-in, as
// the kit's menu greys a tool). Others, and the lines without a ticket (the 2022 sales, before the ticket history),
// get none. The brand on a line is the Catalogue's where the line is matched (crm-api reads crm_lines); the label
// Colibri stored stays as the brand's tooltip when it differs.
Object.assign(RU, { "Ticket": "Чек", "Open ticket {n} in the Cash Registry": "Открыть чек {n} в кассе", "Open the ticket in the Cash Registry": "Открыть чек в кассе" });
// short: the sign alone (Latest, on the Overview); its name is spoken and stands in the tooltip.
function ticketLink(l, short) {
  if (blank(l.ticket_id) || typeof kitHubAllowed !== "function" || !kitHubAllowed("registry")) return null;
  const href = kitToolHref("registry", "#/ticket/" + encodeURIComponent(l.ticket_id));
  if (!href) return null;
  const label = blank(l.ticket_no) ? tr("Open the ticket in the Cash Registry") : tr("Open ticket {n} in the Cash Registry", { n: l.ticket_no });
  return xtLink(el("a", { class: "ticket-link", href, title: label, "aria-label": label }, [icon("ticket"), short === true ? null : tr("Ticket")]));
}

/* ------------------------------------------------------------------ the tab */
// What was bought by brand and by category, a frame each (a phone shows one, by the switch), then every line in one table,
// which turns into blocks where its frame is narrow. The sums stand under the unit their column names.
function sectionPurchasesFloor(data) {
  const lines = data.transactions || [];
  if (!lines.length) return [cardBlock("bought", tr("Purchases"), null, [el("p", { class: "muted", text: tr("No purchases on record.") })])];
  const r = data.rollup || { by_brand: {}, by_category: {}, net: 0 };
  const byNet = (o) => Object.entries(o || {}).sort((a, b) => b[1].net - a[1].net), brands = byNet(r.by_brand), cats = byNet(r.by_category);
  const net = tr("Net") + ", " + SUM_UNIT();
  const sums = (cls, title, head, rows, name) => cardBlock(cls, tr(title), null, [
    kitTable("bought-by", 200, [{ label: tr(head) }, { label: tr("Lines"), r: true }, { label: net, r: true }], rows.map(([k, v]) => [name(k), v.lines, fmtSum(v.net, false)]), tr(title))]);
  const view = S.purView === "category" ? "category" : "brand";
  const shown = S.purBrand ? lines.filter((l) => (l.brand || "Unassigned") === S.purBrand) : lines;
  const pchip = (key, label) => el("button", { type: "button", class: "qchip", "aria-pressed": S.purBrand === key ? "true" : "false",
    onclick: () => { S.purBrand = key; renderDrawer(); }, text: label });
  const row = (l) => {
    const disc = Number(l.discount_pct || 0), name = pieceName(l), acts = [catalogueLink(l), ticketLink(l)].filter(Boolean);
    return [
      el("div", { class: "piece" }, [pieceThumb(l), el("div", {}, [
        el("div", { class: "item", text: name, title: !blank(l.item) && name !== l.item ? "Colibri: " + l.item : null }),
        el("div", { class: "l1" }, [el("b", { text: brandLabel(l.brand || "Unassigned"),
          title: !blank(l.brand_stored) && l.brand_stored !== l.brand ? "Colibri: " + brandLabel(l.brand_stored) : null }), " · " + catLabel(l.category || "Unassigned")])])]),
      fmtDate(l.sold_at),
      l.advisor ? who(l.advisor) : null,
      Number(l.qty) < 0 ? el("b", { text: tr("Return") }) : disc > 0 ? "−" + numText(disc * 100) + "%" : tr("Full price"),
      fmtSum(l.net_uzs, false),
      acts.length ? el("div", { class: "line-acts" }, acts) : null,
    ];
  };
  const table = kitTable("lines", 740, [{ label: tr("Piece") }, { label: tr("Date") }, { label: tr("Sold by") }, { label: tr("Price") }, { label: net, r: true }, { label: tr("Links") }], shown.map(row), tr("Purchases"));
  table.querySelectorAll("td:last-child").forEach((n) => n.classList.add("act"));
  return [
    el("div", { class: "rollups show-" + view }, [
      el("div", { class: "seg-ctl rollup-switch", role: "group", "aria-label": tr("Purchases") }, [
        ["brand", "By brand"], ["category", "By category"]].map(([k, l]) => el("button", { type: "button",
          "aria-pressed": view === k ? "true" : "false", onclick: () => { S.purView = k; renderDrawer(); }, text: tr(l) }))),
      sums("rb", "By brand", "Brand", brands, brandLabel), sums("rc", "By category", "Category", cats, catLabel)]),
    cardBlock("bought", tr("Purchases"), pl(lines.length, "line") + " · " + fmtSum(r.net), [
      brands.length > 1 ? el("div", { class: "pchips", role: "group", "aria-label": tr("Show purchases of") }, [
        pchip("", tr("All") + " · " + lines.length),
        ...brands.map(([b, v]) => pchip(b, brandLabel(b) + " · " + v.lines))]) : null,
      table]),
  ];
}
