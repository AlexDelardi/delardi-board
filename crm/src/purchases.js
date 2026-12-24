/* ===========================================================================
   The purchases on a client's page, and a line's links to the Catalogue and to its ticket in the Cash Registry.
   ========================================================================= */
Object.assign(RU, {
  "No purchases on record.": "Покупок нет.",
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
function ticketLink(l) {
  if (blank(l.ticket_id) || typeof kitHubAllowed !== "function" || !kitHubAllowed("registry")) return null;
  const href = kitToolHref("registry", "#/ticket/" + encodeURIComponent(l.ticket_id));
  if (!href) return null;
  const label = blank(l.ticket_no) ? tr("Open the ticket in the Cash Registry") : tr("Open ticket {n} in the Cash Registry", { n: l.ticket_no });
  return xtLink(el("a", { class: "ticket-link", href, title: label, "aria-label": label, text: tr("Ticket") }));
}

/* ------------------------------------------------------------------ the tab */
function sectionPurchasesFloor(data) {
  const lines = data.transactions || [];
  if (!lines.length) {
    return el("section", { class: "drawer-section" }, [el("h3", { text: tr("Purchases") }),
      el("p", { class: "muted", text: tr("No purchases on record.") })]);
  }
  const r = data.rollup || { by_brand: {}, by_category: {}, net: 0 };
  const brands = Object.entries(r.by_brand || {}).sort((a, b) => b[1].net - a[1].net);
  const cats = Object.entries(r.by_category || {}).sort((a, b) => b[1].net - a[1].net);
  const table = (rows, head, name) => el("table", { class: "mini" }, [
    el("thead", {}, [el("tr", {}, [el("th", { text: head }), el("th", { class: "num", text: tr("Lines") }), el("th", { class: "num", text: tr("Net") })])]),
    el("tbody", {}, rows.map(([k, v]) => el("tr", {}, [
      el("td", { text: name(k) }), el("td", { class: "num", text: String(v.lines) }),
      el("td", { class: "num", title: fullUZS(v.net), text: fmtUZS(v.net) })]))),
  ]);
  const view = S.purView === "category" ? "category" : "brand";
  const switcher = el("div", { class: "seg-ctl rollup-switch", role: "group", "aria-label": tr("Purchases") }, [
    ["brand", "By brand"], ["category", "By category"]].map(([k, l]) => el("button", { type: "button",
      "aria-pressed": view === k ? "true" : "false", onclick: () => { S.purView = k; renderDrawer(); }, text: tr(l) })));
  const shown = S.purBrand ? lines.filter((l) => (l.brand || "Unassigned") === S.purBrand) : lines;
  const pchip = (key, label) => el("button", { type: "button", class: "qchip", "aria-pressed": S.purBrand === key ? "true" : "false",
    onclick: () => { S.purBrand = key; renderDrawer(); }, text: label });
  return el("section", { class: "drawer-section" }, [
    el("h3", {}, [tr("Purchases"), el("span", { class: "aside", text: pl(lines.length, "line") + " · " + fmtUZS(r.net) + (S.discreet ? "" : " UZS") })]),
    switcher,
    el("div", { class: "rollups show-" + view }, [
      el("div", { class: "rb" }, [table(brands, tr("Brand"), brandLabel)]),
      el("div", { class: "rc" }, [table(cats, tr("Category"), catLabel)]),
    ]),
    brands.length > 1 ? el("div", { class: "qchips pchips", role: "group", "aria-label": tr("Show purchases of") }, [
      pchip("", tr("All") + " · " + lines.length),
      ...brands.map(([b, v]) => pchip(b, brandLabel(b) + " · " + v.lines))]) : null,
    el("ul", { class: "lines" }, shown.map((l) => {
      const ret = Number(l.qty) < 0;
      const disc = Number(l.discount_pct || 0);
      // v16: the catalogue's own name and thumbnail when the line is in the catalogue;
      // Colibri's text stays the fallback and the tooltip.
      const catName = LANG === "ru" ? (l.cat_name_ru || l.cat_name_en) : (l.cat_name_en || l.cat_name_ru);
      const itemText = catName || (blank(l.item) ? tr("No description in Colibri") : l.item);
      return el("li", { class: l.cat_thumb_url ? "has-thumb" : null }, [
        l.cat_thumb_url ? el("img", { class: "thumb", src: l.cat_thumb_url, alt: "", loading: "lazy", decoding: "async" }) : null,
        el("div", { class: "l1" }, [fmtDate(l.sold_at), " · ", el("b", { text: brandLabel(l.brand || "Unassigned"),
            title: !blank(l.brand_stored) && l.brand_stored !== l.brand ? "Colibri: " + brandLabel(l.brand_stored) : null }), " · ", catLabel(l.category || "Unassigned"),
          l.advisor ? " · " + who(l.advisor) : ""]),
        el("div", { class: "amt" + (ret ? " ret" : ""), title: fullUZS(l.net_uzs) }, [
          fmtUZS(l.net_uzs),
          el("span", { class: "d", text: ret ? tr("Return") : disc > 0 ? "−" + Math.round(disc * 1000) / 10 + "%" : tr("Full price") }),
        ]),
        el("div", { class: "item" + (catName ? " cat" : ""), title: catName && !blank(l.item) ? "Colibri: " + l.item : null, text: itemText }),
        (() => { const acts = [catalogueLink(l), ticketLink(l)].filter(Boolean);
          return acts.length ? el("div", { class: "line-acts" }, acts) : null; })(),
      ]);
    })),
  ]);
}
