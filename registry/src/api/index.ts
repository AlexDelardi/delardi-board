// Delardi Sales tool (till) — sales-api
//
// Same shape as crm-api: this function is the only route between the Sales
// page and the data, the page holds no database key, and every action but
// health needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone. The session proves
//      who the person is; it carries no rights.
//   2. Rights (view, post, void, manage the till, and the CRM view and edit rights) are
//      re-read from board_users on every call. Without the CRM view right a
//      login sees clients by reference only (no name, no raw Colibri client
//      text, no name on a receipt, no ticket note) and can post or suspend Walk-in sales only.
//      A new client (held with the sale until it is posted) needs the CRM edit right too.
//   3. The work is done by the pos_* database functions; their refusals
//      (raise exception, SQLSTATE P0001) come back as 409 with the sentence
//      verbatim, because they are written for the screen.
//
// Sales people reach the page only as their label (wave 5, slice 5.3b: the sales rep name
// of the person who sells, acc_sellers.label). The pos_* functions store a person link
// beside each seller name and answer the label beside it (seller_label); this service
// passes that label on. Sellers on a sale, and the ticket list's seller filter, go in
// as labels and the database picks the person itself.
//
// Dec 2026: the service answers browsers only from our own pages (see the shared block).
//
// No cost, invoice, landed-price or margin column is ever selected here.
//
// The source of this function lives in the repository at registry/src/api/index.ts
// and the contract the page relies on in registry/src/api/README.md. Deploying is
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

const TICKET_PAGE_SIZE = 50; // fixed in pos_ticket_list
const MAX_LINES = 50;
const MAX_PAYMENTS = 10;
// Wave 4.2a: above this discount (%) a sale needs a reason; above the second only "Manage the till" may post it.
// The database checks both again (pos_post_sale), with the same sentences.
const REASON_ABOVE_PCT = 10;
const MANAGER_ABOVE_PCT = 40;
const MAX_REASON = 500;
const MODES = ["training", "live"];
const TICKET_SOURCES = ["colibri", "delardi"];
const TICKET_STATUSES = ["posted", "void"];

// What a ticket, its lines and a list row may carry out of here. pos_ticket_detail already
// drops seller_raw, card_no, source_file and extra; this list is the second
// lock, so a column added to the tables later stays in until named here.
const TICKET_KEYS = [
  "ticket_id", "store_id", "source", "ticket_no", "sold_at", "seller", "client_id", "client_raw", "walk_in",
  "entered_by", "note", "fiscal_ref", "status", "receipt_text", "void_reason", "voided_by", "voided_at",
  "loaded_at", "updated_at", "colibri_no", "display_no", "colibri_check", "colibri_note", "colibri_seen_at",
  "discount_reason",
];
const LINE_KEYS = [
  "line_id", "line_no", "kind", "article", "colour", "item_name", "brand_raw", "size", "model_id", "variant_id",
  "piece_id", "serial_raw", "qty", "price_list", "price_current", "discount_pct", "discount_amt", "net", "seller",
];
const PAYMENT_KEYS = ["payment_id", "method", "amount", "raw", "card_type"];
const LIST_ROW_KEYS = [
  "ticket_id", "ticket_no", "display_no", "colibri_no", "colibri_check", "source", "sold_at", "status", "seller", "client_id",
  "client_name", "walk_in", "items", "lines", "net",
];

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

// The pos_* functions refuse bad requests with a plain `raise exception`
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

function enumOrNull(v: unknown, allowed: string[], field: string): string | null {
  const s = str(v, 40);
  if (s === null) return null;
  if (!allowed.includes(s)) throw new HttpErr(400, `${field} must be one of ${allowed.join(", ")}`);
  return s;
}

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

// A number the database will cast: a JSON number, or a plain decimal string.
// Range and whole-so'm checks stay in the pos_* functions, which word them for
// the screen; this only stops text that would make the cast itself fail.
function num(v: unknown, field: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  const s = typeof v === "number" ? v : (typeof v === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
  if (typeof s !== "number" || !Number.isFinite(s)) throw new HttpErr(400, `${field} must be a number.`);
  return s;
}

function bool(v: unknown, field: string): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v !== "boolean") throw new HttpErr(400, `${field} must be true or false.`);
  return v;
}

