// The assistant's guardrails, pure (no Deno, no fetch, no imports): what is hidden from a person's text, and which figures
// and prices of an answer have no source. Checked by qa/assistant.cjs, which joins the service's files into one script:
// helpers here start with "chk" so that no top-level name is taken twice.

const CHK_SP = "[ \\u00a0\\u202f\\u2009]"; // plain, no-break, narrow no-break, thin
const CHK_DASH = "[-\\u2010-\\u2015]";

// ---- masking ----
const CHK_EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu;
const CHK_CLIENT = /(?<![\p{L}\d])DLD[- ]?\d+/giu;
// any run of digits with the marks a phone number is written with; chkIsPhone decides. Never starts inside a reference.
const CHK_RUN = new RegExp(`(?:\\+${CHK_SP}?|(?<![\\p{L}\\d]|\\p{L}-))\\(?\\d+(?:\\)?(?:${CHK_SP}?${CHK_DASH}${CHK_SP}?|${CHK_SP}|\\.)?\\(?\\d+)*`, "gu");
// the two shapes found even with other figures beside them: an Uzbek number with its country code, and 123 45 67 after an operator's code
const CHK_PHONE = new RegExp(`(?<![\\p{L}\\d]|\\p{L}-)(?:\\+?998[ \\u00a0\\u202f-]?\\(?\\d{2}\\)?[ \\u00a0\\u202f-]?\\d{3}[ \\u00a0\\u202f-]?\\d{2}[ \\u00a0\\u202f-]?\\d{2}`
  + `|(?:(?:\\+7|8)[ \\u00a0\\u202f-]?)?\\(?\\d{2,3}\\)?[ \\u00a0\\u202f.-]\\d{3}[ \\u00a0\\u202f.-]\\d{2}[ \\u00a0\\u202f.-]\\d{2})(?!\\d)`, "gu");

function chkIsPhone(run: string): boolean {
  const groups = run.match(/\d+/g) as string[], lens = groups.map((g) => g.length).join(","), digits = groups.join(""), n = digits.length;
  if (/^\d{3}-\d{2}-\d{2}$/.test(run)) return true; // a number without its code
  if (n < 9 || n > 15) return false;
  if (run.startsWith("+")) return true;
  if (groups.length === 1) return !digits.endsWith("000"); // a price typed without spaces ends in 000
  return (n === 12 && digits.startsWith("998")) || /(^|,)3,2,2$/.test(lens) || (/(^|,)[23],3,4$/.test(lens) && groups[groups.length - 2] !== "000")
    || (lens === "2,7" && !digits.endsWith("000")) || (/^\d{0,3}\D?\D?\(\d{2,5}\)\D?\d/.test(run) && !digits.endsWith("000"));
}

export function maskPersonal(s: string): string {
  return s.replace(CHK_EMAIL, "[hidden]").replace(CHK_CLIENT, "[hidden]").replace(CHK_PHONE, "[hidden]").replace(CHK_RUN, (run) => {
    if (!chkIsPhone(run)) return run;
    return (run.startsWith("(") && !run.includes(")") ? "(" : "") + "[hidden]";
  });
}

// ---- reading figures ----
// vals: the readings of a figure ("1,250" is 1250 or 1.25), the likelier first; start..end covers its multiplier and currency
type ChkFig = { vals: number[]; from: number; to: number; unit: number; start: number; end: number; raw: string; mult: number; money: boolean };

const CHK_NUMBER = new RegExp(
  `(?<!\\d|\\d[.,])[1-9]\\d{0,2}([ \\u00a0\\u202f\\u2009'’])\\d{3}(?!\\d)(?:\\1\\d{3}(?!\\d))*(?:[.,]\\d+)?` // 31 500 000
  + `|(?<!\\d|\\d[.,])\\d{1,3}([.,])\\d{3}(?:\\2\\d{3})*(?:(?!\\2)[.,]\\d+)?(?![.,]?\\d)` // 31,500,000 and 1.234,50
  + `|\\d+(?:[.,]\\d+)?`, "g");
