// Delardi Stock tool — stock-api
//
// Same shape as sales-api: this function is the only route between the Stock
// page and the data, the page holds no database key, and every action but
// health needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone. The session proves
//      who the person is; it carries no rights.
//   2. Rights (view, manage, cost, and the CRM view right) are re-read from
//      board_users on every call. Without the CRM view right a login sees a
//      held piece's client by reference only (no name).
//   3. Reads are the stk_* database functions. The only writes to real stock are
//      ops_set_state, ops_arrive, ops_edit_state, ops_edit_piece, ops_resolve_review, stk_import and stk_diff_decide, which check manage_stock
//      (ops_edit_state and ops_edit_piece the edit right as well) themselves, and the photo writes of a piece's design colour
//      (cat_photo_add, cat_photo_main, cat_photo_remove, which check the edit right; the files go to the catalogue-photos bucket); their refusals (raise exception, SQLSTATE P0001) come back
//      as 409 with the sentence verbatim, because they are written for the screen.
//
// Cost, purchase price, landed cost and margin leave through one action only,
// `cost`, which needs the separate view-cost right (board_users.can_view_cost).
// The one exception is `origin`, whose Colibri record carries Colibri's own purchase-price columns
// (invoice prices, coefficients): those are included only for a login with the cost right.
//
// Training mode: the train_* actions work on made-up pieces in tables of their own (stk_train_*), so
// nothing done there can reach a real piece, and no real action returns a training piece.
//
// v11 — 29 Nov 2026. `arrive` marks a piece in transit as arrived (ops_arrive), with the serial when the
// piece does not have one yet. The upload carries pieces in transit and new designs inside `import`'s rows.
//
// v12 — 30 Nov 2026. Editor mode: a login with the edit right (can_edit_stock and can_manage_stock) changes a piece's
// status by hand (`edit_state`, ops_edit_state), corrects its fields (`edit_piece`, ops_edit_piece) and asks for the
// colours and designs it may be moved to (`edit_options`, stk_edit_options). `rights` gains `edit`. `edit_options` also takes `model_id` and answers `design_colours`.
//
// v13 — 30 Nov 2026. Editor mode, photos: `photos` lists the photos of a piece's design colour; `photo_add` stores a full and a
// thumbnail picture (WebP or JPEG) in the catalogue-photos bucket and records them (cat_photo_add); `photo_main` makes one the
// first (cat_photo_main); `photo_remove` deletes the row (cat_photo_remove) and then its two files. The request size cap is 6 MB.
// The four answer { photos, main_thumb, photo_base }: main_thumb is the design's one main photo (cat_models.image_key, the
// list cards' photo), which `photo_main` sets. `photo_add` keeps its files after a database failure other than a refusal when
// the row turns out to be recorded (the answer was lost after the commit).
//
// v14 — 2 Dec 2026. The design's photo for every viewer: `list` answers `photo_base` next to its rows, and each row carries `thumb`
// (stk_piece_list: the first photo of the piece's colour, else the design's main photo, else null). `photos` stays a view-right
// read, so the piece sheet shows the photos without Editor mode; `photo_add`, `photo_main` and `photo_remove` still need edit.
//
// v15 — 4 Dec 2026. Reads the new secret key when present, falls back to the legacy key; `health` says which (`key`) and whether Storage answers.
//
// v16 — 4 Dec 2026. The session is checked by the database through the shared sign-in block; `unlock` and its wrong-try
// bookkeeping are removed; the service answers browsers only from our own pages (see the shared block).
//
// The source of this function lives in the repository at inventory/src/api/index.ts
// and the contract the page relies on in inventory/src/api/README.md. Deploying is
// the only way it reaches Supabase, so the two are kept identical.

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

// Photos of a design colour live in the Catalogue's bucket (catalogue-api writes the website's photos there).
const BUCKET = "catalogue-photos";
const PHOTO_BASE = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
const MAX_PHOTO_BYTES = 2_000_000;
const MAX_BODY_BYTES = 6_000_000;

const STATES = ["in_transit", "in_stock", "reserved", "booked_out", "damaged", "sold", "not_received"];
const SETTABLE = ["in_stock", "reserved", "booked_out", "damaged"];
// Editor mode: the states a login with the edit right can put a piece in by hand, and the fields it can correct.
const EDIT_STATES = ["in_transit", "in_stock", "reserved", "booked_out", "damaged", "not_received"];
const EDIT_FIELDS = ["serial", "barcode", "size", "price_uzs", "shipment", "shipped_on", "arrived_on", "variant_id", "model_id"];
// Training mode (stk_train_*): made-up pieces in two made-up stores, with the transfer state.
const TRAIN_STATES = ["in_stock", "reserved", "booked_out", "damaged", "in_transfer"];
// The columns the table can be sorted by, and those with a checklist of values (training adds the store).
const SORT_COLS = ["serial", "brand", "article", "state", "since", "price"];
const FACET_COLS = ["brand", "state"];
// What a Colibri load can differ on for a piece we hold (ops_colibri_diffs.field).
const DIFF_FIELDS = ["price", "size", "barcode", "design"];

