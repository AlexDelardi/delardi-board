// Delardi home page — hub-api: the single sign-in.
//
// One passcode, entered once on the home page, gives one session that every tool accepts.
//
//   1. Unlock takes any active login. The session it issues is marked shared and carries every tool's flag, so each
//      tool's API will hear it out. The flags give nothing by themselves: each API reads the person's rights in
//      board_users on every request and decides, exactly as it does for its own sessions. A right taken away, or a
//      person switched off, takes effect at once.
//   2. "me" says which tools the person may open now (hub_tools in the database, the same rule as each API's door), so
//      the home page can grey out the rest.
//   3. "open" records that a tool was opened with the shared session (hub_open): the login log's line.
//   4. "lock" ends the session everywhere.
//   5. "touch" keeps the session alive (the page sends it while the person is working).
//   6. "seen" says which announcements the person has read (news_seen).
//   7. "news" lists the person's recent announcements, seen or not (news_recent), for the "What's new" dialog.
//
// The tools come from the database's tool table (hub_registry), which the sign-in and "me" answers carry as `registry`;
// "open" accepts a tool's id or any of its old labels. The sign-in answer also carries `news`, the announcements the
// person has not seen (news_unseen).
//
// Dec 2026: the session check, the wrong-try limit and the page-origin rule now come from the database rules
// ses_check / ses_gate / ses_record (db/migrations/archive/20261209_ses_1_session_check.sql, 20261209_ses_2_tries.sql), and the
// service answers browsers only from our own pages.
//
// Dec 2026 (devices): at a first right sign-in on a browser the service hands it a random device marker (the page keeps
// it); only the marker's SHA-256 goes to the database (ses_gate(p_ip, p_device) / ses_settle, db/migrations/archive/
// 20261212_dev_1_devices.sql). "me" and the sign-in answer also carry the person's unread notices (ntc_unread).
//
// The database side is db/migrations/archive/20261125_hub_1_single_login.sql. The source lives in the repository at
// home/api/index.ts.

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

const SESSION_HOURS = 8;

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

