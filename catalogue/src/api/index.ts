import { FilterInputError, normaliseFilterRequest } from "./filter-v2.ts";

// Enable only after migration/backfill and staging checks have succeeded.
const FILTER_V2_ENABLED = Deno.env.get("CATALOGUE_FILTER_V2_ENABLED") === "true";

// Delardi Catalogue — catalogue-api
//
// Same shape as crm-api and the other tools' services: this function is the only route to the
// catalogue, the page holds no database key, and every action needs the session
// token from the single sign-in on the Delardi tools page.
//
//   * The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//     takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone. The session proves
//     who the person is; it carries no rights. What the person may do (view the catalogue, manage the reports, see
//     clients) is re-read from board_users on every call.
//   * The catalogue is read-only. The one write a viewer can make is reporting an
//     error on a model page (cat_reports). Seeing and closing the reports is a
//     right of its own, can_manage_catalogue.
//   * Loading the catalogue is not done with a session: `import_load` takes a
//     one-time key whose digest sits in cat_import_tokens (two hours, single use)
//     and hands the payload to cat_load(), which replaces the catalogue in one
//     transaction. Claude prepares the payload from the Colibri Data Hub.
//   * No cost data exists anywhere in these tables. Sale prices are returned;
//     the page hides them behind the eye button.
//
// v1 — 24 Oct 2026. Part 1 of the catalogue: reference, list, model, reports,
// import.
// v2 — 24 Oct 2026. Part 3: the list filters on metal, stone, movement and case
// size (metals, stones, no_stones, movements, case_min, case_max), from facets
// cat_rebuild_facets() reads off the attributes at every load. The reference
// carries their counts. The model page gains the receipt name and sources for
// the catalogue owner only.
// v3 — 25 Oct 2026. Photos. The website's product photos, made into 1200 px and
// 400 px WebP on Alex's computer, arrive through `photo_upload` with an upload
// key (cat_import_tokens, purpose = photos: two hours, a whole batch) and are
// stored in the public-read bucket `catalogue-photos` (the same photos are public
// on delardi.uz). The model page gets its photos; list cards get the first one
// through cat_models.image_key. The reference carries the bucket's address.
// v5 — 26 Oct 2026. Russian values. Each attribute on the model page carries `ru`
// when cat_text_ru holds a translation of its English text (via cat_ru_for).
// v4 — 26 Oct 2026. In transit. Pieces a brand has shipped but Colibri does not
// have yet sit in cat_incoming (from the packing list: serial, size, shipment);
// cat_apply_incoming() keeps qty_transit on models and variants. "In stock"
// lists include them, stock = "transit" lists only them, and the model page gets
// each colour's `transit` pieces. A piece drops out as soon as its serial is in
// stock. No supplier price is stored.
// v17 — 27 Nov 2026. One piece register. Pieces, sizes, prices and transit come from the Stock
// register (ops_pieces) through the views cat_live_pieces and cat_live_incoming; cat_refresh_stock
// keeps the counts on models and variants as pieces change, and cat_refresh_if_dirty() rebuilds
// search and the filter caches before a list read when a piece changed since the last rebuild.
// A reserved, booked-out or damaged piece is not offered.
// v6 — 27 Oct 2026. A size filter. cat_models.size_keys lists the sizes a model
// has in stock (from its physical pieces); `sizes` filters on them with the same
// overlap test as metals and stones. The per-category facet (sizes, broken down
// by retail category) is in cat_reference, so the page can show only the sizes
// that belong to the category being browsed.
// v7 — 27 Nov 2026. "Newest arrivals" sorts by the latest arrival date of the
// pieces in stock (from their receipts), not by the year alone.
// v18 — 29 Nov 2026. A design the upload created is marked new (cat_models.is_new): `is_new` comes with
// every list card and the model page, and `clear_new {model_id}` (catalogue owner) takes the mark off.
//
// v19 — 30 Nov 2026. To order. A design can be marked orderable (cat_models.to_order, cat_variants.to_order): the
// list rows carry to_order and the order price range (order_price_min_uzs / order_price_max_uzs, null = price on
// request), the colours carry to_order, order_price_uzs and order_sizes, and the colour dots carry to_order.
// stock = "order" lists the marked designs; stock = "out" leaves them out; "newest" sorts by avail_rank (in stock,
// in transit, to order, the rest) before the arrival date.
// (2 Dec 2026, still v19) The price filter and the price sorts read cat_models.list_price_min_uzs / list_price_max_uzs:
// the order prices of a design to order with nothing in the boutique or in transit, the piece prices otherwise (kept
// by a trigger, migration 20261207_ord_3b_review_fixes.sql), so a design to order is found and sorted by its order price.
// (2 Dec 2026, still v19) A design the to-order rows created, taken off order and never held (cat_models.hidden) is
// not in the Catalogue: every list (so search, Sold out and the v2 hydration by ids) adds hidden=is.false, the model
// page answers 404 as for a design that is gone, and related designs leave it out. cat_reference and the v2 cache
// leave it out in the database.
//
// v20 — 3 Dec 2026. The website photo batch only adds (`photo_upload` calls cat_photo_batch): a photo already on the
// design or one a person removed answers { ok, skipped } and stores no file; a new one goes to the end of its colour's
// order and the design's main photo changes only when it has none.
//
// v21 — 4 Dec 2026. Reads the new secret key when present, falls back to the legacy key; `health` says which (`key`) and whether Storage answers.
//
// v22 — 4 Dec 2026. The session is checked by the database through the shared sign-in block; `unlock` and its wrong-try
// bookkeeping are removed; the service answers browsers only from our own pages (see the shared block). `import_load` and
// `photo_upload` keep their one-time keys (scripts send no Origin header, so the origin rule lets them through).
//
// v23 — 22 Dec 2026. Held pieces. A design whose only pieces are damaged, reserved or booked out is not sold out: its
// rows, colours and related designs carry `held: true` (nothing in stock, in transit or to order, but such a piece).
// Why it is held is for staff only and never sent unasked: a request with `held_reasons: true` (the page's staff view)
// also gets the counts qty_damaged, qty_reserved and qty_booked_out, and the facet option "held"; the client view does
// not ask. stock = "held" and filters.availability = "held" list them; stock = "out" leaves them out. The reference
// says capabilities.held_reasons, so a page asks only a service that knows the word (filter version 2 refuses unknown
// keys). Needs the columns of migration 20270102_cat_held_01_counts.sql: run it before this version is deployed.
//
// v24 — 24 Dec 2026. One card per design. A design's references (gold, carat, strap colour) stand on one card when the
// database's switch is on (cat_facet_revision.folded): the reference then says capabilities.folds and a page asks with
// `folds: true`. The filtered list and its counts are then of designs (cat_filter_v2), and every row of a list, the model
// page's `model` and its related designs carry `fold: {fold_id, design_no, versions}` where the reference has sisters. The
// model page also gets `borrow` (collection, style and setting of a sister, when its own colours have none) and who bought
// the sisters: `fold_buyers`, or `fold_buyers_count` for people who may not see clients. `offered: true` leaves sold-out
// references out of the filtered list (client view). Not asked, every answer is as before. Needs 20270106_cat_fold_02_page.sql.
//
// v25 — 25 Dec 2026. Reserved and Marketing. A request with `piece_states: true` (the page's staff view; the reference says
// capabilities.piece_states) gets, on a model page, each colour's pieces one by one with what they are (`piece_states`:
// in stock, reserved, booked out = "Marketing", damaged; until when, for whom, the note) and `can_reserve`; in the filter
// it may choose "damaged", "reserved" and "marketing", which find every design with such a piece. The client's name goes
// only to people who may see clients, the others get the client's reference. `set_piece_state` reserves a piece, lends it
// to marketing or puts it back in stock; who may is the database's to say (cat_set_piece_state), and its refusal comes
// back as 409 with its own words. Not asked, every answer is as before. Needs 20270120_cat_state_01_labels.sql.
//
// v26 — 26 Dec 2026. "Sell this". A model page asked with `piece_states: true` also says `can_sell`: whether the person may
// make sales. The page then links each piece in stock to the Cash Registry, which decides by itself.
//
// v27 — 26 Dec 2026. A reservation can be changed: `set_piece_state` from reserved to reserved gives it another day, client
// or note (the reference says capabilities.piece_change). For whom, the page finds through crm-api, with the person's own
// right to the clients; here only the reference arrives, as before. Needs 20270122_cat_reserve_01_client.sql.
//
// The source lives in the repository at catalogue/src/api/index.ts and is kept
// identical to the deployed function.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// The database key: the new secret key when the function has one, else the legacy service key. A secret key goes on the
// `apikey` header only (sent as a Bearer token it is refused); the legacy key is sent on both headers.
const SECRET_KEY = (() => {
  try {
    const v = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "")?.default;
    return typeof v === "string" && v ? v : "";
  } catch { return ""; }
})();
const KEY_KIND: "secret" | "legacy" = SECRET_KEY ? "secret" : "legacy";
const KEY = SECRET_KEY || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DB_HEADERS: Record<string, string> = KEY_KIND === "secret"
  ? { apikey: KEY }
  : { apikey: KEY, Authorization: "Bearer " + KEY };