// A calendar date as YYYY-MM-DD that really exists (2026-02-31 does not).
function dateOrNull(v: unknown, field: string): string | null {
  const s = str(v, 10);
  if (s === null) return null;
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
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

// The discount reason: free text, at most MAX_REASON characters (a longer one is refused, not cut).
function reasonIn(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new HttpErr(400, "The discount reason must be text.");
  const s = v.replace(NUL_RE, "").trim();
  if (s.length > MAX_REASON) throw new HttpErr(400, `The discount reason is too long: at most ${MAX_REASON} characters.`);
  return s || null;
}

const maxDiscount = (sale: Record<string, unknown>): number =>
  Math.max(0, ...(sale.lines as Array<{ discount_pct: number | null }>).map((l) => Number(l.discount_pct) || 0));

// Wave 4.2b: the till's "+ New client" form, held with the sale (and with a suspended sale) until the sale is posted;
// pos_post_sale makes the CRM record then, with the CRM's own crm_client_add and its checks (never in training). Only
// the form's fields go through, as text; the database checks them as the CRM does.
const NEW_CLIENT_TEXT: Array<[string, number]> = [["name", 120], ["phone", 40], ["gender", 1], ["dob", 10], ["owner", 80], ["how_met", 80], ["note", 500]];
function newClientIn(v: unknown): Record<string, unknown> | null {
  if (v === null || v === undefined) return null;
  const o = obj(v, "new_client");
  const out: Record<string, unknown> = {};
  for (const [k, max] of NEW_CLIENT_TEXT) {
    if (o[k] !== undefined && o[k] !== null && typeof o[k] !== "string") throw new HttpErr(400, `The new client's ${k.replace("_", " ")} must be text.`);
    const s = str(o[k], 1000);
    if (s !== null && s.length > max) throw new HttpErr(400, `The new client's ${k.replace("_", " ")} is too long.`);
    if (s !== null) out[k] = s;
  }
  if (!out.name) throw new HttpErr(400, "Write the client's name.");
  if (out.dob && !/^\d{4}-\d{2}-\d{2}$/.test(out.dob as string)) throw new HttpErr(400, "Give the date of birth as YYYY-MM-DD.");
  if (o.force === true) out.force = true;
  return out;
}
const MSG_NO_ADD = "Your account cannot add clients. Choose a client on file, or Walk-in.";
// Refused only when the body carries a new client's form. A re-suspended sale sent without one (a person without the
// right) keeps the form it holds: pos_suspend leaves it as stored.
function requireAddUnlessNone(sess: Session, sale: Record<string, unknown>) {
  if (sale.new_client != null && !(sess.rights.crm && sess.rights.crm_edit)) throw new HttpErr(403, MSG_NO_ADD);
}

// Above 40% only a person with "Manage the till" may post (wave 4.2a). Suspending is not limited.
const MSG_ABOVE_40 = "Only the administrator can post a discount above 40%. Suspend the sale, or lower the discount.";
function requireManagerAbove40(sess: Session, sale: Record<string, unknown>) {
  if (maxDiscount(sale) > MANAGER_ABOVE_PCT && !sess.rights.manage) throw new HttpErr(403, MSG_ABOVE_40);
}

// A sale as the page sends it, rebuilt with only the fields the pos_* functions
// read. Sellers stay labels: pos_post_sale and pos_suspend map them themselves.
function saleIn(v: unknown, withPayments: boolean): Record<string, unknown> {
  const s = obj(v, "sale");
  if (!Array.isArray(s.lines) || s.lines.length === 0) throw new HttpErr(400, "Add at least one piece.");
  if (s.lines.length > MAX_LINES) throw new HttpErr(400, `A sale can hold at most ${MAX_LINES} pieces.`);
  const lines = s.lines.map((x) => {
    const l = obj(x, "a line");
    return {
      piece_id: uuid(l.piece_id, "piece"),
      price_uzs: num(l.price_uzs, "price_uzs"),
      discount_pct: num(l.discount_pct, "discount_pct") ?? 0,
      // the line's exact total, when the sale was brought to a typed total; the database checks it against the discount
      net_uzs: num(l.net_uzs, "net_uzs"),
      seller: str(l.seller, 80),
    };
  });
  const out: Record<string, unknown> = {
    client_id: str(s.client_id, 20),
    walk_in: bool(s.walk_in, "walk_in"),
    seller: str(s.seller, 80),
    fiscal_ref: str(s.fiscal_ref, 60),
    colibri_no: str(s.colibri_no, 40),          // the number of the same sale's Colibri receipt
    draft_id: s.draft_id === null || s.draft_id === undefined || s.draft_id === "" ? null : posInt(s.draft_id, "suspended sale"),
    // why a line is discounted above 10%: one text per sale (wave 4.2a); the database requires it and checks its length
    discount_reason: reasonIn(s.discount_reason),
    // wave 4.2b: the new client's form, made into a CRM record only by the post
    new_client: newClientIn(s.new_client),
    lines,
  };
  if (withPayments) {
    const pays = s.payments === undefined || s.payments === null ? [] : s.payments;
    if (!Array.isArray(pays)) throw new HttpErr(400, "payments must be a list.");
    if (pays.length > MAX_PAYMENTS) throw new HttpErr(400, `A sale can take at most ${MAX_PAYMENTS} payments.`);
    out.payments = pays.map((x) => {
      const p = obj(x, "a payment");
      return { method: str(p.method, 20), card_type: str(p.card_type, 20), amount: num(p.amount, "amount") };
    });
  }
  return out;
}

// ------------------------------------------------------------- sales rep names
// Colibri holds real staff names; the till speaks in labels. The database answers each
// stored seller's label (seller_label, from the person link); a name written as text
// (who entered or voided a sale) is looked up in acc_seller_names, every spelling a
// seller is known by, lower-cased and trimmed → the label.
const STORE_LABEL = "Shared (store)";   // the store as a whole: no person, a fixed entry of the pick list
type RepMap = Map<string, string>;      // spelling → label

async function repMap(): Promise<RepMap> {
  const rows = (await select("acc_seller_names?select=spelling,label")) as
    Array<{ spelling: string; label: string }>;
  return new Map((rows ?? []).map((r) => [r.spelling, r.label]));
}

// A seller going out: the label the database answered beside the stored name;
// "Unassigned" for a name that is no seller; null when there is no seller (a line
// whose seller is the ticket's).
const asLabel = (label: unknown, name: unknown): string | null => {
  const l = str(label, 80);
  if (l !== null) return l;
  return str(name, 80) === null ? null : "Unassigned";
};

// Who did something. The team signs in under their own names; where that name
// is also a seller's, it goes out as the seller's label.
const actorLabel = (m: RepMap, name: unknown): string | null => {
  const s = str(name, 80);
  return s === null ? null : (m.get(s.trim().toLowerCase()) ?? s);
};

// --------------------------------------------------------------- session mgmt
interface Rights { view: boolean; post: boolean; void: boolean; manage: boolean; crm: boolean; crm_edit: boolean }
type Need = keyof Rights;

interface Session {
  name: string;
  rights: Rights;
}

const RIGHT_COLUMNS = "can_view_sales,can_post_sales,can_void_sales,can_manage_till,can_view_crm,can_edit_crm";
const NO_ACCESS = "This account does not have access to Sales.";
const NEED_MESSAGES: Record<Need, string> = {
  view: "Your account cannot look up sales.",
  post: "Your account cannot make sales.",
  void: "Your account cannot void sales.",
  manage: "Your account cannot manage the till.",
  crm: "Your account cannot attach clients — use Walk-in.",
  crm_edit: MSG_NO_ADD,
};

function rightsOf(u: Record<string, unknown>): Rights {
  return {
    view: !!u.can_view_sales,
    post: !!u.can_post_sales,
    void: !!u.can_void_sales,
    manage: !!u.can_manage_till,
    crm: !!u.can_view_crm,
    crm_edit: !!u.can_view_crm && !!u.can_edit_crm,   // wave 4.2b: a new client at the till, as the CRM's own edit right
  };
}

// need: one right, or a list of rights of which any one will do (the first one's sentence when none is held).
async function requireSales(token: unknown, need?: Need | Need[]): Promise<Session> {
  const s = await sessionOf(token, "registry");
  // Rights as they stand now, not as they stood at sign-in.
  const name = s.name;
  const users = await select(
    `board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=${RIGHT_COLUMNS}`,
  );
  const user = users?.[0];
  if (!user) throw new HttpErr(403, NO_ACCESS);
  const rights = rightsOf(user);
  if (!rights.view && !rights.post) throw new HttpErr(403, NO_ACCESS);
  const needs = need === undefined ? [] : Array.isArray(need) ? need : [need];
  if (needs.length && !needs.some((n) => rights[n])) throw new HttpErr(403, NEED_MESSAGES[needs[0]]);
  return { name, rights };
}

interface Settings {
  mode: string;
  go_live_date: string | null;
  vat_pct: number;
  cash_notice_uzs: number;
  shop_address: string;
  main_ticket_no: string;
}

async function settings(): Promise<Settings> {
  const rows = await select("pos_settings?id=eq.1&select=mode,go_live_date,vat_pct,cash_notice_uzs,shop_address,main_ticket_no");
  if (!rows?.length) throw new HttpErr(500, "pos_settings has no row");
  const r = rows[0];
  return {
    mode: r.mode,
    go_live_date: r.go_live_date ?? null,
    vat_pct: Number(r.vat_pct),
    cash_notice_uzs: Number(r.cash_notice_uzs),
    shop_address: r.shop_address ?? "",
    main_ticket_no: r.main_ticket_no === "colibri" ? "colibri" : "till",
  };
}

// A suspended sale the page cancels must be one of the current mode's. (Posting
// one is checked by pos_post_sale itself, under a lock.)
async function requireDraftInMode(draftId: number, mode: string) {
  const rows = await select(`pos_drafts?draft_id=eq.${draftId}&mode=eq.${mode}&select=draft_id`);
  if (!rows?.length) throw new HttpErr(409, `suspended sale ${draftId} not found`);
}

// The sale of a post, checked: the one text for "post" and "post_once".
function saleToPost(sess: Session, body: Record<string, unknown>): Record<string, unknown> {
  const sale = saleIn(body.sale, true);
  sale.expect_mode = expectMode(body.expect_mode);
  requireWalkInUnlessCrm(sess, sale);
  requireAddUnlessNone(sess, sale);
  requireManagerAbove40(sess, sale);
  if (maxDiscount(sale) > REASON_ABOVE_PCT && !sale.discount_reason) {
    throw new HttpErr(400, "A discount above 10% needs a reason. Write why on the sale.");
  }
  return sale;
}

// Wave 6, slice 6.4: the one-time reference the page made for this press of Post.
function postRefIn(v: unknown): string {
  if (typeof v !== "string") throw new HttpErr(400, "That is not a valid posting reference.");
  return uuid(v, "posting");
}

// The mode the page shows, sent with post and suspend; pos_post_sale and
// pos_suspend refuse it under their lock when the till has been switched since.
function expectMode(v: unknown): string {
  const m = enumOrNull(v, MODES, "expect_mode");
  if (!m) throw new HttpErr(400, "Reload the page: it did not say which mode it shows.");
  return m;
}

// Without the CRM view right a sale may not name a client.
function requireWalkInUnlessCrm(sess: Session, sale: Record<string, unknown>) {
  if (!sess.rights.crm && sale.client_id !== null) throw new HttpErr(403, NEED_MESSAGES.crm);
}

// Client data a login without the CRM view right may not see: the client's
// name and Colibri's raw client text go; the reference stays. The receipt's
// "Client: <name>" line (Russian receipts: "Клиент: <name>") becomes the client_id (Walk-in stays).
// The ticket search does not match the client's name or raw text for such a login (pos_ticket_find, p_match_client false).
function receiptWithoutName(text: unknown, clientId: unknown): unknown {
  if (typeof text !== "string" || clientId === null || clientId === undefined || clientId === "") return text;
  return text.replace(/^(Client|Клиент): .*$/m, (_m, k) => `${k}: ${clientId}`);
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("pos_settings?select=mode&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  if (action === "ping") {
    const sess = await requireSales(body.token);
    const s = await settings();
    return { ok: true, name: sess.name, rights: sess.rights, mode: s.mode };
  }

  if (action === "reference") {
    const sess = await requireSales(body.token);
    // The switched-on sellers' labels in the database's order, and the store in the place
    // that order gives it (the labels that sort before it, counted by the database too).
    const [s, reps, before] = await Promise.all([
      settings(),
      select("acc_sellers?active=is.true&select=label&order=label"),
      select("acc_sellers?active=is.true&select=label&label=lt." + encodeURIComponent(STORE_LABEL)),
    ]);
    const labels = ((reps ?? []) as Array<{ label: string }>).map((r) => r.label).filter((l) => l !== STORE_LABEL);
    const at = Math.min(((before ?? []) as unknown[]).length, labels.length);
    const sellers = [...new Set([...labels.slice(0, at), STORE_LABEL, ...labels.slice(at)])];
    return {
      mode: s.mode, go_live_date: s.go_live_date, vat_pct: s.vat_pct, cash_notice_uzs: s.cash_notice_uzs,
      shop_address: s.shop_address, main_ticket_no: s.main_ticket_no, sellers, rights: sess.rights,
    };
  }

  // ------------------------------------------------------------- post right
  if (action === "search") {
    await requireSales(body.token, "post");
    const s = await settings();
    const q = str(body.q, 80);
    const pieces = q === null ? [] : await rpc("pos_search_pieces", { p_q: q, p_mode: s.mode });
    return { mode: s.mode, pieces: pieces ?? [] };
  }

  if (action === "post") {
    const sess = await requireSales(body.token, "post");
    return await rpc("pos_post_sale", { p: saleToPost(sess, body), p_actor: sess.name });
  }

  // Wave 6, slice 6.4: a post under a one-time reference. The same reference never makes a second ticket: asked again,
  // the database answers the first ticket (repeated true). A new action name, so that an older service refuses it
  // ("Unknown action") and can never post the sale while dropping the reference. "post" above stays for older pages.
  if (action === "post_once") {
    const sess = await requireSales(body.token, "post");
    const ref = postRefIn(body.post_ref);
    const r = await rpc("pos_post_once", { p: saleToPost(sess, body), p_ref: ref, p_actor: sess.name });
    // a refused sale comes back as an answer, because the database closes its reference and must keep that; to the page
    // it is the same 409 with the same sentence as every refusal
    if (r?.state === "refused" && typeof r.message === "string") throw new HttpErr(409, r.message);
    if (r?.state !== "posted") throw new HttpErr(500, "pos_post_once gave an answer without a known state");
    return {
      state: "posted", post_ref: ref, repeated: r.repeated === true, status: r.status, ticket_id: r.ticket_id ?? null, ticket_no: r.ticket_no,
      display_no: r.display_no, colibri_no: r.colibri_no ?? null, mode: r.mode, total: r.total, cash_notice: r.cash_notice === true,
      new_client_id: r.new_client_id ?? null,
    };
  }

  // Was the sale sent under this reference posted? "not_posted" closes the reference, so a request still on its way is
  // refused. Asked by the person who posted, or by whoever is signed in on that till now; the ticket is named only to the
  // person who posted it and to one who may manage the till, both read here from the session, never from the request.
  if (action === "post_check") {
    const sess = await requireSales(body.token, ["post", "manage"]);
    const ref = postRefIn(body.post_ref);
    const r = await rpc("pos_post_check", { p_ref: ref, p_actor: sess.name, p_manage: sess.rights.manage });
    if (r?.state === "running" || r?.state === "not_posted") return { state: r.state };
    if (r?.state !== "posted") throw new HttpErr(500, "pos_post_check gave an answer without a known state");
    const mine = r.mine === true;
    if (!mine && !sess.rights.manage) return { state: "posted", mine };
    return {
      state: "posted", mine, ticket_id: r.ticket_id ?? null, ticket_no: r.ticket_no, display_no: r.display_no, mode: r.mode,
      total: r.total, status: r.status,
    };
  }

  if (action === "suspend") {
    const sess = await requireSales(body.token, "post");
    const sale = saleIn(body.sale, false);
    // wave 4.2b: no new_client key in the page's sale = keep what the suspended sale holds (pos_suspend reads the key's
    // absence); null = no new client; a form = this one
    if (!("new_client" in obj(body.sale, "sale"))) delete sale.new_client;
    sale.expect_mode = expectMode(body.expect_mode);
    requireWalkInUnlessCrm(sess, sale);
    requireAddUnlessNone(sess, sale);
    return await rpc("pos_suspend", { p: sale, p_actor: sess.name });
  }

  if (action === "drafts") {
    const sess = await requireSales(body.token, "post");
    const [s, reps] = await Promise.all([settings(), repMap()]);
    // Wave 4.2b: every suspended sale of the mode (up to five), for every device. The client's name and a held new
    // client's form come out only with the CRM view right, read just now (the database leaves them out otherwise).
    const drafts = ((await rpc("pos_drafts_view", { p_mode: s.mode, p_with_clients: sess.rights.crm })) ?? []) as Array<Record<string, unknown>>;
    // Sellers already come out of pos_drafts_view as labels; who suspended it is a login name.
    return {
      mode: s.mode,
      drafts: drafts.map((d) => {
        const out: Record<string, unknown> = { ...d, created_by: actorLabel(reps, d.created_by) };
        if (!sess.rights.crm) { delete out.client_name; delete out.new_client; }
        return out;
      }),
    };
  }

  if (action === "cancel_draft") {
    const sess = await requireSales(body.token, "post");
    const draftId = posInt(body.draft_id, "suspended sale");
    const s = await settings();
    await requireDraftInMode(draftId, s.mode);
    await rpc("pos_cancel_draft", { p_draft: draftId, p_actor: sess.name });
    return { ok: true };
  }

  // ------------------------------------------------------------- view right
  if (action === "tickets") {
    const sess = await requireSales(body.token, "view");
    const f = obj(body.filters, "filters");
    const training = bool(f.training, "training");
    if (training) {
      const s = await settings();
      if (s.mode !== "training") throw new HttpErr(409, "Test sales are shown only while the till is in training.");
    }
    const p = {
      q: str(f.q, 80),
      from: dateOrNull(f.from, "from"),
      to: dateOrNull(f.to, "to"),
      seller: str(f.seller, 80),   // a label: the database finds the person (the store's label: the tickets with no seller)
      source: enumOrNull(f.source, TICKET_SOURCES, "source"),
      status: enumOrNull(f.status, TICKET_STATUSES, "status"),
      training,
      page: f.page === null || f.page === undefined || f.page === "" ? 1 : Math.min(posInt(f.page, "page"), 100000),
    };
    // Whether the search text may match the client's name comes from the person's rights read just now, never from the request.
    const res = (await rpc("pos_ticket_find", { p, p_match_client: sess.rights.crm })) ?? {};
    const rows = ((res.rows ?? []) as Array<Record<string, unknown>>).map((r) => {
      const out = pick(r, LIST_ROW_KEYS);
      out.seller = asLabel(r.seller_label, out.seller);
      if (!sess.rights.crm) { delete out.client_name; delete out.client_raw; }
      return out;
    });
    return {
      count: res.count ?? 0, void_count: res.void_count ?? 0, net_total: res.net_total ?? 0,
      page: res.page ?? p.page, page_size: TICKET_PAGE_SIZE, rows,
    };
  }

  // The ticket: with the view right, or with the post right alone (wave 4.2b, backlog 17: the CRM's "Ticket" button and
  // the till's own receipt open it for a seller who cannot search the tickets).
  if (action === "ticket") {
    const sess = await requireSales(body.token, ["view", "post"]);
    const id = uuid(body.ticket_id, "sale");
    const [doc, reps] = await Promise.all([rpc("pos_ticket_detail", { p_ticket: id }), repMap()]);
    if (!doc?.ticket) throw new HttpErr(404, "No sale with that reference.");
    const t = pick(doc.ticket, TICKET_KEYS);
    // The stored receipt is the English copy made at posting; the till asks for the
    // language it shows ("ru" or "en"), printed fresh from the same ticket.
    if (body.lang === "ru" && typeof t.receipt_text === "string" && t.receipt_text) {
      t.receipt_text = await rpc("pos_receipt_text", { p_ticket: id, p_lang: "ru" });
    }
    t.seller = asLabel(doc.ticket.seller_label, t.seller);
    t.entered_by = actorLabel(reps, t.entered_by);
    t.voided_by = actorLabel(reps, t.voided_by);
    const lines = ((doc.lines ?? []) as Array<Record<string, unknown>>).map((l) => {
      const out = pick(l, LINE_KEYS);
      out.seller = asLabel(l.seller_label, out.seller);
      return out;
    });
    const payments = ((doc.payments ?? []) as Array<Record<string, unknown>>).map((y) => pick(y, PAYMENT_KEYS));
    if (!sess.rights.crm) {
      delete t.client_raw;
      delete t.note;          // wave 4.2b: a ticket's note can name a client (Colibri's notes do): Clients right only
      t.receipt_text = receiptWithoutName(t.receipt_text, t.client_id);
      return { ticket: t, lines, payments };
    }
    return { ticket: t, lines, payments, client_name: doc.client_name ?? null };
  }

  if (action === "ticket_by_line") {
    await requireSales(body.token, ["view", "post"]);
    const line = uuid(body.line_id, "sale line");
    const ticketId = await rpc("pos_ticket_by_line", { p_line: line });
    if (!ticketId) throw new HttpErr(404, "No sale with that line.");
    return { ticket_id: ticketId };
  }

  // ------------------------------------------------------------- void right
  if (action === "void") {
    const sess = await requireSales(body.token, "void");
    const id = uuid(body.ticket_id, "sale");
    const reason = str(body.reason, 500);
    if (!reason) throw new HttpErr(400, "Write the reason for the void.");
    return await rpc("pos_void_ticket", { p_ticket: id, p_reason: reason, p_actor: sess.name });
  }

  // ----------------------------------------------------------- manage right
  if (action === "set_mode") {
    const sess = await requireSales(body.token, "manage");
    const mode = enumOrNull(body.mode, MODES, "mode");
    if (!mode) throw new HttpErr(400, "Say which mode: training or live.");
    return await rpc("pos_set_mode", { p_mode: mode, p_actor: sess.name });
  }

  if (action === "set_main_no") {
    const sess = await requireSales(body.token, "manage");
    const main = enumOrNull(body.main, ["till", "colibri"], "main");
    if (!main) throw new HttpErr(400, "Say which numbers are the main ones: till or colibri.");
    return await rpc("pos_set_main_no", { p_main: main, p_actor: sess.name });
  }

  if (action === "clear_training") {
    const sess = await requireSales(body.token, "manage");
    return await rpc("pos_clear_training", { p_actor: sess.name });
  }

  throw new HttpErr(400, `Unknown action: ${action}`);
}

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  // A page that is not ours gets nothing, not even an answer to the preflight.
  if (originOf(req) === "foreign") return json({ error: OPEN_FROM_PAGE }, 403, cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, cors);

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
    if (status >= 500) console.error("sales-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
