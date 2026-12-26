// Delardi CRM instrument — crm-api
//
// Same shape as the other tools' services: this function is the only route to the data, the
// page holds no database key, and every action but health needs the session
// token from the single sign-in on the Delardi tools page. Two differences worth knowing:
//
//   1. The session check is the database's (ses_check, through the shared sign-in block below). This service no longer
//      takes a passcode of its own: the old unlock action and its wrong-try bookkeeping are gone. The session proves
//      who the person is and carries no rights: every right (view, edit, import, export) is read from board_users
//      on every call, so a login without CRM access is refused here even though it holds a valid session.
//   2. Writing is a separate right (can_edit_crm). Reading the instrument and
//      changing a client record are not the same permission.
//
// v5 — read surface: the clients list, the client card, reference data and the
// dashboard figures. Writes arrived in v6 (see below).
//
// Sales people reach the page only as their label (since v16, wave 5 slice 5.3b: the sales
// rep name of the person with the Sells tick in Access, acc_sellers.label), applied on the
// way out — never as the name Colibri writes. Until 12 Oct 2026 those labels were "Sales rep
// 1…8"; they are now the team's own names (Alex's decision), so changing a label is the only
// change needed to rename someone everywhere, and the Colibri source names still never leave
// the server.
//
// The source of this function lives in the repository at crm/src/api/index.ts.
// Deploying is the only way it reaches Supabase, so the two are kept identical
// and checked by md5 after every deploy.
//
// v18 — reservations (26 Dec 2026): the client card carries `reservations`, the pieces reserved for the client now and
// before (crm_client_reservations, database step 20270122); who reserved each is shown as the page shows people.
// Deploy AFTER that database step.
//
// v17 — the people slice 5.3c: the history lines of the client card leave out the link to the
// person who did each (crm_events.actor_id), as the card leaves out the other person links.
// Deploy BEFORE the 5.3c database step: the card reads every column of a history line.
// v16 — the people slice 5.3b: owners and sellers through the person links. The owner of a
// record is crm_queue's (owner_label, owner_kind: named, store or left; historic_owner_label);
// the owner filters go by owner_id and owner_kind; the seller list (reference.sales_reps) is
// acc_sellers plus the store; names written as text (actors, a sale's advisor, a contact's
// "by") are shown through acc_seller_names; a contact made by the person signed in is stored
// under the person's name; an owner is assigned by label (the database picks the person).
// The old seller list (and its old spellings) is no longer read. owner_id and advisor_id are
// withheld too. The login's own rep (my_rep) is the person's label in acc_sellers (by person,
// while they sell and are switched on), so a seller with no sales rep name goes by their name.
// Same answer shapes.
//
// v15 — the client card leaves out the person links beside the owner names (client_owner_id,
// assigned_owner_id, added by the people slice 5.3a): nothing else changes.
//
// v14 — reads the new secret key when present, falls back to the legacy key.
//
// v13 — the filtered list as an Excel sheet. A new `export` action returns the
// whole filtered set (not a page of it) with the phone numbers and the birthday
// the list itself never carries, for a login that holds can_export_crm — a
// right of its own, separate from editing. Every export writes a line in
// crm_export_log. Birthdays now come from the best date on file rather than
// only a confirmed one, each row saying which it is, so the 80 unchecked dates
// stop being invisible (Alex's decision, 15 Oct 2026).
//
// v12 — people by name, and a client added by hand. Sales people are shown by
// their own name instead of "Sales rep N" (the label in the old seller list is the
// only thing that changed; source names are untouched). `client_add` creates a
// record from the counter: a prospect with a PRS reference, its values on the
// "entered by the team" side, refused when the number or the name is already on
// file unless the page says it is a different person. The list carries
// added_by_hand and how_met, and `added` (only / exclude) filters on them.
//
// Dec 2026: the session is checked by the database through the shared sign-in block; `unlock` and its wrong-try
// bookkeeping are removed; the service answers browsers only from our own pages (see the shared block).
//
// Dec 2026 (wave 3.4): purchase lines are read from the view crm_lines, not crm_transactions: a line matched to the
// Catalogue carries the Catalogue's brand (the stored label stays, as brand_stored), so the card's lines, its brand
// totals and the "bought brand X" filter count the brand the Catalogue gives; each line also carries ticket_id and
// ticket_no, its Cash Registry ticket, for the card's ticket button.
//
// Dec 2026 (wave 3.4, clean-up): the actions the page no longer calls are gone: reset_field, accept_single_source,
// clear_duplicate and the six refresh actions (imports, import, import_decide, import_apply, import_discard,
// import_undo), and data_health (the health page's document; the page has no health page now; crm_health() stays in
// the database). Their database functions stay until Colibri is switched off (wave 5); asked for, they are now an
// unknown action. health stays: it is every service's no-token check.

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

const PAGE_DEFAULT = 50;
const PAGE_MAX = 200;
// v13: how many records one download may hold. The whole file is ~500 records,
// so this is a guard against a filter that somehow matches everything twice
// over, not a limit anyone should meet.
const EXPORT_MAX = 5000;
// What a download's log line records about the filters in force.
const EXPORT_FILTER_KEYS = [
  "status", "statuses", "abc_class", "abc_classes", "lifecycle_status", "lifecycles", "rfm_segment", "segments",
  "client_owner", "owners", "owner_status", "record_type", "queue_class", "q", "ids", "attention", "related",
  "first_year", "occasions", "brands", "brand", "category", "birth_month", "do_not_contact", "not_contacted",
  "missed", "missed_brand", "telegram", "added", "birthday_within", "order_by", "dir", "sort", "kind",
];

