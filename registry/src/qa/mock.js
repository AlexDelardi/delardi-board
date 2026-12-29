// A stand-in for sales-api (registry/src/api/README.md is the contract), held in
// memory. Everything in it is invented: serials ZZ.00.xxxxx, barcodes 200…,
// tag codes 29990000… (running numbers from 9990000001 on, far from the real ones),
// rep labels as in crm/src/qa/mock.js, client references DLD-9xxx. Nothing is
// a real piece, a real sale or a real person.
//
// handle(body) -> [status, json], exactly the statuses the README lists:
// 400 malformed, 401 no/unknown token or wrong passcode, 403 no right,
// 404 unknown ticket, 409 the database refused (message verbatim).
// post_once / post_check (wave 6, slice 6.4) are here as the service and the database answer them; serviceBefore(true)
// makes this the service of before them, which knows neither. A request that arrives late or twice is the same body given
// to handle() later, or again; begin(body) is a post that is still running.

const PASSCODES = {
  demo: { name: "Till Manager", rights: { view: true, post: true, void: true, manage: true, crm: true, crm_edit: true } },
  rep: { name: "Zz Rep A.", rights: { view: true, post: true, void: false, manage: false, crm: true, crm_edit: true } },
  look: { name: "Viewer", rights: { view: true, post: false, void: false, manage: false, crm: false, crm_edit: false } },
  none: { name: "Nobody", rights: { view: false, post: false, void: false, manage: false, crm: false, crm_edit: false } },
  // Sales rights but no CRM view right: crm-api answers 403, the till offers Walk-in only,
  // and sales-api shows clients by reference only (no name, no raw client text)
  nocrm: { name: "Counter Seller", rights: { view: true, post: true, void: false, manage: false, crm: false, crm_edit: false } },
  // wave 4.2b (backlog 17): the post right alone (no ticket list), with the CRM view right but not its edit right
  poster: { name: "Zz Poster", rights: { view: false, post: true, void: false, manage: false, crm: true, crm_edit: false } },
  // slice 6.0 (U1-1): a manager without the Clients right, for the reconciliation view of another person's sale
  boss: { name: "Zz Floor Manager", rights: { view: true, post: true, void: true, manage: true, crm: false, crm_edit: false } },
  // slice 6.0 (U1-1 review): a manager who signs in under a name other than the seller label the API gives the sales they
  // enter (sales-api actorLabel: acc_seller_names, the label being coalesce(crm_rep_label, name))
  label: { name: "Zz Login Name", rights: { view: true, post: true, void: true, manage: true, crm: true, crm_edit: true } },
  // UX-03 F4: Zz Rep A. after the Clients right was taken away (no CRM session either)
  repnocrm: { name: "Zz Rep A.", rights: { view: true, post: true, void: false, manage: false, crm: false, crm_edit: false } },
  // slice 6.0 (U1-1 review): Manage the till without the post right (cannot read suspended sales)
  keeper: { name: "Zz Keeper", rights: { view: true, post: false, void: true, manage: true, crm: false, crm_edit: false } },
};
// Who entered a sale goes out as that person's seller label where the sign-in name is a seller's (sales-api actorLabel).
const ACTOR_LABEL = { "zz login name": "Zz Rep L." };
const actorLabel = (name) => ACTOR_LABEL[String(name || "").trim().toLowerCase()] || name;
const SELLERS = ["Zz Rep A.", "Zz Rep B.", "Shared (store)"];
const CASH_NOTICE = 170000000;

function freshPieces() {
  let n = 0;
  const id = () => "00000000-0000-4000-8000-" + String(++n).padStart(12, "0");
  const p = (o) => Object.assign({
    piece_id: id(), serial: null, tag_code: null, barcode: null, brand: null, article: null, collection: null, model_name: null,
    colour: null, size: null, metal_keys: [], stone_keys: [], price_uzs: null, state: "in_stock", held: null,
  }, o);
  return [
    // one sellable piece on this barcode
    p({ serial: "ZZ.00.30001", tag_code: "299900000016", barcode: "2000000000031", brand: "Messika", article: "ZZ-MS-0301", collection: "Move Uno",
      model_name: "Move Uno Pavé Ring", colour: "WG", size: "52", metal_keys: ["white_gold"], stone_keys: ["diamond"], price_uzs: 31500000,
      image: "ZZ-MS-0301/all/1-zz-400.webp" }),
    // a barcode shared by three pieces, one of them sold
    p({ serial: "ZZ.00.20001", tag_code: "299900000054", barcode: "2000000000024", brand: "Chimento", article: "ZZ-CH-0201", collection: "Armillas",
      model_name: "Armillas Bangle", colour: "YG", size: "17", metal_keys: ["yellow_gold"], stone_keys: [], price_uzs: 18400000 }),
    p({ serial: "ZZ.00.20002", tag_code: "299900000061", barcode: "2000000000024", brand: "Chimento", article: "ZZ-CH-0201", collection: "Armillas",
      model_name: "Armillas Bangle", colour: "YG", size: "18", metal_keys: ["yellow_gold"], stone_keys: [], price_uzs: 18400000 }),
    p({ serial: "ZZ.00.20003", tag_code: "299900000023", barcode: "2000000000024", brand: "Chimento", article: "ZZ-CH-0201", collection: "Armillas",
      model_name: "Armillas Bangle", colour: "YG", size: "16", metal_keys: ["yellow_gold"], stone_keys: [], price_uzs: 18400000, state: "sold" }),
    // a watch dear enough to pass the cash notice
    p({ serial: "ZZ.00.40001", tag_code: "299900000047", barcode: "2000000000048", brand: "Franck Muller", article: "ZZ-FM-0401", collection: "Vanguard",
      model_name: "Vanguard Chronograph", size: "44", metal_keys: ["steel"], stone_keys: [], price_uzs: 245000000, image: "ZZ-GONE/all/1-zz-400.webp" }),
    // held by a suspended sale
    p({ serial: "ZZ.00.50001", tag_code: "299900000078", barcode: "2000000000055", brand: "Messika", article: "ZZ-MS-0501", collection: "Glam'Azone",
      model_name: "Glam'Azone Bracelet", metal_keys: ["rose_gold"], stone_keys: ["diamond"], price_uzs: 52300000, held: { draft_id: 7 } }),
    // still on its way: it has no tag code before it is in store
    p({ serial: "ZZ.00.60001", barcode: "2000000000062", brand: "Messika", article: "ZZ-MS-0601", collection: "Move Titanium",
      model_name: "Move Titanium Earrings", metal_keys: ["titanium", "white_gold"], stone_keys: ["diamond"], price_uzs: 27900000, state: "in_transit" }),
    // sold on the seeded live ticket D-000001 (voiding it puts it back)
    p({ serial: "ZZ.00.12001", tag_code: "299900000085", barcode: "2000000000123", brand: "Pomellato", article: "ZZ-PO-1201", collection: "Nudo",
      model_name: "Nudo Ring", size: "53", metal_keys: ["rose_gold"], stone_keys: [], price_uzs: 24600000, state: "sold" }),
    // a 60-character model name, to see long names wrap
    p({ serial: "ZZ.00.80001", tag_code: "299900000092", barcode: "2000000000086", brand: "Invented Maison", article: "ZZ-IM-0801", collection: "Long Names",
      model_name: "Grand Heritage Perpetual Calendar Skeleton Tourbillon Piece", size: "40", metal_keys: ["platinum"], stone_keys: [], price_uzs: 99000000 }),
    // no catalogue price: the seller types one
    p({ serial: "ZZ.00.70001", tag_code: "299900000108", barcode: "2000000000079", brand: "Chimento", article: "ZZ-CH-0701", collection: "Stretch",
      model_name: "Stretch Ring", size: "54", metal_keys: ["rose_gold"], stone_keys: [], price_uzs: null }),
  ];
}

