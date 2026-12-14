// Delardi Performance tool — perf-api
//
// The only route between the Performance page and the data: the page holds no database key, and every
// action but health needs the session token from the single sign-in on the Delardi tools page.
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone.
//   2. The rights (board_users.can_view_performance, and can_edit_performance for save_month, save_payout and mark_ticket) are re-read
//      from board_users, in one read, on every call. Viewing alone does not let anyone change targets or mark tickets.
//      "My performance" (can_view_my_performance) is its own right and opens one action only, `my`: a person who holds
//      nothing else is refused on every other action. `ping` says which tabs the person may see.
//      The managers' scorecards (can_view_manager_kpis, which needs view) open three actions: `managers`,
//      `save_manager_card` and `delete_manager_card`. Seeing or editing Performance does not open them; the database
//      checks the same right again (perf_managers and the two saves).
//   3. Everything is computed by the perf_* database functions (db/migrations/20261120_perf_1_performance.sql,
//      20261221_perf_w4_1a_target_split.sql, 20261221_perf_w4_1b_rights_my.sql and 20261221_perf_w4_1c_managers.sql).
//      Their refusals (raise exception, SQLSTATE P0001) come back as 409 with the sentence verbatim, except the edit-right
//      refusal, which the database makes too (dev_2) and which comes back as 403, like this service's own check.
//   4. Dec 2026: the service answers browsers only from our own pages (see the shared block).
//
// No cost or margin leaves through this function: the perf_* functions do not read them.
//
// The source lives in the repository at performance/src/api/index.ts, the contract in performance/src/api/README.md.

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

// The perf_* functions refuse bad requests with a plain `raise exception`
// (SQLSTATE P0001) and a sentence meant for the person reading; PostgREST
// returns it as {code, message, …}, and it goes to the page as 409 with that
// message verbatim. Anything else is a fault and stays a 500. The one exception: the database's own refusals for a missing
// right (edit: perf_save_month, perf_save_payout, perf_mark_ticket; "My performance" and "View as": perf_my; the managers'
// scorecards: perf_managers, perf_save_manager_card, perf_delete_manager_card; the rules: perf_rule_add, perf_rule_remove) are the same
// sentences as this service's checks and go out the same way, as 403.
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
    if (err.code === "P0001" && err.message) throw new HttpErr(RIGHT_REFUSALS.includes(err.message) ? 403 : 409, err.message);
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
const NO_ACCESS = "This account does not have access to Performance.";

const NO_EDIT = "This account cannot edit Performance.";

const NO_MY = "This account does not have access to My performance.";
const NO_VIEW_AS = "This account cannot look at another person's figures.";
// The database's own refusals for a missing right: the same sentences as this service's checks, answered the same way (403).
const NO_MANAGERS = "This account does not have access to the managers' KPIs.";
const RIGHT_REFUSALS = [NO_EDIT, NO_MY, NO_VIEW_AS, NO_MANAGERS];

// One read of the person's Performance rights, as they stand now. Edit and the managers' right count only with view (the
// table checks say the same); "My performance" stands alone.
type Rights = { name: string; view: boolean; edit: boolean; my: boolean; managers: boolean };
async function rightsOf(token: unknown): Promise<Rights> {
  const s = await sessionOf(token, "performance");
  const name = s.name;
  const users = await select(`board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=can_view_performance,can_edit_performance,can_view_my_performance,can_view_manager_kpis`);
  const u = users?.[0] ?? {};
  const view = u.can_view_performance === true;
  return { name, view, edit: view && u.can_edit_performance === true, my: u.can_view_my_performance === true, managers: view && u.can_view_manager_kpis === true };
}

// Every action but ping and my. Without the view right: the no-access sentence, whatever else the person holds. With need
// "edit", a person who can only view is refused too; the action calls this first, so nothing is read or written for them.
async function requirePerf(token: unknown, need?: "edit"): Promise<{ name: string; canEdit: boolean }> {
  const r = await rightsOf(token);
  if (!r.view) throw new HttpErr(403, NO_ACCESS);
  if (need === "edit" && !r.edit) throw new HttpErr(403, NO_EDIT);
  return { name: r.name, canEdit: r.edit };
}