class HttpErr extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}

function json(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// ---------------------------------------------------------------- db helpers
async function db(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...DB_HEADERS,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
  return text ? JSON.parse(text) : null;
}

const select = (path: string) => db(path);

// The stk_* and ops_* functions refuse bad requests with a plain `raise exception`
// (SQLSTATE P0001) and a sentence meant for the person at the till; PostgREST
// returns it as {code, message, …}, and it goes to the page as 409 with that
// message verbatim. Anything else is a fault and stays a 500.
async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      ...DB_HEADERS,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let err: { code?: string; message?: string } = {};
    try { err = JSON.parse(text); } catch { /* not JSON */ }
    if (err.code === "P0001" && err.message) throw new HttpErr(409, err.message);
    throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

// ------------------------------------------------------------- sanitisation
const NUL_RE = new RegExp(String.fromCharCode(0), "g");
function str(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(NUL_RE, "").trim();
  return s ? s.slice(0, max) : null;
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(v: unknown, what: string): string {
  const s = str(v, 40) ?? "";
  if (!UUID_RE.test(s)) throw new HttpErr(400, `That is not a valid ${what} reference.`);
  return s.toLowerCase();
}

function posInt(v: unknown, what: string): number {
  const n = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1) throw new HttpErr(400, `That is not a valid ${what}.`);
  return n;
}

// A calendar date as YYYY-MM-DD that really exists (2026-02-31 does not).
function dateOrNull(v: unknown, field: string): string | null {
  const s = str(v, 10);
  if (s === null) return null;
  let ok = false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    // An impossible date (2026-13-45) is an Invalid Date, and toISOString would throw on it.
    ok = !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }
  if (!ok) throw new HttpErr(400, `${field} must be a date as YYYY-MM-DD.`);
  return s;
}

function obj(v: unknown, field: string): Record<string, unknown> {
  if (v === null || v === undefined) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `${field} must be an object.`);
  return v as Record<string, unknown>;
}

function pick(row: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in row) out[k] = row[k];
  return out;
}

