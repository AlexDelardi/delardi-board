// crm-import — bulk loads into the CRM, guarded by a one-time key.
//
// crm-api is a session API: every action there belongs to a signed-in user. A
// bulk load has no user behind it — it is a file prepared outside and pushed in
// once — so it gets the treatment the catalogue already uses: a one-time key
// whose digest sits in crm_import_tokens (two hours, single use), claimed
// before the load runs. Nothing here reads or returns CRM data.
//
// POST { import_key, source, chats?: [...], missed?: [...], tickets?: {...}, stock?: {...} }
//   chats   -> crm_telegram_load(p, p_actor, p_source)  — skips chats already on file
//   missed  -> crm_missed_load(p, p_source)             — dedupes on telegram_id+asked_at+kind
//   stock   -> stk_load_enrichment(p, p_source)         — Colibri record, codes, arrival documents, costs per piece;
//              p is the payload made by tools/stock_enrich_parse.py
//   tickets -> ops_load_tickets(p, p_actor)             — sales tickets; p is the whole payload
//              { source_files, tickets: [...], summary } made by tools/colibri_sales_parse.py
// All three loaders are idempotent, so retrying a half-finished request is safe.
//
// Dec 2026: a browser page that is not ours is refused before anything is read. This service has no sessions, so only
// the page-origin rule of the shared sign-in block is here (see below); the key rule above is unchanged.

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
const MAX_IMPORT_BYTES = 20_000_000;
const MAX_ROWS = 20_000;
const MAX_TICKETS = 5_000;

// Only these three pieces of the shared sign-in block (home/api/index.ts, between its BEGIN and END lines) are copied
// here, byte for byte: this file has no sessions, and the block as a whole needs str(), rpc() and the session
// sentences, which it does not have. qa/api-session.cjs checks that the three pieces are the block's text.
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

const OPEN_FROM_PAGE = "Open the tools from the Delardi tools page.";

function json(body: unknown, status = 200, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

class HttpErr extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function db(path: string, init: RequestInit, extra: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...DB_HEADERS,
      "Content-Type": "application/json",
      ...extra,
    },
  });
  const text = await res.text();
  if (!res.ok) throw new HttpErr(res.status === 404 ? 404 : 500, `Database said: ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

const rpc = (fn: string, args: Record<string, unknown>) =>
  db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

function rows(v: unknown, what: string): Record<string, unknown>[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new HttpErr(400, `"${what}" must be a list of rows.`);
  if (v.length > MAX_ROWS) throw new HttpErr(413, `That is more than ${MAX_ROWS} ${what} rows.`);
  return v as Record<string, unknown>[];
}

function ticketPayload(v: unknown): Record<string, unknown> | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `"tickets" must be an object.`);
  const list = (v as Record<string, unknown>).tickets;
  if (!Array.isArray(list)) throw new HttpErr(400, `"tickets.tickets" must be a list of tickets.`);
  if (list.length > MAX_TICKETS) throw new HttpErr(413, `That is more than ${MAX_TICKETS} tickets.`);
  return v as Record<string, unknown>;
}

// The stock-enrichment payload made by tools/stock_enrich_parse.py: { pieces: [...], receipts, costs, ... }.
function stockPayload(v: unknown): Record<string, unknown> | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `"stock" must be an object.`);
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.pieces)) throw new HttpErr(400, `"stock.pieces" must be a list of pieces.`);
  if (o.pieces.length > MAX_TICKETS) throw new HttpErr(413, `That is more than ${MAX_TICKETS} pieces.`);
  for (const k of ["receipts", "costs"]) {
    if (o[k] !== undefined && o[k] !== null && !Array.isArray(o[k])) throw new HttpErr(400, `"stock.${k}" must be a list.`);
    if (Array.isArray(o[k]) && (o[k] as unknown[]).length > MAX_TICKETS) throw new HttpErr(413, `That is more than ${MAX_TICKETS} ${k}.`);
  }
  return o;
}

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  // A page that is not ours gets nothing, not even an answer to the preflight.
  if (originOf(req) === "foreign") return json({ error: OPEN_FROM_PAGE }, 403, cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, cors);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_IMPORT_BYTES) {
    return json({ error: "Too large." }, 413, cors);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "Body must be a JSON object." }, 400, cors);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Body must be JSON." }, 400, cors);
  }

  try {
    if (body.action === "health") {
      // no key is needed here, so nothing the database says may reach the caller
      try { await db("crm_import_tokens?select=purpose&limit=1", {}); }
      catch (err) { console.error("crm-import health:", err instanceof Error ? err.message : err); return json({ ok: false, key: KEY_KIND }, 500, cors); }
      return json({ ok: true, key: KEY_KIND }, 200, cors);
    }

    const key = typeof body.import_key === "string" ? body.import_key.trim() : "";
    if (key.length < 32 || key.length > 200) throw new HttpErr(401, "A load needs its one-time key.");

    const chats = rows(body.chats, "chats");
    const missed = rows(body.missed, "missed");
    const tickets = ticketPayload(body.tickets);
    const ticketCount = (tickets?.tickets as unknown[] | undefined)?.length ?? 0;
    const stock = stockPayload(body.stock);
    const stockCount = (stock?.pieces as unknown[] | undefined)?.length ?? 0;
    if (!chats?.length && !missed?.length && !ticketCount && !stockCount) throw new HttpErr(400, "Nothing to load.");
    const source = typeof body.source === "string" ? body.source.slice(0, 300) : "unknown";
    const actor = typeof body.actor === "string" ? body.actor.slice(0, 80) : "Claude";

    // Claim the key first, so a second request with it fails even mid-load.
    const now = new Date().toISOString();
    const claimed = await db(
      `crm_import_tokens?token_hash=eq.${await sha256hex(key)}` +
        `&purpose=eq.crm_load&used_at=is.null&expires_at=gt.${now}`,
      { method: "PATCH", body: JSON.stringify({ used_at: now }) },
      { Prefer: "return=representation" },
    ) as unknown[] | null;
    if (!claimed?.length) throw new HttpErr(401, "That key is not valid, has been used, or has expired.");

    const out: Record<string, unknown> = { ok: true, source };
    if (chats?.length) out.chats = await rpc("crm_telegram_load", { p: chats, p_actor: actor, p_source: source });
    if (missed?.length) out.missed = await rpc("crm_missed_load", { p: missed, p_source: source });
    if (tickets && ticketCount)
      out.tickets = await rpc("ops_load_tickets", { p: tickets, p_actor: "import:" + source });
    if (stock && stockCount) out.stock = await rpc("stk_load_enrichment", { p: stock, p_source: source });
    return json(out, 200, cors);
  } catch (e) {
    if (e instanceof HttpErr) return json({ error: e.message }, e.status, cors);
    return json({ error: `Load failed: ${e instanceof Error ? e.message : String(e)}` }, 500, cors);
  }
});
