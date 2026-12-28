// Delardi Catalogue: assistant-api, the service behind "Ask" (28 Dec 2026). Staff ask about pieces in Russian or English and
// get a checked answer. It reads the Catalogue through four fixed searches and writes nothing but its own log.
//
//   status        {token}                                                      -> {on, left}
//   ask           {token, conversation?, question, lang, model_id?, variant_id?} -> the answer (AskAnswer below)
//   feedback      {token, id, helpful, text?}                                  -> {ok}
//   question_run  {run_key, model, question, lang}                             -> the answer, plus {usd, ms, lookups}
//
// A refusal is {error, code}: 429 limit, 503 off or budget, 504 slow, 502 claude, 403 right. What Claude's side says about
// a fault is never passed on and never logged; nor is what the database says, which may quote a question.
//
//   * assistant-lookups.ts: the searches, and the only fields that may leave the database for Claude.
//   * assistant-prompt.ts:  the words for Claude, the tools, the shape of the answer, the price list.
//   * assistant-check.ts:   what is hidden from a question, and which figures and prices of an answer have no source.
//   * filter-v2.ts:         the Catalogue's own filter, as catalogue-api uses it.
//
// The database decides who may ask, how often and for how much (ast_begin), and keeps the log (ast_finish). The key for
// Claude is the function secret ANTHROPIC_API_KEY; without it the service says that it is off.
// question_run is for trying questions out before the service is switched on: a key made for it (cat_import_tokens, purpose
// assistant_run, with its date) in place of a session.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { convertedSizes, foreignFigures, foreignPrices, maskPersonal, namesRing, withoutSizes } from "./assistant-check.ts";
import { ASK_ANSWER, ASK_FACTS, ASK_MODELS, ASK_NO_MORE, ASK_RING_SIZES, ASK_STATUS, ASK_SYSTEM, ASK_WORDS, askAgain, askTools, askUsd } from "./assistant-prompt.ts";
import { type LkDb, lkDoubt, lkEarlier, lkOnScreen, lkRun, lkSeen, lkStill } from "./assistant-lookups.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
// The database key: the new secret key when the function has one, else the legacy service key (as in catalogue-api).
const SECRET_KEY = (() => {
  try {
    const v = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "")?.default;
    return typeof v === "string" && v ? v : "";
  } catch { return ""; }
})();
const KEY = SECRET_KEY || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DB_HEADERS: Record<string, string> = SECRET_KEY ? { apikey: KEY } : { apikey: KEY, Authorization: "Bearer " + KEY };
const claudeKey = () => (Deno.env.get("ANTHROPIC_API_KEY") ?? "").trim();

const MAX_BODY_BYTES = 20_000;
const MAX_QUESTION = 500;
const MAX_SEARCHES = 4;
const MAX_CARDS = 5;
const MAX_REQUESTS = 9;      // four searches one by one, the answer, one repeat, one correction, and a little room
const ANSWER_MS = 45_000;
const MAX_TOKENS = 4000;
const RUN_QUESTIONS = 200;    // for one key of question_run
const CHARS_A_TOKEN = 3;      // a guess, rather too many tokens than too few: only for a request that never told its usage

class HttpErr extends Error {
  status: number;
  code?: string;
  constructor(status: number, msg: string, code?: string) {
    super(msg);
    this.status = status;
    this.code = code;
  }
}

function json(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function sha256hex(input: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- db helpers
// A fault says which call failed and how, never the database's own text: that can quote the row, and so a question.
async function db(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...DB_HEADERS, "Content-Type": "application/json" } });
  const text = await res.text();
  if (res.ok) return text ? JSON.parse(text) : null;
  let err: { code?: string; message?: string } = {};
  try { err = JSON.parse(text); } catch { /* not JSON */ }
  if (err.code === "P0001" && err.message === NO_ACCESS) throw new HttpErr(403, NO_ACCESS, "right");
  throw new HttpErr(500, `database: ${path.split("?")[0]} answered ${res.status}${/^\w{5,8}$/.test(err.code ?? "") ? " " + err.code : ""}`);
}
const select = (path: string, signal?: AbortSignal) => db(path, { signal });
const rpc = (fn: string, args: Record<string, unknown>, signal?: AbortSignal) => db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args), signal });