const QUEUE_CLASSES = ["conflict", "gap", "clean"];
const RECORD_TYPES = ["client", "prospect"];
const RECORD_STATES = ["open", "confirmed", "parked", "merged", "to_delete", "deleted"];
const ABC_CLASSES = ["A", "B", "C"];
const OWNER_STATUSES = ["orphaned", "assignable", "unassigned"];
// Drill-down buckets the insights page links to.
const OCCASION_BUCKETS: Record<string, string[]> = {
  "1": ["purchase_occasions=eq.1"],
  "2": ["purchase_occasions=eq.2"],
  "3-4": ["purchase_occasions=gte.3", "purchase_occasions=lte.4"],
  "5+": ["purchase_occasions=gte.5"],
  "2+": ["purchase_occasions=gte.2"],
};
const BRAND_BUCKETS: Record<string, string[]> = {
  "0": ["brands_bought=eq.0"],
  "1": ["brands_bought=eq.1"],
  "2": ["brands_bought=eq.2"],
  "3+": ["brands_bought=gte.3"],
  "2+": ["brands_bought=gte.2"],
};
// review_status in crm_queue, plus two groupings the page offers.
const REVIEW_STATUSES = ["decision", "confirm", "clean", "checked", "set_aside", "deleted", "merged", "done", "active", "all", "lead"];
// Missed demand from the Telegram chats.
const MISSED_KINDS = ["not_carried", "not_in_stock", "awaiting", "order_request", "late_reply"];
const MISSED_STATUSES = ["open", "followed_up", "closed"];
const FIELDS = ["name", "gender", "dob", "phone"];
const SOURCES = ["colibri", "marketing", "value", "telegram"];
// v11: the contact log, personal data and sorting.
const CONTACT_CHANNELS = ["visit", "call", "telegram", "whatsapp", "email", "other"];
const PERSONAL_GROUPS = ["sizes", "prefs", "address", "about"];
const DATE_KINDS = ["anniversary", "partner_birthday", "child_birthday", "other"];
const ORDER_COLUMNS: Record<string, string> = {
  name: "display_name", status: "review_rank", abc: "abc_class", segment: "rfm_segment", lifecycle: "lifecycle_rank",
  owner: "owner_label", last: "last_purchase_at", spend: "lifetime_spend_uzs", contact: "last_contact_on",
  id: "client_id", touched: "updated_at",
};
// The columns a checklist filter can count, and the view column behind each.
const FACET_COLUMNS: Record<string, string> = {
  status: "review_status", abc: "abc_class", segment: "rfm_segment", lifecycle: "lifecycle_status", owner: "client_owner,owner_label",
};
const FACET_STATUSES = ["decision", "confirm", "clean", "checked", "set_aside", "lead", "deleted", "merged"];
const BASES = ["client", "delardi"];
const STATES = ["open", "confirmed", "parked", "deleted"];
// The health page's attention list; each key is a set of records in crm_attention_ids().
const ATTENTION_KEYS = [
  "duplicates", "changed_after_check", "new_from_refresh", "shared_active", "no_phone", "no_dob", "initials_only",
  "brand_unassigned", "telegram_to_confirm",
];
// Event actions that are a person working the review queue.
const REVIEW_ACTIONS = [
  "field_resolved", "field_reset", "single_source_accepted", "state_changed", "merged_from",
  "duplicate_cleared", "note", "do_not_contact_set", "contact_note_set", "referred_by_set",
  "telegram_linked", "telegram_rejected", "missed_demand_set",
];
// Columns of crm_queue the list sends; name_search stays on the server.
const LIST_COLUMNS = [
  "client_id", "record_type", "record_state", "in_colibri", "in_marketing", "abc_class", "rfm_segment",
  "lifecycle_status", "client_owner", "lifetime_spend_uzs", "last_purchase_at", "conflict_fields", "gap_fields",
  "settled_fields", "queue_class", "reviewed_by", "reviewed_at", "updated_at", "related_party", "historic_owner",
  "review_status", "display_name", "do_not_contact", "merged_into", "state_reason", "in_telegram",
  "last_contact_on", "last_contact_by", "last_contact_channel", "added_by_hand", "how_met",
  // v16: the owner as crm_queue reads it from the person link; used here, not sent (see labelOwners)
  "owner_label", "owner_kind", "historic_owner_label",
].join(",");
// Columns that exist in crm_clients but are withheld from every response.
// v11: phone numbers are served; the matching key and the Telegram ID are not.
// The person links beside the owner names (people slice 5.3a) are not served either: the card reads the names.
// v16: nor the effective owner's link (crm_queue.owner_id) or a sale's seller link (crm_sale_facts.advisor_id).
const WITHHELD = ["match_phone", "telegram_id", "client_owner_id", "assigned_owner_id", "owner_id", "advisor_id"];
const withhold = <T extends Record<string, unknown>>(row: T): T => {
  for (const k of WITHHELD) delete row[k];
  return row;
};
// Chat columns the card reads. telegram_id is read to link, then dropped
// before the response.
const CHAT_COLUMNS = [
  "id", "telegram_id", "client_id", "link_status", "match_basis", "suggested_ids", "display_name", "phone", "language",
  "segment", "dormant", "do_not_contact", "first_contact", "last_contact", "last_client_message", "messages_total",
  "messages_from_client", "messages_from_boutique", "inquiries", "replies_over_24h", "never_answered",
  "broadcasts_received", "interest_brands", "purchase_signal", "pos_revenue_uzs", "pos_items", "last_pos_purchase",
  "pos_brands", "max_discount_pct", "flags", "last_client_excerpt", "as_of", "decided_by", "decided_at",
].join(",");
const MISSED_COLUMNS = [
  "id", "telegram_id", "client_id", "asked_at", "kind", "brand", "excerpt", "late", "answered", "first_reply_minutes",
  "status", "status_by", "status_at",
].join(",");
const SORTS: Record<string, string> = {
  spend: "lifetime_spend_uzs.desc.nullslast",
  spend_asc: "lifetime_spend_uzs.asc.nullslast",
  recent: "last_purchase_at.desc.nullslast",
  oldest: "last_purchase_at.asc.nullslast",
  id: "client_id.asc",
  touched: "updated_at.desc",
};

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

// The write functions refuse bad requests with SQLSTATE P0001 and a sentence
// meant for the person at the screen; those come back as 409 with that
// sentence. Anything else is a fault and stays a 500.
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

// Counts come back in the Content-Range header rather than the body, so this
// one cannot go through db().
async function selectWithCount(path: string): Promise<{ rows: unknown[]; total: number }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      ...DB_HEADERS,
      "Content-Type": "application/json",
      Prefer: "count=exact",
    },
  });
  const text = await res.text();
  if (!res.ok) throw new HttpErr(500, `database rejected the request (${res.status}): ${text}`);
  const range = res.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]);
  return { rows: text ? JSON.parse(text) : [], total: Number.isFinite(total) ? total : 0 };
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

// Client ids are ours, not user-supplied text: DLD-0001 / PRS-001.
function clientId(v: unknown): string {
  const s = str(v, 16) ?? "";
  if (!/^(DLD|PRS)-\d{3,4}$/.test(s)) throw new HttpErr(400, "That is not a valid client reference.");
  return s;
}

function intIn(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}

// PostgREST filter values are comma/parenthesis delimited, so anything that
// reaches one is stripped of the delimiters before it is encoded.
function searchTerm(v: unknown): string | null {
  const s = str(v, 60);
  if (!s) return null;
  const clean = s.replace(/[,()*\\]/g, " ").trim();
  return clean ? clean : null;
}

// ------------------------------------------------------------- sales rep names
// Colibri holds real staff names; the instrument speaks in labels. Since v16 the sellers are
// the people with the Sells tick (acc_sellers: person, name, label, switched on or not), and
// every spelling a seller is known by (their name and label, the Colibri spellings) is in
// acc_seller_names, lower-cased and trimmed, with the person and the label. One lookup per
// request. The store as a whole has no person: it is stored as "Unassigned" and shown as
// "Shared (store)".
const STORE_LABEL = "Shared (store)";
const STORE_NAMES = new Set(["unassigned", "shared (store)"]);
const keyOf = (s: string) => s.trim().toLowerCase();
interface RepMap {
  labelOf: Map<string, string>;    // spelling → label
  personOf: Map<string, string>;   // spelling → person_id
  labelById: Map<string, string>;  // person_id → label
  current: Map<string, string>;    // person_id → name, for the switched-on sellers
}

async function repMap(): Promise<RepMap> {
  const [names, sellers] = await Promise.all([
    select("acc_seller_names?select=spelling,person_id,label"),
    select("acc_sellers?select=person_id,name,label,active"),
  ]) as [Array<{ spelling: string; person_id: string; label: string }>, Array<{ person_id: string; name: string; label: string; active: boolean }>];
  const labelOf = new Map<string, string>();
  const personOf = new Map<string, string>();
  const labelById = new Map<string, string>();
  const current = new Map<string, string>();
  for (const r of names ?? []) {
    labelOf.set(keyOf(r.spelling), r.label);
    personOf.set(keyOf(r.spelling), r.person_id);
    labelById.set(r.person_id, r.label);
  }
  for (const r of sellers ?? []) {
    labelById.set(r.person_id, r.label);
    if (r.active) current.set(r.person_id, r.name);
  }
  return { labelOf, personOf, labelById, current };
}

// A seller's name stored as text going out (a sale's advisor): the seller's label, the
// store's label for the store, "Unassigned" for a name that is no seller (as before v16).
const asLabel = (m: RepMap, name: unknown): string | null => {
  const s = str(name, 80);
  if (s === null) return null;
  const k = keyOf(s);
  return m.labelOf.get(k) ?? (STORE_NAMES.has(k) ? STORE_LABEL : "Unassigned");
};

// Who made a change. The team signs in under their own names; where that name
// is also a seller's spelling, it goes out as the seller's label.
const actorLabel = (m: RepMap, name: unknown): string | null => {
  const s = str(name, 80);
  return s === null ? null : (m.labelOf.get(keyOf(s)) ?? s);
};
const ACTOR_FIELDS = ["reviewed_by", "assigned_by", "state_by", "last_contact_by"];

