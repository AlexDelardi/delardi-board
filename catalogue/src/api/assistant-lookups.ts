// The assistant's four searches: what Claude may read of the Catalogue. Every result is built here from the allowed fields by
// name, and the database is asked for no other column, so a field that is added to a table later stays where it is. Never in
// a result: buyers, clients, reservations, damage, the reason a piece is not offered, notes on a colour, conflicts, sources,
// receipt names, serial numbers. Read only: nothing here writes, the caches are left to the page's own calls to rebuild.
// Top-level names start with "lk" (the tests join the service's files into one script).
import { FilterInputError, normaliseFilterRequest } from "./filter-v2.ts";
import { ASK_FACTS } from "./assistant-prompt.ts";

type LkRow = Record<string, unknown>;
export type LkDb = { select: (path: string) => Promise<LkRow[]>; rpc: (fn: string, args: LkRow) => Promise<unknown> };
export type LkFind = { filters: LkRow; total: number; ids: string[] };
// What the searches of one question have found. allowed: the texts an answer's figures may come from.
export type LkSeen = { found: Set<string>; finds: LkFind[]; states: Map<string, Map<string, string[]>>; allowed: string[] };
export const lkSeen = (): LkSeen => ({ found: new Set(), finds: [], states: new Map(), allowed: [] });

const LK_ROWS = 8;
const LK_STATES = ["confirmed", "colibri_only", "unconfirmed", "conflict"];
const LK_SIZED = ["ring", "necklace", "bracelet"];
const LK_MODEL = "model_id,article,brand,collection,model_name,name_en,name_ru,category,retail_category,gender,in_stock,qty_transit,to_order,list_price_min_uzs,list_price_max_uzs,is_new";
const LK_COLOUR = "variant_id,model_id,colour_name_en,colour_name_ru,in_stock,qty_transit,to_order,description_en,description_ru";

// ---- small helpers ----
const lkIn = (xs: string[]) => encodeURIComponent(`(${xs.map((x) => `"${x.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`);
const lkIsId = (v: unknown): v is string => typeof v === "string" && v.length <= 80 && /^[^\s"'\\]+$/u.test(v);
const lkText = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const lkNum = (v: unknown): number | undefined => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
const lkFold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d]+/gu, "");
const lkUnique = <T>(xs: T[]): T[] => [...new Set(xs)];

// Where a design or a colour can be had. A sold one and one whose pieces are all held read the same, with no reason.
function lkAvailability(r: LkRow): string[] {
  const at = [r.in_stock === true ? "in_boutique" : "", Number(r.qty_transit) > 0 ? "in_transit" : "", r.to_order === true ? "to_order" : ""].filter(Boolean);
  return at.length ? at : ["not_available_now"];
}
// The allowed fields of a design, and no other. An empty one is left out: it is not on file (JSON drops undefined).
function lkDesign(m: LkRow, price: { min: unknown; max: unknown }): LkRow {
  return {
    model_id: m.model_id, article: lkText(m.article), brand: lkText(m.brand), collection: lkText(m.collection), model_name: lkText(m.model_name), name_en: lkText(m.name_en), name_ru: lkText(m.name_ru),
    category: lkText(m.category), retail_category: lkText(m.retail_category), gender: lkText(m.gender), availability: lkAvailability(m),
    price_min_uzs: lkNum(price.min), price_max_uzs: lkNum(price.max), is_new: m.is_new === true ? true : undefined,
  };
}
// The same result as the text the answer's figures are checked against: without prices (an answer has none), ids, and what
// Claude itself had asked for.
const lkCheckable = (x: unknown) => JSON.stringify(x, (k, v) => (["price_min_uzs", "price_max_uzs", "model_id", "asked"].includes(k) ? undefined : v));

// ---- the designs ----
// Hidden designs are never returned: not by the filter, and not by an id somebody still remembers.
async function lkModels(db: LkDb, ids: string[]): Promise<Map<string, LkRow>> {
  const rows = ids.length ? await db.select(`cat_models?model_id=in.${lkIn(ids)}&hidden=is.false&select=${LK_MODEL}`) : [];
  return new Map(rows.map((m) => [m.model_id as string, m]));
}
// Which of these ids are still in the Catalogue, in their order.
export async function lkStill(db: LkDb, ids: string[]): Promise<string[]> {
  const there = await lkModels(db, ids);
  return ids.filter((id) => there.has(id));
}
// The piece on the person's screen, as Claude is told of it: enough to know which one is meant, and nothing to rest an answer on.
export async function lkOnScreen(db: LkDb, seen: LkSeen, model: unknown, variant: unknown): Promise<LkRow | null> {
  if (!lkIsId(model)) return null;
  const m = (await lkModels(db, [model])).get(model);
  if (!m) return null;
  const v = lkIsId(variant) ? (await db.select(`cat_variants?variant_id=eq.${encodeURIComponent(variant)}&model_id=eq.${encodeURIComponent(model)}&select=${LK_COLOUR}`))[0] : undefined;
  const piece = { model_id: model, article: lkText(m.article), brand: lkText(m.brand), colour_en: lkText(v?.colour_name_en), colour_ru: lkText(v?.colour_name_ru) };
  seen.found.add(model);
  seen.allowed.push(lkCheckable(piece));
  return piece;
}