// ------------------------------------------------------------- sanitisation
function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}
const MSG_NOT_VALID = "That session is not valid. Enter your passcode again.";
const MSG_EXPIRED = "Your session has expired. Enter your passcode again.";
const OPEN_FROM_PAGE = "Open the tools from the Delardi tools page.";
const NO_ACCESS = "This account does not have access to the assistant.";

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

// What a person typed, fit to be kept and sent: no control characters, and no phone number, e-mail, client reference or messenger name.
// deno-lint-ignore no-control-regex
const typed = (s: string) => maskPersonal(s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim());
function questionOf(v: unknown): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpErr(400, "Write a question.", "question");
  if (v.trim().length > MAX_QUESTION) throw new HttpErr(400, `A question has at most ${MAX_QUESTION} characters.`, "question");
  return typed(v);
}
function langOf(v: unknown): "en" | "ru" {
  if (v !== "en" && v !== "ru") throw new HttpErr(400, "Unknown language.", "lang");
  return v;
}
function conversationOf(v: unknown): string {
  if (v === undefined || v === null || v === "") return crypto.randomUUID();
  if (typeof v !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) throw new HttpErr(400, "Unknown conversation.", "conversation");
  return v.toLowerCase();
}

// ------------------------------------------------------------- one question
const REFUSED: Record<string, () => HttpErr> = {
  off: () => new HttpErr(503, "The assistant is switched off.", "off"),
  budget: () => new HttpErr(503, "The assistant has used this month's budget.", "budget"),
  limit: () => new HttpErr(429, "You have reached today's limit.", "limit"),
  right: () => new HttpErr(403, NO_ACCESS, "right"),
};
const slow = () => new HttpErr(504, "The answer took too long.", "slow");
const noAnswer = () => new HttpErr(502, "The assistant could not answer.", "claude");

interface Asked { actor: string; conversation: string; lang: "en" | "ru"; question: string; runModel?: string; model_id?: unknown; variant_id?: unknown }
interface Turn { question: string; answer: string; found_ids?: string[] }
interface Begun { ok: boolean; reason?: string; id: number; left: number; model: string; turns: Turn[] }
interface Final { answer: string; client_text: string | null; piece_ids: string[]; status: string; fact_keys: string[]; show_all: boolean }
interface AskAnswer {
  id: number; conversation: string; text: string; client_text: string | null; cards: string[]; more: { filters: Record<string, unknown>; total: number } | null;
  status: string; facts: string[]; at: string; left: number;
}
interface Ledger { usd: number; lookups: Record<string, unknown>[]; found: string[] }

async function answerQuestion(q: Asked): Promise<AskAnswer & { usd: number; ms: number; lookups: unknown[] }> {
  const key = claudeKey();
  if (!key) throw REFUSED.off();
  const started = Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ANSWER_MS);
  try {
    // without the signal: a call that is cut off here could leave a line in the log that nobody finishes
    const begun = await rpc("ast_begin", { p_actor: q.actor, p_conversation: q.conversation, p_lang: q.lang, p_question: q.question, p_run_model: q.runModel ?? null }) as Begun;
    if (begun?.ok !== true) throw (REFUSED[begun?.reason ?? ""] ?? REFUSED.off)();
    const ledger: Ledger = { usd: 0, lookups: [], found: [] };
    const finish = async (p: Record<string, unknown>) => {
      const ms = Date.now() - started, line = { p_id: begun.id, p: { ...p, found_ids: ledger.found, lookups: ledger.lookups, usd: ledger.usd, ms } };
      // once more when it fails; after that the answer is worth more than its line in the log
      try { await rpc("ast_finish", line).catch(() => rpc("ast_finish", line)); }
      catch (e) { console.error("assistant-api: the log was not finished:", faultOf(e)); }
      return ms;
    };
    // a model without a price here would cost money that nobody counts
    if (!Object.hasOwn(ASK_MODELS, begun.model)) {
      console.error("assistant-api: the settings name a model that this service does not know");
      await finish({ status: "error" });
      throw REFUSED.off();
    }
    try {
      const a = await converse(q, begun, key, stop.signal, ledger);
      // a text for the client is kept with the answer, so that "make it shorter" has something to go by
      const ms = await finish({ answer: a.text + (a.client_text ? "\n\n" + a.client_text : ""), status: a.status, card_ids: a.cards });
      return { id: begun.id, conversation: q.conversation, ...a, at: new Date().toISOString(), left: begun.left, usd: ledger.usd, ms, lookups: ledger.lookups };
    } catch (e) {
      const out = stop.signal.aborted ? slow() : e;
      await finish({ status: out instanceof HttpErr && out.code ? out.code : "error" });
      throw out;
    }
  } finally { clearTimeout(timer); }
}

