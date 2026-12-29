// A stand-in for labels-api, for the page's checks. It answers start, list and record as the service (api/index.ts) and the
// database functions behind it do (db/functions/lbl_start.sql, lbl_list.sql, lbl_record.sql, over lbl_rows.sql and lbl_me.sql):
// the same keys, the same rules for which, brand, arrival, q and pieces, the cap of 500, a reprint, a batch sent twice. The service's
// own part comes first, as there: a wrong shape is 400 and the database is not asked; a session that ended is 401; a person
// without "Print tags" is 403 from every action; any other refusal of the database is 409.
// The pieces: 3 brands and 4 arrivals, one of them without a date; pieces in every state a piece in store can have; with and
// without size, barcode, carats and price; long serials; every state of the tag. Everything here is invented.
class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (s, m) => { throw new Fail(s, m); };
const NO_ACCESS = "This account does not have access to Labels.";

// print: the right "Print tags" (board_users.can_print_tags)
const RIGHTS = { demo: true, rep: true, none: false };
const PASSCODES = {
  demo: { name: "Zz Tessa Boss", print: true },
  rep:  { name: "Zz Rita Rep",   print: true },
  none: { name: "Zz Nina New",   print: false },
};
const IN_STORE = ["in_stock", "reserved", "booked_out", "damaged"];
const LAYOUT_IDS = ["tag_58x31", "dumbbell_56x13"];
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
// A tag code as the database makes it (lbl_tag_code): a 2, a running number of ten digits, the GS1 check digit.
function tagCode(n) {
  const body = "2" + String(n).padStart(10, "0");
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += Number(body[i]) * (i % 2 === 0 ? 3 : 1);
  return body + (10 - sum % 10) % 10;
}
const SERIAL_28 = "000.ZZ.0000.ZZ-ZZZ00.00.0000";
const NAME_110 = "Цепь Zz Brand Aurelle Rivière из белого и розового золота 18 карат с бриллиантами круглой огранки, длина 42 см";