// Tashkent date, `back` days ago — the seeded tickets sit inside / outside the 30-day window whatever the day.
const tkDate = (back) => new Date(Date.now() + 5 * 3600e3 - (back || 0) * 86400e3).toISOString().slice(0, 10);
const LINE_D2 = "20000000-0000-4000-8000-000000000202";       // the CRM purchase row of DLD-9001 points here

function seedTickets(pieces) {
  const t = (o, lines, pays) => ({
    ticket: Object.assign({ store_id: 1, client_id: null, client_raw: null, walk_in: false, entered_by: null, note: null,
      fiscal_ref: null, status: "posted", receipt_text: null, void_reason: null, voided_by: null, voided_at: null,
      loaded_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z" }, o),
    lines: lines.map((l, i) => Object.assign({ line_no: i + 1, kind: "sale", colour: null, size: null, model_id: null, variant_id: null,
      piece_id: null, qty: 1, discount_pct: 0, discount_amt: 0, seller: null }, l)),
    payments: pays || [],
    client_name: o.client_id === "DLD-9001" ? "Zz Соколова Мария Андреевна" : o.client_raw || null,
  });
  const pz = pieces.find((x) => x.serial === "ZZ.00.12001");
  return [
    t({ ticket_id: "30000000-0000-4000-8000-000000000001", source: "colibri", ticket_no: "C-104233", sold_at: tkDate(3),
      seller: "Zz Rep B.", client_id: "DLD-9001" },
      [{ line_id: "20000000-0000-4000-8000-000000000101", article: "ZZ-MS-1101", item_name: "Move Classique Ring", brand_raw: "Messika",
        serial_raw: "ZZ.00.11001", price_list: 41200000, price_current: 41200000, net: 41200000 }],
      [{ payment_id: 1, method: "card", amount: 41200000, raw: null, card_type: "visa" }]),
    t({ ticket_id: "30000000-0000-4000-8000-000000000002", source: "colibri", ticket_no: "C-104230", sold_at: tkDate(5),
      seller: "Zz Rep A.", client_raw: "Zz Invented Buyer" },
      [{ line_id: "20000000-0000-4000-8000-000000000102", kind: "refund", article: "ZZ-CH-1102", item_name: "Stretch Bracelet",
        brand_raw: "Chimento", serial_raw: "ZZ.00.11002", price_list: 9800000, price_current: 9800000, net: 9800000 }],
      [{ payment_id: 2, method: "cash", amount: -9800000, raw: null, card_type: null }]),
    t({ ticket_id: "30000000-0000-4000-8000-000000000003", source: "delardi", ticket_no: "D-000001", sold_at: tkDate(1),
      seller: "Zz Rep A.", walk_in: true, entered_by: "Zz Rep A.", fiscal_ref: "ERA-0007",
      receipt_text: "DELARDI\nTashkent, 1 Example Street\nTicket D-000001\nSeller: Zz Rep A.\nClient: Walk-in\nPomellato Nudo Ring · ZZ.00.12001\n24 600 000 −0% = 24 600 000\nTotal 24 600 000\nCash 24 600 000" },
      [{ line_id: "20000000-0000-4000-8000-000000000201", article: "ZZ-PO-1201", item_name: "Nudo Ring", brand_raw: "Pomellato",
        serial_raw: "ZZ.00.12001", piece_id: pz.piece_id, price_list: 24600000, price_current: 24600000, net: 24600000 }],
      [{ payment_id: 3, method: "cash", amount: 24600000, raw: null, card_type: null }]),
    t({ ticket_id: "30000000-0000-4000-8000-000000000004", source: "delardi", ticket_no: "D-000002", sold_at: tkDate(2), colibri_no: "C-104240",
      colibri_check: "differs", colibri_note: "total: till 13 500 000, Colibri 13 600 000",
      seller: "Zz Rep B.", client_id: "DLD-9001", entered_by: "Zz Rep B.", note: "Zz gift for her sister, wrapped",
      receipt_text: "DELARDI\nTashkent, 1 Example Street\nTicket D-000002\nSeller: Zz Rep B.\nClient: Zz Соколова Мария Андреевна\nChimento Armillas Ring · ZZ.00.12002\n15 000 000 −10% = 13 500 000\nTotal 13 500 000\nHumo 13 500 000" },
      [{ line_id: LINE_D2, article: "ZZ-CH-1202", item_name: "Armillas Ring", brand_raw: "Chimento",
        serial_raw: "ZZ.00.12002", price_list: 15000000, price_current: 15000000, discount_pct: 10, discount_amt: 1500000, net: 13500000 }],
      [{ payment_id: 4, method: "card", amount: 13500000, raw: null, card_type: "humo" }]),
    // outside the 30-day window
    t({ ticket_id: "30000000-0000-4000-8000-000000000005", source: "colibri", ticket_no: "C-103900", sold_at: tkDate(45),
      seller: "Zz Rep B.", client_raw: "Zz Invented Buyer" },
      [{ line_id: "20000000-0000-4000-8000-000000000103", article: "ZZ-MS-1103", item_name: "Joy Pendant", brand_raw: "Messika",
        serial_raw: "ZZ.00.11003", price_list: 18000000, price_current: 18000000, net: 18000000 }]),
  ];
}

let st;
function reset() {
  const pieces = freshPieces();
  st = {
    mode: "training", go_live_date: null, main_no: "till", pieces, sessions: new Map(), tickets: seedTickets(pieces), seq: { training: 0, live: 2 },
    calls: [], nextTicket: 1, drafts: [], nextDraft: 8, notices: [],
    before: false, refs: new Map(), running: new Set(),       // refs: pos_post_refs, reference → { state, actor, digest, answer }
  };
  crmReset();
}

const err = (status, error) => [status, { error }];
const fmt = (n) => (n < 0 ? "-" : "") + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

// Line net = round(price × (1 − d/100)), half away from zero, whole so'm —
// worked out here with decimal strings, independently of the page's own code.
function netOf(price, pct) {
  const [ip, fp = ""] = String(pct || 0).split(".");
  const bp = BigInt(ip) * 10000n + BigInt((fp + "0000").slice(0, 4));   // ten-thousandths of a percent
  const num = BigInt(price) * (1000000n - bp);
  const q = num / 1000000n, r = num % 1000000n;
  return Number(r * 2n >= 1000000n ? q + 1n : q);
}

// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
// A person without Sales rights gets one too; the API then answers 403, as the real one does.
function signIn(pass) {
  const u = PASSCODES[pass];
  const token = (Math.random().toString(16).slice(2) + "a".repeat(64)).slice(0, 64);
  st.sessions.set(token, u);
  return { token, name: u.name, expires_at: new Date(Date.now() + 8 * 3600000).toISOString(), rights: u.rights };
}
function session(body, need) {
  const t = body.token;
  if (!t || typeof t !== "string" || t.length < 20) return err(401, "Enter your passcode to open the till.");
  const s = st.sessions.get(t);
  if (!s) return err(401, "That session is not valid. Enter your passcode again.");
  if (!s.rights.view && !s.rights.post) return err(403, "This account does not have access to Sales.");
  if (need === "post" && !s.rights.post) return err(403, "Your account cannot make sales.");
  if (need === "view" && !s.rights.view) return err(403, "Your account cannot look up sales.");
  if (need === "view|post" && !s.rights.view && !s.rights.post) return err(403, "Your account cannot look up sales.");
  if (need === "post|manage" && !s.rights.post && !s.rights.manage) return err(403, "Your account cannot make sales.");
  if (need === "manage" && !s.rights.manage) return err(403, "Your account cannot manage the till.");
  if (need === "void" && !s.rights.void) return err(403, "Your account cannot void sales.");
  return null;
}

// The database's rule for a tag code (lbl_tag_code_ok): 2, ten digits of the running number, the check digit.
function isTagCode(t) {
  if (!/^2[0-9]{11}$/.test(t)) return false;
  const d = [...t].map(Number), check = d.pop();
  return (10 - d.reduce((sum, n, i) => sum + n * (i % 2 ? 1 : 3), 0) % 10) % 10 === check;
}
// pos_search_pieces: a valid tag code, white space left out, is looked up among the tag codes alone, in any state; any
// other text by barcode, then serial, then words. The rows do not hold the tag code.
function search(q) {
  q = String(q || "").trim();
  if (!q) return [];
  const code = q.replace(/\s/g, "");
  if (isTagCode(code)) return rowsOf(st.pieces.filter((p) => p.tag_code === code));
  let hit = st.pieces.filter((p) => p.barcode === q);
  if (!hit.length) hit = st.pieces.filter((p) => p.serial.replace(/\s/g, "").toUpperCase() === q.replace(/\s/g, "").toUpperCase());
  if (!hit.length) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    hit = st.pieces.filter((p) => words.every((w) => [p.serial, p.article, p.brand, p.collection, p.model_name]
      .some((f) => f && f.toLowerCase().includes(w))));
  }
  return rowsOf(hit);
}
function rowsOf(hit) {
  return hit.map(({ tag_code, ...p }) => { const held = p.held || heldBy(p.piece_id); return { ...p, held, sellable: p.state === "in_stock" && !held }; })
    .sort((a, b) => (b.sellable - a.sellable) || a.brand.localeCompare(b.brand) || a.serial.localeCompare(b.serial))
    .slice(0, 20);
}

function post(sale, actor, rights) {
  if (!sale || typeof sale !== "object" || Array.isArray(sale)) return err(400, "sale must be an object.");
  if (!Array.isArray(sale.lines) || !sale.lines.length) return err(400, "Add at least one piece.");
  let walk = !!sale.walk_in, client = sale.client_id || null;
  const nc = sale.new_client || null;
  // wave 4.2b: one of a client, Walk-in or a new client; a new client needs the CRM view and edit rights
  if ((walk ? 1 : 0) + (client ? 1 : 0) + (nc ? 1 : 0) !== 1) return err(409, "choose a client or walk-in");
  if (nc && !(rights && rights.crm && rights.crm_edit)) return err(403, NO_ADD);
  if (nc && !(typeof nc.name === "string" && nc.name.trim())) return err(400, "Write the client's name.");
  if (!SELLERS.includes(sale.seller)) return err(409, "seller " + (sale.seller || "") + " is not a current sales rep");
  let total = 0;
  const lines = [];
  const seen = new Set();
  for (const l of sale.lines) {
    const p = st.pieces.find((x) => x.piece_id === l.piece_id);
    if (!p) return err(409, "piece not found");
    if (seen.has(p.piece_id)) return err(409, "piece " + p.serial + " is twice in the sale");
    seen.add(p.piece_id);
    if (p.state !== "in_stock") return err(409, "piece " + p.serial + " is not in stock");
    const held = p.held || heldBy(p.piece_id, sale.draft_id);
    if (held) return err(409, "piece " + p.serial + " is in suspended sale " + held.draft_id);
    if (!Number.isInteger(l.price_uzs) || l.price_uzs <= 0) return err(409, "price of " + p.serial + " must be a whole positive number");
    // wave 4.2a: the price is the piece's Inventory price, as pos_post_sale checks it
    if (p.price_uzs === null || p.price_uzs === undefined) return err(409, "Piece " + p.serial + " has no price in Inventory. It cannot be sold until it has one.");
    if (l.price_uzs !== p.price_uzs) return err(409, "The price of piece " + p.serial + " is " + fmt(p.price_uzs) + " so'm in Inventory. Remove the piece and add it again.");
    const d = l.discount_pct === undefined || l.discount_pct === null ? 0 : l.discount_pct;
    if (typeof d !== "number" || d < 0 || d > 99.9999) return err(409, "discount of " + p.serial + " must be between 0 and 99.9999");
    if (l.seller && !SELLERS.includes(l.seller)) return err(409, "seller " + l.seller + " is not a current sales rep");
    // a line's exact total: as the database takes it (pos_line_net)
    let net = netOf(l.price_uzs, d);
    if (l.net_uzs !== undefined && l.net_uzs !== null) {
      const v = l.price_uzs * (1 - d / 100);
      if (!Number.isInteger(l.net_uzs) || l.net_uzs <= 0 || l.net_uzs > l.price_uzs || Math.abs(l.net_uzs - v) > l.price_uzs * 0.000001 + 1)
        return err(409, "a line total does not match its price and discount");
      net = l.net_uzs;
    }
    total += net;
    lines.push({ p, price: l.price_uzs, d, net, seller: l.seller || null });
  }
  // wave 4.2a: above 10% a reason (one per sale); above 40% only "Manage the till" (sales-api answers 403, the database 409)
  const maxPct = lines.reduce((m, l) => Math.max(m, l.d), 0);
  const reason = typeof sale.discount_reason === "string" && sale.discount_reason.trim() ? sale.discount_reason.trim() : null;
  if (reason && reason.length > 500) return err(400, "The discount reason is too long: at most 500 characters.");
  if (maxPct > 40 && !(rights && rights.manage)) return err(403, "Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount.");
  if (maxPct > 10 && !reason) return err(400, "A discount above 10% needs a reason. Write why on the sale.");
  const pays = Array.isArray(sale.payments) ? sale.payments : [];
  let paid = 0, cash = 0;
  for (const x of pays) {
    if (!["cash", "card", "transfer"].includes(x.method)) return err(409, "unknown payment method " + x.method);
    if (x.method === "card" && !["uzcard", "humo", "visa"].includes(x.card_type)) return err(409, "card payments need a card type");
    if (!Number.isInteger(x.amount) || x.amount <= 0) return err(409, "a payment must be a whole positive amount");
    paid += x.amount;
    if (x.method === "cash") cash += x.amount;
  }
  if (sale.draft_id) {
    const d = st.drafts.find((x) => x.draft_id === sale.draft_id);
    if (!d) return err(409, "suspended sale " + sale.draft_id + " no longer exists");
    if (d.mode !== st.mode) return err(409, "suspended sale " + sale.draft_id + " belongs to the other mode");
  }
  if (paid !== total) return err(409, "payments " + paid + " do not match total " + total);
  // the Colibri receipt number, as pos_post_sale takes it
  const cno = typeof sale.colibri_no === "string" && sale.colibri_no.trim() ? sale.colibri_no.trim() : null;
  if (st.main_no === "colibri" && !cno) return err(409, "Colibri receipt number is needed");
  if (st.mode === "live" && cno) {
    const dup = st.tickets.find((x) => x.ticket.source === "delardi" && x.ticket.status === "posted" && (x.ticket.colibri_no || "").toUpperCase() === cno.toUpperCase());
    if (dup) return err(409, "Colibri receipt " + cno + " is already on sale " + dup.ticket.ticket_no);
    if (st.tickets.some((x) => x.ticket.source === "colibri" && x.ticket.ticket_no.toUpperCase() === cno.toUpperCase()))
      return err(409, "Colibri receipt " + cno + " is already in the register, loaded from Colibri");
  }
  const display_no = st.main_no === "colibri" ? cno : null;
  // wave 4.2b: the new client, as pos_post_sale makes it with crm_client_add: a record on file (same name, or the same
  // phone) refuses unless "a different person"; live makes a PRS record (a client now: it has its first purchase);
  // training makes none and keeps the name on a Walk-in ticket
  let newId = null, clientRaw = null;
  if (nc) {
    const name = nc.name.trim();
    if (!/\p{L}[^]*\p{L}/u.test(name)) return err(409, "Write the client's name.");
    const digits = String(nc.phone || "").replace(/\D/g, "");
    if (nc.phone && digits.length < 7) return err(409, "That is not a phone number.");
    if (!nc.force) {
      const key = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
      const hits = crm.clients.filter((c) => key(crmDisplay(c)) === key(name) || (digits.length >= 7 && String(c.phone_marketing || "").replace(/\D/g, "").includes(digits)))
        .map((c) => c.client_id);
      if (hits.length) return err(409, "Already on file: " + hits.join(", ") + ". Choose that client for this sale, or say it is a different person.");
    }
    if (st.mode === "live") {
      newId = "PRS-" + crm.nextPrs++;
      crm.clients.push(crmClient({ client_id: newId, record_type: "client", in_colibri: false, name_marketing: name,
        abc_class: null, rfm_segment: null, lifecycle_status: null, client_owner: nc.owner || "Shared (store)",
        lifetime_spend_uzs: null, added_by_hand: true, how_met: nc.how_met || null, phone_marketing: nc.phone || null }));
      crm.made.push({ client_id: newId, by: actor, form: nc });
      client = newId;
    } else { walk = true; clientRaw = name; }
  }
  // a live sale above 10% leaves one notice for the administrator (sec_notices, kind 'discount'); the stand-in keeps them here
  if (st.mode === "live" && maxPct > 10) st.notices.push({ kind: "discount", person: actor, reason, max: maxPct });
  if (sale.draft_id) st.drafts = st.drafts.filter((d) => d.draft_id !== sale.draft_id);

  const mode = st.mode;
  st.seq[mode] += 1;
  const ticket_no = (mode === "training" ? "T-" : "D-") + String(st.seq[mode]).padStart(6, "0");
  const ticket_id = "10000000-0000-4000-8000-" + String(st.nextTicket++).padStart(12, "0");
  if (mode === "live") for (const l of lines) l.p.state = "sold";   // training leaves pieces in stock
  const now = new Date("2026-11-15T10:42:00Z");
  const text = [];
  if (mode === "training") text.push("TRAINING — NOT A SALE");
  text.push("DELARDI", "Tashkent, 1 Example Street", "Ticket " + (display_no || ticket_no) + " · 15.11.2026 15:42",
    "Seller: " + sale.seller, "Client: " + (walk ? "Walk-in" : client));
  for (const l of lines) {
    // same layout as pos_receipt_text (pos_6): name, reference line, serial, price
    text.push([l.p.brand, l.p.model_name].filter(Boolean).join(" · "));
    text.push(["Ref. " + (l.p.article || "—"), "Ring", "White gold", l.p.size ? "Size " + l.p.size : null].filter(Boolean).join(" · "));
    text.push("S/N " + l.p.serial);
    text.push(fmt(l.price) + " −" + l.d + "% = " + fmt(l.net));
  }
  text.push("Total " + fmt(total));
  for (const x of pays) {
    const label = x.method === "cash" ? "Cash" : x.method === "transfer" ? "Transfer"
      : { uzcard: "Uzcard", humo: "Humo", visa: "Visa" }[x.card_type];
    text.push(label + " " + fmt(x.amount));
  }
  st.tickets.push({
    ticket: {
      ticket_id, store_id: 1, source: mode === "training" ? "training" : "delardi", ticket_no, sold_at: tkDate(0),
      seller: sale.seller, client_id: client, client_raw: clientRaw, walk_in: walk, entered_by: actorLabel(actor), note: null,
      fiscal_ref: sale.fiscal_ref || null, colibri_no: cno, display_no, colibri_check: null, colibri_note: null,
      status: "posted", receipt_text: text.join("\n"), void_reason: null, discount_reason: maxPct > 10 ? reason : null,
      voided_by: null, voided_at: null, loaded_at: now.toISOString(), updated_at: now.toISOString(),
    },
    lines: lines.map((l, i) => ({
      line_id: "21000000-0000-4000-8000-" + String(st.nextTicket * 100 + i).padStart(12, "0"), line_no: i + 1, kind: "sale", article: l.p.article, colour: l.p.colour, item_name: l.p.model_name,
      brand_raw: l.p.brand, size: l.p.size, model_id: null, variant_id: null, piece_id: l.p.piece_id, serial_raw: l.p.serial,
      qty: 1, price_list: l.p.price_uzs, price_current: l.price, discount_pct: l.d, discount_amt: l.price - l.net, net: l.net,
      seller: l.seller,
    })),
    // as pos_post_sale stores them: a Visa card as method "visa" (as Colibri does), the card type kept either way
    payments: pays.map((x, i) => {
      const ct = x.method === "card" ? x.card_type : null, m = ct === "visa" ? "visa" : x.method;
      return { payment_id: 500 + i, method: m, amount: x.amount, raw: m, card_type: ct || null };
    }),
    client_name: walk ? null : (crmName(client) || "Zz Invented Client"),
  });
  return [200, { ticket_id, ticket_no, display_no: display_no || ticket_no, colibri_no: cno, mode, total, cash_notice: cash > CASH_NOTICE, new_client_id: newId }];
}

// The suspended sale (of the current mode) holding a piece, other than `except`.
function heldBy(piece_id, except) {
  const d = st.drafts.find((x) => x.mode === st.mode && x.draft_id !== except && x.lines.some((l) => l.piece_id === piece_id));
  return d ? { draft_id: d.draft_id } : null;
}
const NO_ADD = "Your account cannot add clients. Choose a client on file, or Walk-in.";
function suspend(sale, actor, rights) {
  if (!sale || typeof sale !== "object" || Array.isArray(sale)) return err(400, "sale must be an object.");
  let nc = sale.new_client || null;
  // sales-api refuses only a body that carries a form; pos_suspend checks the right again for a new or changed one
  if (nc && !(rights && rights.crm && rights.crm_edit)) return err(403, NO_ADD);
  if (nc && (sale.walk_in || sale.client_id)) return err(409, "choose a client or walk-in");
  if (!Array.isArray(sale.lines) || !sale.lines.length) return err(400, "Add at least one piece.");
  // wave 4.2b: a resumed sale sent with no client, not Walk-in and no new_client key keeps the form it holds
  const kept = sale.draft_id ? st.drafts.find((d) => d.draft_id === sale.draft_id && d.mode === st.mode) : null;
  if (kept && !sale.client_id && !sale.walk_in && !("new_client" in sale)) nc = kept.new_client || null;
  if (sale.draft_id && !st.drafts.some((d) => d.draft_id === sale.draft_id && d.mode === st.mode))
    return err(409, "suspended sale " + sale.draft_id + " not found");
  for (const l of sale.lines) {
    const p = st.pieces.find((x) => x.piece_id === l.piece_id);
    if (!p) return err(409, "piece not found");
    if (p.state !== "in_stock") return err(409, "piece " + p.serial + " is not in stock");
    const held = p.held || heldBy(p.piece_id, sale.draft_id);
    if (held) return err(409, "piece " + p.serial + " is in suspended sale " + held.draft_id);
    if (l.price_uzs !== undefined && l.price_uzs !== null && l.price_uzs !== p.price_uzs)
      return err(409, "The price of piece " + p.serial + " is " + fmt(p.price_uzs) + " so'm in Inventory. Remove the piece and add it again.");
  }
  // wave 4.2b: at most five per mode
  if (!sale.draft_id && st.drafts.filter((d) => d.mode === st.mode).length >= 5) return err(409, "Five sales are already suspended. Resume or cancel one of them first.");
  const lines = sale.lines.map((l) => ({ piece_id: l.piece_id, price_uzs: l.price_uzs === undefined ? null : l.price_uzs,
    discount_pct: l.discount_pct || 0, net_uzs: l.net_uzs || null, seller: l.seller || null }));
  let d = sale.draft_id ? st.drafts.find((x) => x.draft_id === sale.draft_id) : null;
  if (!d) { d = { draft_id: st.nextDraft++, mode: st.mode, created_by: actor, created_at: new Date().toISOString() }; st.drafts.push(d); }
  Object.assign(d, { client_id: sale.client_id || null, walk_in: !!sale.walk_in, seller: sale.seller || null, lines, new_client: nc,
    updated_at: sale.draft_id ? new Date().toISOString() : null,
    discount_reason: typeof sale.discount_reason === "string" && sale.discount_reason.trim() ? sale.discount_reason.trim() : null });
  return [200, { draft_id: d.draft_id }];
}
function ticketRow(x) {
  const t = x.ticket, ls = x.lines;
  const first = ls[0] ? [ls[0].brand_raw, ls[0].item_name].filter(Boolean).join(" ") : null;
  return { ticket_id: t.ticket_id, ticket_no: t.ticket_no, display_no: t.display_no || t.ticket_no, colibri_no: t.colibri_no || null,
    colibri_check: t.colibri_check || null, source: t.source, sold_at: t.sold_at, status: t.status, seller: t.seller,
    client_id: t.client_id, client_name: x.client_name, walk_in: t.walk_in,
    items: first ? first + (ls.length > 1 ? " ×" + ls.length : "") : null, lines: ls.length,
    net: ls.reduce((a, l) => a + (l.kind === "refund" ? -l.net : l.net), 0) };
}
function tickets(f) {
  if (f.source && !["colibri", "delardi"].includes(f.source)) return err(400, "source must be colibri or delardi.");
  if (f.status && !["posted", "void"].includes(f.status)) return err(400, "status must be posted or void.");
  if (f.seller && !SELLERS.includes(f.seller)) return err(400, "No sales rep has that label.");
  if (f.training && st.mode !== "training") return err(409, "test tickets are listed only while the till is in training");
  let from = f.from || null, to = f.to || null;
  if (!from && !to) from = tkDate(29);
  const q = String(f.q || "").trim().toLowerCase();
  let rows = st.tickets.filter((x) => (f.training ? x.ticket.source === "training" : x.ticket.source !== "training"))
    .filter((x) => (!from || x.ticket.sold_at >= from) && (!to || x.ticket.sold_at <= to))
    .filter((x) => !f.seller || x.ticket.seller === f.seller)
    .filter((x) => !f.source || x.ticket.source === f.source)
    .filter((x) => !f.status || x.ticket.status === f.status)
    .filter((x) => !q || x.ticket.ticket_no.toLowerCase() === q || String(x.ticket.colibri_no || "").toLowerCase() === q || String(x.client_name || "").toLowerCase().includes(q)
      || x.lines.some((l) => [l.serial_raw, l.article, l.brand_raw].some((v) => v && v.toLowerCase().includes(q))))
    .map(ticketRow)
    .sort((a, b) => (a.sold_at < b.sold_at ? 1 : a.sold_at > b.sold_at ? -1 : a.ticket_no < b.ticket_no ? 1 : -1));
  const page = Math.max(1, f.page || 1);
  return [200, { count: rows.length, void_count: rows.filter((r) => r.status === "void").length,
    net_total: rows.filter((r) => r.status === "posted").reduce((a, r) => a + r.net, 0), page, page_size: 50,
    rows: rows.slice((page - 1) * 50, page * 50) }];
}

// post and suspend: the page says which mode it shows (expect_mode, required), and a
// client may be named only with the CRM view right — as sales-api and pos_post_sale do.
function saleGuard(body, u) {
  if (!["training", "live"].includes(body.expect_mode)) return err(400, "Reload the page: it did not say which mode it shows.");
  if (!u.rights.crm && body.sale && body.sale.client_id) return err(403, "Your account cannot attach clients — use Walk-in.");
  if (body.expect_mode !== st.mode) return err(409, "the till was switched to " + st.mode + " — reload");
  return null;
}
// pos_post_once: the reference first, then the sale. A refusal of the database (409) closes the reference; one of the
// service's own checks (400, 403) comes before the database and leaves none.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const badRef = (v) => (typeof v === "string" && UUID.test(v) ? null : err(400, "That is not a valid posting reference."));
const statusNow = (r) => { const t = st.tickets.find((x) => x.ticket.ticket_id === r.answer.ticket_id); return t ? t.ticket.status : "cleared"; };
function postOnce(body, u) {
  const bad = badRef(body.post_ref);
  if (bad) return bad;
  const ref = body.post_ref.toLowerCase(), guard = saleGuard(body, u), digest = JSON.stringify([body.expect_mode, body.sale]);
  if (guard && guard[0] !== 409) return guard;
  const r = st.refs.get(ref);
  if (r) {
    if (r.state === "closed") return err(409, "This attempt was closed as not posted. Post the sale again.");
    if (r.digest !== digest || r.actor !== u.name) return err(409, "This posting reference belongs to another sale.");
    return [200, { ...r.answer, state: "posted", post_ref: ref, repeated: true, status: statusNow(r) }];
  }
  const [status, data] = guard || post(body.sale, u.name, u.rights);
  if (status === 409) st.refs.set(ref, { state: "closed", actor: u.name });
  if (status !== 200) return [status, data];
  st.refs.set(ref, { state: "posted", actor: u.name, digest, answer: data });
  return [200, { ...data, state: "posted", post_ref: ref, repeated: false, status: "posted" }];
}
// pos_post_check: asking closes a reference nobody used.
function postCheck(body, u) {
  const bad = badRef(body.post_ref);
  if (bad) return bad;
  const ref = body.post_ref.toLowerCase();
  if (st.running.has(ref)) return [200, { state: "running" }];
  if (!st.refs.has(ref)) st.refs.set(ref, { state: "closed", actor: u.name });
  const r = st.refs.get(ref), mine = r.actor === u.name;
  if (r.state === "closed") return [200, { state: "not_posted" }];
  if (!mine && !u.rights.manage) return [200, { state: "posted", mine }];
  const status = statusNow(r), a = r.answer;
  return [200, { state: "posted", mine, ticket_id: status === "cleared" ? null : a.ticket_id, ticket_no: a.ticket_no, display_no: a.display_no, mode: a.mode, total: a.total, status }];
}
// The Russian receipt pos_receipt_text(ticket, 'ru') prints, made from the English one.
function receiptRu(text) {
  const words = [[/^TRAINING — NOT A SALE$/, "УЧЕБНЫЙ ЧЕК — НЕ ПРОДАЖА"], [/^Tashkent, 1 Example Street$/, "Ташкент, ул. Примерная, 1"],
    [/^Ticket /, "Чек "], [/^Seller: /, "Продавец: "], [/^Client: Walk-in$/, "Клиент: Без карты клиента"], [/^Client: /, "Клиент: "],
    [/^Ref\. /, "Арт. "], [/ · Ring/, " · Кольцо"], [/ · White gold/, " · Белое золото"], [/ · Size /, " · Размер "],
    [/^S\/N /, "С/Н "], [/^Total /, "Итого "], [/^Cash /, "Наличные "], [/^Transfer /, "Перевод "]];
  return text.split("\n").map((l) => words.reduce((x, [re, to]) => x.replace(re, to), l)).join("\n");
}
// Without the CRM view right: clients by reference only, and no ticket note (wave 4.2b).
function withoutClientData(x) {
  const t = { ...x.ticket };
  delete t.client_raw;
  delete t.note;
  if (t.receipt_text && t.client_id) t.receipt_text = t.receipt_text.replace(/^(Client|Клиент): .*$/m, (_m, k) => k + ": " + t.client_id);
  return { ticket: t, lines: x.lines, payments: x.payments };
}

function handle(body) {
  st.calls.push(body);
  if (!body || typeof body !== "object") return err(400, "Body must be a JSON object.");
  const a = body.action;
  if (a === "health") return [200, { ok: true }];
  if (st.before && (a === "post_once" || a === "post_check")) return err(400, "Unknown action: " + a);
  const need = { search: "post", post: "post", post_once: "post", post_check: "post|manage", suspend: "post", drafts: "post", cancel_draft: "post",
    tickets: "view", ticket: "view|post", ticket_by_line: "view|post", void: "void", set_mode: "manage", set_main_no: "manage", clear_training: "manage",
    ping: null, reference: null }[a];
  if (need === undefined) return err(400, "Unknown action: " + a);
  const bad = session(body, need);
  if (bad) return bad;
  const u = st.sessions.get(body.token);
  switch (a) {
    case "ping": return [200, { ok: true, name: u.name, rights: u.rights, mode: st.mode }];
    case "reference": return [200, { mode: st.mode, go_live_date: st.go_live_date, vat_pct: 0, cash_notice_uzs: CASH_NOTICE,
      shop_address: "Tashkent, 1 Example Street", main_ticket_no: st.main_no, sellers: SELLERS, rights: u.rights }];
    case "search":
      if (body.q !== undefined && typeof body.q !== "string") return err(400, "q must be text.");
      return [200, { mode: st.mode, pieces: search(body.q) }];
    case "post": return saleGuard(body, u) || post(body.sale, u.name, u.rights);
    case "post_once": return postOnce(body, u);
    case "post_check": return postCheck(body, u);
    case "drafts": return [200, { mode: st.mode, drafts: st.drafts.filter((d) => d.mode === st.mode).sort((a, b) => b.draft_id - a.draft_id)
      .map((d) => {
        const lines = d.lines.map((l) => { const p = st.pieces.find((x) => x.piece_id === l.piece_id);
          // wave 4.2a: the piece's Inventory price now; a "Set total" amount only while that price is unchanged
          return { piece_id: l.piece_id, serial: p.serial, brand: p.brand, model_name: p.model_name, price_uzs: p.price_uzs,
            discount_pct: l.discount_pct, net_uzs: l.price_uzs === p.price_uzs ? (l.net_uzs || null) : null, image: p.image || null, seller: l.seller }; });
        // wave 4.2b (pos_drafts_view): who and when, pieces and total; the client's name and the held form with the Clients right only
        const out = { draft_id: d.draft_id, created_by: d.created_by, created_at: d.created_at, updated_at: d.updated_at || null, client_id: d.client_id,
          walk_in: d.walk_in, has_new_client: !!d.new_client, seller: d.seller, discount_reason: d.discount_reason || null, lines,
          pieces: lines.length, total: lines.reduce((a, l) => a + (l.price_uzs ? (l.net_uzs || netOf(l.price_uzs, l.discount_pct)) : 0), 0) };
        if (u.rights.crm) { out.client_name = d.client_id ? crmName(d.client_id) : null; out.new_client = d.new_client || null; }
        return out;
      }) }];
    case "suspend": return saleGuard(body, u) || suspend(body.sale, u.name, u.rights);
    case "cancel_draft": {
      const d = st.drafts.find((x) => x.draft_id === body.draft_id && x.mode === st.mode);
      if (!d) return err(409, "suspended sale " + body.draft_id + " not found");
      st.drafts = st.drafts.filter((x) => x !== d);
      return [200, { ok: true }];
    }
    case "ticket": {
      const t0 = st.tickets.find((x) => x.ticket.ticket_id === body.ticket_id);
      if (!t0) return err(404, "No sale with that reference.");
      // as sales-api: lang "ru" prints the receipt in Russian (pos_receipt_text(ticket, 'ru'))
      const t = body.lang === "ru" && t0.ticket.receipt_text ? { ...t0, ticket: { ...t0.ticket, receipt_text: receiptRu(t0.ticket.receipt_text) } } : t0;
      return [200, u.rights.crm ? t : withoutClientData(t)];
    }
    case "ticket_by_line": {
      const t = st.tickets.find((x) => x.lines.some((l) => l.line_id === body.line_id));
      if (!t) return err(404, "No sale with that reference.");
      return [200, { ticket_id: t.ticket.ticket_id }];
    }
    case "tickets": {
      const r = tickets(body.filters || {});
      if (r[0] === 200 && !u.rights.crm) r[1].rows = r[1].rows.map((x) => { const o = { ...x }; delete o.client_name; return o; });
      return r;
    }
    case "void": {
      const t = st.tickets.find((x) => x.ticket.ticket_id === body.ticket_id);
      if (!t) return err(404, "No sale with that reference.");
      if (typeof body.reason !== "string" || !body.reason.trim()) return err(400, "reason is required.");
      if (!["delardi", "training"].includes(t.ticket.source)) return err(409, "only a sale from this till can be voided");
      if (t.ticket.status === "void") return err(409, "already void");
      let n = 0;
      if (t.ticket.source === "delardi") for (const l of t.lines) {
        const p = st.pieces.find((x) => x.piece_id === l.piece_id);
        if (p && p.state === "sold") { p.state = "in_stock"; n++; }
      }
      Object.assign(t.ticket, { status: "void", void_reason: body.reason.trim(), voided_by: u.name, voided_at: new Date().toISOString() });
      return [200, { ticket_no: t.ticket.ticket_no, pieces_returned: n }];
    }
    case "set_main_no": {
      if (!["till", "colibri"].includes(body.main)) return err(400, "Say which numbers are the main ones: till or colibri.");
      st.main_no = body.main;
      return [200, { main_ticket_no: st.main_no }];
    }
    case "set_mode": {
      if (!["training", "live"].includes(body.mode)) return err(400, "mode must be training or live.");
      st.mode = body.mode;
      if (st.mode === "live" && !st.go_live_date) st.go_live_date = tkDate(0);
      return [200, { mode: st.mode, go_live_date: st.go_live_date }];
    }
    case "clear_training": {
      const tickets = st.tickets.filter((x) => x.ticket.source === "training").length;
      const drafts = st.drafts.filter((d) => d.mode === "training").length;
      st.tickets = st.tickets.filter((x) => x.ticket.source !== "training");
      st.drafts = st.drafts.filter((d) => d.mode !== "training");
      return [200, { tickets, drafts }];
    }
    default: return err(400, "Not in this stand-in yet.");
  }
}

/* ===========================================================================
   A stand-in for crm-api (crm/src/api/index.ts is the contract), for the client
   panel: ping, reference, clients {q}, client {id}, client_add. Shapes as
   crm-api returns them; every person is invented (DLD-9xxx / PRS-9xxx), the
   rep labels are crm/src/qa/mock.js's.
   ========================================================================= */
const CRM_REPS = [
  { label: "Zz Former 1", active: false }, { label: "Zz Rep A.", active: true }, { label: "Zz Rep B.", active: true },
  { label: "Shared (store)", active: true },
];
const CRM_USERS = { demo: { name: "Till Manager", can_edit: true, rep: null }, rep: { name: "Zz Rep A.", can_edit: true, rep: "Zz Rep A." },
  poster: { name: "Zz Poster", can_edit: false, rep: null }, label: { name: "Zz Login Name", can_edit: true, rep: "Zz Rep L." } };
let crm;
function crmClient(o) {
  return Object.assign({
    record_type: "client", record_state: "open", in_colibri: true, in_marketing: true, name_colibri: null, name_marketing: null,
    name_confirmed: null, abc_class: "B", rfm_segment: "Loyal", lifecycle_status: "Active", client_owner: "Shared (store)",
    assigned_owner: null, historic_owner: null, lifetime_spend_uzs: 0, last_purchase_at: null, added_by_hand: false, how_met: null,
    phone_marketing: null,
  }, o);
}
function crmReset() {
  crm = {
    sessions: new Map(), calls: [], nextPrs: 9001, made: [],
    clients: [
      crmClient({ client_id: "DLD-9001", name_colibri: "Zz Соколова Мария Андреевна", abc_class: "A", rfm_segment: "Champion",
        client_owner: "Zz Rep A.", lifetime_spend_uzs: 54700000, last_purchase_at: tkDate(2), phone_marketing: "+998901110001" }),
      crmClient({ client_id: "DLD-9002", name_colibri: "Zz Соколов Игорь Петрович", client_owner: "Zz Rep B.",
        lifetime_spend_uzs: 18000000, last_purchase_at: "2026-05-11" }),
      crmClient({ client_id: "DLD-9003", name_colibri: "Zz Каримова Лола Азизовна", rfm_segment: "At risk", lifecycle_status: "Lapsed",
        lifetime_spend_uzs: 9900000, last_purchase_at: "2025-02-03" }),
    ],
    tx: {
      "DLD-9001": [
        { id: 2, client_id: "DLD-9001", sold_at: tkDate(2), brand: "Chimento", category: "Ring", item: "Кольцо ARMILLAS", qty: 1,
          gross_uzs: 15000000, discount_pct: 0.1, net_uzs: 13500000, advisor: "Zz Rep B.", article: "ZZ-CH-1202", ticket_line_id: LINE_D2 },
        { id: 1, client_id: "DLD-9001", sold_at: "2025-12-03", brand: "Messika", category: "Ring", item: "Кольцо MOVE CLASSIQUE", qty: 1,
          gross_uzs: 41200000, discount_pct: 0, net_uzs: 41200000, advisor: "Zz Rep A.", article: "ZZ-MS-1101", ticket_line_id: null },
      ],
    },
    events: {
      "DLD-9001": [
        { id: 3, client_id: "DLD-9001", at: "2026-10-02T11:00:00Z", actor: "Zz Rep A.", action: "note", field: null, old_value: null,
          new_value: null, note: "Looking for a gift for her sister in December." },
        { id: 1, client_id: "DLD-9001", at: "2026-09-18T10:40:00Z", actor: "Zz Rep A.", action: "field_resolved", field: "name",
          old_value: null, new_value: null, note: "client:colibri" },
      ],
    },
    personal: { "DLD-9001": { ring_sizes: [16.5], about: "Prefers an appointment after 18:00.", about_by: "Zz Rep A.", about_at: "2026-09-20T09:05:00Z" } },
    dates: { "DLD-9001": [{ id: 1, kind: "anniversary", label: null, month: 10, day: 11, year: 2014, added_by: "Zz Rep A." },
      { id: 2, kind: "child_birthday", label: "daughter", month: 12, day: 3, year: 2016, added_by: "Zz Rep A." }] },
  };
}
const crmDisplay = (c) => c.name_confirmed || c.name_colibri || c.name_marketing;
function crmName(id) { const c = crm && crm.clients.find((x) => x.client_id === id); return c ? crmDisplay(c) : null; }
function crmQueue(c) {
  return { client_id: c.client_id, display_name: crmDisplay(c), record_type: c.record_type, review_status: "clean",
    abc_class: c.abc_class, rfm_segment: c.rfm_segment, lifecycle_status: c.lifecycle_status, client_owner: c.client_owner,
    owner_active: true, lifetime_spend_uzs: c.lifetime_spend_uzs, last_purchase_at: c.last_purchase_at,
    added_by_hand: c.added_by_hand, how_met: c.how_met };
}
function crmCard(id) {
  const c = crm.clients.find((x) => x.client_id === id);
  const lines = crm.tx[id] || [];
  const by_brand = {}, by_category = {};
  for (const l of lines) {
    (by_brand[l.brand] = by_brand[l.brand] || { lines: 0, net: 0 }); by_brand[l.brand].lines++; by_brand[l.brand].net += l.net_uzs;
    (by_category[l.category] = by_category[l.category] || { lines: 0, net: 0 }); by_category[l.category].lines++; by_category[l.category].net += l.net_uzs;
  }
  return {
    client: { ...c, historic_owner: c.client_owner }, telegram: { chats: [], suggested: [], missed: [] }, contacts: [],
    personal: crm.personal[id] || null, important_dates: crm.dates[id] || [], queue: crmQueue(c), transactions: lines,
    events: crm.events[id] || [], field_meta: {}, duplicates: [],
    rollup: { lines: lines.length, net: lines.reduce((a, l) => a + l.net_uzs, 0), by_brand, by_category },
  };
}
// The CRM session the home page's sign-in hands over with the till's, or null for a login without CRM rights.
function crmSignIn(pass) {
  const u = CRM_USERS[pass];
  if (!u) return null;
  const token = (Math.random().toString(16).slice(2) + "c".repeat(64)).slice(0, 64);
  crm.sessions.set(token, u);
  return { token, name: u.name, expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), can_edit: u.can_edit };
}
function crmHandle(body) {
  crm.calls.push(body);
  const a = body.action;
  const u = crm.sessions.get(body.token);
  if (!u) return err(401, "That session is not valid. Enter your passcode again.");
  if (a === "ping") return [200, { ok: true, name: u.name, can_edit: u.can_edit, can_import: false, can_export: false, my_rep: u.rep }];
  if (a === "reference") return [200, { name: u.name, can_edit: u.can_edit, can_import: false, can_export: false, my_rep: u.rep,
    sales_reps: CRM_REPS, value_mappings: [], totals: {}, activity: { week: 0, today: 0 } }];
  if (a === "clients") {
    const q = String(body.q || "").trim().toLowerCase(), d = q.replace(/\D/g, "");
    const rows = crm.clients.filter((c) => !q || c.client_id.toLowerCase().includes(q) || String(crmDisplay(c)).toLowerCase().includes(q)
      || (d.length >= 4 && String(c.phone_marketing || "").replace(/\D/g, "").includes(d))).map(crmQueue);
    const lim = body.limit || 50;
    return [200, { rows: rows.slice(0, lim), total: rows.length, limit: lim, offset: 0 }];
  }
  if (a === "client") {
    if (!crm.clients.some((c) => c.client_id === body.id)) return err(404, "No record with that reference.");
    return [200, crmCard(body.id)];
  }
  if (a === "client_add") {
    if (!u.can_edit) return err(403, "Your account can view client records but not change them.");
    const name = String(body.name || "").trim();
    if (!/\p{L}[^]*\p{L}/u.test(name)) return err(400, "Write the client's name.");
    if (!body.force) {
      const key = (x) => String(x || "").toLowerCase().split(/\s+/).sort().join(" ");
      const hits = crm.clients.filter((c) => key(crmDisplay(c)) === key(name)).map((c) => c.client_id);
      if (hits.length) return err(409, "Already on file: " + hits.join(", ") + ". Open that record, or say it is a different person.");
    }
    const id = "PRS-" + crm.nextPrs++;
    crm.clients.push(crmClient({ client_id: id, record_type: "prospect", in_colibri: false, name_marketing: name,
      abc_class: null, rfm_segment: null, lifecycle_status: null, client_owner: body.owner || "Shared (store)",
      lifetime_spend_uzs: null, added_by_hand: true, how_met: body.how_met || null, phone_marketing: body.phone || null }));
    return [200, crmCard(id)];
  }
  return err(400, "Not in this stand-in yet.");
}