// ------------------------------------------------------------------- photos
// A base64 picture as bytes, or null when it is not text, too long, or not base64.
function b64(v: unknown): Uint8Array | null {
  if (typeof v !== "string" || v.length > MAX_PHOTO_BYTES * 1.4) return null;
  try {
    const bin = atob(v);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
// "webp" (RIFF....WEBP), "jpg" (FF D8 FF) or null.
function imageKind(b: Uint8Array): "webp" | "jpg" | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  return null;
}
// Storage keys keep letters, digits, dot, dash and underscore; anything else becomes "_".
const safePath = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80);
async function putObject(path: string, bytes: Uint8Array, contentType: string) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { ...DB_HEADERS, "Content-Type": contentType,
      "x-upsert": "true", "Cache-Control": "max-age=604800" },
    body: bytes,
  });
  if (!res.ok) throw new HttpErr(500, `storage rejected the photo (${res.status}): ${await res.text()}`);
}
// Deletes a stored object. Never throws: a failure is logged and the caller carries on.
async function deleteObject(path: string) {
  try {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
      method: "DELETE",
      headers: { ...DB_HEADERS },
    });
    if (!res.ok) console.error(`stock-api: could not delete ${path} (${res.status}): ${await res.text()}`);
  } catch (err) {
    console.error(`stock-api: could not delete ${path}:`, err instanceof Error ? err.message : err);
  }
}
// A picture size in pixels: a whole number 1 to 10000, else null.
function pixels(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= 10000 ? v : null;
}
function randomHex(bytes: number): string {
  const raw = new Uint8Array(bytes);
  crypto.getRandomValues(raw);
  return [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// The photos of a piece's design colour and the design's main photo (the thumb the list cards show), as every photo action answers.
function withBase(doc: { photos?: unknown; main_thumb?: unknown } | null) {
  const main = doc?.main_thumb;
  return { photos: doc?.photos ?? [], main_thumb: typeof main === "string" ? main : null, photo_base: PHOTO_BASE };
}
// Whether a cat_photos row holds this full picture. When the check itself fails the answer is true: a file that may be
// recorded is kept rather than deleted under a photo the Catalogue shows.
async function photoRecorded(pathFull: string): Promise<boolean> {
  try {
    const rows = await select(`cat_photos?path_full=eq.${encodeURIComponent(pathFull)}&select=id&limit=1`);
    return Array.isArray(rows) && rows.length > 0;
  } catch (err) {
    console.error(`stock-api: could not check whether ${pathFull} is recorded:`, err instanceof Error ? err.message : err);
    return true;
  }
}

// --------------------------------------------------------------- session mgmt
interface Rights { view: boolean; manage: boolean; edit: boolean; crm: boolean; cost: boolean }
type Need = "view" | "manage" | "edit" | "cost";

interface Session {
  name: string;
  rights: Rights;
}

const RIGHT_COLUMNS = "can_view_stock,can_manage_stock,can_edit_stock,can_view_crm,can_view_cost";
const NO_ACCESS = "This account does not have access to Stock.";
const NEED_MESSAGES: Record<Need, string> = {
  view: "Your account cannot look up stock.",
  manage: "Your account cannot change stock.",
  edit: "Your account cannot edit stock records.",
  cost: "Your account cannot see cost.",
};

function rightsOf(u: Record<string, unknown>): Rights {
  return { view: !!u.can_view_stock, manage: !!u.can_manage_stock, edit: !!u.can_edit_stock && !!u.can_manage_stock, crm: !!u.can_view_crm, cost: !!u.can_view_cost };
}

async function requireStock(token: unknown, need?: Need): Promise<Session> {
  const s = await sessionOf(token, "inventory");
  // Rights as they stand now, not as they stood at sign-in.
  const name = s.name;
  const users = await select(
    `board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=${RIGHT_COLUMNS}`,
  );
  const user = users?.[0];
  if (!user) throw new HttpErr(403, NO_ACCESS);
  const rights = rightsOf(user);
  if (!rights.view) throw new HttpErr(403, NO_ACCESS);
  if (need && !rights[need]) throw new HttpErr(403, NEED_MESSAGES[need]);
  return { name, rights };
}

// The filters for stk_piece_list / stk_export, rebuilt with only the keys the
// database reads. Empty values are left out.
function filtersIn(v: unknown, training = false): Record<string, unknown> {
  const f = obj(v, "filters");
  const out: Record<string, unknown> = {};
  const states = training ? TRAIN_STATES : STATES;
  const text = (k: string, max: number) => {
    const raw = f[k];
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== "string") throw new HttpErr(400, `${k} must be text.`);
    if (raw.trim().length > max) throw new HttpErr(400, `${k} can be at most ${max} characters.`);
    return str(raw, max);
  };
  const q = text("q", 80);
  if (q !== null) out.q = q;
  const brand = text("brand", 80);
  if (brand !== null) out.brand = brand;
  const category = text("category", 80);
  if (category !== null) out.category = category;
  // Several values of one column (the table's checklists): a list of texts, empty values dropped.
  const list = (k: string, max: number) => {
    const raw = f[k];
    if (raw === null || raw === undefined) return;
    if (!Array.isArray(raw) || raw.length > 200 || raw.some((x) => typeof x !== "string" || x.trim().length > max)) {
      throw new HttpErr(400, `${k} must be a list of texts.`);
    }
    const vals = [...new Set(raw.map((x) => str(x, max)).filter((x): x is string => x !== null))];
    if (vals.length > 0) out[k] = vals;
  };
  list("brands", 80);
  if (training) {
    const store = text("store", 20);
    if (store !== null) out.store = store;
    list("stores", 20);
  }
  // "<column>.<asc|desc>"; left out, the list is in its usual order (brand, reference, serial).
  const sort = text("sort", 20);
  if (sort !== null) {
    const [col, dir] = sort.split(".");
    if (!(training ? SORT_COLS.concat("store") : SORT_COLS).includes(col) || (dir !== "asc" && dir !== "desc")) {
      throw new HttpErr(400, "sort must be a column and asc or desc.");
    }
    out.sort = `${col}.${dir}`;
  }
  if (f.states !== null && f.states !== undefined) {
    if (!Array.isArray(f.states) || f.states.some((s) => typeof s !== "string" || !states.includes(s))) {
      throw new HttpErr(400, `states must be a list of: ${states.join(", ")}.`);
    }
    if (f.states.length > 0) out.states = [...new Set(f.states as string[])];
  }
  for (const k of ["price_min", "price_max"]) {
    const raw = f[k];
    if (raw === null || raw === undefined || raw === "") continue;
    if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0) {
      throw new HttpErr(400, `${k} must be a whole number, zero or more.`);
    }
    out[k] = raw;
  }
  if (f.page !== null && f.page !== undefined && f.page !== "") {
    out.page = Math.min(posInt(f.page, "page"), 100000);
  }
  return out;
}