let pieces, prints, sessions, calls, posted, failNext, expired, seq, printSeq;
const delay = {};
// A piece on file (ops_pieces with what lbl_rows reads beside it). The first is number 1: its reference ends in 1, its serial
// is ZZ.LBL.0001, its code is tagCode(9000000001).
function mk(o) {
  seq++;
  const n = String(seq).padStart(4, "0");
  const p = Object.assign({ piece_id: id(seq), tag_code: tagCode(9000000000 + seq), brand: "Zz Brand", article: "ZZ-A-" + n, serial: "ZZ.LBL." + n, size: null, state: "in_stock",
    price_uzs: 20000000 + seq * 250000, barcode: "600000000" + n, name_ru: "Кольцо Zz Brand Aurelle, белое золото", category: "jewellery", retail_category: "ring",
    metal_keys: ["white_gold"], carat: null, arrived: null }, o);
  pieces.push(p);
  return p;
}
// A recorded print of a piece (a row of lbl_prints), as somebody confirmed it at some time.
function print(p, o) {
  const row = Object.assign({ print_id: ++printSeq, batch_id: id(900000 + printSeq), piece_id: p.piece_id, tag_code: p.tag_code, layout: "tag_58x31", price_uzs: p.price_uzs,
    reprint: prints.some((x) => x.piece_id === p.piece_id), printed_by: "Zz Rita Rep", printed_at: "2026-12-12T08:30:00Z" }, o);
  prints.push(row);
  return row;
}
// More pieces without a tag, until `total` of them have none (the list takes 500).
function upTo(total) {
  for (let n = rows().filter((r) => r.prints === 0).length; n < total; n++) mk({ arrived: "2026-12-01", size: n % 3 ? null : String(48 + n % 9) });
}
function reset() {
  pieces = []; prints = []; sessions = new Map(); calls = []; posted = []; failNext = null; expired = false; seq = 0; printSeq = 0;
  for (const k of Object.keys(delay)) delete delay[k];
  for (const k of Object.keys(RIGHTS)) PASSCODES[k].print = RIGHTS[k];
  // Zz Brand, arrived 24 Dec 2026: nineteen pieces, none with a tag
  const A = { arrived: "2026-12-24" };
  mk({ ...A, price_uzs: 115171875, size: "52", carat: 0.45, retail_category: "earrings", name_ru: "Серьги Zz Brand Aurelle, белое золото, бриллианты" });
  mk({ ...A, retail_category: "necklace", name_ru: "Колье Zz Brand Aurelle, розовое золото", metal_keys: ["rose_gold"] });
  mk({ ...A, barcode: null, size: "17", carat: 1.2 });
  mk({ ...A, serial: SERIAL_28, article: "ZZ.000.00.ZZ", category: "watch", retail_category: "watch", name_ru: "Часы Zz Brand Meridian 41 мм, сталь", metal_keys: ["steel"] });
  mk({ ...A, price_uzs: null });
  mk({ ...A, price_uzs: 1250000000, carat: 12.5, name_ru: "Колье Zz Brand Rivière, белое золото, бриллианты" });
  mk({ ...A, state: "reserved", size: "54" });
  mk({ ...A, metal_keys: ["white_gold", "yellow_gold", "rose_gold"], name_ru: "Браслет Zz Brand Trio, три золота" });
  mk({ ...A, name_ru: NAME_110, retail_category: "necklace", metal_keys: ["white_gold", "rose_gold"] });
  mk({ ...A, metal_keys: ["bronze"], name_ru: "Брошь Zz Brand Aurelle" });
  for (let i = 0; i < 9; i++) mk({ ...A, size: i % 2 ? String(50 + i) : null, carat: i % 3 ? null : 0.3 + i / 10 });
  // Zz Brand, arrived 5 Oct 2026: two with their tag, one whose price has changed since, one lent out with none
  const B = { arrived: "2026-10-05" }, was = (p, over) => print(p, Object.assign({ printed_at: "2026-11-02T06:10:00Z" }, over));
  print(mk({ ...B, size: "51" }), {});
  was(mk({ ...B, carat: 0.8 }), { layout: "dumbbell_56x13" });
  was(mk({ ...B, price_uzs: 48000000 }), { price_uzs: 45500000 });
  mk({ ...B, state: "booked_out" });
  // Zz Other, arrived 16 Nov 2026: three with their tag, one with an old price, one damaged with none
  const C = { brand: "Zz Other", arrived: "2026-11-16", name_ru: "Подвеска Zz Other Lumen, жёлтое золото", metal_keys: ["yellow_gold"], retail_category: "pendant" };
  for (let i = 0; i < 3; i++) was(mk({ ...C, serial: "ZZ.LBL.O-" + (i + 1) }), {});
  was(mk({ ...C, price_uzs: 9500000 }), { price_uzs: 9000000 });
  mk({ ...C, state: "damaged", barcode: null });
  // Zz Third, no arrival date: one printed twice (the second a reprint), two with no tag
  const D = { brand: "Zz Third", arrived: null, category: "accessory", retail_category: "strap", name_ru: "Ремешок Zz Third, каучук и кожа", metal_keys: ["rubber", "leather"] };
  mk({ ...D, price_uzs: 850000 });
  const twice = mk({ ...D, serial: "ZZ-STRAP-000000000000000030" });
  was(twice, {}); print(twice, {});
  mk({ ...D });
  // not in the list: one sold since its tag was printed, one on its way that has no code yet
  was(mk({ ...C, state: "sold", serial: "ZZ.LBL.SOLD" }), {});
  mk({ ...C, state: "in_transit", tag_code: null, serial: "ZZ.LBL.WAY" });
}

// ---- the database's part
// lbl_rows: the pieces in store that have a code, each with its newest print and how many there are.
function rows() {
  return pieces.filter((p) => p.tag_code && IN_STORE.includes(p.state)).map((p) => {
    const mine = prints.filter((x) => x.piece_id === p.piece_id);
    const last = mine.slice().sort((a, b) => String(b.printed_at).localeCompare(String(a.printed_at)) || b.print_id - a.print_id)[0] || null;
    return Object.assign({}, p, { prints: mine.length, last, tag: !last ? "none" : last.price_uzs !== p.price_uzs ? "price_changed" : "ok" });
  });
}
// order by brand, arrived desc nulls last, article, serial, tag_code
const asc = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);
const newest = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? 1 : -1);
const inOrder = (a, b) => asc(a.brand, b.brand) || newest(a.arrived, b.arrived) || asc(a.article, b.article) || asc(a.serial, b.serial) || asc(a.tag_code, b.tag_code);
// a piece as lbl_list and lbl_record write it
const out = (r) => ({ piece_id: r.piece_id, tag_code: r.tag_code, brand: r.brand, article: r.article, serial: r.serial, size: r.size, state: r.state, price_uzs: r.price_uzs,
  barcode: r.barcode, name_ru: r.name_ru, category: r.category, retail_category: r.retail_category, metal_keys: r.metal_keys.slice(), carat: r.carat, arrived: r.arrived, tag: r.tag,
  last: r.last ? { at: r.last.printed_at, by: r.last.printed_by, layout: r.last.layout, price_uzs: r.last.price_uzs } : null, prints: r.prints });
