// Delardi Access tool — access-api
//
// The only route between the Access page and the data: the page holds no database key, and every action but health
// needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone.
//   2. The session gives a name, and nothing more is trusted from it: every acc_* database function re-reads that
//      person's rights as they stand at that moment and decides.
//   3. The rules live in the database (db/migrations/archive/20261125_acc_1_access.sql). Their refusals (raise exception,
//      SQLSTATE P0001) come back as 409 with the sentence verbatim.
//   4. Dec 2026: the service answers browsers only from our own pages (see the shared block).
//
// Passcodes. Sign-in (the home service only; the tools check the session it gives) checks a SHA-256 of the passcode
// (board_users.signin_hash). When this function issues a passcode it also stores a copy encrypted with AES-256-GCM (board_users.passcode_enc), so the access
// manager can look it up later. The key is derived from the secret ACCESS_PASSCODE_KEY, which lives with the function
// and never in the database: a copy of the database alone does not give the passcodes. Passcodes are generated here,
// never chosen by the page, and are returned only to the access manager who asked. Another administrator's passcode is
// never shown, only replaced (Dec 2026); the database refuses it and leaves a notice of every look.
//
// The source lives in the repository at access/src/api/index.ts.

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

// The acc_* functions refuse bad requests with a plain `raise exception`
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

// A whole number above zero that fits in the database's bigint without losing digits.
function posInt(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) throw new HttpErr(400, `That is not a valid ${what} number.`);
  return v;
}

function obj(v: unknown, field: string): Record<string, unknown> {
  if (v === null || v === undefined) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpErr(400, `${field} must be an object.`);
  return v as Record<string, unknown>;
}

// --------------------------------------------------------------- session mgmt
const NO_ACCESS = "This account does not have access to the Access tool.";