// A piece's detail as the page gets it. Without the CRM view right the held
// client's name goes; hold_client_id (the reference) stays.
async function pieceDetail(sess: Session, id: string) {
  const doc = await rpc("stk_piece_detail", { p_piece: id });
  if (!doc) throw new HttpErr(404, "No piece with that reference.");
  if (!sess.rights.crm) delete doc.client_name;
  // Who bought it: every recorded client purchase of the piece's design (all colours), as in the Catalogue.
  // Names, prices and tickets only with the CRM view right; everyone else gets the number of pieces sold.
  const rows = await select(`ops_pieces?piece_id=eq.${id}&select=model_id`);
  const model = rows?.[0]?.model_id;
  if (model) {
    const bought = await rpc("cat_model_buyers", { p_model: model });
    const buyers = Array.isArray(bought) ? bought : [];
    if (sess.rights.crm) doc.buyers = buyers;
    else doc.buyers_count = buyers.filter((b: { refund?: boolean }) => !b.refund).reduce((n: number, b: { qty?: number }) => n + (Number(b.qty) || 1), 0);
  }
  return doc;
}

async function trainDetail(sess: Session, id: string) {
  const doc = await rpc("stk_train_piece", { p_piece: id });
  if (!doc) throw new HttpErr(404, "No piece with that reference.");
  if (!sess.rights.crm) delete doc.client_name;
  return doc;
}

function noteIn(v: unknown): string | null {
  const raw = v === null || v === undefined ? "" : String(v);
  if (raw.trim().length > 500) throw new HttpErr(400, "The note can be at most 500 characters.");
  return str(raw, 500);
}

// A state change as the page sends it (set_state and train_set_state): {state, note?, client_id?, until?}.
// Editor mode (edit_state) allows more states (`allowed`) and always wants a note (`noteRequired`).
async function stateChangeIn(body: Record<string, unknown>, allowed: string[] = SETTABLE, noteRequired = false) {
  const state = str(body.state, 40);
  if (!state || !allowed.includes(state)) throw new HttpErr(400, `state must be one of ${allowed.join(", ")}.`);
  const note = noteIn(body.note);
  if (noteRequired && !note) throw new HttpErr(400, "Write why the status is changed.");
  if (state === "booked_out" && !note) throw new HttpErr(400, "Write who has it and why.");
  if (state === "damaged" && !note) throw new HttpErr(400, "Write what is wrong.");
  const rawClient = body.client_id === null || body.client_id === undefined ? "" : String(body.client_id);
  if (rawClient.trim().length > 20) throw new HttpErr(400, "client_id can be at most 20 characters.");
  const holds = state === "reserved" || state === "booked_out";
  let client = holds ? str(rawClient, 20) : null;
  if (client) {
    // ops_move_state does not check the client and hold_client_id has a foreign key,
    // so an unknown reference would surface as a 23503 and a 500. Check it here.
    client = client.toUpperCase();
    const found = await select(`crm_clients?client_id=eq.${encodeURIComponent(client)}&select=client_id`);
    if (!Array.isArray(found) || found.length === 0) throw new HttpErr(409, "No client with that reference.");
  }
  const until = holds ? dateOrNull(body.until, "until") : null;
  return { state, note, client, until };
}

