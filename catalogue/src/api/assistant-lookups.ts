// The assistant's four searches: what Claude may read of the Catalogue. Every result is built here from the allowed fields by
// name, and the database is asked for no other column, so a field that is added to a table later stays where it is. Never in
// a result: buyers, clients, reservations, damage, the reason a piece is not offered, notes on a colour, conflicts, sources,
// receipt names, serial numbers. Read only: nothing here writes, the caches are left to the page's own calls to rebuild.
// Top-level names start with "lk" (the tests join the service's files into one script).
import { FilterInputError, normaliseFilterRequest } from "./filter-v2.ts";
import { ASK_FACTS, ASK_SORTS } from "./assistant-prompt.ts";

type LkRow = Record<string, unknown>;
export type LkDb = { select: (path: string) => Promise<LkRow[]>; rpc: (fn: string, args: LkRow) => Promise<unknown> };
// doubts: the designs that the conditions found only through facts that are not confirmed, with the keys of those facts.
export type LkFind = { filters: LkRow; total: number; ids: string[]; doubts: Record<string, string[]> };
// What the searches of one question have found. opened: the designs whose facts were read. states: of each design the states
// of its facts, all of an opened one, else only the doubtful ones a search matched on. allowed: the texts an answer's figures
// may come from; sure: the same without what is not confirmed, which is in doubtful; names: references and names.
export type LkSeen = { found: Set<string>; opened: Set<string>; finds: LkFind[]; states: Map<string, Map<string, string[]>>; allowed: string[]; sure: string[]; doubtful: { key: string; text: string }[]; names: string[] };
export const lkSeen = (): LkSeen => ({ found: new Set(), opened: new Set(), finds: [], states: new Map(), allowed: [], sure: [], doubtful: [], names: [] });
export const lkDoubt = (state: unknown) => state === "unconfirmed" || state === "conflict";

const LK_ROWS = 8;
const LK_STATES = ["confirmed", "colibri_only", "unconfirmed", "conflict"];
const LK_SIZED = ["ring", "necklace", "bracelet"];
// The words that make a fact's value a metal or a stone of the filter: the patterns of cat_rebuild_facets_v2 (compared by the tests).
const LK_METALS: Record<string, string> = {
  white_gold: "(white|белое)\\s*(gold|золото)|\\bwg\\b", yellow_gold: "(yellow|жёлтое|желтое)\\s*(gold|золото)|\\byg\\b", rose_gold: "(rose|red|pink|розовое|красное)\\s*(gold|золото)|\\b(pg|rg)\\b|5n|4n",
  platinum: "platinum|платин", silver: "silver|серебр|\\b925\\b", steel: "steel|сталь", titanium: "titan|титан", ceramic: "ceramic|керамик", carbon: "carbon|карбон", aluminium: "alumin|алюмин",
  rubber: "rubber|каучук", leather: "leather|calf|alligator|кожа", gold: "gold|золот",
};
const LK_STONES: Record<string, string> = {
  diamond: "diamond|бриллиант|алмаз", lab_diamond: "lab-grown|lab grown|лаборатор", sapphire: "sapphire|сапфир", emerald: "emerald|изумруд", ruby: "ruby|rubies|рубин", rubellite: "rubellite|рубел",
  tsavorite: "tsavorite|цаворит", tanzanite: "tanzanite|танзанит", topaz: "topaz|топаз", amethyst: "amethyst|аметист", pearl: "(?<!mother.of.)pearl|жемчуг", mother_of_pearl: "mother.of.pearl|перламутр|abalone",
  opal: "\\bopal(?!escent)|опал(?!есц)", turquoise: "turquoise|бирюз", malachite: "malachite|малахит", lapis: "lapis|лазурит", onyx: "onyx|оникс", agate: "agate|агат", crystal: "crystal|кристал|opalescent|опалесц",
};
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
function lkDesign(m: LkRow, price: { min: unknown; max: unknown }, availability = lkAvailability(m)): LkRow {
  return {
    model_id: m.model_id, article: lkText(m.article), brand: lkText(m.brand), collection: lkText(m.collection), model_name: lkText(m.model_name), name_en: lkText(m.name_en), name_ru: lkText(m.name_ru),
    category: lkText(m.category), retail_category: lkText(m.retail_category), gender: lkText(m.gender), availability,
    price_min_uzs: lkNum(price.min), price_max_uzs: lkNum(price.max), is_new: m.is_new === true ? true : undefined,
  };
}
// The same result as the text the answer's figures are checked against: without prices (an answer has none), ids, and what
// Claude itself had asked for.
const lkCheckable = (x: unknown) => JSON.stringify(x, (k, v) => (["price_min_uzs", "price_max_uzs", "model_id", "asked", "sizes_not_on_file"].includes(k) ? undefined : v));
// And without what is not confirmed. Left out too, as they cannot confirm a fact: a description, and the counts of designs and pieces.
const lkSure = (x: unknown) => JSON.stringify(JSON.parse(lkCheckable(x)), (k, v) => (k.startsWith("description_") || k === "total" || k === "pieces_without_size" || lkDoubt(v?.state) ? undefined : v));
const lkNamed = (seen: LkSeen, m: LkRow) => { for (const x of [m.article, m.model_name]) if (lkText(x)) seen.names.push(x as string); };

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
// The designs of earlier answers: their references and names, for the check of the prices. Not told to Claude.
export async function lkEarlier(db: LkDb, seen: LkSeen, ids: string[]): Promise<void> {
  for (const m of (await lkModels(db, lkUnique(ids.filter(lkIsId)))).values()) lkNamed(seen, m);
}
// The piece on the person's screen, as Claude is told of it: enough to know which one is meant, and nothing to rest an answer on.
export async function lkOnScreen(db: LkDb, seen: LkSeen, model: unknown, variant: unknown): Promise<LkRow | null> {
  if (!lkIsId(model)) return null;
  const m = (await lkModels(db, [model])).get(model);
  if (!m) return null;
  const v = lkIsId(variant) ? (await db.select(`cat_variants?variant_id=eq.${encodeURIComponent(variant)}&model_id=eq.${encodeURIComponent(model)}&select=${LK_COLOUR}`))[0] : undefined;
  const piece = { model_id: model, article: lkText(m.article), brand: lkText(m.brand), retail_category: lkText(m.retail_category), colour_en: lkText(v?.colour_name_en), colour_ru: lkText(v?.colour_name_ru) };
  seen.found.add(model);
  lkNamed(seen, m);
  seen.allowed.push(lkCheckable(piece));
  seen.sure.push(lkCheckable(piece));
  return piece;
}