async function sha256hex(input: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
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

const insert = (table: string, row: unknown, prefer = "return=representation") =>
  db(table, { method: "POST", body: JSON.stringify(row), headers: { Prefer: prefer } });

// The hub_* functions refuse bad requests with a plain `raise exception`
// (SQLSTATE P0001) and a sentence meant for the person reading; PostgREST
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

const MSG_NOT_VALID = "Sign in to continue.";
const MSG_EXPIRED = "Your session has expired. Sign in again.";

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


// --------------------------------------------------------------- session mgmt

const del = (path: string) => db(path, { method: "DELETE", headers: { Prefer: "return=minimal" } });

const SIGN_IN = MSG_NOT_VALID;
const OPEN_FROM_PAGE = "Open the tools from the Delardi tools page.";

// The tools, as the database's tool table gives them (hub_registry): read once and kept in memory for 60 seconds. A failed
// read is not kept. Each entry: {id, aliases, name, short, desc, art, no_right}.
interface RegistryEntry { id: string; aliases: string[] }
const REGISTRY_TTL_MS = 60_000;
let registryCache: { at: number; list: RegistryEntry[] } | null = null;
async function registryOf(): Promise<RegistryEntry[]> {
  if (registryCache && Date.now() - registryCache.at < REGISTRY_TTL_MS) return registryCache.list;
  const list = await rpc("hub_registry", {});
  if (!Array.isArray(list)) throw new HttpErr(500, "hub_registry did not answer with a list");
  registryCache = { at: Date.now(), list };
  return list;
}

interface Shared { token: string; name: string; expires_at: string }

async function requireShared(token: unknown): Promise<Shared> {
  const t = str(token, 100) ?? "";
  const s = await sessionOf(t, "home");
  return { token: t, name: s.name, expires_at: s.expires_at };
}

// Which tools the person may open now. Switched off since sign-in: the session is over.
async function toolsOf(name: string): Promise<Record<string, boolean>> {
  const t = await rpc("hub_tools", { p_name: name });
  if (!t || typeof t !== "object") throw new HttpErr(401, SIGN_IN);
  return t as Record<string, boolean>;
}

// ------------------------------------------------------------ device marker
async function markerHash(v: unknown): Promise<string | null> {
  const m = presentedMarker(v);
  return m ? await sha256hex(m) : null;
}

// A device marker is 32 random bytes as 64 lower-case hex characters. A presented one is used only when it has exactly
// that shape (upper-case hex is read as lower case); anything else is treated as "no marker", silently, so a bad value
// never causes an error and never differs in answer from a missing one. Nothing about a marker is logged.
function presentedMarker(v: unknown): string | null {
  return typeof v === "string" && /^[0-9a-fA-F]{64}$/.test(v) ? v.toLowerCase() : null;
}

function newMarker(): string {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  return [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A short description of the browser for the list of remembered devices: "<system>, <browser>", at most 60 characters.
// iPhone and iPad are tested before macOS, and Android before Linux, because their user-agents also contain the later
// names. iPadOS Safari may present itself as a Macintosh, which the user-agent alone cannot tell apart, so such an iPad
// is labelled "macOS". Edge is tested before Chrome, and Chrome before Safari, for the same reason.
function deviceLabel(ua: string | null): string {
  const u = ua ?? "";
  const system = /iPad/.test(u) ? "iPad"
    : /iPhone/.test(u) ? "iPhone"
    : /Android/.test(u) ? "Android"
    : /Windows/.test(u) ? "Windows"
    : /Macintosh|Mac OS X/.test(u) ? "macOS"
    : /Linux|X11/.test(u) ? "Linux"
    : "Unknown";
  const browser = /Edg(e|A|iOS)?\//.test(u) ? "Edge"
    : /Firefox\/|FxiOS\//.test(u) ? "Firefox"
    : /Chrome\/|CriOS\//.test(u) ? "Chrome"
    : /Safari\//.test(u) ? "Safari"
    : "Unknown";
  return `${system}, ${browser}`.slice(0, 60);
}

// The announcements the person has not seen yet, oldest first. If the database cannot answer, none: they must never stop
// a sign-in.
async function newsOf(name: string): Promise<unknown[]> {
  try {
    const n = await rpc("news_unseen", { p_name: name });
    return Array.isArray(n) ? n : [];
  } catch {
    console.error("hub-api: news_unseen failed; signing in without announcements");
    return [];
  }
}

// The person's unread notices. If the database cannot answer, 0: this count must never stop a sign-in or "me".
async function unreadOf(name: string): Promise<number> {
  try {
    const n = await rpc("ntc_unread", { p_name: name });
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch { return 0; }
}

// ------------------------------------------------------------------ actions
async function handle(req: Request, body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  if (action === "unlock") {
    // Sign-in is only for our own pages. Then the wrong-try gate is asked before the passcode is looked at; if the
    // database cannot answer, sign-in fails (the rpc error) and does not go on without the gate. The gate reserves the
    // try as a wrong one; if the lookup below fails, it stays counted as wrong.
    if (originOf(req) !== "ours") throw new HttpErr(403, OPEN_FROM_PAGE);
    const ip = clientIp(req);
    const gate = await rpc("ses_gate", { p_ip: ip, p_device: await markerHash(body.device) });
    if (gate?.allowed !== true) {
      // A paused device is told the same sentence as a paused address.
      throw new HttpErr(429, gate?.scope === "address" || gate?.scope === "device"
        ? "Too many wrong passcodes. Try again in 15 minutes."
        : "Sign-in is paused for 15 minutes. Try again later.");
    }
    const hash = await sha256hex(str(body.passcode, 200) ?? "");
    // The person is found by board_users.signin_hash, a name only this function knows.
    const matches = await select(`board_users?signin_hash=eq.${hash}&active=is.true&select=name`);
    const user = matches?.[0];
    // The person's rights are read before the try is settled: a settle may create a device and its notice, which must
    // not be left behind when the sign-in then fails. If the read fails, the try is settled as right (the passcode
    // was right) with no new marker, so it is neither left counted as wrong nor turned into a device; then the error.
    // The tool table is not needed to sign in: if its read fails the answer simply has no `registry` (the pages use
    // their built-in list), as `me` does.
    let tools: Record<string, boolean> | null = null;
    let registry: RegistryEntry[] | null = null;
    if (user) {
      try { tools = await toolsOf(user.name); } catch (e) {
        await rpc("ses_settle", { p_try: gate.try, p_ok: true, p_person: user.name, p_label: null, p_new_marker_hash: null });
        throw e;
      }
      try { registry = await registryOf(); } catch { console.error("hub-api: hub_registry failed at sign-in; answering without the tool table"); }
    }
    // A new marker is made only for a right passcode on a browser the database does not know. The settle call carries
    // the person and the browser's label only on success, and the marker's hash only when there is a new marker.
    const fresh = user && gate.device !== true ? newMarker() : null;
    const settled = await rpc("ses_settle", {
      p_try: gate.try, p_ok: !!user, p_person: user ? user.name : null,
      p_label: user ? deviceLabel(req.headers.get("user-agent")) : null,
      p_new_marker_hash: fresh ? await sha256hex(fresh) : null,
    });
    if (!user || !tools) throw new HttpErr(401, "That passcode is not right.");
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const token = [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
    const expires = new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString();
    // Every tool's flag, so every tool's API hears the session out; each then reads the person's rights and decides.
    await insert("editor_sessions", {
      token, display_name: user.name, expires_at: expires, shared: true, ip, last_tool: "home", last_seen_at: new Date().toISOString(),
      can_use_sales: true, can_use_stock: true, can_use_perf: true, can_use_tasks: true, can_use_access: true,
      can_view_crm: true, can_edit_crm: true, can_view_catalogue: true,
    }, "return=minimal");
    const answer: Record<string, unknown> = { token, name: user.name, expires_at: expires, tools, news: await newsOf(user.name), notices_unread: await unreadOf(user.name) };
    if (registry) answer.registry = registry;
    // The marker goes to the page only when the database accepted it (a race may have refused it).
    if (fresh && settled?.new_device === true) answer.device = fresh;
    return answer;
  }

  // End the session everywhere. Only a home-page session can be ended here, and only by the one who holds it.
  if (action === "lock") {
    const t = str(body.token, 100);
    if (t && t.length >= 20) await del(`editor_sessions?token=eq.${encodeURIComponent(t)}&shared=is.true`);
    return { ok: true };
  }

  const s = await requireShared(body.token);

  // The page sends this while the person works; the session check above is what counts as the touch.
  if (action === "touch") return { ok: true };

  // Who I am and what I may open, as it stands now.
  // The tool table is left out of the answer if it cannot be read; "me" must not fail for that.
  if (action === "me") {
    const answer: Record<string, unknown> = { name: s.name, expires_at: s.expires_at, tools: await toolsOf(s.name), notices_unread: await unreadOf(s.name) };
    try { answer.registry = await registryOf(); } catch { console.error("hub-api: hub_registry failed; answering without the tool table"); }
    return answer;
  }

  // A tool was opened with this session: the login log's line. → whether the person may open it.
  if (action === "open") {
    const tool = str(body.tool, 20) ?? "";
    // If the tool table cannot be read the label check is skipped: hub_open checks the label itself.
    let known = true;
    try {
      known = (await registryOf()).some((t) => !!t && typeof t === "object" && (t.id === tool || (Array.isArray(t.aliases) && t.aliases.includes(tool))));
    } catch { console.error("hub-api: hub_registry failed; leaving the label check to hub_open"); }
    if (!known) throw new HttpErr(400, "That is not a tool.");
    let allowed: unknown;
    try { allowed = await rpc("hub_open", { p_name: s.name, p_tool: tool, p_ip: clientIp(req) }); } catch (e) {
      if (e instanceof HttpErr && e.status === 409 && e.message === "That is not a tool.") throw new HttpErr(400, e.message);
      throw e;
    }
    return { ok: true, allowed: allowed === true };
  }

  // The person has read these announcements: at most 20 ids, each a positive whole number.
  if (action === "seen") {
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length > 20 || !ids.every((n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0)) {
      throw new HttpErr(400, "ids must be a list of at most 20 positive whole numbers.");
    }
    if (ids.length) await rpc("news_seen", { p_name: s.name, p_ids: ids });
    return { ok: true };
  }

  // The recent announcements, newest first, each marked seen or not. If the database cannot answer, none.
  if (action === "news") {
    try {
      const n = await rpc("news_recent", { p_name: s.name });
      return { news: Array.isArray(n) ? n : [] };
    } catch {
      console.error("hub-api: news_recent failed; answering without announcements");
      return { news: [] };
    }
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
    return json(await handle(req, body), 200, cors);
  } catch (err) {
    const status = err instanceof HttpErr ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected error.";
    if (status >= 500) console.error("hub-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