const arrivalKey = (r) => r.brand + "|" + (r.arrived || "");
const count = (list, f) => list.filter(f).length;
function groups(list, key) {
  const m = new Map();
  for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return [...m.values()];
}
function start(u) {
  const r = rows(), noTag = (x) => x.prints === 0;
  return { me: { name: u.name },
    counts: { in_store: r.length, no_tag: count(r, noTag), price_changed: count(r, (x) => x.tag === "price_changed") },
    brands: groups(r, (x) => x.brand).map((g) => ({ brand: g[0].brand, n: g.length, no_tag: count(g, noTag) })).sort((a, b) => asc(a.brand, b.brand)),
    arrivals: groups(r, arrivalKey).map((g) => ({ key: arrivalKey(g[0]), brand: g[0].brand, arrived: g[0].arrived, n: g.length, no_tag: count(g, noTag) }))
      .sort((a, b) => newest(a.arrived, b.arrived) || asc(a.brand, b.brand)) };
}
// lbl_list. The database takes the blanks off the ends of q; a tag code is twelve digits once its white space is out, and
// what counts as white space there is the plain kind only (a no-break space is not), so the page sends a code bare.
// With pieces (ids) it is those of them that are in store, and the other keys are not looked at.
function list(p) {
  if (p.pieces !== undefined) {
    const named = new Set(p.pieces), those = rows().filter((x) => named.has(x.piece_id)).sort(inOrder);
    return { total: those.length, pieces: those.slice(0, 500).map(out) };
  }
  const which = ["price_changed", "all"].includes(p.which) ? p.which : "no_tag";
  const brand = p.brand || null, arrival = p.arrival || null;
  let q = String(p.q === undefined ? "" : p.q).replace(/^ +| +$/g, ""), code = q.replace(/[ \t\n\r\f\v]/g, "");
  if (/^[0-9]{12}$/.test(code)) q = null; else { code = null; if (q === "") q = null; }
  const part = q === null ? null : q.toLowerCase(), has = (v) => v !== null && v.toLowerCase().includes(part);
  const w = rows().filter((x) => (!brand || x.brand === brand) && (!arrival || arrivalKey(x) === arrival) && (code === null || x.tag_code === code)
    && (q === null || has(x.serial) || has(x.article) || x.barcode === q)
    && (which === "all" || (which === "price_changed" ? x.tag === "price_changed" : x.tag === "none"))).sort(inOrder);
  return { total: w.length, pieces: w.slice(0, 500).map(out) };
}
// lbl_record: one row for a piece and a batch; a batch sent again writes nothing; a print of a piece that has a row of
// another batch is a reprint. Every piece must be on file with the code that was drawn, whatever its state by now.
function record(u, a) {
  if (a.pieces.some((x) => !pieces.some((o) => o.piece_id === x.piece_id && o.tag_code === x.tag_code))) fail(409, "A piece in this batch is not on file with that code. Load the list again.");
  const at = new Date().toISOString();
  let recorded = 0;
  for (const x of a.pieces) {
    if (prints.some((r) => r.batch_id === a.batch && r.piece_id === x.piece_id)) continue;
    prints.push({ print_id: ++printSeq, batch_id: a.batch, piece_id: x.piece_id, tag_code: x.tag_code, layout: a.layout, price_uzs: x.price_uzs,
      reprint: prints.some((r) => r.piece_id === x.piece_id && r.batch_id !== a.batch), printed_by: u.name, printed_at: at });
    recorded++;
  }
  const sent = new Set(a.pieces.map((x) => x.piece_id));
  return { recorded, pieces: rows().filter((r) => sent.has(r.piece_id)).sort(inOrder).map(out) };
}