// The number of a certificate is one stone's: it stays in the house, and Claude is told who gave the certificate. A word goes
// with five digits or more in it, also with letters between them or when they are written in groups. What is left without a name
// says only that there is one. A value with no such number stays as it is written.
const LK_NUMBERED = /\S*\d(?:(?:[\p{L}\-./_\u2010-\u2015]*|[\s\-./_\u2010-\u2015]*)\d){4,}\S*/gu;
function lkFactText(key: unknown, v: unknown): string | undefined {
  const text = lkText(v);
  if (key !== "certificate" || !text || text.search(LK_NUMBERED) < 0) return text;
  const left = text.replace(LK_NUMBERED, " ").replace(/\s+/g, " ").replace(/(?:(?<!\p{L})(?:no|nr|number|номер)|[№#.,:;/()\s-])+$/iu, "").trim();
  return /\p{L}/u.test(left) ? left : "on file";
}

async function lkOpen(db: LkDb, seen: LkSeen, ids: string[]): Promise<LkRow[]> {
  const models = await lkModels(db, ids.filter(lkIsId));
  const there = ids.filter((id) => models.has(id));
  const colours = there.length ? await db.select(`cat_variants?model_id=in.${lkIn(there)}&select=${LK_COLOUR}&order=sort_order,variant_id`) : [];
  // design by design, as in lkDoubts: one answer of the database holds only so many rows, and says nothing of those it leaves out
  const each = async (read: (own: string) => string) => (await Promise.all(there.map((id) => colours.filter((v) => v.model_id === id).map((v) => v.variant_id as string))
    .filter((own) => own.length).map((own) => db.select(read(lkIn(own)))))).flat();
  const [pieces, attrs] = await Promise.all([
    each((own) => `cat_live_pieces?variant_id=in.${own}&select=variant_id,size&order=size.asc.nullslast`),
    each((own) => `cat_attributes?variant_id=in.${own}&key=in.${lkIn([...ASK_FACTS, "description_en"])}&select=variant_id,key,value,flag&order=variant_id,key`),
  ]);
  const facts = attrs.filter((a) => ASK_FACTS.includes(a.key as string) && LK_STATES.includes(a.flag as string) && lkText(a.value));
  // the English description as the design page takes it: the attribute first, then the column
  const described = new Map(attrs.filter((a) => a.key === "description_en").map((a) => [a.variant_id, a.value]));
  // the Russian for values written in English, as on the design page
  const english = lkUnique(facts.map((a) => a.value as string).filter((x) => /[A-Za-z]/.test(x)));
  const ru = new Map((english.length ? await db.rpc("cat_ru_for", { vals: english }) as LkRow[] ?? [] : []).map((r) => [r.en, r.ru]));
  return ids.map((id) => {
    const m = models.get(id);
    if (!m) return { model_id: id, error: "Not in the Catalogue." };
    seen.found.add(id);
    seen.opened.add(id);
    lkNamed(seen, m);
    const sized = LK_SIZED.includes(m.retail_category as string);
    const states = new Map<string, string[]>();
    seen.states.set(id, states);
    const out = {
      ...lkDesign(m, { min: m.list_price_min_uzs, max: m.list_price_max_uzs }),
      colours: colours.filter((v) => v.model_id === id).map((v) => ({ v, here: pieces.filter((p) => p.variant_id === v.variant_id) })).map(({ v, here }) => ({
        colour_en: lkText(v.colour_name_en), colour_ru: lkText(v.colour_name_ru), availability: lkAvailability(v),
        sizes_in_stock: lkUnique(here.map((p) => lkText(p.size)).filter(Boolean)),
        pieces_without_size: sized ? here.filter((p) => !lkText(p.size)).length || undefined : undefined,
        description_en: lkText(described.get(v.variant_id)) ?? lkText(v.description_en), description_ru: lkText(v.description_ru),
        facts: facts.filter((a) => a.variant_id === v.variant_id).map((a) => {
          states.set(a.key as string, [...(states.get(a.key as string) ?? []), a.flag as string]);
          const fact = { key: a.key, value: lkFactText(a.key, a.value), ru: lkFactText(a.key, ru.get(a.value)), state: a.flag };
          if (lkDoubt(a.flag)) seen.doubtful.push({ key: a.key as string, text: JSON.stringify([fact.value, fact.ru]) });
          return fact;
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
// A ring recorded as a range (52-54) is found by every size in it.
function lkInRange(range: string, x: string): boolean {
  const ends = range.match(/^\s*(\d+(?:[.,]\d+)?)\s*[-\u2010-\u2015]\s*(\d+(?:[.,]\d+)?)\s*$/)?.slice(1).map((n) => Number(n.replace(",", "."))), size = lkSizeKey(x);
  return !!ends && /^\d+(\.\d+)?$/.test(size) && ends[0] <= Number(size) && Number(size) <= ends[1];
}

// The filter takes a fact's value whatever its state. So for each design found: the keys of the facts that are not confirmed and
// that a condition rests on. A condition is safe when a sure fact fits it as well. Where no fact fits, a metal is known from
// the design's own columns: then the facts in doubt about the main metal or stone count.
const LK_MAIN = ["metal", "metal_colour", "case_material", "stones", "centre_stone_type", "gem_set"];
async function lkDoubts(db: LkDb, rows: LkRow[], models: Map<string, LkRow>, f: LkRow): Promise<Record<string, string[]>> {
  const any = (patterns: string[]) => { const re = patterns.length ? new RegExp(patterns.join("|"), "u") : null; return (v: string) => !!re?.test(v); };
  const of = (k: string) => f[k] as string[];
  const conditions: { keys: string[]; fits: (value: string) => boolean }[] = [];
  if (of("materials").length) conditions.push({ keys: ["metal", "metal_colour", "fineness", "case_material", "bezel_material"], fits: any(of("materials").map((k) => LK_METALS[k])) });
  if (of("stone_types").length || f.stone_presence) {
    const patterns = of("stone_types").length ? of("stone_types").map((k) => LK_STONES[k]) : f.stone_presence === "with_stones" ? Object.values(LK_STONES)
      : f.stone_presence === "without_stones" ? ["^\\s*(none|no stones|without stones|без камней|нет камней)\\s*$"] : [];
    conditions.push({ keys: ["stones", "centre_stone_type", "gem_set", "natural_or_lab"], fits: any(patterns) });
  }
  if (of("movements").length) conditions.push({ keys: ["movement_type"], fits: (v) => of("movements").includes(v) });
  if (of("genders").length) conditions.push({ keys: ["gender"], fits: (v) => of("genders").includes(v) });
  // a word of a reference or a name rests on no fact
  const wordsOf = (m: LkRow) => {
    const named = [m.model_id, m.article, m.brand, m.collection, m.model_name, m.category, m.retail_category].map((x) => lkText(x) ?? "").join(" ").toLowerCase();
    return lkUnique((f.q as string).toLowerCase().split(/\s+/)).filter((w) => w && !named.includes(w));
  };
  const asked = rows.map((x) => ({ id: x.model_id as string, matched: (x.matched_variant_ids ?? []) as string[], words: wordsOf(models.get(x.model_id as string) as LkRow) })).filter((x) => conditions.length || x.words.length);
  if (!asked.length) return {};
  const colours = await db.select(`cat_variants?model_id=in.${lkIn(asked.map((x) => x.id))}&select=variant_id,model_id`);
  // design by design: together they could be more rows than one answer of the database holds
  const found = await Promise.all(asked.map(async ({ id, matched, words }) => {
    const mine = colours.filter((v) => v.model_id === id).map((v) => v.variant_id as string);
    const keys = words.length ? ASK_FACTS : lkUnique(conditions.flatMap((c) => c.keys));
    const facts = (mine.length ? await db.select(`cat_attributes?variant_id=in.${lkIn(mine)}&key=in.${lkIn(keys)}&select=variant_id,key,value,flag`) : []).filter((a) => keys.includes(a.key as string));
    const rests = (own: LkRow[], fits: (value: string) => boolean, main: string[]) => {
      const hits = own.filter((a) => fits(String(a.value).trim().toLowerCase()));
      if (hits.some((a) => !lkDoubt(a.flag))) return [];
      return (hits.length ? hits : own.filter((a) => main.includes(a.key as string))).filter((a) => lkDoubt(a.flag));
    };
    const doubtful = [
      ...conditions.flatMap((c) => mine.filter((v) => matched.includes(v)).flatMap((v) => rests(facts.filter((a) => a.variant_id === v && c.keys.includes(a.key as string)), c.fits, LK_MAIN))),
      ...words.flatMap((w) => rests(facts, (value) => value.includes(w), [])),   // the filter looks for a word in all colours together
    ];
    return { id, doubtful };
  }));
  return Object.fromEntries(found.filter((x) => x.doubtful.length).map((x) => [x.id, x.doubtful.map((a) => a.key as string)]));
}

// The sizes, as they are recorded, through which a condition of sizes found each design: "52-54" for 53. From the rows the filter itself
// searches, by its own availability and price. A piece that is held has the origin "label" there and is not asked for.
async function lkMatchedSizes(db: LkDb, rows: LkRow[], f: LkRow): Promise<Record<string, string[]>> {
  const keys = f.sizes as string[], of = (x: LkRow) => (x.matched_variant_ids ?? []) as string[], variants = lkUnique(rows.flatMap(of));
  if (!keys.length || !variants.length) return {};
  const there = await db.select(`cat_filter_candidates_v2?variant_id=in.${lkIn(variants)}&size_key=in.${lkIn(keys)}&origin=in.${lkIn(["boutique", "transit", "historical"])}&select=variant_id,size_key,size_meta,price,availability:c->availability`);
  const min = lkNum(f.price_min_uzs), max = lkNum(f.price_max_uzs);
  const fits = there.filter((p) => {
    const price = lkNum(p.price);
    return p.size_meta && ((p.availability ?? []) as unknown[]).includes(f.availability) && (min === undefined || (price !== undefined && price >= min)) && (max === undefined || (price !== undefined && price <= max));
  });
  return Object.fromEntries(rows.map((x) => [x.model_id as string, lkUnique(fits.filter((p) => of(x).includes(p.variant_id as string)).map((p) => lkSizeLabel(p.size_meta as LkRow))).sort((a, b) => parseFloat(a) - parseFloat(b) || (a < b ? -1 : 1))]));
}

async function lkFindPieces(db: LkDb, seen: LkSeen, input: LkRow): Promise<LkRow> {
  const list = (k: string) => (Array.isArray(input[k]) ? lkUnique((input[k] as unknown[]).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim())) : []);
  const askedBrands = list("brands"), askedSizes = list("sizes"), types = list("types");
  const sized = types.length ? LK_SIZED.filter((t) => types.includes(t)) : LK_SIZED;
  let brands: string[] = [], sizes: string[] = [], odd: string[] = [];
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
      const fits = (m: LkRow, x: string) => (lkSizeKey(String(m.value)) === lkSizeKey(x) || (m.product_type === "ring" && lkInRange(String(m.value), x))) && (!/cm|см/i.test(x) || m.unit === "cm");
      const keysOf = (x: string) => known.filter((o) => fits(o.metadata as LkRow, x)).map((o) => o.value as string);
      odd = askedSizes.filter((x) => !keysOf(x).length);
      if (odd.length === askedSizes.length) return { error: "The Catalogue has no such size.", asked: odd, sizes: lkUnique(known.map((o) => lkSizeLabel(o.metadata as LkRow))).sort((a, b) => parseFloat(a) - parseFloat(b) || (a < b ? -1 : 1)) };
      sizes = lkUnique(askedSizes.flatMap(keysOf));
    }
  }
  if (input.sort !== undefined && !ASK_SORTS.includes(input.sort as string)) throw new FilterInputError("Invalid sort.");
  const price = (k: string) => { const n = lkNum(input[k]); return n === undefined ? null : Math.round(n); };
  // one row per design, as the page asks; no reason and no label of a held piece is asked for, so none can come
  const request = normaliseFilterRequest({
    action: "list", filter_version: 2, limit: LK_ROWS, folds: true, sort: input.sort,
    filters: {
      q: typeof input.q === "string" ? input.q : "", brands, types, sizes, materials: list("materials"), stone_types: list("stone_types"), genders: list("genders"), movements: list("movements"), stone_presence: input.stone_presence ?? null,
      price_min_uzs: price("price_min_uzs"), price_max_uzs: price("price_max_uzs"), availability: input.availability ?? "all",
    },
  });
  const r = await db.rpc("cat_filter_v2", { p_request: request }) as { total?: number; rows?: LkRow[] } | null;
  const found = (r?.rows ?? []).slice(0, LK_ROWS), total = Number(r?.total) || 0;
  const models = await lkModels(db, found.map((x) => x.model_id as string));
  const rows = found.filter((x) => models.has(x.model_id as string));
  const [doubts, matched] = await Promise.all([lkDoubts(db, rows, models, request.filters), lkMatchedSizes(db, rows, request.filters)]);
  // price and availability are the filter's: of the pieces that match (a size may be on its way while others are here), in all the
  // versions of the design together, while the row names one of them
  const designs = rows.map((x) => {
    const id = x.model_id as string, m = models.get(id) as LkRow, at = (x.eligible_availability ?? {}) as LkRow;
    lkNamed(seen, m);
    return { ...lkDesign(m, { min: x.price_min_uzs, max: x.price_max_uzs }, lkAvailability({ in_stock: at.boutique, qty_transit: at.transit === true ? 1 : 0, to_order: at.order })), matched_sizes: matched[id]?.length ? matched[id] : undefined, match_not_confirmed: doubts[id] && lkUnique(doubts[id]) };
  });
  const ids = rows.map((x) => x.model_id as string);
  ids.forEach((id) => seen.found.add(id));
  // an opened design has the states of all its facts already
  for (const [id, keys] of Object.entries(doubts)) if (!seen.opened.has(id)) seen.states.set(id, new Map([...(seen.states.get(id) ?? []), ...keys.map((k): [string, string[]] => [k, ["unconfirmed"]])]));
  if (total > 0) seen.finds.push({ filters: request.filters, total, ids, doubts });
  const ignored = lkUnique([...request.adjustments.map((a) => a.field), ...(askedSizes.length && !sized.length ? ["sizes"] : [])]);
  return { total, designs, ...(ignored.length ? { ignored_conditions: ignored } : {}), ...(odd.length ? { sizes_not_on_file: odd } : {}) };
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
  if (!out.error) seen.sure.push(lkSure(out));
  return out;
}