// The rows of earlier upload files that still wait for their pieces: how many, and which (oldest first).
async function waitingRows() {
  const rows = await select("ops_upload_pending?select=brand_key,serial_key,brand,serial,file_name,actor,created_at,row&order=created_at.asc,serial_key.asc");
  const list = Array.isArray(rows) ? rows : [];
  return {
    waiting: list.length,
    rows: list.slice(0, 500).map((r) => {
      const { row, ...rest } = r as Record<string, unknown>;
      const article = ((row as Record<string, Record<string, unknown>> | null)?.colibri ?? {})["\u0410\u0440\u0442\u0438\u043a\u0443\u043b"];   // Артикул
      return { ...rest, article: article === undefined || article === null ? null : String(article) };
    }),
  };
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    let storage = false;
    try {
      const r = await fetch(`${SUPABASE_URL}/storage/v1/bucket/catalogue-photos`, { headers: { ...DB_HEADERS }, signal: AbortSignal.timeout(3000) });
      storage = r.ok;
      await r.body?.cancel();
    } catch { /* storage unreachable or slow (3 s): health still answers */ }
    return { ok: true, key: KEY_KIND, storage };
  }

  if (action === "ping") {
    const sess = await requireStock(body.token);
    return { ok: true, name: sess.name, rights: sess.rights };
  }

  // ------------------------------------------------------------- view right
  if (action === "facets") {
    await requireStock(body.token, "view");
    return await rpc("stk_facets", {});
  }

  // Each row's thumb sits under photo_base (the catalogue-photos bucket), as the photo actions' pictures do.
  if (action === "list") {
    await requireStock(body.token, "view");
    const doc = await rpc("stk_piece_list", { p: filtersIn(body.filters) });
    return { ...(doc ?? {}), photo_base: PHOTO_BASE };
  }

  // The values of one column among the pieces the other filters leave, with a count each (the column checklists).
  if (action === "facet" || action === "train_facet") {
    await requireStock(body.token, "view");
    const training = action === "train_facet";
    const column = str(body.column, 20) ?? "";
    if (!(training ? FACET_COLS.concat("store") : FACET_COLS).includes(column)) throw new HttpErr(400, "That column has no checklist.");
    const p = filtersIn(body.filters, training);
    delete p.page; delete p.sort;
    const values = await rpc(training ? "stk_train_facet_values" : "stk_facet_values", { p, p_col: column });
    return { column, values: values ?? [] };
  }

  if (action === "piece") {
    const sess = await requireStock(body.token, "view");
    return await pieceDetail(sess, uuid(body.piece_id, "piece"));
  }

  // Where the piece came from, its codes and its Colibri record. No cost: the database leaves the
  // record's purchase-price columns out unless the login has the cost right.
  if (action === "origin") {
    const sess = await requireStock(body.token, "view");
    // The Colibri record's purchase-price columns go only to a login with the cost right.
    const doc = await rpc("stk_piece_origin", { p_piece: uuid(body.piece_id, "piece"), p_with_cost: sess.rights.cost });
    if (!doc) throw new HttpErr(404, "No piece with that reference.");
    return doc;
  }

  // ------------------------------------------------------------- cost right
  // The only action that returns cost or margin.
  if (action === "cost") {
    await requireStock(body.token, "cost");
    const doc = await rpc("stk_piece_cost", { p_piece: uuid(body.piece_id, "piece") });
    if (!doc) throw new HttpErr(404, "No piece with that reference.");
    return doc;
  }

  if (action === "reviews") {
    await requireStock(body.token, "view");
    return await rpc("stk_review_list", {});
  }

  // "Same design?": the references the folding rule is not sure of, with the cards they may belong to, and the last answers.
  if (action === "designs" || action === "design_decide") {
    const sess = await requireStock(body.token, "manage");
    if (action === "design_decide") {
      const model = str(body.model_id, 120), other = str(body.with, 120), answer = body.answer, log = body.log_id ?? null;
      if (!model) throw new HttpErr(400, "Say which design.");
      if (answer !== "join" && answer !== "apart" && answer !== "undo") throw new HttpErr(400, "Choose an answer.");
      if (answer === "join" && !other) throw new HttpErr(400, "Choose the design it belongs to.");
      if (answer === "undo" ? !(typeof log === "number" && Number.isSafeInteger(log) && log > 0) : log !== null) throw new HttpErr(400, "Say which answer to undo.");
      await rpc("stk_design_decide", { p_model: model, p_with: answer === "join" ? other : null, p_answer: answer, p_log: log, p_actor: sess.name });
    }
    const doc = await rpc("stk_design_list", {});
    return { open: doc?.open ?? [], lately: doc?.lately ?? [], photo_base: PHOTO_BASE };
  }

  if (action === "export") {
    await requireStock(body.token, "view");
    const rows = await rpc("stk_export", { p: filtersIn(body.filters) });
    return { rows: rows ?? [] };
  }

  // ----------------------------------------------------------- manage right
  if (action === "set_state") {
    const sess = await requireStock(body.token, "manage");
    const id = uuid(body.piece_id, "piece");
    const c = await stateChangeIn(body);
    await rpc("ops_set_state", {
      p_piece: id, p_state: c.state, p_actor: sess.name, p_note: c.note, p_client: c.client, p_until: c.until,
    });
    return await pieceDetail(sess, id);
  }

  // A piece in transit has arrived. The serial is needed only when the piece has none yet; the database
  // refuses a piece that is not in transit, a missing serial and a serial already on file (409, verbatim).
  if (action === "arrive") {
    const sess = await requireStock(body.token, "manage");
    const id = uuid(body.piece_id, "piece");
    const serial = str(body.serial, 80);
    await rpc("ops_arrive", { p_piece: id, p_actor: sess.name, p_serial: serial });
    return await pieceDetail(sess, id);
  }

  // ------------------------------------------------------------- edit right
  // Editor mode (can_edit_stock and can_manage_stock). The database functions check the right again; refusals
  // come back as 409, verbatim. Each returns the piece detail, as `piece` does.
  if (action === "edit_state") {
    const sess = await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const c = await stateChangeIn(body, EDIT_STATES, true);
    await rpc("ops_edit_state", {
      p_piece: id, p_state: c.state, p_actor: sess.name, p_note: c.note, p_client: c.client, p_until: c.until,
    });
    return await pieceDetail(sess, id);
  }

  // Corrections to a piece's fields. Only the keys ops_edit_piece reads; null (or empty) clears a field.
  if (action === "edit_piece") {
    const sess = await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const raw = body.fields;
    if (raw === null || raw === undefined || typeof raw !== "object" || Array.isArray(raw)) {
      throw new HttpErr(400, "fields must be an object.");
    }
    const given = raw as Record<string, unknown>;
    const keys = Object.keys(given);
    if (keys.length === 0) throw new HttpErr(400, "Say which fields to change.");
    const p: Record<string, unknown> = {};
    for (const k of keys) {
      if (!EDIT_FIELDS.includes(k)) throw new HttpErr(400, `Unknown field: ${k}.`);
      const v = given[k];
      if (v === null) p[k] = null;
      else if (typeof v === "string") {
        if (v.trim().length > 200) throw new HttpErr(400, `${k} can be at most 200 characters.`);
        p[k] = v.replace(NUL_RE, "").trim();
      } else if (typeof v === "number" && k === "price_uzs" && Number.isFinite(v)) p[k] = v;
      else throw new HttpErr(400, `${k} must be text${k === "price_uzs" ? " or a number" : ""}.`);
    }
    await rpc("ops_edit_piece", { p_piece: id, p, p_actor: sess.name });
    return await pieceDetail(sess, id);
  }

  // The colours and designs the piece's fields can be corrected to, narrowed by the text `q`.
  // stk_edit_options checks no right: the edit right is required here.
  if (action === "edit_options") {
    await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const raw = body.q === null || body.q === undefined ? "" : String(body.q);
    if (raw.trim().length > 80) throw new HttpErr(400, "q can be at most 80 characters.");
    const model = body.model_id === null || body.model_id === undefined ? "" : String(body.model_id);
    if (model.trim().length > 80) throw new HttpErr(400, "model_id can be at most 80 characters.");
    return await rpc("stk_edit_options", { p_piece: id, p_q: str(raw, 80), p_model: str(model, 80) });
  }

  // ------------------------------------------------------------------ photos
  // The photos of the piece's design colour (then the design's photos without a colour), by order.
  if (action === "photos") {
    await requireStock(body.token, "view");
    return withBase(await rpc("stk_piece_photos", { p_piece: uuid(body.piece_id, "piece") }));
  }

  // A new photo: the 1200 px picture and its 400 px thumbnail, both WebP or both JPEG. The files are stored first and then
  // recorded. If storing fails, or the database refuses (409), both files are deleted again and the error goes on. Any other
  // database failure may have come after the row was committed (a lost answer): the files are deleted only when no
  // cat_photos row has that path_full.
  if (action === "photo_add") {
    const sess = await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const full = b64(body.full_b64), thumb = b64(body.thumb_b64);
    if (!full || !thumb || full.length < 100 || thumb.length < 100 || full.length > MAX_PHOTO_BYTES || thumb.length > MAX_PHOTO_BYTES) {
      throw new HttpErr(400, "A photo is missing or too large.");
    }
    const kind = imageKind(full);
    if (!kind || imageKind(thumb) !== kind) throw new HttpErr(400, "Photos must be WebP or JPEG, both the same.");
    const width = pixels(body.width), height = pixels(body.height);
    const rows = await select(`ops_pieces?piece_id=eq.${id}&select=model_id,variant_id`);
    if (!Array.isArray(rows) || rows.length === 0) throw new HttpErr(404, "No piece with that reference.");
    const model = rows[0].model_id, variant = rows[0].variant_id;
    if (!model || !variant) throw new HttpErr(409, "This piece has no design in the Catalogue.");
    const base = `${safePath(String(model))}/${safePath(String(variant))}/m-${randomHex(8)}`;
    const pathFull = `${base}-1200.${kind}`, pathThumb = `${base}-400.${kind}`;
    const contentType = kind === "webp" ? "image/webp" : "image/jpeg";
    try {
      await putObject(pathFull, full, contentType);
      await putObject(pathThumb, thumb, contentType);
    } catch (err) {
      await deleteObject(pathFull);
      await deleteObject(pathThumb);
      throw err;
    }
    let doc: { photos?: unknown; main_thumb?: unknown } | null;
    try {
      doc = await rpc("cat_photo_add", {
        p_piece: id,
        p: {
          path_full: pathFull, path_thumb: pathThumb, width, height, bytes_full: full.length, bytes_thumb: thumb.length,
          source_file: pathFull.slice(pathFull.lastIndexOf("/") + 1),
        },
        p_actor: sess.name,
      });
    } catch (err) {
      const refused = err instanceof HttpErr && err.status === 409;
      if (refused || !(await photoRecorded(pathFull))) {
        await deleteObject(pathFull);
        await deleteObject(pathThumb);
      }
      throw err;
    }
    return withBase(doc);
  }

  // The photo becomes the first of its colour and the design's main photo (the one the list cards show).
  if (action === "photo_main") {
    const sess = await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const photo = posInt(body.photo_id, "photo");
    return withBase(await rpc("cat_photo_main", { p_piece: id, p_photo: photo, p_actor: sess.name }));
  }

  // The row goes first; then its two files. A file that cannot be deleted is logged and does not change the answer.
  if (action === "photo_remove") {
    const sess = await requireStock(body.token, "edit");
    const id = uuid(body.piece_id, "piece");
    const photo = posInt(body.photo_id, "photo");
    const doc = await rpc("cat_photo_remove", { p_piece: id, p_photo: photo, p_actor: sess.name });
    const gone = doc?.removed as { path_full?: unknown; path_thumb?: unknown } | undefined;
    for (const path of [gone?.path_full, gone?.path_thumb]) {
      if (typeof path === "string" && path) await deleteObject(path);
    }
    return withBase(doc);
  }

  // --------------------------------------------------------------- training
  // The same screens on made-up pieces in two made-up stores (stk_train_*). No action here reads or
  // writes a real piece. Reads need the view right, changes the manage right.
  if (action === "train_facets") {
    await requireStock(body.token, "view");
    return await rpc("stk_train_facets", {});
  }

  if (action === "train_list") {
    await requireStock(body.token, "view");
    return await rpc("stk_train_list", { p: filtersIn(body.filters, true) });
  }

  if (action === "train_piece") {
    const sess = await requireStock(body.token, "view");
    return await trainDetail(sess, uuid(body.piece_id, "piece"));
  }

  if (action === "train_set_state") {
    const sess = await requireStock(body.token, "manage");
    const id = uuid(body.piece_id, "piece");
    const c = await stateChangeIn(body);
    await rpc("stk_train_set_state", {
      p_piece: id, p_state: c.state, p_actor: sess.name, p_note: c.note, p_client: c.client, p_until: c.until,
    });
    return await trainDetail(sess, id);
  }

  // Transfer: send a piece in stock to the other store, receive it there, or call it back.
  if (action === "train_send" || action === "train_receive" || action === "train_cancel") {
    const sess = await requireStock(body.token, "manage");
    const id = uuid(body.piece_id, "piece");
    const note = noteIn(body.note);
    if (action === "train_send") {
      const to = str(body.to_store, 20);
      if (!to) throw new HttpErr(400, "Choose the store to send it to.");
      await rpc("stk_train_send", { p_piece: id, p_to_store: to, p_actor: sess.name, p_note: note });
    } else {
      await rpc(action === "train_receive" ? "stk_train_receive" : "stk_train_cancel", { p_piece: id, p_actor: sess.name, p_note: note });
    }
    return await trainDetail(sess, id);
  }

  if (action === "train_reset") {
    const sess = await requireStock(body.token, "manage");
    return await rpc("stk_train_reset", { p_actor: sess.name });
  }

  // The upload file for new arrivals: Colibri's template (A–AK) plus our columns. The page sends the rows
  // it read from the workbook; stk_import checks every row and, with apply, loads them (never when a row is in error).
  if (action === "import") {
    const sess = await requireStock(body.token, "manage");
    if (!Array.isArray(body.rows) || body.rows.length === 0) throw new HttpErr(400, "The file has no rows.");
    if (body.rows.length > 2000) throw new HttpErr(413, "The file has more than 2 000 rows. Split it.");
    const scalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
    const rows = body.rows.map((r) => {
      const o = obj(r, "row");
      const colibri = obj(o.colibri, "colibri"), extra = obj(o.extra, "extra");
      for (const part of [colibri, extra]) {
        const keys = Object.keys(part);
        if (keys.length > 80 || keys.some((k) => k.length > 80 || !scalar(part[k]) || String(part[k] ?? "").length > 4000)) {
          throw new HttpErr(400, "A row of the file has a cell that cannot be read.");
        }
      }
      return { row: typeof o.row === "number" && Number.isSafeInteger(o.row) ? o.row : null, colibri, extra };
    });
    return await rpc("stk_import", {
      p: { file_name: str(body.file_name, 200) ?? "upload.xlsx", rows }, p_actor: sess.name, p_apply: body.apply === true,
    });
  }

  // Rows of earlier files that wait for their pieces: how many, and (unless check_only) apply those whose piece has arrived.
  if (action === "import_pending") {
    await requireStock(body.token, "manage");
    const applied = body.check_only === true ? 0 : await rpc("stk_apply_pending", {});
    return { applied: applied ?? 0, ...(await waitingRows()) };
  }

  // A row loaded by mistake never finds its piece: take it off the waiting list. Nothing in stock changes.
  if (action === "import_remove") {
    await requireStock(body.token, "manage");
    // The keys exactly as import_pending listed them: never trimmed or cut, so a long one cannot match another row.
    const brandKey = body.brand_key, serialKey = body.serial_key;
    if (typeof brandKey !== "string" || typeof serialKey !== "string" || !brandKey || !serialKey || brandKey.length > 4000 || serialKey.length > 4000) {
      throw new HttpErr(400, "Say which waiting row to remove.");
    }
    const gone = await db(
      `ops_upload_pending?brand_key=eq.${encodeURIComponent(brandKey)}&serial_key=eq.${encodeURIComponent(serialKey)}`,
      { method: "DELETE", headers: { Prefer: "return=representation" } },
    );
    return { removed: Array.isArray(gone) ? gone.length : 0, ...(await waitingRows()) };
  }

  // What a Colibri load said differently about pieces we hold (price, size, barcode, design). Open lines only.
  if (action === "diffs" || action === "diff_decide") {
    const sess = await requireStock(body.token, "manage");
    const filt = (v: unknown) => {
      const f = obj(v, "filters");
      const out: Record<string, unknown> = {};
      const brand = str(f.brand, 80), field = str(f.field, 20);
      if (brand !== null) out.brand = brand;
      if (field !== null) {
        if (!DIFF_FIELDS.includes(field)) throw new HttpErr(400, `field must be one of ${DIFF_FIELDS.join(", ")}.`);
        out.field = field;
      }
      return out;
    };
    if (action === "diffs") {
      const f = filt(body.filters);
      const page = obj(body.filters, "filters").page;
      if (page !== null && page !== undefined && page !== "") f.page = Math.min(posInt(page, "page"), 100000);
      return await rpc("stk_diff_list", { p: f });
    }
    // Keep ours (take: false) or take Colibri's (take: true), for the lines named or for everything the filters show.
    if (typeof body.take !== "boolean") throw new HttpErr(400, "Say whether to keep ours or take Colibri's.");
    const hasIds = body.ids !== null && body.ids !== undefined, hasFilters = body.filters !== null && body.filters !== undefined;
    if (hasIds === hasFilters) throw new HttpErr(400, "Say which differences to decide.");
    const p: Record<string, unknown> = { take: body.take };
    let shown: Record<string, unknown> = {};
    if (hasIds) {
      if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 2000) throw new HttpErr(400, "Say which differences to decide.");
      p.ids = [...new Set(body.ids.map((x) => posInt(x, "difference")))];
      shown = filt(body.shown);            // what the page was showing, for the fresh list that comes back
    } else {
      p.filters = filt(body.filters);
      shown = p.filters as Record<string, unknown>;
    }
    const done = await rpc("stk_diff_decide", { p, p_actor: sess.name });
    return { ...done, list: await rpc("stk_diff_list", { p: shown }) };
  }

  if (action === "resolve") {
    const sess = await requireStock(body.token, "manage");
    const review = posInt(body.review_id, "review");
    const resolution = str(body.resolution, 40);
    if (!resolution) throw new HttpErr(400, "Say how the review is resolved.");
    const rawNote = body.note === null || body.note === undefined ? "" : String(body.note);
    if (rawNote.trim().length > 500) throw new HttpErr(400, "The note can be at most 500 characters.");
    await rpc("ops_resolve_review", {
      p_review: review, p_resolution: resolution, p_actor: sess.name, p_note: str(rawNote, 500),
    });
    return { ok: true };
  }

  throw new HttpErr(400, `Unknown action: ${action}`);
}

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  // A page that is not ours gets nothing, not even an answer to the preflight.
  if (originOf(req) === "foreign") return json({ error: OPEN_FROM_PAGE }, 403, cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, cors);
  // A photo upload is the largest request (two base64 pictures); anything over the cap is refused unread.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "Too large." }, 413, cors);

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
    const status = err instanceof HttpErr ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected error.";
    if (status >= 500) console.error("stock-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
