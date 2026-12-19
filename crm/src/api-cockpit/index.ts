// Delardi CRM — crm-cockpit
//
// One read-only action for the CRM page: a sales rep's cockpit (dates coming up,
// who to contact, purchases to follow up, open requests). It sits beside crm-api
// rather than inside it so that adding it did not mean redeploying the function
// the whole CRM runs on. The session rules are crm-api's own, to the letter: the
// same token, the same expiry, the same rights as they stand now.
//
// Dec 2026: the session check is the database's (ses_check, through the shared sign-in block below; tool "crm"), and the
// service answers browsers only from our own pages.
//
// Wave 5, slice 5.3b: the reps to pick from are the people with the Sells tick (acc_sellers) and the store; the old seller
// list is no longer read. crm_cockpit finds the person (or the store) by label.
//
// The source lives in the repository at crm/src/api-cockpit/index.ts.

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
  if (!res.ok) {
    let err: { code?: string; message?: string } = {};
    try { err = JSON.parse(text); } catch { /* not JSON */ }
    if (err.code === "P0001" && err.message) throw new HttpErr(409, err.message);
    throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

// A database function call: its refusals (raise exception, SQLSTATE P0001) come back as 409 with the sentence, as db() does.
const rpc = (fn: string, args: Record<string, unknown>) => db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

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

// The store as a whole: no person, a fixed entry of the pick list (the database reads it as the store's clients).
const STORE_LABEL = "Shared (store)";

// The same checks as crm-api's requireSession.
async function requireSession(token: unknown): Promise<{ name: string; repLabel: string | null; canPick: boolean }> {
  const s = await sessionOf(token, "crm");
  const name = s.name;
  const users = await db(`board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=id,can_view_crm,can_view_all_cockpits`);
  const user = users?.[0];
  if (!user || !user.can_view_crm) throw new HttpErr(403, "This account does not have access to the CRM.");
  // The rep this login is: the person's own label in acc_sellers (the sales rep name, else the name), only while the
  // person sells and is switched on; none otherwise. Not board_users.crm_rep_label alone: a seller with no sales rep
  // name goes by their name.
  const own = await db(`acc_sellers?person_id=eq.${encodeURIComponent(String(user.id))}&active=is.true&select=label`);
  // canPick: may choose whose cockpit to look at (board_users.can_view_all_cockpits)
  return { name, repLabel: str(own?.[0]?.label, 40), canPick: !!user.can_view_all_cockpits };
}

async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);
  if (action === "health") return { ok: true, key: KEY_KIND };
  if (action !== "cockpit") throw new HttpErr(400, "Unknown action.");

  // A sales rep opens her own cockpit. A login with the right to choose (the director, the store manager, marketing)
  // may name any rep, and starts on its own if it is a rep too. A login with neither has no cockpit.
  const sess = await requireSession(body.token);
  // The reps to pick from (wave 5, slice 5.3b): the switched-on sellers (acc_sellers: the people with the Sells tick, by
  // label) and the store, in the database's order (the store where the labels that sort before it put it).
  const [reps, before] = await Promise.all([
    db("acc_sellers?select=label&active=is.true&order=label"),
    db("acc_sellers?select=label&active=is.true&label=lt." + encodeURIComponent(STORE_LABEL)),
  ]) as [Array<{ label: string }>, unknown[]];
  const labels = (reps ?? []).map((r) => r.label).filter((x) => !!x && x !== STORE_LABEL);
  const at = Math.min((before ?? []).length, labels.length);
  const active = sess.canPick ? [...labels.slice(0, at), STORE_LABEL, ...labels.slice(at)] : [];
  const asked = str(body.rep, 40);
  const mine = sess.repLabel;
  if (asked && !sess.canPick && asked.toLowerCase() !== (mine ?? "").toLowerCase()) {
    throw new HttpErr(409, "Your account opens its own cockpit only.");
  }
  const rep = sess.canPick ? (asked ?? mine) : mine;
  if (!rep) return { rep: null, own: mine, reps: active, can_pick: sess.canPick };
  if (sess.canPick && !active.some((l) => l.toLowerCase() === rep.toLowerCase()) && rep !== mine) {
    throw new HttpErr(404, "No sales rep with that name.");
  }
  // "today" is the shop's day, not the server's: Tashkent is five hours ahead of UTC
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
  const doc = await db("rpc/crm_cockpit", { method: "POST", body: JSON.stringify({ p_rep: rep, p_today: today }) });
  return { ...doc, own: mine, reps: active, can_pick: sess.canPick };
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
    if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Body must be a JSON object." }, 400, cors);
  } catch {
    return json({ error: "Body must be JSON." }, 400, cors);
  }
  try {
    return json(await handle(body), 200, cors);
  } catch (err) {
    const status = err instanceof HttpErr ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected error.";
    if (status >= 500) console.error("crm-cockpit failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