const PAGE_DEFAULT = 60;
const PAGE_MAX = 200;
const MAX_IMPORT_BYTES = 20_000_000;
const BUCKET = "catalogue-photos";
const MAX_PHOTO_BYTES = 2_000_000;

const CATEGORIES = ["watch", "jewellery", "accessory"];
const RETAIL = ["ring", "necklace", "earrings", "bracelet", "cufflinks", "watch", "strap", "clasp", "bracelet_element"];
const GENDERS = ["women", "men", "unisex"];
const STOCK = ["in", "out", "all", "transit", "order", "held"];
const REPORT_STATUSES = ["open", "fixed", "rejected"];
const METALS = ["white_gold", "yellow_gold", "rose_gold", "gold", "platinum", "silver", "steel", "titanium", "ceramic", "carbon", "aluminium", "rubber", "leather"];
const STONES = ["diamond", "lab_diamond", "sapphire", "emerald", "ruby", "rubellite", "tsavorite", "tanzanite", "topaz", "amethyst", "pearl", "mother_of_pearl", "opal", "turquoise", "malachite", "lapis", "onyx", "agate", "crystal"];
const MOVEMENTS = ["automatic", "quartz", "manual"];
const SORTS: Record<string, string> = {
  // v7 (27 Nov 2026): by the real arrival date of the pieces in stock (cat_refresh_arrival_dates), then the year.
  newest: "avail_rank.asc,latest_arrival_date.desc.nullslast,latest_arrival_year.desc.nullslast,brand.asc,model_id.asc",
  brand: "brand.asc,collection.asc.nullslast,model_name.asc.nullslast,model_id.asc",
  price_asc: "list_price_min_uzs.asc.nullslast,model_id.asc",
  price_desc: "list_price_max_uzs.desc.nullslast,model_id.asc",
  reference: "model_id.asc",
  completeness: "completeness.asc,model_id.asc",
};
const LIST_COLUMNS = [
  "model_id", "article", "brand", "category", "retail_category", "subcategory", "collection", "model_name",
  "gender", "material", "name_en", "name_ru", "in_stock", "qty_stock", "qty_transit", "price_min_uzs", "price_max_uzs",
  "latest_arrival_year", "variant_count", "completeness", "missing_crucial", "has_unconfirmed", "image_key",
  "metal_keys", "stone_keys", "movement", "case_mm", "is_new", "to_order", "order_price_min_uzs", "order_price_max_uzs",
  "qty_damaged", "qty_reserved", "qty_booked_out",   // never sent as they are: heldOut()
].join(",");
const VARIANT_COLUMNS = [
  "variant_id", "colour_code", "colour_name_en", "colour_name_ru", "material", "in_stock", "qty_stock", "qty_transit",
  "price_uzs", "arrival_years", "description_ru", "description_en", "found_online", "confidence", "sources",
  "conflicts", "notes", "sort_order", "to_order", "order_price_uzs", "order_sizes",
  "qty_damaged", "qty_reserved", "qty_booked_out",   // never sent as they are: heldOut()
].join(",");