// An owner going out: the label crm_queue read from the person (owner_label,
// historic_owner_label), "Unassigned" for a name with no label, none for no name.
const ownerOut = (label: unknown, name: unknown): string | null =>
  str(name, 80) === null ? null : (str(label, 80) ?? "Unassigned");
// The owner can be given clients: a switched-on seller, or the store (as before v16, a
// record with no owner at all is not).
const ownerActive = (kind: unknown, name: unknown): boolean =>
  kind === "named" || (kind === "store" && str(name, 80) !== null);

// A crm_queue row (or one shaped like it) going out: the owners by label, the actors by
// label, owner_active; the helper columns and the links stay here.
function labelOwners(m: RepMap, row: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...row };
  if ("client_owner" in out) out.client_owner = ownerOut(row.owner_label, row.client_owner);
  if ("historic_owner" in out) out.historic_owner = ownerOut(row.historic_owner_label, row.historic_owner);
  for (const k of ACTOR_FIELDS) if (k in out) out[k] = actorLabel(m, out[k]);
  out.owner_active = ownerActive(row.owner_kind, row.client_owner);
  delete out.owner_label;
  delete out.owner_kind;
  delete out.historic_owner_label;
  return withhold(out);
}

// The owner filters: labels (or any spelling of a seller, so that a link or a saved view
// built from a source name still resolves) → the people, and the store's names → the store.
function ownerFilter(m: RepMap, names: string[], fallback: string | null): string {
  const ids = new Set<string>();
  let store = false;
  for (const n of names) {
    const k = keyOf(n);
    if (STORE_NAMES.has(k)) store = true;
    else if (m.personOf.has(k)) ids.add(m.personOf.get(k)!);
  }
  const list = [...ids].join(",");
  if (store && list) return `or=${encodeURIComponent(`(owner_kind.eq.store,owner_id.in.(${list}))`)}`;
  if (store) return "owner_kind=eq.store";
  if (list) return `owner_id=in.(${list})`;
  return fallback === null ? "client_id=eq.__none__" : `client_owner=eq.${encodeURIComponent(fallback)}`;
}

// --------------------------------------------------------------- session mgmt
interface Session {
  name: string;
  canView: boolean;
  canEdit: boolean;
  canImport: boolean;
  canExport: boolean;
  personId: string;          // the person (board_users.id)
}

// The sales rep this login is, if any ("My clients"): the person's own label in acc_sellers (the sales rep name, else
// the name), only while the person sells and is switched on. Not board_users.crm_rep_label alone: a seller with no
// sales rep name goes by their name.
async function ownLabel(sess: Session): Promise<string | null> {
  const rows = await select(`acc_sellers?person_id=eq.${encodeURIComponent(sess.personId)}&active=is.true&select=label`);
  return str(rows?.[0]?.label, 40);
}

async function requireSession(token: unknown): Promise<Session> {
  const s = await sessionOf(token, "crm");
  // Rights as they stand now, not as they stood at sign-in. The session carries no rights.
  const name = s.name;
  const users = await select(
    `board_users?name=eq.${encodeURIComponent(name)}&active=is.true&select=id,can_view_crm,can_edit_crm,can_import_crm,can_export_crm`,
  );
  const user = users?.[0];
  if (!user || !user.can_view_crm) throw new HttpErr(403, "This account does not have access to the CRM.");
  // The edit right comes from the person's board_users row only (the session no longer carries one).
  const canEdit = !!user.can_edit_crm;
  return {
    name,
    canView: true,
    canEdit,
    // Applying a refresh changes records, so it needs the edit right as well.
    canImport: canEdit && !!user.can_import_crm,
    // Taking data out is its own right. It does not follow from editing, and
    // a viewer does not get it by being able to read the same rows on screen.
    canExport: !!user.can_export_crm,
    personId: String(user.id),
  };
}

async function requireExporter(token: unknown): Promise<Session> {
  const sess = await requireSession(token);
  if (!sess.canExport) throw new HttpErr(403, "Your account cannot download client lists.");
  return sess;
}

async function requireEditor(token: unknown): Promise<Session> {
  const sess = await requireSession(token);
  if (!sess.canEdit) throw new HttpErr(403, "Your account can view client records but not change them.");
  return sess;
}

// ------------------------------------------------------------------ the card
const DUP_RE = /\b(?:DLD|PRS)-\d{3,4}\b/g;