// a glued "50m" is millions (spaced or Cyrillic it is metres) unless the text speaks of water; "k" glued to a karat number is gold
const CHK_MULT: [RegExp, number][] = [
  [new RegExp(`^(?:${CHK_SP}|-)?(?:billion|bn|млрд|миллиард\\p{L}*)(?!\\p{L})\\.?`, "iu"), 1e9],
  [new RegExp(`^(?:${CHK_SP}|-)?(?:millions?|mln|mn|млн|миллион\\p{L}*)(?!\\p{L})`, "iu"), 1e6],
  [/^[mM](?![\p{L}\d²³])/u, 1e6],
  [new RegExp(`^${CHK_SP}?(?:thousand|тыс(?:яч\\p{L}*)?\\.?)(?!\\p{L})`, "iu"), 1e3],
  [/^[kKкК](?![\p{L}\d])/u, 1e3],
];
const CHK_KARATS = [8, 9, 10, 14, 18, 20, 21, 22, 24];
const CHK_CURRENCY = "(?:US\\$|\\$|€|USD|UZS|EUR)";
const CHK_AFTER = new RegExp(`^${CHK_SP}?(?:\\$|€|(?:USD|UZS|EUR|so['ʻʼ‘’\`]?m(?:lik)?|soum|sums?|сум(?:ов|ах|ам|а)?|сўм|сом(?:ов|а)?|долл(?:ар\\p{L}*|\\.)?|dollars?|euros?|евро)(?!\\p{L})|у\\.е\\.)`, "iu");
const CHK_BEFORE = new RegExp(`${CHK_CURRENCY}${CHK_SP}?$`, "i");
// what joins the ends of a range: a hyphen or an en dash, never the long dash that sets a description apart
const CHK_JOIN = new RegExp(`^${CHK_SP}*(?:[-\\u2010-\\u2013]|to(?!\\p{L})|до(?!\\p{L}))${CHK_SP}*(?:${CHK_CURRENCY}${CHK_SP}?)?$`, "iu");