class HttpErr extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}

function json(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

async function sha256hex(input: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- db helpers
async function db(path: string, init: RequestInit = {}, extra: Record<string, string> = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...DB_HEADERS,
      "Content-Type": "application/json",
      ...extra,
    },
  });
  const text = await res.text();
  if (!res.ok) throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
  return { body: text ? JSON.parse(text) : null, headers: res.headers };
}
const select = async (path: string) => (await db(path)).body;
const insert = async (table: string, row: unknown, prefer = "return=representation") =>
  (await db(table, { method: "POST", body: JSON.stringify(row) }, { Prefer: prefer })).body;
const patch = async (path: string, row: unknown) =>
  (await db(path, { method: "PATCH", body: JSON.stringify(row) }, { Prefer: "return=representation" })).body;
const rpc = async (fn: string, args: Record<string, unknown>) =>
  (await db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) })).body;
// For the functions that refuse with a sentence meant for the person (a plain `raise exception`, SQLSTATE P0001): it goes
// to the page as 409, word for word. Not 403, which the page takes for a lost session. Any other fault stays a 500.
async function rpcSays(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...DB_HEADERS, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const text = await res.text();
  if (res.ok) return text ? JSON.parse(text) : null;
  let err: { code?: string; message?: string } = {};
  try { err = JSON.parse(text); } catch { /* not JSON */ }
  if (err.code === "P0001" && err.message) throw new HttpErr(409, err.message);
  throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
}

// ------------------------------------------------------------- sanitisation
function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}
// What this service says today for a session that is not valid and for one that has expired.
const MSG_NOT_VALID = "That session is not valid. Enter your passcode again.";
const MSG_EXPIRED = "Your session has expired. Enter your passcode again.";
const OPEN_FROM_PAGE = "Open the tools from the Delardi tools page.";

// ===== BEGIN shared sign-in block (the same text in every tool service; change all copies together) =====
// Needs from the file around it: str(), rpc(), HttpErr, MSG_NOT_VALID, MSG_EXPIRED. It builds its own CORS header set
// (corsFor), so no CORS constant is needed.
// Pages we answer: only our own tools pages. A browser from anywhere else gets a refusal before anything is read.
const ALLOWED_ORIGINS = ["https://alexdelardi.github.io"];

// "ours": the request names one of our pages. "none": no Origin header (a script, not a browser page).
// "foreign": any other page.
function originOf(req: Request): "ours" | "none" | "foreign" {
  const o = req.headers.get("origin");
  if (!o) return "none";
  return ALLOWED_ORIGINS.includes(o) ? "ours" : "foreign";
}

// The answer headers for this request. Only our own pages are named in Access-Control-Allow-Origin; Vary tells caches
// that the answer depends on the page that asked.
function corsFor(req: Request): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (originOf(req) === "ours") h["Access-Control-Allow-Origin"] = req.headers.get("origin")!;
  return h;
}

// The caller's network address as the platform's edge saw it: cf-connecting-ip when present, else the first entry of
// x-forwarded-for. Anything that is not a plain IPv4 or IPv6 address (a label, junk, something very long) becomes
// "unknown", so a caller cannot pick the name its tries are counted under.
function clientIp(req: Request): string {
  const raw = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "";
  const ip = raw.trim();
  if (ip.length > 45) return "unknown";
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) return v4.slice(1).every((n) => Number(n) <= 255) ? ip : "unknown";
  if (/^[0-9a-fA-F:]+$/.test(ip) && (ip.match(/:/g) ?? []).length >= 2) return ip;
  return "unknown";
}

// The session check, done by the database (ses_check): unknown token, or a session past its end or idle too long, is
// refused with 401. Also counts as the person being active.
async function sessionOf(token: unknown, tool: string): Promise<{ name: string; expires_at: string }> {
  const t = str(token, 100);
  if (!t || t.length < 20) throw new HttpErr(401, MSG_NOT_VALID);
  const r = await rpc("ses_check", { p_token: t, p_tool: tool });
  if (r?.ok === true && typeof r.name === "string") return { name: r.name, expires_at: r.expires_at as string };
  if (r?.reason === "expired" || r?.reason === "idle") throw new HttpErr(401, MSG_EXPIRED);
  throw new HttpErr(401, MSG_NOT_VALID);
}
// ===== END shared sign-in block =====