async function lkOpen(db: LkDb, seen: LkSeen, ids: string[]): Promise<LkRow[]> {
  const models = await lkModels(db, ids.filter(lkIsId));
  const there = ids.filter((id) => models.has(id));
  const colours = there.length ? await db.select(`cat_variants?model_id=in.${lkIn(there)}&select=${LK_COLOUR}&order=sort_order,variant_id`) : [];
  const vids = colours.map((v) => v.variant_id as string);
  const [pieces, attrs] = vids.length ? await Promise.all([
    db.select(`cat_live_pieces?variant_id=in.${lkIn(vids)}&select=variant_id,size&order=size.asc.nullslast`),
    db.select(`cat_attributes?variant_id=in.${lkIn(vids)}&key=in.${lkIn(ASK_FACTS)}&select=variant_id,key,value,flag&order=variant_id,key`),
  ]) : [[], []];
  const facts = attrs.filter((a) => ASK_FACTS.includes(a.key as string) && LK_STATES.includes(a.flag as string) && lkText(a.value));
  // the Russian for values written in English, as on the design page
  const english = lkUnique(facts.map((a) => a.value as string).filter((x) => /[A-Za-z]/.test(x)));
  const ru = new Map((english.length ? await db.rpc("cat_ru_for", { vals: english }) as LkRow[] ?? [] : []).map((r) => [r.en, r.ru]));
  return ids.map((id) => {
    const m = models.get(id);
    if (!m) return { model_id: id, error: "Not in the Catalogue." };
    seen.found.add(id);
    const states = new Map<string, string[]>();
    seen.states.set(id, states);
    const out = {
      ...lkDesign(m, { min: m.list_price_min_uzs, max: m.list_price_max_uzs }),
      colours: colours.filter((v) => v.model_id === id).map((v) => ({
        colour_en: lkText(v.colour_name_en), colour_ru: lkText(v.colour_name_ru), availability: lkAvailability(v),
        sizes_in_stock: lkUnique(pieces.filter((p) => p.variant_id === v.variant_id).map((p) => lkText(p.size)).filter(Boolean)),
        description_en: lkText(v.description_en), description_ru: lkText(v.description_ru),
        facts: facts.filter((a) => a.variant_id === v.variant_id).map((a) => {
          states.set(a.key as string, [...(states.get(a.key as string) ?? []), a.flag as string]);
          return { key: a.key, value: a.value, ru: lkText(ru.get(a.value)), state: a.flag };
        }),
      })),
    };
    return out;
  });
}