// The managers' scorecards: the person must hold "Managers' KPIs" (which counts only with view). Called first by each of
// the three actions, so nothing is read or written for anyone else.
async function requireManagers(token: unknown): Promise<string> {
  const r = await rightsOf(token);
  if (!r.managers) throw new HttpErr(403, NO_MANAGERS);
  return r.name;
}

// "2026-10" or "2026-10-01" → the first day of that month.
function monthIn(v: unknown): string {
  const s = str(v, 10) ?? "";
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[1]) < 2000 || Number(m[1]) > 2100) throw new HttpErr(400, "month must be YYYY-MM.");
  return `${m[1]}-${m[2]}-01`;
}

function yearIn(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 2000 || v > 2100) throw new HttpErr(400, "year must be a year, as a number.");
  return v;
}

// A whole number, zero or more, or null when left empty.
function countIn(v: unknown, field: string, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max) throw new HttpErr(400, `${field} must be a whole number, zero or more.`);
  return v;
}

// A share of the store target, in %: above 0, up to 100, at most two decimals.
function shareIn(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 100 || Math.round(v * 100) / 100 !== v) {
    throw new HttpErr(400, "A share must be a number above 0 and up to 100, with at most two decimals.");
  }
  return v;
}

// A day written as 2026-11-16, or null when left empty.
function dayIn(v: unknown, field: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpErr(400, `${field} must be a date, as YYYY-MM-DD.`);
  return v;
}

// A number, zero or more, or null when left empty. The database decides how many decimals each may have.
function numIn(v: unknown, field: string, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) throw new HttpErr(400, `${field} must be a number, zero or more.`);
  return v;
}

// A card's reference: a whole number above zero.
function cardIdIn(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) throw new HttpErr(400, "That is not a valid card reference.");
  return v;
}

// One line of a manager's card: its kind, its names and only the settings that kind has. The database checks the rules
// (bands rising, dates inside the month, a KPI's name and target) and answers with a sentence.
const LINE_KINDS = ["sellout", "discount", "kpi"];
const KPI_COUNTS = ["recaptured", "new", "manual"];
function managerLineIn(x: unknown): Record<string, unknown> {
  if (x === null || typeof x !== "object" || Array.isArray(x)) throw new HttpErr(400, "A line must be an object.");
  const o = x as Record<string, unknown>;
  const kind = str(o.kind, 20) ?? "";
  if (!LINE_KINDS.includes(kind)) throw new HttpErr(400, "Choose what kind of line it is.");
  const c = obj(o.config, "config");
  let config: Record<string, unknown>;
  if (kind === "sellout") {
    if (!Array.isArray(c.bands) || c.bands.length > 6) throw new HttpErr(400, "bands must be a list of at most 6.");
    config = {
      bands: c.bands.map((b) => {
        if (b === null || typeof b !== "object" || Array.isArray(b)) throw new HttpErr(400, "A band must be an object.");
        const bo = b as Record<string, unknown>;
        return { from: numIn(bo.from, "A band's share of the target", 10), pays: countIn(bo.pays, "What a band pays", 1e12) };
      }),
    };
  } else if (kind === "discount") {
    config = { amount: countIn(c.amount, "The amount", 1e12), max_pct: numIn(c.max_pct, "The highest discount", 100) };
  } else {
    const count = str(c.count, 20) ?? "";
    if (!KPI_COUNTS.includes(count)) throw new HttpErr(400, "Choose how the KPI is counted.");
    config = {
      amount: countIn(c.amount, "The amount", 1e12), target: countIn(c.target, "The target", 1e6), count,
      from: dayIn(c.from, "The first day"), to: dayIn(c.to, "The last day"),
      actual_manual: count === "manual" ? countIn(c.actual_manual, "The count typed by hand", 1e6) : null,
    };
  }
  return { kind, label: str(o.label, 80), label_ru: str(o.label_ru, 80), config };
}