function enumOrNull(v: unknown, allowed: string[], field: string): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !allowed.includes(v)) throw new HttpErr(400, `Unknown ${field}.`);
  return v;
}
function listOf(v: unknown, allowed: string[] | null, field: string, max = 30): string[] {
  if (v === undefined || v === null || v === "") return [];
  const arr = Array.isArray(v) ? v : [v];
  const out: string[] = [];
  for (const x of arr.slice(0, max)) {
    const s = str(x, 120);
    if (!s) continue;
    if (allowed && !allowed.includes(s)) throw new HttpErr(400, `Unknown ${field}.`);
    out.push(s);
  }
  return out;
}
function intIn(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}
// A value inside a PostgREST in.(...) list: quoted, with quotes and backslashes escaped.
const inList = (xs: string[]) => encodeURIComponent(`(${xs.map((x) => `"${x.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`);
// A value inside a PostgREST array literal {…} (for ov.): quoted, with quotes and backslashes escaped.
const arrLit = (xs: string[]) => encodeURIComponent(`{${xs.map((x) => `"${x.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`);
// One search word, safe for an ilike pattern.
function words(v: unknown): string[] {
  const s = str(v, 200);
  if (!s) return [];
  return s.toLowerCase().replace(/[%_*(),"\\]/g, " ").split(/\s+/).filter((w) => w.length > 0).slice(0, 8);
}
function modelId(v: unknown): string {
  const s = str(v, 80);
  if (!s || !/^[^\s"'\\]+$/u.test(s)) throw new HttpErr(400, "Unknown model.");
  return s;
}

// v3: photos
function b64(v: unknown): Uint8Array | null {
  if (typeof v !== "string" || v.length > MAX_PHOTO_BYTES * 1.4) return null;
  try {
    const bin = atob(v);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
// Storage keys keep letters, digits, dot, dash and underscore; anything else becomes "_".
const safePath = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80);
async function putObject(path: string, bytes: Uint8Array) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { ...DB_HEADERS, "Content-Type": "image/webp",
      "x-upsert": "true", "Cache-Control": "max-age=604800" },
    body: bytes,
  });
  if (!res.ok) throw new HttpErr(500, `storage rejected the photo (${res.status}): ${await res.text()}`);
}

// --------------------------------------------------------------- session mgmt
interface Session { name: string; canManage: boolean; canSeeClients: boolean; canReserve: boolean; canSell: boolean }

async function requireSession(token: unknown): Promise<Session> {
  const s = await sessionOf(token, "catalogue");
  const name = s.name;
  const users = await select(
    `board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=can_view_catalogue,can_manage_catalogue,can_view_crm,can_reserve_pieces,can_manage_stock,can_post_sales`,
  );
  const user = users?.[0];
  if (!user || !user.can_view_catalogue) throw new HttpErr(403, "This account does not have access to the catalogue.");
  return { name, canManage: !!user.can_manage_catalogue, canSeeClients: !!user.can_view_crm,
    canReserve: !!(user.can_reserve_pieces || user.can_manage_stock),   // what the page shows; the database decides (ops_has_right)
    canSell: !!user.can_post_sales };   // the same: the Cash Registry decides
}

async function requireManager(token: unknown): Promise<Session> {
  const s = await requireSession(token);
  if (!s.canManage) throw new HttpErr(403, "Only the catalogue owner can see the reports.");
  return s;
}

// --------------------------------------------------------------- held pieces
// Every design and colour row leaves through here. `held`: nothing in stock, in transit or to order, but a piece that is
// damaged, reserved or booked out. The reason (the three counts) only when the request asked for it.
type Row = Record<string, unknown>;
function heldOut(row: Row, reasons: boolean): Row {
  const { qty_damaged, qty_reserved, qty_booked_out, ...rest } = row;
  const n = [qty_damaged, qty_reserved, qty_booked_out].map((x) => Number(x) || 0);
  const held = !row.in_stock && !(Number(row.qty_transit) > 0) && !row.to_order && n.some((x) => x > 0);
  return { ...rest, held, ...(reasons ? { qty_damaged: n[0], qty_reserved: n[1], qty_booked_out: n[2] } : {}) };
}
const asksReasons = (body: Row) => body.held_reasons === true;

// --------------------------------------------------------------- the pieces and their labels
// Every piece in the house of these colours, for staff's page: what it is and, when reserved or lent, until when, for whom
// and why. The note of a damaged piece stays in Inventory, where it is written.
const isDay = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(Date.parse(t + "T00:00:00Z")) && new Date(t + "T00:00:00Z").toISOString().slice(0, 10) === t;
const PIECE_STATES = ["in_stock", "reserved", "booked_out", "damaged"];
async function pieceStatesOf(vids: string[], names: boolean): Promise<Record<string, Row[]>> {
  if (!vids.length) return {};
  const rows: Row[] = await select(`ops_pieces?variant_id=in.${inList(vids)}&state=in.${inList(PIECE_STATES)}` +
    `&select=piece_id,variant_id,serial,size,state,state_since,hold_until,hold_client_id,state_note&order=size.asc.nullslast,serial,piece_id`);
  const ids = names ? [...new Set(rows.map((p) => p.hold_client_id).filter(Boolean))] as string[] : [];
  const who = ids.length ? await select(`crm_queue?client_id=in.${inList(ids)}&select=client_id,display_name`) : [];
  const name = new Map(who.map((c: { client_id: string; display_name: string }) => [c.client_id, c.display_name]));
  const by: Record<string, Row[]> = {};
  for (const p of rows) {
    const lent = p.state === "reserved" || p.state === "booked_out", client = p.hold_client_id as string | null;
    (by[p.variant_id as string] ??= []).push({ piece_id: p.piece_id, serial: p.serial, size: p.size, state: p.state, since: p.state_since,
      ...(lent ? { until: p.hold_until, client, note: p.state_note, ...(client && name.has(client) ? { client_name: name.get(client) } : {}) } : {}) });
  }
  return by;
}

// --------------------------------------------------------------- folds
// The sisters of these references, for a page that asks: {model_id: {fold_id, design_no, versions}}.
interface Fold { fold_id: number; design_no: string; versions: Row[] }
async function foldsOf(ids: string[], body: Row): Promise<Record<string, Fold>> {
  if (body.folds !== true || !ids.length) return {};
  const by = (await rpc("cat_fold_versions", { p_models: [...new Set(ids)] }) ?? {}) as Record<string, Fold>;
  return Object.fromEntries(Object.entries(by).map(([id, f]) => [id, { ...f, versions: f.versions.map((v) => heldOut(v, asksReasons(body))) }]));
}
// What a reference may take from a sister when it has none of its own: never what tells the versions apart.
const BORROWED = ["collection", "subcategory", "setting"];

// ------------------------------------------------------------------ the list
function listFilters(body: Record<string, unknown>): string[] {
  // A design the to-order rows created, taken off order and never held, is not in the Catalogue (cat_models.hidden).
  const f: string[] = ["hidden=is.false"];
  const brands = listOf(body.brands ?? body.brand, null, "brand");
  if (brands.length) f.push(`brand=in.${inList(brands)}`);
  const cat = enumOrNull(body.category, CATEGORIES, "category");
  if (cat) f.push(`category=eq.${cat}`);
  const rc = listOf(body.retail_categories ?? body.retail_category, RETAIL, "retail category");
  if (rc.length) f.push(`retail_category=in.${inList(rc)}`);
  const colls = listOf(body.collections ?? body.collection, null, "collection");
  if (colls.length) f.push(`collection=in.${inList(colls)}`);
  const g = listOf(body.genders ?? body.gender, GENDERS, "gender");
  if (g.length) f.push(`gender=in.${inList(g)}`);
  const stock = enumOrNull(body.stock, STOCK, "stock") ?? "all";
  // v4 (26 Oct 2026): pieces shipped by the brand but not in Colibri yet count as available ("in transit").
  if (stock === "in") f.push("or=(in_stock.is.true,qty_transit.gt.0)");
  // v19: a design marked to order is not sold out.
  // v23: nor is one whose pieces are held; those are "held".
  if (stock === "out") f.push("in_stock=is.false", "qty_transit=eq.0", "to_order=is.false", "qty_damaged=eq.0", "qty_reserved=eq.0", "qty_booked_out=eq.0");
  if (stock === "held") f.push("in_stock=is.false", "qty_transit=eq.0", "to_order=is.false", "or=(qty_damaged.gt.0,qty_reserved.gt.0,qty_booked_out.gt.0)");
  if (stock === "order") f.push("to_order=is.true");
  if (stock === "transit") f.push("qty_transit=gt.0");
  if (body.incomplete === true) f.push("missing_crucial=neq.{}");
  const pmin = Number(body.price_min), pmax = Number(body.price_max);
  // the price a design is listed by: its order price when it can only be ordered (list_price_*, v19)
  if (Number.isFinite(pmin) && pmin > 0) f.push(`list_price_max_uzs=gte.${Math.trunc(pmin)}`);
  if (Number.isFinite(pmax) && pmax > 0) f.push(`list_price_min_uzs=lte.${Math.trunc(pmax)}`);
  // v2: facets read from the attributes at load time.
  const metals = listOf(body.metals, METALS, "metal");
  if (metals.length) f.push(`metal_keys=ov.${encodeURIComponent("{" + metals.join(",") + "}")}`);
  const stones = listOf(body.stones, STONES, "stone");
  if (stones.length) f.push(`stone_keys=ov.${encodeURIComponent("{" + stones.join(",") + "}")}`);
  if (body.no_stones === true) f.push("stone_keys=eq.{}");
  const mv = listOf(body.movements, MOVEMENTS, "movement");
  if (mv.length) f.push(`movement=in.${inList(mv)}`);
  const cmin = Number(body.case_min), cmax = Number(body.case_max);
  if (Number.isFinite(cmin) && cmin > 0) f.push(`case_mm=gte.${cmin}`);
  if (Number.isFinite(cmax) && cmax > 0) f.push(`case_mm=lte.${cmax}`);
  // v6: a model's in-stock sizes (size_keys). Sizes are open strings, so no enum.
  const sizes = listOf(body.sizes, null, "size");
  if (sizes.length) f.push(`size_keys=ov.${arrLit(sizes)}`);
  const ids = listOf(body.ids, null, "model", 40);
  if (ids.length) f.push(`model_id=in.${inList(ids.map(modelId))}`);
  for (const w of words(body.q)) f.push(`search_text=ilike.*${encodeURIComponent(w)}*`);
  return f;
}

// --------------------------------------------------------------------- handle
// A piece changed since search and the filter caches were built: rebuild them before reading. The rebuild
// takes seconds on the full catalogue, so a read waits for it only briefly; it finishes in the background
// and a failure never blocks the read (counts on the cards are kept by the database as pieces change).
async function freshen() {
  const done = rpc("cat_refresh_if_dirty", {}).catch((e) => { console.error("catalogue-api refresh:", e?.message ?? e); return false; });
  // deno-lint-ignore no-explicit-any
  try { (globalThis as any).EdgeRuntime?.waitUntil?.(done); } catch { /* not on the edge runtime */ }
  await Promise.race([done, new Promise((r) => setTimeout(r, 1500))]);
}

async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);
// Insert inside handle(), immediately after the existing `const action = ...`.
// This must run before the legacy list branch; leave that branch intact.
if (body.filter_version !== undefined && body.filter_version !== 2) {
  throw new HttpErr(400, "Unsupported filter_version.");
}
if (body.filter_version === 2 || action === "facets") {
  await requireSession(body.token);
  const request = normaliseFilterRequest(body);
  if (!FILTER_V2_ENABLED) {
    throw new HttpErr(503, "Catalogue filtering v2 is not enabled yet.");
  }
  await freshen();
  const result = await rpc("cat_filter_v2", { p_request: request });
  return { ...result, adjustments: [...request.adjustments, ...(result.adjustments ?? [])] };
}


  if (action === "health") {
    await select("cat_import_runs?select=id&limit=1");
    let storage = false;
    try {
      const r = await fetch(`${SUPABASE_URL}/storage/v1/bucket/catalogue-photos`, { headers: { ...DB_HEADERS }, signal: AbortSignal.timeout(3000) });
      storage = r.ok;
      await r.body?.cancel();
    } catch { /* storage unreachable or slow (3 s): health still answers */ }
    return { ok: true, key: KEY_KIND, storage };
  }

  if (action === "ping") {
    const s = await requireSession(body.token);
    return { ok: true, name: s.name, can_manage: s.canManage };
  }

  // Everything the start screen needs once: brand, category and collection
  // tiles with counts, the expected attributes per category, the latest load.
  if (action === "reference") {
    const s = await requireSession(body.token);
    const ref = await rpc("cat_reference", {});
    let openReports: number | null = null;
    if (s.canManage) {
      const { headers } = await db("cat_reports?status=eq.open&select=id&limit=1", {}, { Prefer: "count=exact" });
      openReports = Number((headers.get("content-range") ?? "/0").split("/")[1]) || 0;
    }
    const { folds: _on, ...rest } = ref ?? {};
    return { ...rest, capabilities: { filter_version: FILTER_V2_ENABLED ? 2 : 1, held_reasons: true, piece_states: true, piece_change: true, folds: ref?.folds === true }, can_manage: s.canManage, open_reports: openReports,
      photo_base: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/` };
  }

  if (action === "list") {
    await requireSession(body.token);
    await freshen();
    const limit = intIn(body.limit, 1, PAGE_MAX, PAGE_DEFAULT);
    const offset = intIn(body.offset, 0, 100_000, 0);
    const sort = SORTS[str(body.sort, 20) ?? "newest"] ?? SORTS.newest;
    const f = listFilters(body);
    const path = `cat_models?select=${LIST_COLUMNS}${f.length ? "&" + f.join("&") : ""}&order=${sort}` +
      `&limit=${limit}&offset=${offset}`;
    const { body: rows, headers } = await db(path, {}, { Prefer: "count=exact" });
    const total = Number((headers.get("content-range") ?? "/0").split("/")[1]) || 0;
    // The colour dots on each row.
    const ids = (rows as { model_id: string; variant_count: number }[]).filter((r) => r.variant_count > 1).map((r) => r.model_id);
    const colours: Record<string, unknown[]> = {};
    if (ids.length) {
      const vs = await select(
        `cat_variants?model_id=in.${inList(ids)}&select=model_id,variant_id,colour_code,in_stock,qty_transit,to_order,qty_damaged,qty_reserved,qty_booked_out&order=sort_order`,
      );
      for (const { model_id, ...v } of vs) (colours[model_id] ??= []).push(heldOut(v, asksReasons(body)));
    }
    const folds = await foldsOf((rows as { model_id: string }[]).map((r) => r.model_id), body);
    return { total, offset, limit, rows: (rows as Row[]).map((r) => ({ ...heldOut(r, asksReasons(body)), colours: colours[r.model_id as string] ?? null,
      ...(folds[r.model_id as string] ? { fold: folds[r.model_id as string] } : {}) })) };
  }

  // One model page: the model, its colours with their pieces and attributes,
  // the expected attributes for its category, and matching pieces.
  if (action === "model") {
    const s = await requireSession(body.token);
    const id = modelId(body.model_id);
    const reasons = asksReasons(body), asksPieces = body.piece_states === true;
    const models = await select(`cat_models?model_id=eq.${encodeURIComponent(id)}&hidden=is.false&select=${LIST_COLUMNS},arrival_years,brand_raw,updated_at`);
    const model = models?.[0];
    if (!model) throw new HttpErr(404, "That model is not in the catalogue.");   // also a hidden design
    const variants = await select(`cat_variants?model_id=eq.${encodeURIComponent(id)}&select=${VARIANT_COLUMNS}&order=sort_order`);
    const vids = variants.map((v: { variant_id: string }) => v.variant_id);
    const [pieces, attrs, expected, links, photos, incoming, bought, labelled] = await Promise.all([
      vids.length ? select(`cat_live_pieces?variant_id=in.${inList(vids)}&select=variant_id,serial,size,price_uzs&order=size.asc.nullslast,serial`) : [],
      vids.length ? select(`cat_attributes?variant_id=in.${inList(vids)}&select=variant_id,key,value,value_num,flag`) : [],
      select(`cat_expected_keys?category=eq.${model.category}&select=key,section,crucial&order=sort_order`),
      select(`cat_links?model_id=eq.${encodeURIComponent(id)}&select=linked_model_id,kind,rank&order=rank`),
      select(`cat_photos?model_id=eq.${encodeURIComponent(id)}&select=variant_id,ord,path_full,path_thumb,width,height&order=variant_id.asc.nullsfirst,ord`),
      vids.length ? select(`cat_live_incoming?variant_id=in.${inList(vids)}&select=variant_id,serial,size,shipment,shipped_on&order=size.asc.nullslast,serial`) : [],
      // Who bought it: every recorded client purchase of the design and of its sisters, newest first.
      rpc("cat_model_buyers", { p_model: id }),
      asksPieces ? pieceStatesOf(vids, s.canSeeClients) : {},
    ]);
    const folds = await foldsOf([id, ...links.map((l: { linked_model_id: string }) => l.linked_model_id)], body);
    const sisters = (folds[id]?.versions ?? []).filter((v) => v.model_id !== id);
    const [lent, soldSisters] = sisters.length ? await Promise.all([
      select(`cat_attributes?variant_id=in.${inList(sisters.map((v) => v.variant_id as string))}&key=in.${inList(BORROWED)}&select=variant_id,key,value,value_num,flag&order=variant_id`),
      rpc("cat_buyers_of", { p_models: [...new Set(sisters.map((v) => v.model_id as string))] }),
    ]) : [[], []];
    // v5: the Russian for values written in English (cat_text_ru, keyed by the English text).
    const vals = [...new Set([...attrs, ...lent].map((a: { value: string }) => a.value).filter((x: string) => x && /[A-Za-z]/.test(x)))];
    const ruRows = vals.length ? await rpc("cat_ru_for", { vals }) : [];
    const RU = new Map((ruRows || []).map((r: { en: string; ru: string }) => [r.en, r.ru]));
    // A shipped piece stops being "in transit" once its serial is in stock.
    const inStockSerials = new Set(pieces.map((p: { serial: string }) => p.serial));
    let linked: unknown[] = [];
    if (links.length) {
      const lm = await select(`cat_models?model_id=in.${inList(links.map((l: { linked_model_id: string }) => l.linked_model_id))}&hidden=is.false&select=${LIST_COLUMNS}`);
      const byId = new Map(lm.map((m: { model_id: string }) => [m.model_id, m]));
      linked = links.filter((l: { linked_model_id: string }) => byId.has(l.linked_model_id))
        .map((l: { linked_model_id: string; kind: string }) => ({ kind: l.kind, ...heldOut(byId.get(l.linked_model_id) as Row, reasons),
          ...(folds[l.linked_model_id] ? { fold: folds[l.linked_model_id] } : {}) }));
    }
    const attr = (a: { value: string; value_num: number | null; flag: string }) => ({ value: a.value, num: a.value_num, flag: a.flag, ...(RU.has(a.value) ? { ru: RU.get(a.value) } : {}) });
    // deno-lint-ignore no-explicit-any
    const out: Record<string, any>[] = variants.map((v: { variant_id: string }) => ({
      ...heldOut(v, reasons),
      pieces: pieces.filter((p: { variant_id: string }) => p.variant_id === v.variant_id)
        .map(({ variant_id: _v, ...p }: Record<string, unknown>) => p),
      transit: incoming.filter((p: { variant_id: string; serial: string }) => p.variant_id === v.variant_id && !inStockSerials.has(p.serial))
        .map(({ variant_id: _v, ...p }: Record<string, unknown>) => p),
      ...(asksPieces ? { piece_states: labelled[v.variant_id] ?? [] } : {}),
      attributes: Object.fromEntries(attrs.filter((a: { variant_id: string }) => a.variant_id === v.variant_id)
        .map((a: { key: string; value: string; value_num: number | null; flag: string }) => [a.key, attr(a)])),
    }));
    let reports: unknown[] | null = null;
    // What the data rests on, for the owner: the receipt name, the sources, the confidence.
    if (!s.canManage) {
      for (const v of out) {
        delete v.attributes.receipt_name;
        v.sources = []; v.confidence = null; v.notes = null; v.conflicts = null;
      }
    }
    if (s.canManage) {
      reports = await select(`cat_reports?model_id=eq.${encodeURIComponent(id)}&status=eq.open&select=id,variant_id,field_key,message,reported_by,created_at&order=created_at.desc`);
    }
    // Names, prices and tickets only for people allowed to see clients; everyone else gets the count.
    const buyers = Array.isArray(bought) ? bought : [];
    const piecesSold = (list: { refund?: boolean; qty?: number }[]) => list.filter((b) => !b.refund).reduce((n, b) => n + (Number(b.qty) || 1), 0);
    const all = Array.isArray(soldSisters) ? soldSisters : [];
    const sold = s.canSeeClients ? { buyers, ...(sisters.length ? { fold_buyers: all } : {}) } : { buyers_count: piecesSold(buyers), ...(sisters.length ? { fold_buyers_count: piecesSold(all) } : {}) };
    const borrow: Record<string, unknown> = {};
    for (const a of lent) if (a.value && !borrow[a.key]) borrow[a.key] = attr(a);
    return { model: { ...heldOut(model, reasons), ...(folds[id] ? { fold: folds[id] } : {}) }, variants: out, ...(asksPieces ? { can_reserve: s.canReserve, can_sell: s.canSell } : {}), ...(sisters.length ? { borrow } : {}), expected, linked, reports, photos, ...sold,
      photo_base: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/` };
  }

  // The only write a viewer makes: "something is wrong on this page".
  if (action === "report_create") {
    const s = await requireSession(body.token);
    const id = modelId(body.model_id);
    const message = str(body.message, 1000);
    if (!message) throw new HttpErr(400, "Say what is wrong.");
    const model = await select(`cat_models?model_id=eq.${encodeURIComponent(id)}&select=model_id`);
    if (!model?.length) throw new HttpErr(404, "That model is not in the catalogue.");
    let variant: string | null = str(body.variant_id, 80);
    if (variant) {
      const v = await select(`cat_variants?variant_id=eq.${encodeURIComponent(variant)}&model_id=eq.${encodeURIComponent(id)}&select=variant_id`);
      if (!v?.length) variant = null;
    }
    const field = str(body.field_key, 60);
    const rows = await insert("cat_reports", {
      model_id: id, variant_id: variant, field_key: field && /^[a-z_]+$/.test(field) ? field : null,
      message, reported_by: s.name,
    });
    return { ok: true, id: rows?.[0]?.id };
  }

  // Reserved, Marketing (the database's "booked_out") or back in stock; reserved to reserved changes the reservation. `from` and `since` are what the person saw: when the
  // piece has changed since, or stands reserved anew for somebody else, the database refuses.
  if (action === "set_piece_state") {
    const s = await requireSession(body.token);
    const piece = str(body.piece_id, 40);
    if (!piece || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(piece)) throw new HttpErr(400, "Say which piece.");
    const from = enumOrNull(body.from, ["in_stock", "reserved", "booked_out"], "state"), state = enumOrNull(body.state, ["in_stock", "reserved", "booked_out"], "state");
    if (!from || !state) throw new HttpErr(400, "Unknown state.");
    const since = str(body.since, 40);
    if (since && isNaN(Date.parse(since))) throw new HttpErr(400, "Unknown state.");
    const until = str(body.until, 40);
    // a day that is not one (31 June) would otherwise be the database's fault, not the person's
    if (until && !isDay(until)) throw new HttpErr(400, "That is not a date.");
    await rpcSays("cat_set_piece_state", { p_piece: piece, p_from: from, p_state: state, p_actor: s.name,
      p_note: str(body.note, 2000), p_client: str(body.client, 40), p_until: until, p_since: since });
    return { ok: true };
  }

  // The catalogue owner takes the "new design" mark off once the model is filled in.
  if (action === "clear_new") {
    const s = await requireSession(body.token);
    if (!s.canManage) throw new HttpErr(403, "Only the catalogue owner can clear the new mark.");
    const id = modelId(body.model_id);
    const model = await select(`cat_models?model_id=eq.${encodeURIComponent(id)}&select=model_id`);
    if (!model?.length) throw new HttpErr(404, "That model is not in the catalogue.");
    await rpc("cat_clear_new", { p_model: id, p_actor: s.name });
    return { ok: true, model_id: id, is_new: false };
  }

  if (action === "reports_list") {
    await requireManager(body.token);
    const status = enumOrNull(body.status, REPORT_STATUSES, "status") ?? "open";
    const rows = await select(
      `cat_reports?status=eq.${status}&select=id,model_id,variant_id,field_key,message,reported_by,created_at,status,closed_by,closed_at&order=created_at.desc&limit=500`,
    );
    const ids = [...new Set(rows.map((r: { model_id: string }) => r.model_id))] as string[];
    const models = ids.length ? await select(`cat_models?model_id=in.${inList(ids)}&select=model_id,brand,collection,model_name,retail_category`) : [];
    const byId = new Map(models.map((m: { model_id: string }) => [m.model_id, m]));
    return { rows: rows.map((r: { model_id: string }) => ({ ...r, model: byId.get(r.model_id) ?? null })) };
  }

  if (action === "report_close") {
    const s = await requireManager(body.token);
    const id = intIn(body.id, 1, 1e12, 0);
    const status = enumOrNull(body.status, ["fixed", "rejected", "open"], "status");
    if (!id || !status) throw new HttpErr(400, "Say which report and what happened to it.");
    const rows = await patch(`cat_reports?id=eq.${id}`, status === "open"
      ? { status, closed_by: null, closed_at: null }
      : { status, closed_by: s.name, closed_at: new Date().toISOString() });
    if (!rows?.length) throw new HttpErr(404, "That report is not on file.");
    return { ok: true };
  }

  // v3: one photo (both sizes) from the website batch. Upload key, not a session.
  if (action === "photo_upload") {
    const key = str(body.upload_key, 200);
    if (!key || key.length < 32) throw new HttpErr(401, "An upload needs its key.");
    const h = await sha256hex(key);
    const ok = await select(`cat_import_tokens?token_hash=eq.${h}&purpose=eq.photos&expires_at=gt.${new Date().toISOString()}&select=token_hash`);
    if (!ok?.length) throw new HttpErr(401, "That upload key is not valid or has expired.");
    const id = modelId(body.model_id);
    const m = await select(`cat_models?model_id=eq.${encodeURIComponent(id)}&select=model_id,image_key`);
    if (!m?.length) throw new HttpErr(404, "That model is not in the catalogue.");
    let variant = str(body.variant_id, 80);
    if (variant) {
      const v = await select(`cat_variants?variant_id=eq.${encodeURIComponent(variant)}&model_id=eq.${encodeURIComponent(id)}&select=variant_id`);
      if (!v?.length) variant = null;
    }
    const file = str(body.source_file, 200);
    if (!file) throw new HttpErr(400, "Say which file this is.");
    const ord = intIn(body.ord, 1, 50, 1);
    const full = b64(body.full_b64), thumb = b64(body.thumb_b64);
    for (const b of [full, thumb]) {
      if (!b || b.length < 100 || b.length > MAX_PHOTO_BYTES) throw new HttpErr(400, "A photo is missing or too large.");
      // RIFF....WEBP
      if (!(b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)) {
        throw new HttpErr(400, "Photos must be WebP.");
      }
    }
    const width = intIn(body.width, 1, 10000, 0) || null, height = intIn(body.height, 1, 10000, 0) || null;
    const tag = (await sha256hex(id + "|" + file)).slice(0, 10);
    // The request's ord only names the file; the order of the photos is the database's.
    const base = `${safePath(id)}/${safePath(variant ?? "all")}/${ord}-${tag}`;
    const pathFull = `${base}-1200.webp`, pathThumb = `${base}-400.webp`;
    const item = {
      model_id: id, variant_id: variant, source_file: file, path_full: pathFull, path_thumb: pathThumb, width, height,
      bytes_full: full.length, bytes_thumb: thumb.length, source_slug: str(body.source_slug, 200),
    };
    // The batch only adds: a photo already on the design, or one a person removed, is left alone and nothing is stored.
    // (A concurrent upload of the same file between this check and the commit below ends as "exists" with the files
    // already written under the same path: harmless, the paths are the same.)
    const seen = await rpc("cat_photo_batch", { p: item, p_commit: false }) as { status?: string };
    if (seen?.status === "exists" || seen?.status === "removed") return { ok: true, skipped: seen.status };
    await putObject(pathFull, full);
    await putObject(pathThumb, thumb);
    // The commit checks again: a concurrent upload of the same file ends as "exists" (the files are already written
    // under the same path), answered as skipped.
    const done = await rpc("cat_photo_batch", { p: item, p_commit: true }) as { status?: string };
    if (done?.status !== "added") return { ok: true, skipped: done?.status ?? "unknown" };
    return { ok: true, path_full: pathFull, path_thumb: pathThumb, bytes: full.length + thumb.length };
  }

  // A full load, prepared by Claude from the Colibri Data Hub. One-time key.
  if (action === "import_load") {
    const key = str(body.import_key, 200);
    if (!key || key.length < 32) throw new HttpErr(401, "A load needs its one-time key.");
    const h = await sha256hex(key);
    const now = new Date().toISOString();
    // Claim the key first, so a second request with it fails even mid-load.
    const claimed = await patch(
      `cat_import_tokens?token_hash=eq.${h}&purpose=eq.load&used_at=is.null&expires_at=gt.${now}`, { used_at: now },
    );
    if (!claimed?.length) throw new HttpErr(401, "That key is not valid, has been used, or has expired.");
    const p = body.payload as Record<string, unknown> | undefined;
    if (!p || !Array.isArray(p.models) || !Array.isArray(p.variants)) throw new HttpErr(400, "The payload is not a catalogue.");
    const source = str(body.source, 300) ?? "unknown";
    return await rpc("cat_load", { p, p_source: source });
  }

  throw new HttpErr(400, `Unknown action: ${action}`);
}

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  // A page that is not ours gets nothing, not even an answer to the preflight.
  if (originOf(req) === "foreign") return json({ error: OPEN_FROM_PAGE }, 403, cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, cors);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_IMPORT_BYTES) return json({ error: "Too large." }, 413, cors);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Body must be a JSON object." }, 400, cors);
    }
  } catch {
    return json({ error: "Body must be JSON." }, 400, cors);
  }
  try {
    return json(await handle(body), 200, cors);
  } catch (err) {
    const status = err instanceof HttpErr || err instanceof FilterInputError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected error.";
    if (status >= 500) console.error("catalogue-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