async function converse(q: Asked, begun: Begun, key: string, signal: AbortSignal, ledger: Ledger) {
  const read: LkDb = { select: (path) => select(path, signal), rpc: (fn, args) => rpc(fn, args, signal) };
  const seen = lkSeen(), turns = begun.turns ?? [];
  const [screen, notes] = await Promise.all([
    lkOnScreen(read, seen, q.model_id, q.variant_id),
    select("ast_notes?approved=is.true&select=key,title&order=key", signal),
    lkEarlier(read, seen, turns.flatMap((t) => t.found_ids ?? [])),
  ]);
  ledger.found = [...seen.found];
  const questions = [...turns.map((t) => t.question), q.question];
  // the Russian ring sizes a person gave, with the European ones of the table: known only together, also from an earlier answer
  // "А в 17 есть?" gives one too when the talk is about a ring: the piece on screen is one, or a question before it named one.
  let ring = screen?.retail_category === "ring";
  const pairs = questions.flatMap((x) => { const own = convertedSizes(x, ASK_RING_SIZES, ring); ring ||= namesRing(x); return own; });

  // ---- talking to Claude. Within a question the messages only grow, the system text and the tools stay: Claude checks it.
  const client = new Anthropic({ apiKey: key, maxRetries: 1, logLevel: "off" });
  const context = {
    ...(turns.length ? { earlier_in_this_conversation: turns.map((t) => ({ question: t.question, answer: t.answer, model_ids_found: t.found_ids ?? [] })) } : {}),
    ...(screen ? { piece_on_screen: screen } : {}), language: q.lang,
  };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: [{ type: "text", text: "Context, as data:\n" + JSON.stringify(context) }, { type: "text", text: "Question:\n" + q.question }] }];
  const fixed = {
    model: begun.model, max_tokens: MAX_TOKENS,
    system: [{ type: "text", text: ASK_SYSTEM, cache_control: { type: "ephemeral" } }],   // the tools stand before it, so this one mark holds both
    tools: askTools((notes as { key: string; title: string }[] ?? []).map((n) => ({ key: n.key, title: n.title }))) as Anthropic.Tool[],
    output_config: { effort: "low", format: { type: "json_schema", schema: ASK_ANSWER } },
  } satisfies Omit<Anthropic.MessageCreateParamsNonStreaming, "messages">;
  let requests = 0, searches = 0, repeated = false;

  // The next final answer; null when Claude refuses.
  const next = async (): Promise<Final | null> => {
    while (requests++ < MAX_REQUESTS) {
      if (signal.aborted) throw slow();
      let r: Anthropic.Message;
      try { r = await client.messages.create({ ...fixed, messages }, { signal }); } catch (e) {
        if (signal.aborted) {
          // paid for, but its usage never came: its input is estimated (what Claude had written by then is not known)
          ledger.usd += askUsd(begun.model, { input_tokens: Math.ceil(JSON.stringify({ ...fixed, messages }).length / CHARS_A_TOKEN) });
          throw slow();
        }
        const status = (e as { status?: unknown })?.status;
        console.error("assistant-api: Claude did not answer:", typeof status === "number" ? "status " + status : "no connection");
        throw noAnswer();
      }
      ledger.usd += askUsd(begun.model, r.usage);
      if (r.stop_reason === "refusal") return null;
      if (r.stop_reason === "tool_use") {
        const calls = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
        if (!calls.length) throw noAnswer();
        messages.push({ role: "assistant", content: r.content });   // whole and unchanged, the thinking too
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const c of calls) {
          if (++searches > MAX_SEARCHES) { results.push({ type: "tool_result", tool_use_id: c.id, content: ASK_NO_MORE }); continue; }
          const out = await lkRun(read, seen, c.name, c.input);
          ledger.found = [...seen.found];
          ledger.lookups.push({ tool: c.name, input: c.input, ...(typeof out.total === "number" ? { total: out.total } : {}), ...(out.error ? { error: out.error } : {}) });
          results.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(out), ...(out.error ? { is_error: true } : {}) });
        }
        messages.push({ role: "user", content: results });
        continue;
      }
      const last = r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").at(-1);
      const done = r.stop_reason === "end_turn" ? finalOf(last?.text) : null;
      if (done) { messages.push({ role: "assistant", content: r.content }); return done; }
      // cut off, or not in the shape that was asked for: the same request once more, without what came
      if (repeated || (r.stop_reason !== "end_turn" && r.stop_reason !== "max_tokens" && r.stop_reason !== "schema_enforcement_failed")) {
        console.error("assistant-api: no usable answer, stop reason " + r.stop_reason);
        throw noAnswer();
      }
      repeated = true;
    }
    console.error("assistant-api: no answer in " + MAX_REQUESTS + " requests");
    throw noAnswer();
  };

  const declined = { text: ASK_WORDS.declined[q.lang], client_text: null, cards: [], more: null, status: "declined", facts: [] };
  // What has no source, in the words for the seller and in those for the client.
  const foreign = (f: Final) => {
    const said = [f.answer, f.client_text ?? ""].join("\n"), prices = foreignPrices(said, questions, seen.names);
    const figures = foreignFigures(said, [...seen.allowed, ...questions, ...turns.map((t) => withoutSizes(t.answer, pairs))], pairs);
    return { prices, figures, any: prices.length + figures.length > 0 };
  };
  let final = await next();
  if (!final) return declined;
  let bad = foreign(final);
  if (bad.any) {
    ledger.lookups.push({ tool: "check", prices: bad.prices, figures: bad.figures });
    messages.push({ role: "user", content: askAgain(bad.figures, bad.prices) });
    final = await next();
    if (!final) return declined;
    bad = foreign(final);
    if (bad.any) ledger.lookups.push({ tool: "check", prices: bad.prices, figures: bad.figures });
  }

  // ---- the answer, in the code's hands
  const known = new Set([...seen.found, ...turns.flatMap((t) => t.found_ids ?? [])]);
  // asked again of the Catalogue: a design found two questions ago may be gone
  const cards = await lkStill(read, [...new Set(final.piece_ids)].filter((id) => known.has(id)).slice(0, MAX_CARDS));
  if (bad.any) return { text: ASK_WORDS.unchecked[q.lang], client_text: null, cards, more: null, status: "unchecked", facts: [] };

  // the search behind the answer: the last one that found a piece it shows, else the last one that found anything
  const find = seen.finds.findLast((f) => f.ids.some((id) => cards.includes(id))) ?? seen.finds.at(-1);
  // ---- what is not confirmed. The facts the answer rests on: those Claude names, those whose figure it gives when no sure result
  // has that figure, and those through which a search found a piece it shows. One in doubt, in any piece or colour looked at,
  // marks the answer, whatever status Claude gave it.
  const said = [final.answer, final.client_text ?? ""].join("\n");
  // The sizes of a conversion are no figures of a fact, except of a ring's size.
  const told = seen.doubtful.filter((d) => {
    const sizes = d.key === "ring_size" ? [] : pairs, other = foreignFigures(said, [d.text], sizes);
    return foreignFigures(said, seen.sure, sizes).some((x) => !foreignPrices(x, []).length && !other.includes(x));
  }).map((d) => d.key);
  const rests = [...new Set([...final.fact_keys, ...told, ...seen.finds.flatMap((f) => cards.flatMap((id) => f.doubts[id] ?? []))])];
  const doubtful = rests.filter((k) => [...seen.states.values()].some((s) => s.get(k)?.some(lkDoubt)));
  const status = doubtful.length && final.status !== "declined" ? "unconfirmed" : final.status;
  // A client's text stands on pieces opened in this question and shown as cards, and on nothing in doubt or missing, by the code or
  // by Claude's own word; an earlier answer is no source for it. One that is dropped is said to be, in the language of the answer.
  const sound = status === "ok" && cards.length > 0 && cards.every((id) => seen.opened.has(id))
    && !foreignFigures(final.client_text ?? "", [...seen.allowed, ...questions], pairs).length;
  // the page writes "not confirmed" or "no entry" beside each of the facts: with those two only the facts that are so
  const about = cards.some((id) => seen.opened.has(id)) ? cards : [...seen.opened];
  const onFile = (k: string) => about.some((id) => seen.states.get(id)?.has(k));
  return {
    text: final.client_text && !sound && status !== "declined" ? final.answer + " " + ASK_WORDS.no_client_text[/[а-яё]/i.test(final.answer) ? "ru" : "en"] : final.answer,
    client_text: sound ? final.client_text : null, cards,
    more: final.show_all && find && find.total > cards.length ? { filters: find.filters, total: find.total } : null,
    status, facts: status === "unconfirmed" && doubtful.length ? doubtful : status === "missing" || status === "unconfirmed" ? final.fact_keys.filter((k) => !onFile(k)) : final.fact_keys,
  };
}