function chkValues(num: string): number[] {
  const t = num.replace(/[ \u00a0\u202f\u2009'’]/g, ""), marks = t.match(/[.,]/g) || [];
  const plain = (x: string) => Math.round(Number(x) * 1e6) / 1e6;
  const whole = () => plain(t.replace(/[.,]/g, ""));
  if (!marks.length) return [plain(t)];
  if (marks.length > 1) {
    if (marks.every((m) => m === marks[0])) return [whole()];
    const cut = t.lastIndexOf(marks[marks.length - 1]);
    return [plain(t.slice(0, cut).replace(/[.,]/g, "") + "." + t.slice(cut + 1))];
  }
  const dec = plain(t.replace(",", "."));
  if (!/^[1-9]\d{0,2}[.,]\d{3}$/.test(t)) return [dec];
  return marks[0] === "," ? [whole(), dec] : [dec, whole()];
}

function chkFigures(s: string): ChkFig[] {
  // the parts of a date are three figures, not "28.12" and a year (the length stays, so positions hold)
  const text = s.replace(/(?<!\d)(\d{1,2})[./](\d{1,2})[./]((?:19|20)\d\d)(?!\d)/g, "$1;$2;$3");
  const water = /water|depth|resist|вод|глубин/i.test(text);
  const figs: ChkFig[] = [];
  let taken = 0; // where the last figure's currency ends: it does not lead the next one too
  for (const m of text.matchAll(CHK_NUMBER)) {
    const from = m.index as number, to = from + m[0].length;
    const f: ChkFig = { vals: chkValues(m[0]), from, to, unit: to, start: from, end: to, raw: m[0], mult: 1, money: false };
    const rest = text.slice(to);
    for (const [re, mult] of CHK_MULT) {
      const hit = rest.match(re);
      if (!hit) continue;
      const word = hit[0].trim();
      if (word.toLowerCase() === "m" && water) break;
      if (/^[kк]$/i.test(word) && CHK_KARATS.includes(f.vals[0])) break;
      f.mult = mult;
      f.unit = f.end = to + hit[0].length;
      break;
    }
    const after = text.slice(f.end).match(CHK_AFTER);
    if (after) { f.end += after[0].length; f.money = true; taken = f.end; }
    const before = text.slice(taken, from).match(CHK_BEFORE);
    if (before) { f.start -= before[0].length; f.money = true; }
    figs.push(f);
  }
  // "30-50 млн", "$30-50": both ends of a range are in the same millions and the same money
  for (let i = figs.length - 2; i >= 0; i--) {
    const a = figs[i], b = figs[i + 1], between = text.slice(a.end, b.from);
    const joined = CHK_JOIN.test(between) || (/^\s*(?:and|и)\s*$/i.test(between) && /(?:between|между)\s*$/i.test(text.slice(0, a.start)));
    // a range goes upwards, its ends are of one order, and a size is not its lower end
    const low = a.vals[0], high = b.vals[0];
    if (!joined || low >= high || high > low * 100 || /(?:sizes?|размер\p{L}*|№)\s*$/iu.test(text.slice(0, a.start))) continue;
    if (a.mult === 1 && b.mult > 1 && a.vals[0] < 1000) { a.mult = b.mult; a.money = a.money || b.money; }
    if (b.money && a.mult === b.mult) a.money = true;
    if (a.money && b.mult === a.mult) b.money = true;
  }
  for (const f of figs) if (f.mult > 1) f.vals = f.vals.map((v) => Math.round(v * f.mult * 1e6) / 1e6);
  return figs;
}

// "1." and "2)" at the start of a line number a list, they are not figures (blanked, so positions hold)
const chkUnlisted = (text: string) => text.replace(/^([ \t]*)(\d{1,2}[.)])(?=[ \t]+\S)/gm, (_, pad, n) => pad + " ".repeat(n.length));

export function figuresIn(s: string): number[] {
  return chkFigures(s).map((f) => f.vals[0]);
}

// every value an allowed text holds: JSON is walked, so that [52,54] is two figures and not 52.54
function chkKnown(allowed: string[]): Set<number> {
  const known = new Set<number>();
  const read = (s: string) => {
    for (const f of chkFigures(s)) {
      for (const v of f.vals) known.add(v);
      // in typed text "52,54" may be two sizes
      if (/^\d+,\d+$/.test(f.raw) && f.mult === 1) for (const part of f.raw.split(",")) known.add(Number(part));
    }
    // a date of the data may be told as day.month
    for (const d of s.matchAll(/(?<!\d)\d{4}-(\d\d)-(\d\d)/g)) known.add(Number(d[2] + "." + d[1]));
  };
  const walk = (x: unknown) => {
    if (typeof x === "number") known.add(Math.abs(x));
    else if (typeof x === "string") read(x);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { if (!Array.isArray(x)) read(k); walk(v); }
  };
  for (const a of allowed) {
    let data: unknown = a;
    try { data = JSON.parse(a); } catch { /* typed text */ }
    walk(data);
  }
  return known;
}

export function foreignFigures(text: string, allowed: string[]): string[] {
  const known = chkKnown(allowed);
  const body = chkUnlisted(text);
  // a figure is given as written, with its "million" but without its money
  return [...new Set(chkFigures(body).filter((f) => !f.vals.some((v) => known.has(v))).map((f) => body.slice(f.from, f.unit)))];
}

export function foreignPrices(text: string, questions: string[]): string[] {
  // digits glued to Latin letters are a reference (OR100234), not an amount
  const isPrice = (f: ChkFig, s: string) => f.money || f.mult >= 1e6 || (f.vals[0] >= 100000 && !/[A-Za-z]-?$/.test(s.slice(0, f.from)));
  const named = new Set<number>();
  for (const q of questions) for (const f of chkFigures(q)) if (isPrice(f, q) || f.vals[0] >= 1000) for (const v of f.vals) named.add(v);
  const body = chkUnlisted(text);
  return [...new Set(chkFigures(body).filter((f) => isPrice(f, body) && !f.vals.some((v) => named.has(v))).map((f) => body.slice(f.start, f.end)))];
}