async function requireAccess(token: unknown): Promise<string> {
  const s = await sessionOf(token, "access");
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

// ------------------------------------------------------------------ passcodes
const KEY_SECRET = Deno.env.get("ACCESS_PASSCODE_KEY") ?? "";
const KEY_READY = KEY_SECRET.length >= 32;
const NO_KEY = "Passcodes cannot be issued or shown yet: the passcode key is not set up.";

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(): Promise<CryptoKey> {
  if (!KEY_READY) throw new HttpErr(409, NO_KEY);
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(KEY_SECRET));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
// "v1.<iv>.<ciphertext>", both base64. A fresh 12-byte iv for every passcode.
async function encrypt(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(), new TextEncoder().encode(plain));
  return `v1.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
async function decrypt(stored: string): Promise<string> {
  const [v, iv, ct] = String(stored).split(".");
  if (v !== "v1" || !iv || !ct) throw new HttpErr(500, "stored passcode copy is not readable");
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(), unb64(ct));
    return new TextDecoder().decode(pt);
  } catch (e) {
    if (e instanceof HttpErr) throw e;
    // the key was changed since this copy was made
    throw new HttpErr(409, "This passcode can no longer be shown. Issue a new one.");
  }
}

// A word and four digits: easy to say over the phone, nothing of the person or the company in it.
const WORDS = ["amber", "topaz", "opal", "pearl", "coral", "jade", "onyx", "ruby", "garnet", "quartz", "agate", "ivory", "cedar", "maple", "willow", "birch",
  "lotus", "tulip", "orchid", "violet", "indigo", "silver", "copper", "bronze", "marble", "granite", "harbor", "meadow", "canyon", "summit", "river", "island",
  "comet", "orbit", "aurora", "breeze", "ember", "frost", "dune", "lagoon"];
function pick(n: number): number {
  // unbiased: reject the tail of the 32-bit range that does not divide evenly
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % n;
}
function newPasscode(): string {
  return WORDS[pick(WORDS.length)] + String(pick(10000)).padStart(4, "0");
}
const IN_USE = "That passcode is already in use. Generate another.";

// Generate, store through `save`, and try again if someone already has that passcode. → what save returned, and the passcode.
async function issue(save: (hash: string, enc: string) => Promise<unknown>): Promise<{ person: unknown; passcode: string }> {
  await aesKey();                                  // refuse before generating anything if the key is missing
  for (let i = 0; i < 6; i++) {
    const passcode = newPasscode();
    try {
      return { person: await save(await sha256hex(passcode), await encrypt(passcode)), passcode };
    } catch (e) {
      if (e instanceof HttpErr && e.status === 409 && e.message === IN_USE) continue;
      throw e;
    }
  }
  throw new HttpErr(500, "could not find a free passcode");
}

// What the form had seen when it was opened: role, rep and sells, as far as it names them. The database refuses the save when
// somebody else changed one of them meanwhile. Another shape is refused here: passed over, the save would go unprotected.
function wasIn(v: unknown): Record<string, unknown> {
  const bad = new HttpErr(400, "was must hold the role, sales rep name and Sells as the form had seen them.");
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw bad;
  const o = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, max] of [["role", 120], ["rep", 80]] as const) {
    if (!(k in o)) continue;
    if (o[k] !== null && typeof o[k] !== "string") throw bad;
    out[k] = o[k] === null ? null : (o[k] as string).replace(NUL_RE, "").slice(0, max);
  }
  if ("sells" in o) {
    if (typeof o.sells !== "boolean") throw bad;
    out.sells = o.sells;
  }
  return out;
}

// Only the keys the page may set, each checked for shape. What they may be set to is the database's call.
function personIn(v: unknown): Record<string, unknown> {
  const o = obj(v, "person");
  const out: Record<string, unknown> = {};
  if (o.person_id !== undefined && o.person_id !== null && o.person_id !== "") out.person_id = uuid(o.person_id, "person");
  for (const [k, max] of [["name", 100], ["role", 120], ["rep", 80]] as const) {
    if (k in o) out[k] = o[k] === null ? "" : String(o[k]).replace(NUL_RE, "").slice(0, max);
  }
  // Switched on here; off only by switch_off, which hands the person's open tasks over and keeps the browsers others use.
  if ("active" in o) {
    if (o.active !== true) throw new HttpErr(409, "Use Switch off.");
    out.active = true;
  }
  // "Sells" (wave 5 slice 5.3b): only a real true sells; the database checks the seller's name
  if ("sells" in o) out.sells = o.sells === true;
  if ("was" in o) out.was = wasIn(o.was);
  // The owner, 25 Dec 2026: rights are not copied from one person to another. The database says the same.
  if (o.copy_from !== undefined && o.copy_from !== null && o.copy_from !== "") throw new HttpErr(409, "Rights are given one by one. Add the person without them.");
  return out;
}

// Who takes a person's open tasks: a person reference, or nothing (absent, null, empty) for "leave unassigned".
function takeIn(v: unknown): string | null {
  return v === undefined || v === null || v === "" ? null : uuid(v, "person");
}

// The number of the last line already shown, or nothing (absent, null) for "from the newest".
function beforeIn(v: unknown, what: string): number | null {
  return v === undefined || v === null ? null : posInt(v, what);
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    return { ok: true, passcode_key: KEY_READY, key: KEY_KIND };
  }

  const name = await requireAccess(body.token);

  // Who I am, the rights the tool manages, every person with their rights, the latest changes.
  if (action === "snapshot") return { ...(await call("acc_snapshot", { p_actor: name })), passcode_key: KEY_READY };

  // Switch one right of one person on or off. → the person.
  if (action === "set_right") {
    return await call("acc_set_right", { p_actor: name, p_person: uuid(body.person_id, "person"), p_right: str(body.right, 60) ?? "", p_on: body.on === true });
  }

  // The history of changes, 100 lines, newest first: everybody's or one person's (person_id), and older than a line (before,
  // its log_id). → { total, rows }.
  if (action === "history") {
    return await call("acc_history", {
      p_actor: name,
      p_person: body.person_id === undefined || body.person_id === null || body.person_id === "" ? null : uuid(body.person_id, "person"),
      p_before: beforeIn(body.before, "history"),
    });
  }

  // Add a person (no person_id: a passcode is generated and returned once here) or change one. → { person, passcode? }.
  if (action === "save_person") {
    const p = personIn(body.person);
    if (p.person_id) return { person: await call("acc_save_person", { p_actor: name, p_person: p }) };
    return await issue((hash, enc) => call("acc_save_person", { p_actor: name, p_person: p, p_hash: hash, p_enc: enc }));
  }

  // The open tasks (not done, not archived) in a person's name: { owns, helps }; with take_id also cannot_see, the ones
  // that person owns and the taker could not see (a hand-over leaves those unassigned). And the remembered browsers this
  // person was the first to use: devices_kept (others use them too, they stay) and devices_gone.
  if (action === "tasks_of") {
    return await call("acc_tasks_of", { p_actor: name, p_person: uuid(body.person_id, "person"), p_take: takeIn(body.take_id) });
  }

  // Switch a person off and hand their open tasks to take_id (none: they are left unassigned). For a person who is
  // already off it only hands over what is still in their name.
  // → { person, moved, unassigned, helper_cleared, devices_kept, devices_gone }.
  if (action === "switch_off") {
    return await call("acc_switch_off", { p_actor: name, p_person: uuid(body.person_id, "person"), p_take: takeIn(body.take_id) });
  }

  // A new passcode for a person: the old one stops working and their sessions end. → { person, passcode }.
  if (action === "new_passcode") {
    const id = uuid(body.person_id, "person");
    return await issue((hash, enc) => call("acc_set_passcode", { p_actor: name, p_person: id, p_hash: hash, p_enc: enc }));
  }

  // Look a passcode up. The database logs the look, and leaves a notice of it, before the copy leaves it.
  if (action === "show_passcode") {
    await aesKey();
    const enc = await call("acc_passcode", { p_actor: name, p_person: uuid(body.person_id, "person") });
    return { passcode: await decrypt(String(enc)) };
  }

  // Who signed in to what (its own right).
  if (action === "logins") {
    const days = typeof body.days === "number" && Number.isInteger(body.days) ? body.days : 30;
    return await call("acc_logins", { p_actor: name, p_days: days });
  }

  // Remembered devices (dev_*) and security notices (ntc_*). Each is asked in the session's name; the database decides
  // who may and what is allowed. Here only the shape of the request is checked.
  if (action === "devices") return await call("dev_list", { p_actor: name });

  // Which of them is asking: { id }, or { id: null } when this browser is not remembered. The page sends its marker; only the
  // marker's SHA-256 goes to the database, made as the home service makes it (lower case first). The marker itself is not
  // stored, not logged and not sent back.
  if (action === "this_device") {
    const m = body.marker;
    if (typeof m !== "string" || !/^[0-9a-fA-F]{64}$/.test(m)) throw new HttpErr(400, "That is not a valid device marker.");
    return await call("dev_this", { p_actor: name, p_marker_hash: await sha256hex(m.toLowerCase()) });
  }

  // A name for a device; empty or null clears it (the page then shows the browser's label). The database trims it.
  if (action === "device_rename") {
    const id = posInt(body.id, "device");
    if (body.name !== null && body.name !== undefined && typeof body.name !== "string") throw new HttpErr(400, "A device name must be text.");
    // str() drops NUL characters and trims; one more than the limit is kept so a name that is too long is refused, not cut
    const nm = str(body.name, 201) ?? "";
    if (nm.length > 200) throw new HttpErr(400, "A device name can have at most 200 characters.");
    await call("dev_rename", { p_actor: name, p_id: id, p_name: nm });
    return { ok: true };
  }

  // The device is treated as new from its next sign-in on.
  if (action === "device_forget") {
    await call("dev_forget", { p_actor: name, p_id: posInt(body.id, "device") });
    return { ok: true };
  }

  // Notices, newest first: { unread, rows }. kind (optional) is one notice kind; limit (optional) is 1..200, else 100;
  // before (optional) is the id of the last one already shown: the older ones after it.
  if (action === "notices") {
    if (body.kind !== null && body.kind !== undefined && typeof body.kind !== "string") throw new HttpErr(400, "That is not a valid notice kind.");
    const kind = str(body.kind, 61);
    if (kind !== null && kind.length > 60) throw new HttpErr(400, "That is not a valid notice kind.");
    // 1..200 (the database's own cap); anything else, or nothing, is the default 100
    const lim = typeof body.limit === "number" && Number.isFinite(body.limit) ? Math.trunc(body.limit) : 100;
    const limit = lim >= 1 && lim <= 200 ? lim : 100;
    const before = beforeIn(body.before, "notice");
    // named only when it is asked for, so that this service also reads a database from before it
    return await call("ntc_list", { p_actor: name, p_kind: kind, p_limit: limit, ...(before === null ? {} : { p_before: before }) });
  }

  // Mark notices read: the ids given, or every unread one when no ids are sent. → { changed }.
  if (action === "notices_read") {
    let ids: number[] | null = null;
    if (body.ids !== null && body.ids !== undefined) {
      if (!Array.isArray(body.ids) || body.ids.length > 500) throw new HttpErr(400, "ids must be a short list of notice numbers.");
      ids = body.ids.map((x) => posInt(x, "notice"));
    }
    return { changed: await call("ntc_read", { p_actor: name, p_ids: ids }) };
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
    if (status >= 500) console.error("access-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