// ---- the service's part (api/index.ts): the shape of what the page sends
const obj = (v, what) => { if (v === null || typeof v !== "object" || Array.isArray(v)) fail(400, what + " must be an object."); return v; };
const uuid = (v, what) => { if (typeof v !== "string" || !ID.test(v)) fail(400, `That is not a valid ${what} reference.`); return v.toLowerCase(); };
const textIn = (v, max, what) => { if (typeof v !== "string" || v.length > max) fail(400, `${what} must be text of at most ${max} characters.`); return v; };
function filterIn(v) {
  const o = obj(v, "filter"), f = {};
  if (o.which !== undefined) { if (!["no_tag", "price_changed", "all"].includes(o.which)) fail(400, "which must be no_tag, price_changed or all."); f.which = o.which; }
  if (o.brand !== undefined) f.brand = textIn(o.brand, 120, "brand");
  if (o.arrival !== undefined) f.arrival = textIn(o.arrival, 120, "arrival");
  if (o.q !== undefined) f.q = textIn(o.q, 80, "q");
  if (o.pieces !== undefined) {
    if (!Array.isArray(o.pieces) || o.pieces.length < 1 || o.pieces.length > 500) fail(400, "A read takes 1 to 500 pieces.");
    f.pieces = o.pieces.map((x) => uuid(x, "piece"));
  }
  return f;
}
function recordIn(b) {
  const batch = uuid(b.batch, "batch");
  if (!LAYOUT_IDS.includes(b.layout)) fail(400, "That is not a tag layout.");
  if (!Array.isArray(b.pieces) || b.pieces.length < 1 || b.pieces.length > 500) fail(400, "A batch takes 1 to 500 tags.");
  return { batch, layout: b.layout, pieces: b.pieces.map((x) => {
    const o = obj(x, "A piece"), piece_id = uuid(o.piece_id, "piece");
    if (typeof o.tag_code !== "string" || !/^[0-9]{12}$/.test(o.tag_code)) fail(400, "A tag code is 12 digits.");
    if (o.price_uzs !== null && (typeof o.price_uzs !== "number" || !Number.isSafeInteger(o.price_uzs) || o.price_uzs < 0)) fail(400, "Each piece needs price_uzs: a whole number from 0, or null when it has no price.");
    return { piece_id, tag_code: o.tag_code, price_uzs: o.price_uzs };
  }) };
}
const userOf = (name) => Object.values(PASSCODES).find((u) => u.name === name);
// ses_check: the session says who asks, and nothing more
function session(token) {
  if (expired) fail(401, "Your session has expired. Enter your passcode again.");
  const s = sessions.get(token);
  if (!s) fail(401, "That session is not valid. Enter your passcode again.");
  return userOf(s.name);
}
// lbl_me: asked by each of the three functions, as the rights stand at that moment
const may = (u) => { if (!u || !u.print) fail(403, NO_ACCESS); return u; };
// A session for a passcode's person, as the home page's sign-in would have made it: the checks start the page from one.
function signIn(pass, at) {
  const u = PASSCODES[pass];
  const token = "tok-" + Math.random().toString(16).slice(2).padEnd(28, "0");
  sessions.set(token, { name: u.name });
  return { token, name: u.name, expires_at: new Date((at ? new Date(at).getTime() : Date.now()) + 8 * 3600000).toISOString() };
}
function handle(body) {
  calls.push(JSON.parse(JSON.stringify(body)));
  try {
    const action = body.action;
    if (failNext && failNext === action) { failNext = null; return [500, { error: "Something went wrong on the server." }]; }
    if (action === "health") return [200, { ok: true, key: "secret" }];
    const u = session(body.token);
    if (action === "start") return [200, start(may(u))];
    if (action === "list") { const f = filterIn(body.filter); may(u); return [200, list(f)]; }
    if (action === "record") { const a = recordIn(body); return [200, record(may(u), a)]; }
    fail(400, `Unknown action: ${action}`);
  } catch (e) {
    if (e instanceof Fail) return [e.status, { error: e.message }];
    throw e;
  }
}
reset();
module.exports = { handle, mk, print, upTo, signIn, reset, delay, tagCode, id, PASSCODES, SERIAL_28, NAME_110,
  get calls() { return calls; }, get pieces() { return pieces; }, get prints() { return prints; },
  // every call as the page posted it, whatever became of it on its way (qa/lib.js writes it down); calls is what the service heard
  get posted() { return posted; },
  get failNext() { return failNext; }, set failNext(v) { failNext = v; },
  // the session ends; "Print tags" is taken from a person, and given back
  expire() { expired = true; }, revoke(pass) { PASSCODES[pass].print = false; }, restore(pass) { PASSCODES[pass].print = true; } };