reset();

module.exports = {
  handle, signIn, crmSignIn, reset, netOf, crmHandle, tkDate,
  get crm() { return crm; },
  get state() { return st; },
  // another till sells the piece behind the page's back
  sellBehind(serial) { const p = st.pieces.find((x) => x.serial === serial); p.state = "sold"; },
  // the piece is repriced in Inventory while it is on a sale
  repriceBehind(serial, price) { const p = st.pieces.find((x) => x.serial === serial); p.price_uzs = price; },
  // the service of before the posting reference (wave 6, slice 6.4): it knows neither post_once nor post_check
  serviceBefore(on) { st.before = !!on; },
  // a post under a reference that is still running: post_check says so until the function returned here is called
  begin(body) { const ref = String(body.post_ref).toLowerCase(); st.running.add(ref); return () => { st.running.delete(ref); return handle(body); }; },
  // tickets with long names and numbers, to see that nothing is cut
  longTickets() {
    const base = st.tickets.find((x) => x.ticket.ticket_no === "D-000002");
    const add = (n, o, line) => st.tickets.push({ ...base, ...(o.client_name !== undefined ? { client_name: o.client_name } : {}),
      ticket: { ...base.ticket, ticket_id: "30000000-0000-4000-8000-0000000001" + String(n).padStart(2, "0"), ...o.ticket }, lines: [{ ...base.lines[0], ...line }] });
    add(1, { client_name: "Zz Вымышленная-Длиннофамильная Александра-Виктория Константиновна", ticket: { ticket_no: "D-000101", colibri_no: "C-104901", seller: "Zz Продавец Длинноимённый В." } },
      { brand_raw: "Invented Maison", item_name: "Grand Heritage Perpetual Calendar Skeleton Tourbillon Piece", net: 1245600000 });
    add(2, { client_name: "ZzНеразрывноеВымышленноеИмяБезЕдиногоПробелаВСередине", ticket: { ticket_no: "D-000102", colibri_no: null, colibri_check: null, status: "void" } },
      { brand_raw: "Invented Maison", item_name: "Unbrokenpiecenamewithoutasinglespaceinthemiddleofit", net: 24600000 });
    add(3, { client_name: "Zz Invented Buyer With A Rather Long Family Name", ticket: { ticket_no: "C-104902", source: "colibri", colibri_no: null, colibri_check: null } },
      { kind: "refund", brand_raw: "Pomellato", item_name: "Nudo Ring", net: 24600000 });
    // 120-character names, a Colibri number of 40 characters as the main one and as the other one
    const n120 = (s) => s.repeat(20).slice(0, 120), no40 = "C-" + "1049010000".repeat(4).slice(0, 38);
    add(4, { client_name: n120("Zz Вымышленная Длиннофамильная "), ticket: { ticket_no: "D-000104", colibri_no: no40, colibri_check: "differs" } }, { brand_raw: "", item_name: n120("Grand Heritage Calendar "), net: 1245600000 });
    add(5, { client_name: n120("ZzНеразрывноеИмя"), ticket: { ticket_no: "D-000105", colibri_no: no40, display_no: no40, colibri_check: null } }, { kind: "refund", brand_raw: "", item_name: n120("Unbrokenname"), net: 1245600000 });
  },
  // the manager switches the till on another device
  switchModeBehind(mode) { st.mode = mode; if (mode === "live" && !st.go_live_date) st.go_live_date = tkDate(0); },
};