async function cardFor(id: string, sess?: Session) {
  const [reps, clients, queue, tx, events, chats, missed, contacts, personal, dates, reserved] = await Promise.all([
    repMap(),
    select(`crm_clients?client_id=eq.${id}&select=*`),
    select(`crm_queue?client_id=eq.${id}&select=${LIST_COLUMNS}`),
    select(`crm_lines?client_id=eq.${id}&select=*&order=sold_at.desc,id.desc`),   // the Catalogue's brand, the ticket
    select(`crm_events?client_id=eq.${id}&select=*&order=at.desc,id.desc&limit=300`),
    select(`crm_telegram_chats?or=(client_id.eq.${id},suggested_ids.cs.%7B${id}%7D)&select=${CHAT_COLUMNS}&order=last_client_message.desc.nullslast,id`),
    select(`crm_missed_demand?client_id=eq.${id}&select=${MISSED_COLUMNS}&order=asked_at.desc,id.desc`),
    select(`crm_contacts?client_id=eq.${id}&select=*&order=contacted_on.desc,id.desc&limit=200`),
    select(`crm_personal?client_id=eq.${id}&select=*`),
    select(`crm_important_dates?client_id=eq.${id}&select=*&order=month,day,id`),
    rpc("crm_client_reservations", { p_id: id }) as Promise<{ now?: Array<Record<string, unknown>>; before?: Array<Record<string, unknown>> } | null>,
  ]);
  if (!clients?.length) throw new HttpErr(404, "No record with that reference.");

  const lines = ((tx ?? []) as Array<Record<string, unknown>>).map((l) => withhold({
    ...l,
    advisor: asLabel(reps, l.advisor),
  }));
  const byBrand: Record<string, { lines: number; net: number }> = {};
  const byCategory: Record<string, { lines: number; net: number }> = {};
  for (const l of lines) {
    const b = String(l.brand ?? "Unassigned");
    const c = String(l.category ?? "Unassigned");
    (byBrand[b] ??= { lines: 0, net: 0 });
    (byCategory[c] ??= { lines: 0, net: 0 });
    byBrand[b].lines += 1;
    byBrand[b].net += Number(l.net_uzs ?? 0);
    byCategory[c].lines += 1;
    byCategory[c].net += Number(l.net_uzs ?? 0);
  }

  const raw = clients[0] as Record<string, unknown>;
  const effective = raw.assigned_owner ?? raw.client_owner;
  // The owners as crm_queue reads them from the person links; the store's decision, if any, by its link too.
  const q0: Record<string, unknown> = ((queue ?? []) as Array<Record<string, unknown>>)[0] ?? {};
  const assignedId = str(raw.assigned_owner_id, 40);
  const record = labelOwners(reps, {
    ...raw, historic_owner: raw.client_owner, client_owner: effective,
    owner_label: q0.owner_label, owner_kind: q0.owner_kind, historic_owner_label: q0.historic_owner_label,
  });
  record.assigned_owner = str(raw.assigned_owner, 80) === null ? null
    : ((assignedId && reps.labelById.get(assignedId)) || asLabel(reps, raw.assigned_owner));
  // Which sources hold a number. Since v11 the numbers come with the record too.
  record.phone_in_colibri = !!str(raw.phone_colibri, 40);
  record.phone_in_marketing = !!str(raw.phone_marketing, 40);
  record.phone_in_telegram = !!str(raw.phone_telegram, 40);
  for (const k of WITHHELD) delete record[k];

  // v17: the link to the person who did it (crm_events.actor_id, wave 5 slice 5.3c) is not sent
  const evs = ((events ?? []) as Array<Record<string, unknown>>).map((e) => {
    const { actor_id: _link, ...rest } = e;
    return { ...rest, actor: actorLabel(reps, e.actor) };
  });

  // Who settled each identity field, and how: the latest decision per field.
  const fieldMeta: Record<string, unknown> = {};
  for (const e of evs) {
    if (e.action === "field_resolved" && typeof e.field === "string" && !(e.field in fieldMeta)) {
      const [basis, source] = String(e.note ?? "").split(":");
      fieldMeta[e.field] = { by: e.actor, at: e.at, basis, source };
    }
    if (e.action === "single_source_accepted") {
      for (const f of String(e.new_value ?? "").split(",")) {
        if (f && !(f in fieldMeta)) fieldMeta[f] = { by: e.actor, at: e.at, basis: "rule", source: null };
      }
    }
  }

  // Suspected duplicates still to be looked at: named in a load-time note, not
  // cleared as different people, and not already merged away.
  const cleared = new Set(evs.filter((e) => e.action === "duplicate_cleared").map((e) => String(e.new_value)));
  const suspects = new Set<string>();
  for (const e of evs) {
    if (e.action !== "duplicate_suspect") continue;
    for (const m of String(e.note ?? "").match(DUP_RE) ?? []) if (m !== id && !cleared.has(m)) suspects.add(m);
  }
  let duplicates: unknown[] = [];
  if (suspects.size) {
    const list = [...suspects].map((x) => `"${x}"`).join(",");
    const rows = await select(`crm_queue?client_id=in.(${encodeURIComponent(list)})&select=${LIST_COLUMNS}`);
    duplicates = ((rows ?? []) as Array<Record<string, unknown>>)
      .filter((r) => r.review_status !== "merged" && r.review_status !== "deleted")
      .map((r) => labelOwners(reps, r));
  }

  const telegram = await telegramFor(id, reps, (chats ?? []) as Array<Record<string, unknown>>,
    (missed ?? []) as Array<Record<string, unknown>>);

  // v11: every contact, newest first; who made it and who logged it as the
  // page shows people. The one who logged it can take it back for 15 minutes.
  const now = Date.now();
  const contactRows = ((contacts ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: c.id, contacted_on: c.contacted_on, channel: c.channel, note: c.note,
    by: actorLabel(reps, c.by_name), logged_by: actorLabel(reps, c.created_by), logged_at: c.created_at,
    can_remove: !!sess && c.created_by === sess.name && now - new Date(String(c.created_at)).getTime() < 15 * 60_000,
  }));
  const p0 = ((personal ?? []) as Array<Record<string, unknown>>)[0] ?? null;
  const personalOut = p0 ? { ...p0 } : null;
  if (personalOut) for (const k of ["sizes_by", "prefs_by", "address_by", "about_by"]) personalOut[k] = actorLabel(reps, personalOut[k]);
  if (personalOut) delete personalOut.client_id;
  const dateRows = ((dates ?? []) as Array<Record<string, unknown>>).map((d) => ({
    id: d.id, kind: d.kind, label: d.label, month: d.month, day: d.day, year: d.year, added_by: actorLabel(reps, d.created_by),
  }));

  const holds = (rows?: Array<Record<string, unknown>>) => (rows ?? []).map((r) => ({ ...r, by: actorLabel(reps, r.by) }));

  return {
    client: record,
    telegram,
    contacts: contactRows,
    personal: personalOut,
    important_dates: dateRows,
    queue: queue?.[0] ? labelOwners(reps, queue[0]) : null,
    transactions: lines,
    reservations: { now: holds(reserved?.now), before: holds(reserved?.before) },
    events: evs,
    field_meta: fieldMeta,
    duplicates,
    rollup: {
      lines: lines.length,
      net: lines.reduce((a, l) => a + Number(l.net_uzs ?? 0), 0),
      by_brand: byBrand,
      by_category: byCategory,
    },
  };
}

// The Telegram block of a card: the linked chat, chats suggested for this
// record, and its missed requests. No Telegram ID leaves; since v11 the chat's
// phone number does.
async function telegramFor(
  id: string, reps: RepMap, chats: Array<Record<string, unknown>>, missed: Array<Record<string, unknown>>,
) {
  const linked = chats.filter((c) => c.client_id === id);
  const suggested = chats.filter((c) =>
    c.client_id == null && c.link_status === "suggested" && Array.isArray(c.suggested_ids) &&
    (c.suggested_ids as string[]).includes(id)
  );
  // How many requests would move to this record if a suggestion is confirmed.
  const waiting: Record<string, number> = {};
  if (suggested.length) {
    const tids = suggested.map((c) => `"${String(c.telegram_id).replace(/[^0-9]/g, "")}"`).join(",");
    const rows = (await select(
      `crm_missed_demand?client_id=is.null&telegram_id=in.(${encodeURIComponent(tids)})&select=telegram_id`,
    )) as Array<{ telegram_id: string }>;
    for (const r of rows ?? []) waiting[r.telegram_id] = (waiting[r.telegram_id] ?? 0) + 1;
  }
  const clean = (c: Record<string, unknown>, withPos: boolean) => {
    const out: Record<string, unknown> = { ...c, ref: c.id, has_phone: !!str(c.phone, 40) };
    out.decided_by = actorLabel(reps, c.decided_by);
    delete out.id;
    delete out.telegram_id;
    delete out.client_id;
    delete out.suggested_ids;
    if (!withPos) for (const k of ["pos_revenue_uzs", "pos_items", "last_pos_purchase", "pos_brands"]) delete out[k];
    return out;
  };
  return {
    chats: linked.map((c) => clean(c, false)),
    suggested: suggested.map((c) => ({
      ...clean(c, true),
      also_suggested_for: (c.suggested_ids as string[]).filter((x) => x !== id),
      missed_requests: waiting[String(c.telegram_id)] ?? 0,
    })),
    missed: missed.map((m) => {
      const out: Record<string, unknown> = { ...m, status_by: actorLabel(reps, m.status_by) };
      delete out.telegram_id;
      delete out.client_id;
      return out;
    }),
  };
}

// ---------------------------------------------------------------- the list
// Values arriving as a list: known ones only.
function listOf(v: unknown, allowed: string[], field: string): string[] {
  if (v === undefined || v === null || v === "") return [];
  if (!Array.isArray(v)) throw new HttpErr(400, `${field} must be a list`);
  const out = (v as unknown[]).map((x) => str(x, 40)).filter((x): x is string => !!x);
  for (const x of out) if (!allowed.includes(x)) throw new HttpErr(400, `${field} must be taken from ${allowed.join(", ")}`);
  return [...new Set(out)];
}
// Free values (segments, lifecycles): letters, spaces and dashes only.
function words(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set((v as unknown[]).map((x) => str(x, 40))
    .filter((x): x is string => !!x && /^[A-Za-z][A-Za-z \-]*$/.test(x)))].slice(0, 12);
}
const inList = (col: string, vals: string[]) =>
  `${col}=in.(${encodeURIComponent(vals.map((x) => `"${x.replace(/"/g, "")}"`).join(","))})`;

