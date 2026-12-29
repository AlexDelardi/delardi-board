// Delardi Labels — labels-api
//
// The only route between the Labels page and the data: the page holds no database key, and every action but health
// needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below).
//   2. The session gives a name, and nothing more is trusted from it: each database function called here asks first
//      whether that person may print tags, as the rights stand at that moment, and decides.
//   3. Three database functions stand behind the three actions, and no other is called: lbl_start, lbl_list and
//      lbl_record (db/migrations/20270130_lbl_02_labels_tool.sql). Their refusals (raise exception, SQLSTATE P0001)
//      come back as 409 with the sentence verbatim, and "no access" as 403, so the page locks.
//   4. What the page sends is checked for shape here, before the database is asked, and only the keys named in the
//      contract are passed on. Whether a piece, a code or a brand exists is the database's call.
//   5. The service answers browsers only from our own pages (see the shared block).
//
// The contract is README.md beside this file. The source lives in the repository at labels/src/api/index.ts.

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

// The lbl_* functions refuse a request with a plain `raise exception`
// (SQLSTATE P0001) and a sentence meant for the person reading; PostgREST
// returns it as {code, message, …}, and it goes to the page as 409 with that
// message verbatim. Anything else is a fault and stays a 500: what the database
// said about it goes to the function log (see the end of the file), never to the caller.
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

// ------------------------------------------------------- what the page sends
// A wrong shape is a 400 and the database is not asked. Nothing is guessed and nothing is cut to fit.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(v: unknown, what: string): string {
  if (typeof v !== "string" || !UUID_RE.test(v)) throw new HttpErr(400, `That is not a valid ${what} reference.`);
  return v.toLowerCase();
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `${what} must be an object.`);
  return v as Record<string, unknown>;
}

// Text as it was typed: not trimmed, and one that is too long is refused, not cut. Only NUL characters are dropped,
// because the database cannot hold them.
function textIn(v: unknown, max: number, what: string): string {
  const s = typeof v === "string" ? v.replace(NUL_RE, "") : null;
  if (s === null || s.length > max) throw new HttpErr(400, `${what} must be text of at most ${max} characters.`);
  return s;
}

// The filter of the list: an object, always. Each of its five keys may be left out; one that is sent must meet its
// rule (null does not). No other key is passed on. "pieces" names 1 to 500 pieces by their references: the database
// then gives those of them that are in store and does not look at the other four.
const WHICH = ["no_tag", "price_changed", "all"];
function filterIn(v: unknown): Record<string, string | string[]> {
  const o = obj(v, "filter");
  const out: Record<string, string | string[]> = {};
  if (o.which !== undefined) {
    if (typeof o.which !== "string" || !WHICH.includes(o.which)) throw new HttpErr(400, "which must be no_tag, price_changed or all.");
    out.which = o.which;
  }
  if (o.brand !== undefined) out.brand = textIn(o.brand, 120, "brand");
  if (o.arrival !== undefined) out.arrival = textIn(o.arrival, 120, "arrival");
  if (o.q !== undefined) out.q = textIn(o.q, 80, "q");
  if (o.pieces !== undefined) {
    if (!Array.isArray(o.pieces) || o.pieces.length < 1 || o.pieces.length > 500) throw new HttpErr(400, "A read takes 1 to 500 pieces.");
    out.pieces = o.pieces.map((x) => uuid(x, "piece"));
  }
  return out;
}

const LAYOUTS = ["tag_58x31", "dumbbell_56x13"];
function layoutIn(v: unknown): string {
  if (typeof v !== "string" || !LAYOUTS.includes(v)) throw new HttpErr(400, "That is not a tag layout.");
  return v;
}

// The tags of one print: 1 to 500 pieces, of each its reference, the code that was drawn and the price on the paper.
// The price is a whole number of 0 or more, or null for a piece that has none. The key itself must be there: the
// database reads a piece without it as "no price", and the record would then say what the paper does not.
const TAG_CODE_RE = /^[0-9]{12}$/;
type Printed = { piece_id: string; tag_code: string; price_uzs: number | null };
function piecesIn(v: unknown): Printed[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 500) throw new HttpErr(400, "A batch takes 1 to 500 tags.");
  return v.map((x) => {
    const o = obj(x, "A piece");
    const piece_id = uuid(o.piece_id, "piece");
    const tag_code = o.tag_code;
    if (typeof tag_code !== "string" || !TAG_CODE_RE.test(tag_code)) throw new HttpErr(400, "A tag code is 12 digits.");
    const price_uzs = o.price_uzs;
    if (price_uzs !== null && (typeof price_uzs !== "number" || !Number.isSafeInteger(price_uzs) || price_uzs < 0)) {
      throw new HttpErr(400, "Each piece needs price_uzs: a whole number from 0, or null when it has no price.");
    }
    return { piece_id, tag_code, price_uzs };
  });
}

// ------------------------------------------------------------- the database
const NO_ACCESS = "This account does not have access to Labels.";

// A database refusal that means "you may not print tags (any more)" is a 403, so the page locks.
async function call(fn: string, args: Record<string, unknown>) {
  try {
    return await rpc(fn, args);
  } catch (e) {
    if (e instanceof HttpErr && e.status === 409 && e.message === NO_ACCESS) throw new HttpErr(403, NO_ACCESS);
    throw e;
  }
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  // The person is the session's. Nothing the body says about who asks is read.
  const name = (await sessionOf(body.token, "labels")).name;

  // What the page needs when it opens: who asks, the counts, the brands and the arrivals.
  if (action === "start") return await call("lbl_start", { p_actor: name });

  // The pieces in store that the filter leaves (or names), at most 500, and how many there are in all.
  if (action === "list") return await call("lbl_list", { p_actor: name, p: filterIn(body.filter) });

  // The tags a person says were printed. The batch is made by the page when Print is pressed; sent twice, it is
  // written once.
  if (action === "record") {
    const args = { p_actor: name, p_batch: uuid(body.batch, "batch"), p_layout: layoutIn(body.layout), p_pieces: piecesIn(body.pieces) };
    return await call("lbl_record", args);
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
    if (status >= 500) console.error("labels-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