// ---- finding ----
type LkOption = { value: unknown; metadata?: LkRow | null };
// The brands and sizes there are, from the filter's own ready answer.
async function lkOptions(db: LkDb): Promise<(key: string) => LkOption[]> {
  const r = await db.rpc("cat_filter_v2", { p_request: normaliseFilterRequest({ action: "facets", filter_version: 2, filters: {} }) }) as { facets?: { key: string; options?: LkOption[] }[] } | null;
  return (key) => r?.facets?.find((f) => f.key === key)?.options ?? [];
}
const lkSizeLabel = (m: LkRow) => `${m.value}${m.unit ? " " + m.unit : ""}`;
const lkSizeKey = (s: string) => s.toLowerCase().replace(",", ".").replace(/size|размер|cm|см|\s/g, "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

async function lkFindPieces(db: LkDb, seen: LkSeen, input: LkRow): Promise<LkRow> {
  const list = (k: string) => (Array.isArray(input[k]) ? lkUnique((input[k] as unknown[]).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim())) : []);
  const askedBrands = list("brands"), askedSizes = list("sizes"), types = list("types");
  const sized = types.length ? LK_SIZED.filter((t) => types.includes(t)) : LK_SIZED;
  let brands: string[] = [], sizes: string[] = [];
  if (askedBrands.length || (askedSizes.length && sized.length)) {
    const options = await lkOptions(db);
    const names = options("brands").map((o) => o.value).filter((x): x is string => typeof x === "string");
    const brandOf = (x: string) => {
      const w = lkFold(x), same = names.filter((n) => lkFold(n) === w), near = w.length > 2 ? names.filter((n) => lkFold(n).includes(w)) : [];
      return same.length ? same : near.length === 1 ? near : [];
    };
    const strange = askedBrands.filter((x) => !brandOf(x).length);
    if (strange.length) return { error: "The Catalogue has no such brand.", asked: strange, brands: names };
    brands = lkUnique(askedBrands.flatMap(brandOf));
    if (askedSizes.length && sized.length) {
      const known = options("sizes").filter((o) => o.metadata && sized.includes(o.metadata.product_type as string));
      // "18 cm" is a length, never a ring
      const keysOf = (x: string) => known.filter((o) => { const m = o.metadata as LkRow; return lkSizeKey(String(m.value)) === lkSizeKey(x) && (!/cm|см/i.test(x) || m.unit === "cm"); }).map((o) => o.value as string);
      const odd = askedSizes.filter((x) => !keysOf(x).length);
      if (odd.length) return { error: "The Catalogue has no such size.", asked: odd, sizes: lkUnique(known.map((o) => lkSizeLabel(o.metadata as LkRow))).sort((a, b) => parseFloat(a) - parseFloat(b) || (a < b ? -1 : 1)) };
      sizes = lkUnique(askedSizes.flatMap(keysOf));
    }
  }
  const price = (k: string) => { const n = lkNum(input[k]); return n === undefined ? null : Math.round(n); };
  // one row per design, as the page asks; no reason and no label of a held piece is asked for, so none can come
  const request = normaliseFilterRequest({
    action: "list", filter_version: 2, limit: LK_ROWS, folds: true,
    filters: {
      q: typeof input.q === "string" ? input.q : "", brands, types, sizes, materials: list("materials"), stone_types: list("stone_types"), stone_presence: input.stone_presence ?? null,
      price_min_uzs: price("price_min_uzs"), price_max_uzs: price("price_max_uzs"), availability: input.availability ?? "all",
    },
  });
  const r = await db.rpc("cat_filter_v2", { p_request: request }) as { total?: number; rows?: LkRow[] } | null;
  const rows = (r?.rows ?? []).slice(0, LK_ROWS), total = Number(r?.total) || 0;
  const models = await lkModels(db, rows.map((x) => x.model_id as string));
  // the price is the filter's: of the pieces that match, not of the whole design
  const designs = rows.filter((x) => models.has(x.model_id as string)).map((x) => lkDesign(models.get(x.model_id as string) as LkRow, { min: x.price_min_uzs, max: x.price_max_uzs }));
  const ids = designs.map((d) => d.model_id as string);
  ids.forEach((id) => seen.found.add(id));
  if (total > 0) seen.finds.push({ filters: request.filters, total, ids });
  const ignored = lkUnique([...request.adjustments.map((a) => a.field), ...(askedSizes.length && !sized.length ? ["sizes"] : [])]);
  return { total, designs, ...(ignored.length ? { ignored_conditions: ignored } : {}) };
}

// ---- one search ----
// The answer for Claude. A question it put wrongly is answered with what is wrong; a fault of the database is thrown.
export async function lkRun(db: LkDb, seen: LkSeen, name: string, given: unknown): Promise<LkRow> {
  const input = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as LkRow;
  let out: LkRow;
  if (name === "find_pieces") {
    try { out = await lkFindPieces(db, seen, input); } catch (e) {
      if (!(e instanceof FilterInputError)) throw e;
      out = { error: e.message };
    }
  } else if (name === "open_piece") {
    out = lkIsId(input.model_id) ? (await lkOpen(db, seen, [input.model_id]))[0] : { error: "Give one model_id." };
  } else if (name === "compare_pieces") {
    const ids = Array.isArray(input.model_ids) ? lkUnique(input.model_ids) : [];
    out = ids.length >= 2 && ids.length <= 3 && ids.every(lkIsId) ? { designs: await lkOpen(db, seen, ids as string[]) } : { error: "Give two or three different model_id values." };
  } else if (name === "read_note") {
    const n = typeof input.key === "string" && input.key.length <= 80 ? (await db.select(`ast_notes?key=eq.${encodeURIComponent(input.key)}&approved=is.true&select=key,title,body_en,body_ru`))[0] : undefined;
    out = n ? { key: n.key, title: n.title, body_en: lkText(n.body_en), body_ru: lkText(n.body_ru) } : { error: "There is no such note." };
  } else out = { error: "There is no such search." };
  seen.allowed.push(lkCheckable(out));
  return out;
}