// Every list filter, as PostgREST conditions. `except` leaves one column's own
// filter out, so its checklist can count every value under the others.
async function listFilters(body: Record<string, unknown>, reps: RepMap, except?: string): Promise<string[]> {
    const filters: string[] = [];
    const qClass = enumOrNull(body.queue_class, QUEUE_CLASSES, "queue_class");
    if (qClass) filters.push(`queue_class=eq.${qClass}`);
    // Review status. Merged and deleted records stay out of every view unless
    // asked for by name, so the list is the working set by default.
    const statuses = listOf(body.statuses, FACET_STATUSES, "statuses");
    if (except !== "status") {
      if (statuses.length) filters.push(`review_status=in.(${statuses.join(",")})`);
      else {
        const status = enumOrNull(body.status, REVIEW_STATUSES, "status") ?? "active";
        if (status === "done") filters.push("review_status=in.(clean,checked)");
        else if (status === "active") filters.push("review_status=not.in.(merged,deleted)");
        else if (status !== "all") filters.push(`review_status=eq.${status}`);
      }
    } else if (!statuses.length) {
      // Counting statuses: merged and deleted stay out unless asked for.
      const status = enumOrNull(body.status, REVIEW_STATUSES, "status") ?? "active";
      if (status === "active" || status === "done" || FACET_STATUSES.includes(status)) filters.push("review_status=not.in.(merged,deleted)");
    }
    const rType = enumOrNull(body.record_type, RECORD_TYPES, "record_type");
    if (rType) filters.push(`record_type=eq.${rType}`);
    const rState = enumOrNull(body.record_state, RECORD_STATES, "record_state");
    if (rState) filters.push(`record_state=eq.${rState}`);
    const abc = enumOrNull(body.abc_class, ABC_CLASSES, "abc_class");
    const abcs = listOf(body.abc_classes, ABC_CLASSES, "abc_classes");
    if (except !== "abc") {
      if (abcs.length) filters.push(`abc_class=in.(${abcs.join(",")})`);
      else if (abc) filters.push(`abc_class=eq.${abc}`);
    }

    const lifecycle = str(body.lifecycle_status, 40);
    const lifecycles = words(body.lifecycles);
    if (except !== "lifecycle") {
      if (lifecycles.length) filters.push(inList("lifecycle_status", lifecycles));
      else if (lifecycle) filters.push(`lifecycle_status=eq.${encodeURIComponent(lifecycle)}`);
    }
    const segment = str(body.rfm_segment, 40);
    // Several segments at once (the priority win-back list is two).
    const segs = words(body.segments);
    if (except !== "segment") {
      if (segs.length) filters.push(inList("rfm_segment", segs));
      else if (segment) filters.push(`rfm_segment=eq.${encodeURIComponent(segment)}`);
    }
    // The page only ever knows labels, but accept either so a link or a saved
    // view built from a source name still resolves.
    const owner = str(body.client_owner, 80);
    const ownerLabels = Array.isArray(body.owners)
      ? (body.owners as unknown[]).map((x) => str(x, 80)).filter((x): x is string => !!x).slice(0, 20) : [];
    if (except !== "owner") {
      // v16: by the person (crm_queue.owner_id) or the store (owner_kind)
      if (ownerLabels.length) filters.push(ownerFilter(reps, ownerLabels, null));
      else if (owner) filters.push(ownerFilter(reps, [owner], owner));
    }

    // v12: records the team typed in at the counter.
    const hand = enumOrNull(body.added, ["only", "exclude"], "added");
    if (hand === "only") filters.push("added_by_hand=is.true");
    if (hand === "exclude") filters.push("added_by_hand=is.false");

    // Founders' and related accounts, which every retail figure leaves out.
    const related = enumOrNull(body.related, ["exclude", "only"], "related");
    if (related === "exclude") filters.push("related_party=is.false");
    if (related === "only") filters.push("related_party=is.true");

    // Owner status follows the people as they stand (v16: crm_queue.owner_kind, from the
    // person link: named = a switched-on seller, store, left = anyone else).
    const ownerStatus = enumOrNull(body.owner_status, OWNER_STATUSES, "owner_status");
    if (ownerStatus) {
      filters.push(`owner_kind=eq.${ownerStatus === "unassigned" ? "store" : ownerStatus === "assignable" ? "named" : "left"}`);
    }

    // Drill-down from the insights page.
    if (body.first_year !== undefined && body.first_year !== null && body.first_year !== "") {
      const y = intIn(body.first_year, 2000, 2100, 0);
      if (!y) throw new HttpErr(400, "first_year must be a year");
      filters.push(`first_purchase_at=gte.${y}-01-01`, `first_purchase_at=lte.${y}-12-31`);
    }
    const occ = enumOrNull(body.occasions, Object.keys(OCCASION_BUCKETS), "occasions");
    if (occ) filters.push(...OCCASION_BUCKETS[occ]);
    const nb = enumOrNull(body.brands, Object.keys(BRAND_BUCKETS), "brands");
    if (nb) filters.push(...BRAND_BUCKETS[nb]);
    if (body.birth_month !== undefined && body.birth_month !== null && body.birth_month !== "") {
      const m = intIn(body.birth_month, 1, 12, 0);
      if (!m) throw new HttpErr(400, "birth_month must be 1 to 12");
      // v13: the best date on file, not only a confirmed one.
      filters.push(`birth_month_any=eq.${m}`);
    }
    const dnc = enumOrNull(body.do_not_contact, ["exclude", "only"], "do_not_contact");
    if (dnc === "exclude") filters.push("do_not_contact=is.false");
    if (dnc === "only") filters.push("do_not_contact=is.true");
    // Everyone who bought a brand, or a category, at least once. The brand as crm_lines gives it (the Catalogue's
    // for a matched line), the one the card, the queue and the insights show.
    for (const key of ["brand", "category"] as const) {
      const v = str(body[key], 60);
      if (!v) continue;
      const hits = (await select(
        `crm_lines?${key}=eq.${encodeURIComponent(v)}&select=client_id`,
      )) as Array<{ client_id: string }>;
      const ids = [...new Set((hits ?? []).map((h) => h.client_id))].filter((id) => /^(DLD|PRS)-\d{3,4}$/.test(id));
      filters.push(ids.length ? `client_id=in.(${ids.join(",")})` : "client_id=eq.__none__");
    }

    // v9: named records (the page's recently opened row), and birthdays soon.
    if (Array.isArray(body.ids)) {
      const ids = (body.ids as unknown[]).map((x) => str(x, 16))
        .filter((x): x is string => !!x && /^(DLD|PRS)-\d{3,4}$/.test(x)).slice(0, 20);
      filters.push(ids.length ? `client_id=in.(${ids.join(",")})` : "client_id=eq.__none__");
    }
    if (body.birthday_within !== undefined && body.birthday_within !== null && body.birthday_within !== "") {
      const n = intIn(body.birthday_within, 0, 60, 7);
      const ids = ((await rpc("crm_birthday_ids", { p_days: n })) as string[] ?? [])
        .filter((id) => /^(DLD|PRS)-\d{3,4}$/.test(id));
      filters.push(ids.length ? `client_id=in.(${ids.join(",")})` : "client_id=eq.__none__");
    }

    // v10: records with an open missed request (a kind, or any; optionally one
    // brand), and records with or without a Telegram chat.
    const missedKind = enumOrNull(body.missed, [...MISSED_KINDS, "any"], "missed");
    const missedBrand = str(body.missed_brand, 60);
    if (missedKind || missedBrand) {
      const ids = ((await rpc("crm_missed_ids", {
        p_kind: missedKind && missedKind !== "any" ? missedKind : null, p_brand: missedBrand,
      })) as string[] ?? []).filter((id) => /^(DLD|PRS)-\d{3,4}$/.test(id));
      filters.push(ids.length ? `client_id=in.(${ids.join(",")})` : "client_id=eq.__none__");
    }
    const tg = enumOrNull(body.telegram, ["only", "exclude"], "telegram");
    if (tg === "only") filters.push("in_telegram=is.true");
    if (tg === "exclude") filters.push("in_telegram=is.false");

    // An item on the health page's attention list.
    const attention = enumOrNull(body.attention, ATTENTION_KEYS, "attention");
    if (attention) {
      const ids = ((await rpc("crm_attention_ids", { p_key: attention })) as string[] ?? [])
        .filter((id) => /^(DLD|PRS)-\d{3,4}$/.test(id));
      filters.push(ids.length ? `client_id=in.(${ids.join(",")})` : "client_id=eq.__none__");
    }

    // Search by reference or by name, for when a client is in the boutique.
    // Every word must match somewhere; ё and е are treated as one letter.
    // v11: a search of digits (four or more, nothing else but spaces, + and
    // dashes) also finds the number.
    const q = searchTerm(body.q);
    if (q && /^[\d\s+\-]+$/.test(q) && q.replace(/\D/g, "").length >= 4) {
      const digits = q.replace(/\D/g, "");
      const ids = ((await rpc("crm_phone_ids", { p_digits: digits })) as string[] ?? [])
        .filter((id) => /^(DLD|PRS)-\d{3,4}$/.test(id));
      const tree = [`client_id.ilike.*${digits}*`, ...(ids.length ? [`client_id.in.(${ids.join(",")})`] : [])].join(",");
      filters.push(`or=${encodeURIComponent("(" + tree + ")")}`);
    } else if (q) {
      const words = q.toLowerCase().replace(/ё/g, "е").replace(/["'.:]/g, " ").split(/\s+/).filter(Boolean).slice(0, 4);
      if (words.length) {
        const tree = words.map((w) => `or(client_id.ilike.*${w}*,name_search.ilike.*${w}*)`).join(",");
        filters.push(`and=${encodeURIComponent("(" + tree + ")")}`);
      }
    }

    // v11: not contacted in N days (or never).
    if (body.not_contacted !== undefined && body.not_contacted !== null && body.not_contacted !== "") {
      const n = intIn(body.not_contacted, 1, 3650, 0);
      if (!n) throw new HttpErr(400, "not_contacted must be a number of days");
      const since = new Date(Date.now() + 5 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);
      filters.push(`or=${encodeURIComponent(`(last_contact_on.is.null,last_contact_on.lt.${since})`)}`);
    }

    return filters;
}

// ---------------------------------------------------------------- the actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("crm_clients?select=client_id&limit=1");
    return { ok: true, key: KEY_KIND };
  }

  if (action === "ping") {
    const sess = await requireSession(body.token);
    return { ok: true, name: sess.name, can_edit: sess.canEdit, can_import: sess.canImport,
      can_export: sess.canExport, my_rep: await ownLabel(sess) };
  }

  // Everything the page needs once, at open: the rep labels, the value
  // mappings, the owner list and the headline counts.
  if (action === "reference") {
    const sess = await requireSession(body.token);
    // v16: the sellers (acc_sellers, switched on or not) in the database's order, and the
    // store in the place that order gives it (the labels that sort before it, counted by the
    // database too).
    const [sellers, before, mappings, queue, myRep] = await Promise.all([
      select("acc_sellers?select=label,active&order=label"),
      select("acc_sellers?select=label&label=lt." + encodeURIComponent(STORE_LABEL)),
      select("crm_value_mappings?select=field,raw_value,db_value,extra&order=field,raw_value"),
      select("crm_queue?select=review_status,record_type,conflict_fields,gap_fields,lifetime_spend_uzs"),
      ownLabel(sess),
    ]);
    const since = new Date(Date.now() - 7 * 86400_000).toISOString();
    // Review work done this week and today, counted as records touched.
    const recent = await select(
      `crm_events?at=gte.${since}&action=in.(${REVIEW_ACTIONS.join(",")})&actor=neq.system&select=client_id,at`,
    );

    const sellerRows = ((sellers ?? []) as Array<{ label: string; active: boolean }>)
      .map((r) => ({ label: r.label, active: !!r.active })).filter((r) => r.label !== STORE_LABEL);
    const at = Math.min(((before ?? []) as unknown[]).length, sellerRows.length);
    const reps = [...sellerRows.slice(0, at), { label: STORE_LABEL, active: true }, ...sellerRows.slice(at)];
    const all = (queue ?? []) as Array<Record<string, number | string | null>>;
    // Telegram leads sit outside the review and are counted apart.
    const live = all.filter((r) => r.review_status !== "merged" && r.review_status !== "deleted");
    const rows = live.filter((r) => r.review_status !== "lead");
    const bucket = (st: string) => rows.filter((r) => r.review_status === st);
    const sum = (rs: typeof rows, k: string) =>
      rs.reduce((a, r) => a + Number(r[k] ?? 0), 0);
    const open = rows.filter((r) => r.review_status === "decision" || r.review_status === "confirm");
    const today = new Date().toISOString().slice(0, 10);

    return {
      name: sess.name,
      can_edit: sess.canEdit,
      can_import: sess.canImport,
      can_export: sess.canExport,
      my_rep: myRep,
      sales_reps: reps,
      value_mappings: mappings,
      totals: {
        records: rows.length,
        clients: rows.filter((r) => r.record_type === "client").length,
        prospects: rows.filter((r) => r.record_type === "prospect").length,
        leads: live.length - rows.length,
        decision: bucket("decision").length,
        confirm: bucket("confirm").length,
        clean: bucket("clean").length,
        checked: bucket("checked").length,
        set_aside: bucket("set_aside").length,
        done: bucket("clean").length + bucket("checked").length,
        deleted: all.filter((r) => r.review_status === "deleted").length,
        merged: all.filter((r) => r.review_status === "merged").length,
        // v5 names, kept so an older page still reads sensibly
        conflict: bucket("decision").length,
        gap: bucket("confirm").length,
        conflict_fields: sum(open, "conflict_fields"),
        gap_fields: sum(open, "gap_fields"),
        spend_in_conflict: sum(bucket("decision"), "lifetime_spend_uzs"),
      },
      activity: {
        week: new Set(((recent ?? []) as Array<{ client_id: string }>).map((e) => e.client_id)).size,
        today: new Set(((recent ?? []) as Array<{ client_id: string; at: string }>)
          .filter((e) => String(e.at).slice(0, 10) === today).map((e) => e.client_id)).size,
      },
    };
  }

  // The list. Filters compose; anything left out is simply not applied.
  if (action === "clients") {
    await requireSession(body.token);
    const reps = await repMap();
    const filters = await listFilters(body, reps);

    // v11: sort on any column (order_by + dir); the older `sort` keys still work.
    const col = ORDER_COLUMNS[str(body.order_by, 20) ?? ""];
    const dir = str(body.dir, 4) === "asc" ? "asc" : "desc";
    const order = col
      ? `${col}.${dir}.nullslast,client_id.asc`
      : (SORTS[str(body.sort, 20) ?? "spend"] ?? SORTS.spend);
    const limit = intIn(body.limit, 1, PAGE_MAX, PAGE_DEFAULT);
    const offset = intIn(body.offset, 0, 100000, 0);

    const path = `crm_queue?select=${LIST_COLUMNS}&${filters.join("&")}${filters.length ? "&" : ""}` +
      `order=${order}&limit=${limit}&offset=${offset}`;
    const { rows, total } = await selectWithCount(path);
    const labelled = (rows as Array<Record<string, unknown>>).map((r) => labelOwners(reps, r));
    return { rows: labelled, total, limit, offset };
  }

  // v13: the same list, as the rows of a sheet. It runs the list's own filter
  // builder, so the file and the screen can never say different things, and it
  // returns every matching record rather than a page. Phone numbers and the
  // date of birth are added here — the list itself does not carry them.
  if (action === "export") {
    const sess = await requireExporter(body.token);
    const reps = await repMap();
    const filters = await listFilters(body, reps);
    const kind = str(body.kind, 20) === "birthdays" ? "birthdays" : "list";
    const withPhones = body.phones !== false;

    // A birthday list reads as a calendar: day of the month, then by name.
    const col = ORDER_COLUMNS[str(body.order_by, 20) ?? ""];
    const dir = str(body.dir, 4) === "asc" ? "asc" : "desc";
    const order = kind === "birthdays"
      ? "birth_day_any.asc.nullslast,display_name.asc"
      : (col ? `${col}.${dir}.nullslast,client_id.asc` : (SORTS[str(body.sort, 20) ?? "spend"] ?? SORTS.spend));

    const picked = await select(
      `crm_queue?select=client_id,client_owner,owner_label,owner_kind&${filters.join("&")}${filters.length ? "&" : ""}order=${order}&limit=${EXPORT_MAX}`,
    ) as Array<Record<string, unknown>>;
    const kindOf = new Map((picked ?? []).map((r) => [String(r.client_id), r]));
    const ids = (picked ?? []).map((r) => String(r.client_id));
    if (!ids.length) throw new HttpErr(400, "Nothing to download: no record matches these filters.");

    const rows = await rpc("crm_export_rows", { p_ids: ids, p_phones: withPhones }) as Array<Record<string, unknown>>;
    // v16: crm_export_rows gives the owner's stored name (as v15 read it); it is labelled here
    // with crm_queue's owner_label (the person link), and the person who logged the last
    // contact by actorLabel. The page must never see a source name.
    const labelled = (rows ?? []).map((r) => {
      const q: Record<string, unknown> = kindOf.get(String(r.client_id)) ?? {};
      const out = withhold({ ...r, client_owner: ownerOut(q.owner_label, r.client_owner), last_contact_by: actorLabel(reps, r.last_contact_by) });
      out.owner_active = ownerActive(q.owner_kind, q.client_owner);
      return out;
    });

    const used: Record<string, unknown> = {};
    for (const k of EXPORT_FILTER_KEYS) {
      const v = body[k];
      if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)) used[k] = v;
    }
    await rpc("crm_export_record", {
      p_actor: sess.name, p_kind: kind, p_filters: used, p_rows: labelled.length, p_phones: withPhones,
    });

    return {
      rows: labelled, total: labelled.length, kind, with_phones: withPhones,
      exported_by: sess.name, exported_at: new Date().toISOString(),
      truncated: ids.length >= EXPORT_MAX,
    };
  }

  // v11: a column checklist. Each value of one column with its count, under
  // every other filter in force.
  if (action === "facets") {
    await requireSession(body.token);
    const column = enumOrNull(body.column, Object.keys(FACET_COLUMNS), "column");
    if (!column) throw new HttpErr(400, "Say which column.");
    const reps = await repMap();
    const filters = await listFilters(body, reps, column);
    const field = FACET_COLUMNS[column];
    const rows = (await select(`crm_queue?select=${field}&${filters.join("&")}${filters.length ? "&" : ""}limit=5000`)) as
      Array<Record<string, unknown>>;
    const counts = new Map<string, number>();
    for (const r of rows ?? []) {
      const raw = r[field.split(",")[0]];
      const v = column === "owner" ? (ownerOut(r.owner_label, raw) ?? "") : (raw === null || raw === undefined ? "" : String(raw));
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return { column, values: [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count) };
  }

  // One card. The client row, every line they have bought, and the log.
  //
  // Names and dates of birth are returned here, to a session that has already
  // proved CRM rights, as every tool does for what its own right opens. Since
  // v11 phone numbers are too (see WITHHELD). Since v13 a list of them can also
  // leave as a sheet, but only for a login holding can_export_crm, and every
  // download writes a line in crm_export_log (see `export`).
  if (action === "client") {
    const sess = await requireSession(body.token);
    return await cardFor(clientId(body.id), sess);
  }

  // A quick look at another record, for the merge dialog.
  if (action === "peek") {
    await requireSession(body.token);
    const id = clientId(body.id);
    const reps = await repMap();
    const rows = await select(`crm_queue?client_id=eq.${id}&select=${LIST_COLUMNS}`);
    if (!rows?.length) throw new HttpErr(404, "No record with that reference.");
    return { record: labelOwners(reps, rows[0]) };
  }

  // ---------------------------------------------------------------- writes
  // Each returns the card as it now stands, so the page redraws from the truth.
  if (action === "resolve_field") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const field = enumOrNull(body.field, FIELDS, "field");
    const source = enumOrNull(body.source, SOURCES, "source");
    const basis = enumOrNull(body.basis, BASES, "basis");
    if (!field || !source || !basis) throw new HttpErr(400, "Say which field, which value and how it was confirmed.");
    await rpc("crm_resolve_field", {
      p_id: id, p_field: field, p_source: source, p_value: str(body.value, 120), p_basis: basis, p_actor: sess.name,
    });
    return await cardFor(id, sess);
  }

  if (action === "set_state") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const state = enumOrNull(body.state, STATES, "state");
    if (!state) throw new HttpErr(400, "Say which state.");
    await rpc("crm_set_state", { p_id: id, p_state: state, p_reason: str(body.reason, 300), p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "assign_owner") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    // v16: the label goes to the database, which picks the person (or the store) and refuses
    // anyone else with the same sentence.
    const label = str(body.owner, 80);
    if (!label) throw new HttpErr(409, "Choose a current sales rep or the shared list.");
    await rpc("crm_assign_owner", { p_id: id, p_owner: label, p_reason: str(body.reason, 300), p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "set_contact") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const dnc = typeof body.do_not_contact === "boolean" ? body.do_not_contact : null;
    await rpc("crm_set_contact", {
      p_id: id, p_do_not_contact: dnc, p_contact_note: str(body.contact_note, 300),
      p_referred_by: str(body.referred_by, 120), p_actor: sess.name,
    });
    return await cardFor(id, sess);
  }

  if (action === "add_note") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    await rpc("crm_add_note", { p_id: id, p_note: str(body.note, 1000), p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "merge") {
    const sess = await requireEditor(body.token);
    const keep = clientId(body.keep);
    const drop = clientId(body.drop);
    await rpc("crm_merge", { p_keep: keep, p_drop: drop, p_reason: str(body.reason, 300), p_actor: sess.name });
    return await cardFor(keep, sess);
  }

  // v11: the contact log. "By" is the person signed in, or a current sales rep chosen by
  // label. v16: stored under the person's name (shown by label when the person sells).
  if (action === "contact_add") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const reps = await repMap();
    const on = str(body.on, 10);
    if (!on || !/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new HttpErr(400, "Say when the contact was, as YYYY-MM-DD.");
    const channel = enumOrNull(body.channel, CONTACT_CHANNELS, "channel");
    if (!channel) throw new HttpErr(400, "Say how the contact was made.");
    const byRaw = str(body.by, 80) ?? "me";
    let by: string;
    if (byRaw === "me") {
      by = sess.name;
    } else {
      const person = reps.personOf.get(keyOf(byRaw));
      const name = person ? reps.current.get(person) : undefined;
      if (!name) throw new HttpErr(409, "Choose yourself or a current sales rep.");
      by = name;
    }
    await rpc("crm_contact_add", { p_id: id, p_on: on, p_by: by, p_channel: channel, p_note: str(body.note, 500), p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "contact_remove") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const c = intIn(body.contact, 1, 1_000_000_000, 0);
    if (!c) throw new HttpErr(400, "Say which contact.");
    await rpc("crm_contact_remove", { p_id: id, p_contact: c, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  // v11: personal data, one group at a time.
  if (action === "personal_set") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const group = enumOrNull(body.group, PERSONAL_GROUPS, "group");
    if (!group) throw new HttpErr(400, "Say which group.");
    const v = (body.values && typeof body.values === "object" && !Array.isArray(body.values)) ? body.values as Record<string, unknown> : {};
    const clean: Record<string, unknown> = {};
    if (group === "sizes") {
      clean.ring_sizes = Array.isArray(v.ring_sizes) ? (v.ring_sizes as unknown[]).slice(0, 6).map((x) => Number(x)) : [];
      clean.wrist_cm = v.wrist_cm === null || v.wrist_cm === undefined || v.wrist_cm === "" ? null : Number(v.wrist_cm);
      clean.necklace_cm = v.necklace_cm === null || v.necklace_cm === undefined || v.necklace_cm === "" ? null : Number(v.necklace_cm);
      clean.note = str(v.note, 200);
      if ((clean.ring_sizes as number[]).some((x) => !Number.isFinite(x)) ||
          (clean.wrist_cm !== null && !Number.isFinite(clean.wrist_cm)) ||
          (clean.necklace_cm !== null && !Number.isFinite(clean.necklace_cm))) throw new HttpErr(400, "Sizes must be numbers.");
    } else if (group === "prefs") {
      const arr = (x: unknown) => Array.isArray(x) ? (x as unknown[]).map((y) => str(y, 30)).filter((y): y is string => !!y).slice(0, 10) : [];
      Object.assign(clean, { metals: arr(v.metals), stones: arr(v.stones), styles: arr(v.styles),
        fav_brands: str(v.fav_brands, 300), dislikes: str(v.dislikes, 300), note: str(v.note, 300) });
    } else if (group === "address") {
      clean.address = str(v.address, 500);
    } else {
      clean.about = str(v.about, 2000);
    }
    await rpc("crm_set_personal", { p_id: id, p_group: group, p: clean, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "date_add") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const kind = enumOrNull(body.kind, DATE_KINDS, "kind");
    if (!kind) throw new HttpErr(400, "Say what the date is.");
    const month = intIn(body.month, 0, 12, 0), day = intIn(body.day, 0, 31, 0);
    const year = body.year === undefined || body.year === null || body.year === "" ? null : intIn(body.year, 0, 3000, 0);
    await rpc("crm_date_add", { p_id: id, p_kind: kind, p_label: str(body.label, 80), p_month: month || null, p_day: day || null,
      p_year: year || null, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  if (action === "date_remove") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const d = intIn(body.date, 1, 1_000_000_000, 0);
    if (!d) throw new HttpErr(400, "Say which date.");
    await rpc("crm_date_remove", { p_id: id, p_date: d, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  // v12: a client added by hand at the counter. The record is a prospect until
  // Colibri brings a purchase; everything typed sits on the "entered by the
  // team" side, so the clean-up still asks a second person to confirm it.
  if (action === "client_add") {
    const sess = await requireEditor(body.token);
    const dob = str(body.dob, 10);
    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new HttpErr(400, "Give the date of birth as YYYY-MM-DD.");
    const payload = {
      name: str(body.name, 120),
      phone: str(body.phone, 40),
      gender: enumOrNull(body.gender, ["M", "F"], "gender"),
      dob,
      owner: str(body.owner, 80),
      how_met: str(body.how_met, 80),
      note: str(body.note, 500),
      force: body.force === true,
    };
    if (!payload.name) throw new HttpErr(400, "Write the client's name.");
    const id = await rpc("crm_client_add", { p: payload, p_actor: sess.name }) as string;
    return await cardFor(id, sess);
  }

  // v10: a suggested Telegram chat is this record's, or it is not.
  if (action === "telegram_link" || action === "telegram_reject") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const chat = intIn(body.chat, 1, 1_000_000_000, 0);
    if (!chat) throw new HttpErr(400, "Say which chat.");
    await rpc(action === "telegram_link" ? "crm_telegram_link" : "crm_telegram_reject",
      { p_id: id, p_chat: chat, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  // A missed request: followed up, closed, or open again.
  if (action === "missed_status") {
    const sess = await requireEditor(body.token);
    const id = clientId(body.id);
    const m = intIn(body.missed, 1, 1_000_000_000, 0);
    const status = enumOrNull(body.status, MISSED_STATUSES, "status");
    if (!m || !status) throw new HttpErr(400, "Say which request and which status.");
    await rpc("crm_missed_set", { p_id: id, p_missed: m, p_status: status, p_actor: sess.name });
    return await cardFor(id, sess);
  }

  // Phase 3. Everything on the Insights page in one document. Retail by
  // default; include_related adds the founders' circle back in.
  if (action === "insights") {
    await requireSession(body.token);
    const [data, telegram] = await Promise.all([
      rpc("crm_insights", { p_include_related: body.include_related === true }),
      rpc("crm_telegram_summary", {}),
    ]);
    return { ...(data ?? {}), telegram: telegram ?? null };
  }

  // The store-facing numbers. Computed here rather than in the page so the
  // figures cannot drift between screens.
  if (action === "stats") {
    await requireSession(body.token);
    const includeRelated = body.include_related === true;
    const live = "record_type=eq.client&record_state=not.in.(merged,deleted,to_delete)";
    const [all, owners] = await Promise.all([
      select(`crm_clients?${live}&select=client_id,abc_class,rfm_segment,lifecycle_status,related_party,` +
        "lifetime_spend_uzs,purchase_occasions,items_bought,last_purchase_at,first_purchase_at"),
      // v16: the effective owner (the store's decision where there is one) as crm_queue reads it from the person link
      select(`crm_queue?${live}&select=client_id,client_owner,owner_label,owner_kind`),
    ]) as [Array<Record<string, string | number | boolean | null>>, Array<Record<string, string | null>>];
    const ownerOf = new Map((owners ?? []).map((o) => [o.client_id, o]));
    for (const r of all ?? []) {
      const o = ownerOf.get(String(r.client_id));
      r.client_owner = o ? ownerOut(o.owner_label, o.client_owner) : null;
      r.owner_kind = o ? o.owner_kind : null;
      delete r.client_id;
    }

    const related = all.filter((r) => r.related_party === true);
    const rows = includeRelated ? all : all.filter((r) => r.related_party !== true);

    const tally = (list: typeof rows, key: string) => {
      const out: Record<string, { clients: number; spend: number }> = {};
      for (const r of list) {
        const k = String(r[key] ?? "Unassigned");
        (out[k] ??= { clients: 0, spend: 0 });
        out[k].clients += 1;
        out[k].spend += Number(r.lifetime_spend_uzs ?? 0);
      }
      return out;
    };

    const spend = rows.map((r) => Number(r.lifetime_spend_uzs ?? 0)).sort((a, b) => b - a);
    const total = spend.reduce((a, b) => a + b, 0);
    const topTen = spend.slice(0, Math.ceil(spend.length * 0.1)).reduce((a, b) => a + b, 0);
    const occasions = rows.reduce((a, r) => a + Number(r.purchase_occasions ?? 0), 0);

    // Owned by someone who is no longer an assignable rep (owner_kind left). The store is
    // its own bucket, not an orphan: nobody lost it, nobody had it.
    const orphaned = rows.filter((r) => r.owner_kind === "left");

    return {
      basis: includeRelated ? "all clients" : "retail — related parties excluded",
      clients: rows.length,
      total_spend: total,
      average_spend: rows.length ? Math.round(total / rows.length) : 0,
      median_spend: spend.length ? (spend.length % 2
        ? spend[Math.floor(spend.length / 2)]
        : (spend[spend.length / 2 - 1] + spend[spend.length / 2]) / 2) : 0,
      top_decile_share: total ? topTen / total : 0,
      repeat_clients: rows.filter((r) => Number(r.purchase_occasions ?? 0) > 1).length,
      occasions,
      items: rows.reduce((a, r) => a + Number(r.items_bought ?? 0), 0),
      average_basket: occasions ? Math.round(total / occasions) : 0,
      related_party: {
        clients: related.length,
        spend: related.reduce((a, r) => a + Number(r.lifetime_spend_uzs ?? 0), 0),
      },
      orphaned: {
        clients: orphaned.length,
        spend: orphaned.reduce((a, r) => a + Number(r.lifetime_spend_uzs ?? 0), 0),
        by_lifecycle: tally(orphaned, "lifecycle_status"),
        by_abc: tally(orphaned, "abc_class"),
      },
      by_abc: tally(rows, "abc_class"),
      by_segment: tally(rows, "rfm_segment"),
      by_lifecycle: tally(rows, "lifecycle_status"),
      by_owner: tally(rows, "client_owner"),
    };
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
    if (status >= 500) console.error("crm-api failure:", message);
    return json({ error: status >= 500 ? "Something went wrong on the server." : message }, status, cors);
  }
});
