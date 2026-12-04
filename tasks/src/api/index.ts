// Delardi task tracker — tasks-api
//
// The only route between the tracker's page and the data: the page holds no database key, and every action but
// health needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone.
//   2. The session gives a name, and nothing more is trusted from it: every tsk_* database function re-reads that
//      person's rights (ribbons, manage, sensitive, CRM, inbox) as they stand at that moment and decides.
//   3. The rules live in the database (db/migrations/20261124_tsk_1_tasks.sql). Their refusals (raise exception,
//      SQLSTATE P0001) come back as 409 with the sentence verbatim.
//   4. Dec 2026: the service answers browsers only from our own pages (see the shared block).
//
// A client's name leaves through this function only for a login with the CRM right; the functions see to that.
//
// The source lives in the repository at tasks/src/api/index.ts.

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

// The tsk_* functions refuse bad requests with a plain `raise exception`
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

function obj(v: unknown, field: string): Record<string, unknown> {
  if (v === null || v === undefined) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `${field} must be an object.`);
  return v as Record<string, unknown>;
}

// --------------------------------------------------------------- session mgmt
const NO_ACCESS = "This account does not have access to the task tracker.";

async function requireTasks(token: unknown): Promise<string> {
  const s = await sessionOf(token, "tasks");
  return s.name;
}

// A database refusal that means "you are no longer let in" is a 403, so the page returns to the gate.
async function call(fn: string, args: Record<string, unknown>) {
  try {
    return await rpc(fn, args);
  } catch (e) {
    if (e instanceof HttpErr && e.status === 409 && e.message === NO_ACCESS) throw new HttpErr(403, NO_ACCESS);
    throw e;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Only the keys the page may set, each checked for shape. What they may be set to is the database's call.
function taskIn(v: unknown): Record<string, unknown> {
  const o = obj(v, "task");
  const out: Record<string, unknown> = {};
  if (o.task_id !== undefined && o.task_id !== null && o.task_id !== "") out.task_id = uuid(o.task_id, "task");
  for (const [k, max] of [["title", 400], ["notes", 9000], ["owner", 80], ["helper", 80], ["piece_ref", 80], ["priority", 20], ["status", 20]] as const) {
    if (k in o) out[k] = o[k] === null ? "" : String(o[k]).replace(NUL_RE, "").slice(0, max);
  }
  if ("scope_id" in o) {
    if (typeof o.scope_id !== "number" || !Number.isInteger(o.scope_id) || o.scope_id < 1 || o.scope_id > 999) throw new HttpErr(400, "Choose a scope for the task.");
    out.scope_id = o.scope_id;
  }
  if ("due_on" in o) {
    const d = o.due_on === null ? "" : String(o.due_on).trim();
    if (d !== "" && (!DATE_RE.test(d) || Number.isNaN(Date.parse(d + "T00:00:00Z")))) throw new HttpErr(400, "The due date must be a date.");
    out.due_on = d;
  }
  if ("sensitive" in o) out.sensitive = o.sensitive === true;
  if ("clients" in o) {
    if (!Array.isArray(o.clients) || o.clients.length > 30) throw new HttpErr(400, "A task takes up to 30 clients.");
    out.clients = o.clients.map((c) => str(c, 40)).filter((c) => c !== null);
  }
  if ("checklist" in o) {
    if (!Array.isArray(o.checklist) || o.checklist.length > 40) throw new HttpErr(400, "A checklist takes up to 40 steps.");
    out.checklist = o.checklist.map((x) => {
      const it = obj(x, "checklist step");
      const id = it.item_id;
      if (id !== undefined && id !== null && (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1)) throw new HttpErr(400, "That is not a valid checklist step.");
      return { item_id: id ?? null, body: str(it.body, 300) ?? "", done: it.done === true };
    });
  }
  return out;
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  const name = await requireTasks(body.token);

  // Who I am, my ribbons' scopes and people, the live tasks, how many suggestions wait.
  if (action === "snapshot") return await call("tsk_snapshot", { p_user: name });

  // One task with its comments and history.
  if (action === "task") return await call("tsk_task", { p_user: name, p_task_id: uuid(body.task_id, "task") });

  // Create (no task_id) or change a task. → the task.
  if (action === "save") return await call("tsk_save", { p_user: name, p_task: taskIn(body.task) });

  if (action === "tick") {
    if (typeof body.item_id !== "number" || !Number.isSafeInteger(body.item_id) || body.item_id < 1) throw new HttpErr(400, "That is not a valid checklist step.");
    return await call("tsk_tick", { p_user: name, p_item_id: body.item_id, p_done: body.done === true });
  }

  if (action === "comment") {
    const text = body.body === null || body.body === undefined ? "" : String(body.body).replace(NUL_RE, "");
    if (text.trim().length > 4000) throw new HttpErr(400, "A comment can be at most 4,000 characters.");
    return await call("tsk_comment", { p_user: name, p_task_id: uuid(body.task_id, "task"), p_body: text });
  }

  if (action === "archive") return await call("tsk_archive", { p_user: name, p_task_id: uuid(body.task_id, "task"), p_on: body.on !== false });

  // Find a client to tag (CRM right only).
  if (action === "client_search") return { clients: await call("tsk_client_search", { p_user: name, p_q: str(body.q, 80) ?? "" }) };

  // The suggestions inbox, and a decision on one of them.
  if (action === "inbox") return { suggestions: await call("tsk_inbox", { p_user: name }) };
  if (action === "inbox_decide") {
    const scope = body.scope_id;
    if (scope !== undefined && scope !== null && (typeof scope !== "number" || !Number.isInteger(scope) || scope < 1 || scope > 999)) throw new HttpErr(400, "Choose a backoffice scope for the task.");
    return await call("tsk_inbox_decide", { p_user: name, p_suggestion_id: uuid(body.suggestion_id, "suggestion"), p_accept: body.accept === true, p_scope_id: scope ?? null });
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
    if (status >= 500) console.error("tasks-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