// "Whose sale it is": the kinds of rule that can be added, and the two lists a rule is removed from.
const RULE_KINDS = ["client", "note", "seller"];
const RULE_LISTS = ["basis", "seller"];

// The month document as the Month screen reads it: perf_month, plus the sellers who are no longer a person of the list
// (perf_earlier_sellers: the names on the tickets of the last 24 months), for the "Earlier sellers" group of the seller
// list in "Correct ticket". Called only after the See Performance check, like the ticket list it sits beside.
// Every answer that is the month document carries it (month, save_month, save_payout, mark_ticket).
async function monthDoc(month: string) {
  const [doc, earlier] = await Promise.all([rpc("perf_month", { p_month: month }), rpc("perf_earlier_sellers", {})]);
  return { ...(doc as Record<string, unknown>), earlier_sellers: Array.isArray(earlier) ? earlier : [] };
}
async function withEarlier(doc: unknown) {
  const earlier = await rpc("perf_earlier_sellers", {});
  return { ...(doc as Record<string, unknown>), earlier_sellers: Array.isArray(earlier) ? earlier : [] };
}

// ------------------------------------------------------------------ actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("board_users?select=name&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  // Who is signed in and which tabs they may see. Either right opens the tool: "See Performance" or "My performance".
  if (action === "ping") {
    const r = await rightsOf(body.token);
    if (!r.view && !r.my) throw new HttpErr(403, NO_ACCESS);
    return { ok: true, name: r.name, can_edit: r.edit, tabs: { view: r.view, edit: r.edit, my: r.my, managers: r.managers } };
  }

  // "My performance": the signed-in person's own month. Whose figures come back is decided here and in the database
  // (perf_my) from the session, never from a name the page sends. `as` ("View as", a person's id) is for a holder of
  // Edit Performance only; anyone else who sends it is refused, here and again in the database.
  if (action === "my") {
    const r = await rightsOf(body.token);
    if (!r.my) throw new HttpErr(403, NO_MY);
    const hasAs = body.as !== undefined && body.as !== null && body.as !== "";
    if (hasAs && !r.edit) throw new HttpErr(403, NO_VIEW_AS);
    const month = body.month === undefined || body.month === null || body.month === "" ? null : monthIn(body.month);
    return await rpc("perf_my", { p_actor: r.name, p_month: month, p_as: hasAs ? uuid(body.as, "person") : null });
  }

  // The managers' scorecards of one month (no month: the current one), computed.
  if (action === "managers") {
    const name = await requireManagers(body.token);
    const month = body.month === undefined || body.month === null || body.month === "" ? null : monthIn(body.month);
    return await rpc("perf_managers", { p_actor: name, p_month: month });
  }

  // One manager's card with its lines, created or replaced whole. card_id left out: a new card. → the month's cards.
  if (action === "save_manager_card") {
    const name = await requireManagers(body.token);
    if (body.card === null || typeof body.card !== "object" || Array.isArray(body.card)) throw new HttpErr(400, "card must be an object.");
    const c = body.card as Record<string, unknown>;
    if (!Array.isArray(c.lines) || c.lines.length > 8) throw new HttpErr(400, "A card can have at most 8 lines.");
    const hasStores = c.stores !== undefined && c.stores !== null;
    if (hasStores && (!Array.isArray(c.stores) || c.stores.length < 1 || c.stores.length > 20)) throw new HttpErr(400, "Choose at least one store.");
    const rawNote = c.note === null || c.note === undefined ? "" : String(c.note);
    if (rawNote.trim().length > 500) throw new HttpErr(400, "The note can be at most 500 characters.");
    const p: Record<string, unknown> = {
      month: monthIn(c.month), person_id: uuid(c.person_id, "person"),
      currency: str(c.currency, 8), start_date: dayIn(c.start_date, "The first day counted"), end_date: dayIn(c.end_date, "The last day counted"),
      note: str(rawNote, 500), paid: countIn(c.paid, "The paid amount", 1e12),
      lines: c.lines.map(managerLineIn),
    };
    if (c.card_id !== undefined && c.card_id !== null) p.card_id = cardIdIn(c.card_id);
    if (hasStores) p.stores = (c.stores as unknown[]).map((x) => countIn(x, "A store", 32000));
    return await rpc("perf_save_manager_card", { p, p_actor: name });
  }

  // One manager's card removed. → the month's cards.
  if (action === "delete_manager_card") {
    const name = await requireManagers(body.token);
    return await rpc("perf_delete_manager_card", { p_card: cardIdIn(body.card_id), p_actor: name });
  }

  // The months that have tickets, for the month picker.
  if (action === "span") {
    await requirePerf(body.token);
    return await rpc("perf_span", {});
  }

  // Everything the month screen shows.
  if (action === "month") {
    await requirePerf(body.token);
    return await monthDoc(monthIn(body.month));
  }

  // The year month by month, to date against last year and plan.
  if (action === "year") {
    await requirePerf(body.token);
    return await rpc("perf_year", { p_year: yearIn(body.year) });
  }

  // Sales, stock and arrivals by brand, for one month or one year.
  if (action === "brands") {
    await requirePerf(body.token);
    if (body.month !== undefined && body.month !== null) {
      const from = monthIn(body.month);
      const d = new Date(from + "T00:00:00Z");
      d.setUTCMonth(d.getUTCMonth() + 1);
      return await rpc("perf_brands", { p_from: from, p_to: d.toISOString().slice(0, 10) });
    }
    const y = yearIn(body.year);
    return await rpc("perf_brands", { p_from: `${y}-01-01`, p_to: `${y + 1}-01-01` });
  }

  // The month's inputs: what is sent replaces what was there. → the month, recomputed.
  if (action === "save_month") {
    const { name } = await requirePerf(body.token, "edit");
    const inp = obj(body.inputs, "inputs");
    const fx = inp.fx === null || inp.fx === undefined || inp.fx === "" ? null : inp.fx;
    if (fx !== null && (typeof fx !== "number" || !Number.isFinite(fx) || fx <= 0 || fx > 1_000_000)) throw new HttpErr(400, "fx must be a number above zero.");
    // The target split: one row per person with a share of the store target. Left out (or null), the split on file is not
    // touched: that is how a month saved before the split keeps its typed plans. The database checks the rules again
    // (the person is on the list, once, and the shares total exactly 100).
    const hasSplit = inp.sellers !== undefined && inp.sellers !== null;
    if (hasSplit && (!Array.isArray(inp.sellers) || inp.sellers.length > 40)) throw new HttpErr(400, "sellers must be a list.");
    const sellers = ((inp.sellers as unknown[]) ?? []).map((x) => {
      if (x === null || typeof x !== "object" || Array.isArray(x)) throw new HttpErr(400, "seller must be an object.");
      const o = x as Record<string, unknown>;
      return { person_id: uuid(o.person_id, "person"), share_pct: shareIn(o.share_pct), commission: o.commission !== false, eligible: o.eligible !== false };
    });
    const rawNote = inp.note === null || inp.note === undefined ? "" : String(inp.note);
    if (rawNote.trim().length > 500) throw new HttpErr(400, "The note can be at most 500 characters.");
    return await withEarlier(await rpc("perf_save_month", {
      p: {
        month: monthIn(body.month),
        plan_uzs: countIn(inp.plan_uzs, "plan_uzs", 1e15), plan_tickets: countIn(inp.plan_tickets, "plan_tickets", 100000),
        plan_large_tickets: countIn(inp.plan_large_tickets, "plan_large_tickets", 100000), plan_large_uzs: countIn(inp.plan_large_uzs, "plan_large_uzs", 1e15),
        visits: countIn(inp.visits, "visits", 1000000), visits_appointment: countIn(inp.visits_appointment, "visits_appointment", 1000000),
        fx, note: str(rawNote, 500), ...(hasSplit ? { sellers } : {}),
      },
      p_actor: name,
    }));
  }

  // One person's programme counts typed over the tickets, and what was paid. A count left empty goes back to the tickets.
  // The plan save does not touch these. → the month, recomputed.
  if (action === "save_payout") {
    const { name } = await requirePerf(body.token, "edit");
    const seller = str(body.seller, 80);
    if (!seller) throw new HttpErr(400, "Say whose payout it is.");
    // A key that is not sent is not passed on, so the database leaves that part as it is (only "Paid" sent: the counts stay).
    const p: Record<string, unknown> = { month: monthIn(body.month), seller };
    if (body.programme_counts !== undefined) {
      const counts = obj(body.programme_counts, "programme_counts");
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(counts)) {
        if (v === null || v === undefined || v === "") continue;
        if (k.length > 40) throw new HttpErr(400, "A programme key is too long.");
        clean[k] = countIn(v, "A programme count", 9999) as number;
      }
      p.programme_counts = clean;
    }
    if (body.paid_uzs !== undefined) p.paid_uzs = countIn(body.paid_uzs, "paid_uzs", 1e15);
    return await withEarlier(await rpc("perf_save_payout", { p, p_actor: name }));
  }

  // Correct how one ticket is counted (basis, seller, client); all empty takes the correction back. → the month, recomputed.
  if (action === "mark_ticket") {
    const { name } = await requirePerf(body.token, "edit");
    const id = uuid(body.ticket_id, "ticket");
    const m = obj(body.mark, "mark");
    const rawNote = m.note === null || m.note === undefined ? "" : String(m.note);
    if (rawNote.trim().length > 300) throw new HttpErr(400, "The note can be at most 300 characters.");
    await rpc("perf_mark_ticket", {
      p_ticket: id, p: { basis: str(m.basis, 20), seller: str(m.seller, 80), client_id: str(m.client_id, 20), note: str(rawNote, 300) }, p_actor: name,
    });
    return await monthDoc(monthIn(body.month));
  }

  // "Whose sale it is": the rules that take a sale out of the retail basis or give it to another seller, each with the
  // tickets of the last 12 months it decides, and the number of tickets corrected by hand.
  if (action === "rules") {
    const { name } = await requirePerf(body.token);
    return await rpc("perf_rules", { p_actor: name });
  }

  // One rule added. kind "client" (a client reference) or "note" (words in the note) with a basis; kind "seller" (words in
  // the note) with the person it gives the sale to. The database checks the rule itself and answers with a sentence. → the rules.
  if (action === "rule_add") {
    const { name } = await requirePerf(body.token, "edit");
    const r = obj(body.rule, "rule");
    const kind = str(r.kind, 20) ?? "";
    if (!RULE_KINDS.includes(kind)) throw new HttpErr(400, "Choose what kind of rule it is.");
    const rawPattern = r.pattern === null || r.pattern === undefined ? "" : String(r.pattern);
    if (rawPattern.trim().length > 80) throw new HttpErr(400, "The words can be at most 80 characters.");
    const p: Record<string, unknown> = { kind, pattern: str(rawPattern, 80) };
    if (kind === "seller") p.person_id = uuid(r.person_id, "person");
    else {
      const rawNote = r.note === null || r.note === undefined ? "" : String(r.note);
      if (rawNote.trim().length > 200) throw new HttpErr(400, "The reason can be at most 200 characters.");
      p.basis = str(r.basis, 20); p.note = str(rawNote, 200);
    }
    return await rpc("perf_rule_add", { p, p_actor: name });
  }

  // One rule removed. list: "basis" (a rule that leaves a sale out of retail) or "seller". → the rules.
  if (action === "rule_remove") {
    const { name } = await requirePerf(body.token, "edit");
    const list = str(body.list, 20) ?? "";
    if (!RULE_LISTS.includes(list)) throw new HttpErr(400, "Choose what kind of rule it is.");
    if (typeof body.id !== "number" || !Number.isSafeInteger(body.id) || body.id < 1) throw new HttpErr(400, "That is not a valid rule reference.");
    return await rpc("perf_rule_remove", { p_kind: list, p_id: body.id, p_actor: name });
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
    if (status >= 500) console.error("perf-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