// The final answer as the schema has it, or null. The schema is held on Claude's side; this is the check that it was.
function finalOf(text: string | undefined): Final | null {
  let f: Record<string, unknown> | null = null;
  try { f = JSON.parse(text ?? ""); } catch { return null; }
  if (!f || typeof f !== "object" || typeof f.answer !== "string" || !f.answer.trim() || !ASK_STATUS.includes(f.status as string)) return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { answer: f.answer.trim(), client_text: typeof f.client_text === "string" && f.client_text.trim() ? f.client_text.trim() : null, piece_ids: strings(f.piece_ids),
    status: f.status as string, fact_keys: [...new Set(strings(f.fact_keys))].filter((k) => ASK_FACTS.includes(k)), show_all: f.show_all === true };
}

// ------------------------------------------------------------------ the actions
async function handle(body: Record<string, unknown>) {
  const action = str(body.action, 40);

  if (action === "health") {
    await select("cat_import_runs?select=id&limit=1");
    return { ok: true, claude: !!claudeKey() };
  }

  if (action === "status") {
    const s = await sessionOf(body.token, "catalogue");
    const r = await rpc("ast_status", { p_actor: s.name });
    const on = r?.on === true && !!claudeKey();
    return { on, left: on ? Number(r.left) || 0 : 0 };
  }

  if (action === "ask") {
    const s = await sessionOf(body.token, "catalogue");
    const { usd: _u, ms: _m, lookups: _l, ...answer } = await answerQuestion({ actor: s.name, conversation: conversationOf(body.conversation), lang: langOf(body.lang),
      question: questionOf(body.question), model_id: body.model_id, variant_id: body.variant_id });
    return answer;
  }

  if (action === "feedback") {
    const s = await sessionOf(body.token, "catalogue");
    if (typeof body.id !== "number" || !Number.isSafeInteger(body.id) || body.id < 1) throw new HttpErr(400, "Say which answer.", "id");
    if (typeof body.helpful !== "boolean") throw new HttpErr(400, "Say whether it helped.", "helpful");
    const said = str(body.text, 1000);
    return { ok: await rpc("ast_feedback", { p_id: body.id, p_actor: s.name, p_helpful: body.helpful, p_text: said ? typed(said) : null }) === true };
  }

  if (action === "question_run") {
    const key = str(body.run_key, 200), refused = "That key is not valid or has expired.";
    if (!key || key.length < 32) throw new HttpErr(401, refused);
    const [made] = await select(`cat_import_tokens?token_hash=eq.${await sha256hex(key)}&purpose=eq.assistant_run&expires_at=gt.${new Date().toISOString()}&select=created_at`) ?? [];
    if (!made) throw new HttpErr(401, refused);
    const model = str(body.model, 60) ?? "";
    if (!Object.hasOwn(ASK_MODELS, model)) throw new HttpErr(400, "Unknown model.", "model");
    const asked = await select(`ast_log?actor=eq.question_run&at=gte.${encodeURIComponent(made.created_at)}&select=id&limit=${RUN_QUESTIONS}`);
    if (asked?.length >= RUN_QUESTIONS) throw new HttpErr(429, `A key is good for ${RUN_QUESTIONS} questions.`, "limit");
    return await answerQuestion({ actor: "question_run", conversation: crypto.randomUUID(), lang: langOf(body.lang), question: questionOf(body.question), runModel: model });
  }

  throw new HttpErr(400, `Unknown action: ${action}`);
}

// What a fault is called in the log: our own words, or only the kind of a fault that is not ours.
const faultOf = (e: unknown) => (e instanceof HttpErr ? e.message : e instanceof Error ? e.name : "unknown");

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  if (originOf(req) === "foreign") return json({ error: OPEN_FROM_PAGE }, 403, cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405, cors);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "Too large." }, 413, cors);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Body must be a JSON object." }, 400, cors);
  } catch {
    return json({ error: "Body must be JSON." }, 400, cors);
  }
  try {
    return json(await handle(body), 200, cors);
  } catch (e) {
    if (e instanceof HttpErr && e.status !== 500) return json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status, cors);
    console.error("assistant-api failure:", faultOf(e));
    return json({ error: "Something went wrong on the server.", code: "server" }, 500, cors);
  }
});
