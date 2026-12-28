// The assistant's guardrails, pure (no Deno, no fetch, no imports): what is hidden from a person's text, and which figures
// and prices of an answer have no source. Checked by qa/assistant.cjs, which joins the service's files into one script:
// helpers here start with "chk" so that no top-level name is taken twice.

const CHK_SP = "[ \\u00a0\\u202f\\u2009]"; // plain, no-break, narrow no-break, thin

// ---- money, as it is written: a sign, a code, a word ----
const CHK_CODES = "USD|UZS|EUR|RU[BR]|GBP|CHF|AED|KZT|CNY|JPY|so['ʻʼ‘’]?m(?:lik)?|soum|sums?|сум(?:ов|ах|ам|а)?|сўм|сом(?:ов|а)?|долл(?:ар\\p{L}*|\\.)?|dollars?|bucks?|бакс\\p{L}*"
  + "|euros?|евро|руб(?:л\\p{L}*|\\.)?|rubles?|roubles?|pounds?|фунт\\p{L}*|у\\.? ?е\\.?|тенге";
// a sign that touches the next number is that number's: "52 $500"
const CHK_AFTER = new RegExp(`^${CHK_SP}{0,3}\\(?(?:US ?)?(?:\\p{Sc}(?!\\d)|(?:${CHK_CODES})(?!\\p{L}))`, "iu");
const CHK_LED = `(?:(?:US)?\\p{Sc}|(?<!\\p{L})(?:${CHK_CODES})(?!\\p{L}))(?:${CHK_SP}?[):=]{1,2})?${CHK_SP}{0,3}`; // "USD 52", "so'm: 52", "(USD): 52"
const CHK_BEFORE = new RegExp(`${CHK_LED}$`, "iu");
const CHK_NEAR = 30; // what stands before a figure is looked for this near: a long text stays quick to read

// ---- masking ----
const CHK_EMAIL = /(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu;
const CHK_CLIENT = /(?<![\p{L}\d])DLD[\s_№#\-\u2010-\u2015]{0,4}\d+/giu;
// With a plus, or with Uzbekistan's 998, a number is a phone however it is spaced.
const CHK_GAP = "(?:[^\\S\\n]|[-./_()\\u2010-\\u2015])";
const CHK_INTL = new RegExp(`(?:\\(\\+?(?=998\\))|\\+[\\s(]{0,3}|(?<!\\d))998(?:[\\s\\-./_()\\u2010-\\u2015]{0,3}\\d){9}(?!\\d)|(?<!\\d)\\+${CHK_GAP}{0,3}\\d(?:${CHK_GAP}{0,3}\\d){8,14}(?!\\d)`, "gu");
// Without them it is one only behind a known code and in a phone's groups: a reference (333.444.5555) is written much alike.
const CHK_UZ = "(?:20|33|50|55|7[178]|88|9[0134578]|99)", CHK_RU = "[3489]\\d\\d", CHK_G = `${CHK_GAP}{1,3}`;
const CHK_LOCAL = new RegExp("(?:(?<![\\p{L}\\d]|\\p{L}-(?:\\d{1,6}-)?)|(?<=(?:тел|моб|номер|tel|mob|phone)-?))(?:" + [
  `(?:(?:[78]${CHK_GAP}{0,3})?\\(\\d{2,5}\\)|${CHK_UZ}|[67]\\d)${CHK_GAP}{0,3}\\d{3}${CHK_G}\\d\\d${CHK_G}\\d\\d`, // 90 123 45 67, 8 (495) 123-45-67
  `(?:(?:[78]${CHK_GAP}{0,3})?\\(\\d{2,5}\\)${CHK_GAP}{0,3}|${CHK_UZ}${CHK_G})(?:\\d{3}${CHK_G}\\d{4}|\\d{7})`, // 90 123 4567, 90 1234567
  `(?:[78]${CHK_G})?${CHK_RU}${CHK_G}\\d{3}${CHK_G}\\d\\d${CHK_G}\\d\\d`, `[78]${CHK_G}${CHK_RU}${CHK_G}\\d{3}${CHK_G}\\d{4}`, // 916 123-45-67, 8 495 123 4567
  `${CHK_UZ}\\d{7}`, `[78]${CHK_RU}\\d{7}`, "9\\d{9}", // bare
  "\\d{3}-\\d\\d-\\d\\d", // a number without its code
].join("|") + ")(?!\\d)", "giu");

// A messenger's names: a link to a person or a chat, a handle ("ring @18K" is none).
const CHK_LINK = /(?<![\p{L}\d._-])(?:(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.(?:me|dog))\/|tg:\/\/)[^\s,;)\]<>"»]*[\p{L}\d_=/-]/giu;
const CHK_HANDLE = /(?<![\p{L}\d._%+@-])@(?=[\w.]{4})[A-Za-z_]\w*(?:\.\w+)*/gu;
// The header of a copied message: "Name, [28.12.2026 14:05]", "[28.12.2026 14:05] Name:", "[14:05, 28.12.2026] Name:". The field of the
// page has no lines, so the header may stand right behind the words of the message before, and those are the client's wish. So only a
// name and a surname go: at most two words with a capital letter that touch the header, or the one word there when it has none.
// Both are in one script and hold no digit, so a brand in Latin letters or a reference before a Russian name stays. What cannot be told
// from a surname is lost: a brand (or a "Ring") right before a single name in the same script loses that one word.
const CHK_DAY = "(?:\\d{1,2}[./]\\d{1,2}[./](?:\\d{4}|\\d\\d)|\\d{1,2}\\s\\p{L}{3,9}\\.?\\s\\d{4}(?:\\sг\\.?)?)", CHK_CLOCK = "\\d{1,2}:\\d\\d(?::\\d\\d)?(?:\\s?[AP]M)?";
const CHK_HEADER = new RegExp(`(,[^\\S\\n]?)?\\[(?:${CHK_DAY},?\\s(?:(?:at|в)\\s)?${CHK_CLOCK}|${CHK_CLOCK},?\\s${CHK_DAY})\\]`, "giu");
const CHK_NAME = 80;
const chkIsName = (w: string) => w.includes("[hidden]") || (/^[^\p{L}\d]*\p{Lu}/u.test(w) && !/\d/.test(w));
const chkIsWord = (w: string) => /[\p{L}\d]/u.test(w); // an emoji or a "~" beside a name is none
const chkEnds = (w: string) => /[!?…;:,)]$|[\p{L}\d]{3}\.$/u.test(w); // the end of a sentence
const chkScript = (a: string, b: string) => [a, b].some((w) => w.includes("[hidden]")) || /\p{Script=Cyrillic}/u.test(a) === /\p{Script=Cyrillic}/u.test(b);
// How much of a text's end is the name before a header, and how much of its start the name after one (0: it is no header).
function chkNameBefore(near: string): number {
  const words = [...near.slice(near.lastIndexOf("\n") + 1).matchAll(/\S+/gu)].map((m) => ({ w: m[0], left: near.length - (near.lastIndexOf("\n") + 1) - m.index }));
  if (!words.length) return 0;
  let i = words.length - 1;
  while (i > 0 && !chkIsWord(words[i].w)) i--;
  if (i > 0 && chkIsName(words[i].w) && chkIsName(words[i - 1].w) && !chkEnds(words[i - 1].w) && chkScript(words[i - 1].w, words[i].w)) i--;
  return words[i].left;
}
function chkNameAfter(near: string): number {
  const said = near.match(/^[^\S\n]?([^\n:]+):(?=\s|$)/u);
  if (!said) return 0;
  const words = [...said[0].slice(0, -1).matchAll(/\S+/gu)].filter((m) => chkIsWord(m[0]));
  if (!words.length || words.some((m) => chkEnds(m[0])) || (words.length > 1 && !words.every((m) => chkIsName(m[0])))) return 0;
  return words.length > 2 ? words[1].index + words[1][0].length : said[0].length;
}
function chkHeaders(s: string): string {
  let out = "", at = 0;
  for (const m of s.matchAll(CHK_HEADER)) {
    let from = m.index, to = from + m[0].length;
    if (m[1]) from -= chkNameBefore(s.slice(Math.max(at, from - CHK_NAME), from));
    else {
      const name = chkNameAfter(s.slice(to, to + CHK_NAME));
      if (!name) continue;
      to += name;
    }
    out += s.slice(at, from) + "[hidden]";
    at = to;
  }
  return out + s.slice(at);
}

export function maskPersonal(s: string): string {
  // the headers last: a phone may stand in the place of a name, and must be read whole
  return chkHeaders(s.replace(CHK_EMAIL, "[hidden]").replace(CHK_LINK, "[hidden]").replace(CHK_HANDLE, "[hidden]").replace(CHK_CLIENT, "[hidden]").replace(CHK_INTL, "[hidden]").replace(CHK_LOCAL, (run, at: number, all: string) => {
    // a long last group may be a price: it ends in 000, or money stands beside it
    const end = at + run.length, price = /\d{3}$/.test(run)
      && (run.endsWith("000") || CHK_AFTER.test(all.slice(end, end + CHK_NEAR)) || CHK_BEFORE.test(all.slice(Math.max(0, at - CHK_NEAR), at)));
    return price ? run : "[hidden]";
  }));
}

// ---- reading figures ----
// vals: the readings of a figure ("1,250" is 1250 or 1.25), the likelier first; or: the readings it has besides where it is a
// source ("50m" is millions or metres); from..to is the number, unit ends its multiplier, start..end covers its currency too
type ChkFig = { vals: number[]; or: number[]; from: number; to: number; unit: number; start: number; end: number; raw: string; mult: number; money: boolean };

const CHK_PARTS: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8 };
const CHK_FRACTION = /^(?:(\d+)[^\d/]*)??(?:([½⅓⅔¼¾⅛⅜⅝⅞])|(\d)\/(\d))$/u;
const CHK_NUMBER = new RegExp(
  `(?<![\\d.,/])(?:\\d${CHK_SP})?(?:1/[2348]|2/3|3/[48]|5/8)(?![\\d/]|[.,]\\d)|(?<![\\d.,/])(?:\\d{1,3}|\\d${CHK_SP})?[½⅓⅔¼¾⅛⅜⅝⅞]` // 1/2, 1 1/2, 1½
  + `|(?<!\\d|\\d[.,])[1-9]\\d{0,2}([ \\u00a0\\u202f\\u2009'’])\\d{3}(?!\\d)(?:\\1\\d{3}(?!\\d))*(?:[.,]\\d+)?` // 31 500 000
  + `|(?<!\\d|\\d[.,])\\d{1,3}([.,])\\d{3}(?:\\2\\d{3})*(?:(?!\\2)[.,]\\d+)?(?![.,]?\\d)` // 31,500,000 and 1.234,50
  + `|\\d+(?:[.,]\\d+)?`, "gu");
const CHK_MULT: [RegExp, number][] = [
  [new RegExp(`^(?:${CHK_SP}|-)?(?:billion|bn|млрд|миллиард\\p{L}*)(?!\\p{L})\\.?`, "iu"), 1e9],
  [new RegExp(`^(?:${CHK_SP}|-)?(?:millions?|mln|mn|млн|миллион\\p{L}*|лям(?:а|ов)?|лимон(?:а|ов)?|kk|кк)(?!\\p{L})`, "iu"), 1e6],
  [new RegExp(`^${CHK_SP}?(?:thousand|тыс(?:яч\\p{L}*)?\\.?|косар(?:ь|я|ей)|ming|минг)(?!\\p{L})`, "iu"), 1e3],
];
// One letter is read by what stands beside it. With money after it, always millions or thousands ("52 м сум", "18K USD").
// Without money: "52m", "52м" and "52 M" are millions unless the words beside speak of depth or length; "50 m" and "50 м",
// with a space, are metres; "52k" and "52 K" are thousands, but 18K is gold.
const CHK_LETTER = new RegExp(`^(${CHK_SP}{0,3})([mMмМkKкК])(?![\\p{L}\\d²³])`, "u");
const CHK_KARATS = [8, 9, 10, 14, 18, 20, 21, 22, 24];
const CHK_METRES_BEFORE = new RegExp("(?:(?<!\\p{L})(?:water|depth|diving|length|WR(?!\\p{L})|вод|глубин|погруж|длин)[\\p{L}-]*|\\d\\s?(?:ATM|bar|атм|бар))"
  + "(?:[\\s:(/\\u2010-\\u2015-]+(?:resist\\p{L}*|proof|rat(?:ed|ing)|depth|to|up|of|is|at|about|до|на|около|глубин\\p{L}*|цеп\\p{L}*|составляет)(?!\\p{L}))*[\\s:(/\\u2010-\\u2015-]*$", "iu");
const CHK_METRES_AFTER = /^[\s(/-]*(?:of\s+|в\s+)?(?:water|depth|deep|WR(?!\p{L})|long|length|вод|глубин|длин|\d+\s?(?:ATM|bar|атм|бар))/iu;
// what joins the ends of a range: a hyphen or an en dash, never the long dash that sets a description apart
const CHK_JOIN = new RegExp(`^${CHK_SP}*(?:[-\\u2010-\\u2013]|to(?!\\p{L})|до(?!\\p{L}))${CHK_SP}*(?:${CHK_LED})?$`, "iu");
// 28.12.2026, 28/12/2026, 28.12.26
const CHK_DATE = /(?<![\d.,/])(\d{1,2})(?:([./])(\d{1,2})\2((?:19|20)\d\d)|\.(\d{1,2})\.(\d\d))(?![\d/]|[.,]\d)/g;
const chkIsDay = (d: string, m: string) => Number(d) >= 1 && Number(d) <= 31 && Number(m) >= 1 && Number(m) <= 12;

// Without the marks of bold, italics and code: "**52** USD" is "52 USD". Between two digits a mark leaves a space.
const chkPlain = (s: string) => s.replace(/(?<=\d)[*_`~]+(?=\d)/g, " ").replace(/[*_`~]+/g, "");

function chkValues(num: string): number[] {
  const part = num.match(CHK_FRACTION);
  if (part) return [Math.round((Number(part[1] ?? 0) + (part[2] ? CHK_PARTS[part[2]] : Number(part[3]) / Number(part[4]))) * 1e6) / 1e6];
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

// What a figure is multiplied by, and how long the word for it is.
function chkMultiplier(text: string, from: number, to: number, value: number): { mult: number; length: number } {
  const rest = text.slice(to, to + CHK_NEAR);
  for (const [re, mult] of CHK_MULT) {
    const hit = rest.match(re);
    if (hit) return { mult, length: hit[0].length };
  }
  const hit = rest.match(CHK_LETTER);
  if (!hit) return { mult: 1, length: 0 };
  const [word, gap, letter] = hit, million = /[mм]/i.test(letter), after = rest.slice(word.length);
  let is = CHK_AFTER.test(after);
  if (!is && million) is = (!gap || /[MМ]/.test(letter)) && !CHK_METRES_AFTER.test(after) && !CHK_METRES_BEFORE.test(text.slice(Math.max(0, from - 2 * CHK_NEAR), from));
  else if (!is) is = (!gap || letter === "K") && !CHK_KARATS.includes(value);
  return is ? { mult: million ? 1e6 : 1e3, length: word.length } : { mult: 1, length: 0 };
}

// The figures of a text that chkPlain has been through.
function chkFigures(s: string): ChkFig[] {
  // the parts of a date are three figures, not "28.12" and a year (the length stays, so positions hold)
  const text = s.replace(CHK_DATE, (all, d, _, m, _y, m2) => (chkIsDay(d, m ?? m2) ? all.replace(/[./]/g, ";") : all));
  const before = (at: number, since = 0) => text.slice(Math.max(since, at - CHK_NEAR), at);
  const figs: ChkFig[] = [];
  let taken = 0; // where the last figure's currency ends: it does not lead the next one too
  for (const m of text.matchAll(CHK_NUMBER)) {
    const from = m.index as number, to = from + m[0].length, vals = chkValues(m[0]);
    const { mult, length } = chkMultiplier(text, from, to, vals[0]);
    const f: ChkFig = { vals, or: [], from, to, unit: to + length, start: from, end: to + length, raw: m[0], mult, money: false };
    if (CHK_LETTER.exec(text.slice(to, to + CHK_NEAR))?.[2].match(/[mм]/i)) f.or = [...vals, ...vals.map((v) => Math.round(v * 1e6))];
    const after = text.slice(f.end, f.end + CHK_NEAR).match(CHK_AFTER);
    if (after) { f.end += after[0].length; f.money = true; }
    const led = before(from, taken).match(CHK_BEFORE);
    if (led) { f.start -= led[0].length; f.money = true; }
    if (after) taken = f.end;
    figs.push(f);
  }
  // "30-50 млн", "$30-50": both ends of a range are in the same millions and the same money
  for (let i = figs.length - 2; i >= 0; i--) {
    const a = figs[i], b = figs[i + 1], between = text.slice(a.end, b.from);
    const joined = CHK_JOIN.test(between) || (/^\s*(?:and|и)\s*$/i.test(between) && /(?:between|между)\s*$/i.test(before(a.start)));
    // a range goes upwards, its ends are of one order, and a size is not its lower end
    const low = a.vals[0], high = b.vals[0];
    if (!joined || low >= high || high > low * 100 || /(?:sizes?|размер\p{L}*|№)\s*$/iu.test(before(a.start))) continue;
    if (a.mult === 1 && b.mult > 1 && a.vals[0] < 1000) { a.mult = b.mult; a.money = a.money || b.money; }
    if (b.money && a.mult === b.mult) a.money = true;
    if (a.money && b.mult === a.mult) b.money = true;
  }
  for (const f of figs) if (f.mult > 1) f.vals = f.vals.map((v) => Math.round(v * f.mult * 1e6) / 1e6);
  return figs;
}

// "1.", "- 1." and "2)" at the start of a line number a list, they are not figures (blanked, so positions hold)
const chkUnlisted = (text: string) => text.replace(/^([ \t]*(?:[-–•+>#][ \t]+)?)(\d{1,2}[.)])(?=[ \t]+\S|\p{L})/gmu, (_, pad, n) => pad + " ".repeat(n.length));

export function figuresIn(s: string): number[] {
  return chkFigures(chkPlain(s)).map((f) => f.vals[0]);
}

// every value an allowed text holds: JSON is walked, so that [52,54] is two figures and not 52.54
function chkKnown(allowed: string[]): Set<number> {
  const known = new Set<number>();
  const date = (d: string, m: string, y: string) => { for (const x of [d, m, y, y.slice(-2), d + "." + m]) known.add(Number(x)); };
  const read = (s: string) => {
    for (const f of chkFigures(chkPlain(s))) {
      for (const v of [...f.vals, ...f.or]) known.add(v);
      // in typed text "52,54" may be two sizes
      if (/^\d+,\d+$/.test(f.raw) && f.mult === 1) for (const part of f.raw.split(",")) known.add(Number(part));
    }
    // a date of the data may be told as day.month, and with two figures of the year
    for (const d of s.matchAll(/(?<!\d)(\d{4})-(\d\d)-(\d\d)/g)) date(d[3], d[2], d[1]);
    for (const d of s.matchAll(CHK_DATE)) if (chkIsDay(d[1], d[3] ?? d[5])) date(d[1], d[3] ?? d[5], d[4] ?? d[6]);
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

// pairs: the ring sizes of the question with those of the table (convertedSizes): where an answer tells both, both are right
export function foreignFigures(text: string, allowed: string[], pairs: ChkPair[] = []): string[] {
  const known = chkKnown(allowed);
  const body = withoutSizes(chkUnlisted(chkPlain(text)), pairs);
  // "52,54" is right as one figure, or as two sizes when both are known
  const sourced = (f: ChkFig) => f.vals.some((v) => known.has(v)) || (/^\d{2,},\d{2,}$/.test(f.raw) && f.mult === 1 && !f.money && f.raw.split(",").every((x) => known.has(Number(x))));
  // a figure is given as written, with its "million" but without its money
  return [...new Set(chkFigures(body).filter((f) => !sourced(f)).map((f) => body.slice(f.from, f.unit)))];
}

// ---- ring sizes: a Russian one (18) and the European one that a table gives for it (57) ----
export type ChkPair = [number, number];
// "18 1/2" and "18 с половиной" become 18.5, with noughts for the rest of the length, so that positions hold
const CHK_HALF = new RegExp(`(?<![\\d.,/])([12]\\d)(${CHK_SP}{1,2}(?:и${CHK_SP})?(?:1/2(?![\\d/])|½)|${CHK_SP}{1,2}(?:с половин\\p{L}*|and a half|yarim|ярим)(?!\\p{L}))`, "giu");
const chkHalves = (s: string) => s.replace(CHK_HALF, (all, n, half, at: number) => (CHK_UNIT.test(s.slice(at + all.length, at + all.length + CHK_NEAR)) ? all : n + ".5".padEnd(half.length, "0")));

const CHK_SIZE = "(?:(?:размер\\p{L}*|р-р\\p{L}*|size[sd]?|razmer\\p{L}*|o['ʻʼ‘’]?lcham\\p{L}*|[ўу]лчам\\p{L}*)(?!\\p{L})|разм(?!\\p{L})\\.?)";
const CHK_SIZE_LED = `(?:(?<![\\p{L}\\d])${CHK_SIZE}|(?<![\\p{L}\\d]|[\\p{L}\\d]-)р\\.?)`; // р18: before the number, and no part of a reference
const CHK_FILL = "(?:кольц\\p{L}*|пальц\\p{L}*|rings?|finger|uzuk\\p{L}*|узук\\p{L}*|у|меня|нас|мой|нужен|нужно|это|примерно|около|где-то|на|is|of|for|about|around|my)(?!\\p{L})";
const CHK_LIST = "(?:или|и|до|or|and|to|yoki|ёки|va)(?!\\p{L})", CHK_SIZED = "\\d\\d(?:[.,]\\d+)?";
const CHK_LED_DIRECT = new RegExp(`${CHK_SIZE_LED}(?:[\\s:№#=()-]|${CHK_FILL})*$`, "iu"); // "размер кольца: 18"
const CHK_LED_LIST = new RegExp(`${CHK_SIZE_LED}(?:[\\s:№#=()/,-]|${CHK_FILL}|${CHK_LIST}|${CHK_SIZED})*$`, "iu"); // "размер 17 или 18"
// "18 размер", "18-го размера", "17 или 18 размер"; the word in "18, размер 17" and in "18К размер 17" is the other number's
const CHK_SIZE_AFTER = new RegExp(`^(?:[\\s-]|(?:й|ый|го|ого|м|ом|му)(?!\\p{L})|${CHK_LIST}|[,/](?=\\s?\\d)|${CHK_SIZED})*(?:${CHK_SIZE}|р(?!\\p{L})\\.?)(?![\\s:.№-]*(?:1[5-9]|2[0-2]|[4-6]\\d)(?!\\d))`, "iu");

// What makes a number something else, by what follows it. A unit always does. A count and a single letter do not where a size
// word leads the number: "размер 18 к пятнице", "size 57 rings".
const CHK_THEN = `^(?:${CHK_SP}|-){0,3}`;
const CHK_UNIT = new RegExp(`${CHK_THEN}(?:%|(?:процент\\p{L}*|percent|foiz\\p{L}*|фоиз\\p{L}*|[cс][mм]|сант\\p{L}*|centim\\p{L}*|santi\\p{L}*|inch\\p{L}*|дюйм\\p{L}*|ct|carats?|karat\\p{L}*|кар(?:ат\\p{L}*)?|qirot\\p{L}*|проб\\p{L}*|proba\\p{L}*`
  + "|gr(?:am\\p{L}*)?|гр(?:амм\\p{L}*)?|лет(?:и\\p{L}*|н\\p{L}*)?|год(?:а|у|ов\\p{L}*|ик\\p{L}*)?|years?|yrs?|yo|yosh\\p{L}*|ёш\\p{L}*|yil\\p{L}*|йил\\p{L}*"
  + "|час(?:а|ов|ам|у)?|ч|мин(?:ут\\p{L}*)?|hours?|hrs?|h|minutes?|am|pm|soat\\p{L}*|соат\\p{L}*|дн(?:я|ей|ям)|день|days?|kun\\p{L}*|кун\\p{L}*|недел\\p{L}*|weeks?|месяц\\p{L}*|months?|числ\\p{L}*|го|е|th"
  + "|январ\\p{L}*|феврал\\p{L}*|марта?|апрел\\p{L}*|ма[йя]|июн\\p{L}*|июл\\p{L}*|август\\p{L}*|(?:сен|ок|но|дек)[тя]?[ая]?бр\\p{L}*|янв|фев|апр|авг|сент?|окт|нояб?|дек"
  + "|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?! (?:be|fit|not|have|also))|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|yanvar\\p{L}*|fevral\\p{L}*|mart\\p{L}*|aprel\\p{L}*|iyu[nl]\\p{L}*|avgust\\p{L}*|(?:sent|okt|no|dek)[ay]?[ay]?br\\p{L}*)(?!\\p{L}))|^(?:\\+|[:.]\\d|/\\d{1,2}[./])", "iu");
const CHK_FEW = `(?:(?:\\p{L}+[ыи]х|gold|such|other|different|more|small|round|white|yellow|rose|matching|similar)${CHK_SP}+){0,2}`; // "18 небольших бриллиантов"
const CHK_COUNT = new RegExp(`${CHK_THEN}${CHK_FEW}(?:шт|штук\\p{L}*|pcs|pieces?|изделий|изделия|предмет\\p{L}*|бриллиант\\p{L}*|алмаз\\p{L}*|камн\\p{L}*|камей|камушк\\p{L}*|сапфир\\p{L}*|изумруд\\p{L}*|рубин\\p{L}*|жемчуж\\p{L}*|diamonds?|stones?|sapphires?|emeralds?|rub(?:y|ies)|pearls?`
  + "|olmos\\p{L}*|brill?iant\\p{L}*|tosh\\p{L}*|тош\\p{L}*|designs?|models?|моделей|модели|дизайн\\p{L}*|вариант\\p{L}*|versions?|options?|results?|items?|вещ\\p{L}*|позици\\p{L}*|колец|кольца|rings|пар|пары|pairs?|dona|дона|ta|та|человек\\p{L}*|people|раза?|times)(?!\\p{L})", "iu");
const CHK_LONE = new RegExp(`${CHK_THEN}[kкgгmм](?!\\p{L})|^/\\d`, "iu"), CHK_MM = new RegExp(`${CHK_THEN}(?:mm|мм|millim\\p{L}*|миллим\\p{L}*)(?!\\p{L})`, "iu");
const CHK_PART = /\d[:.]$|\d{4}-(?:\d\d-)?$|\d\/\d{1,2}\/$/; // the end of a date or a time
const CHK_AGE = new RegExp(`(?<!\\p{L})(?:ей|ему|возраст\\p{L}*|исполн\\p{L}*|aged?|turn\\p{L}*|soat|соат)[\\s:-]*$`, "iu");
const CHK_TOLD = new RegExp(`(?<!\\p{L})(?:weigh\\p{L}*|вес\\p{L}*|total|found|всего|итого|найден\\p{L}*|наш[лё]\\p{L}*)[\\s:]*$`, "iu"); // "Вес 57"

const chkAround = (text: string, f: ChkFig): [string, string] => [text.slice(Math.max(0, f.from - 2 * CHK_NEAR), f.from), text.slice(f.to, f.to + 2 * CHK_NEAR)];
// The number may be a size: it is no money, no part of a date, and nothing after it makes it something else.
function chkMayBeSize(text: string, f: ChkFig): boolean {
  const [before, after] = chkAround(text, f);
  if (f.mult !== 1 || f.money || CHK_UNIT.test(after) || CHK_PART.test(before)) return false;
  return CHK_LED_DIRECT.test(before) || !(CHK_COUNT.test(after) || CHK_LONE.test(after) || /\p{L}-?$/u.test(before));
}

// A bracelet and a chain are measured in centimetres, so their 18 is never a ring's, also where it is called a size.
const CHK_RING = "(?<!\\p{L})(?:кол(?:ьц|ец|еч)\\p{L}*|обручал\\p{L}*|перст(?:ен|н)\\p{L}*|uzuk\\p{L}*|узук\\p{L}*|rings?(?!\\p{L}))";
const CHK_KINDS = new RegExp(`(${CHK_RING})|(?<!\\p{L})(?:браслет\\p{L}*|bracelets?|bila[gk]uzu[kg]\\p{L}*|била[гк]узу[кг]\\p{L}*|цеп(?:ь|и|оч)\\p{L}*|chains?|zanjir\\p{L}*|занжир\\p{L}*|колье|ожерел\\p{L}*|necklaces?|кулон\\p{L}*|подвес\\p{L}*|pendants?|сер(?:ьг|[её][гж])\\p{L}*|earrings?|sirg\\p{L}*|часы|watch(?:es)?|ремеш\\p{L}*|straps?)`, "giu");

// Kinds that CHK_KINDS leaves out, as its words decide for the numbers beside them ("кольцо к 18 часам, 17").
const CHK_OTHER = /(?<!\p{L})(?:запон\p{L}*|cuff ?links?|брош\p{L}*|brooch\p{L}*|(?<!\d\s?)час(?:ов|ам|ами|ах))(?!\p{L})/iu;

type ChkKind = { at: number; ring: boolean };
const chkKinds = (text: string): ChkKind[] => [...text.matchAll(CHK_KINDS)].map((m) => ({ at: m.index, ring: !!m[1] }));
// A number is a ring size when a size word stands beside it, or when the question speaks of a ring (or names no kind of piece, and
// the talk is about a ring) and nothing says that the number is something else.
function chkIsRingSize(text: string, kinds: ChkKind[], f: ChkFig, ring: boolean): boolean {
  const [before, after] = chkAround(text, f), last = kinds.findLast((k) => k.at < f.from) ?? kinds[0];
  if (f.mult !== 1 || f.money || CHK_PART.test(before)) return false;
  const led = CHK_LED_LIST.test(before) && chkMayBeSize(text, f);
  if (led || CHK_SIZE_AFTER.test(after)) {
    // the kind is the one of the same part of the sentence, else a ring wherever it is named
    const part = [...text.slice(0, f.from).matchAll(/[;!?\n]|[.,](?!\d)/g)].at(-1)?.index ?? -1, here = kinds.filter((k) => k.at > part && k.at < f.from);
    return !(here.length ? here : kinds).length || (here.length ? here : kinds).some((k) => k.ring);
  }
  return (last ? last.ring : ring && !CHK_OTHER.test(text)) && chkMayBeSize(text, f) && !CHK_AGE.test(before);
}

// The ring sizes of a question that the table has, each with its European size. ring: the talk is about a ring already (the piece on
// screen is one, or an earlier question named one), so "А в 17 есть?" asks for a size.
export function convertedSizes(question: string, table: Record<string, number>, ring = false): ChkPair[] {
  const text = chkHalves(chkPlain(question)), kinds = chkKinds(text);
  return chkFigures(text).filter((f) => Object.hasOwn(table, String(f.vals[0])) && chkIsRingSize(text, kinds, f, ring)).map((f) => [f.vals[0], table[String(f.vals[0])]]);
}

// The question names a ring, or a ring's size (Russian or European) with no other kind of piece.
export function namesRing(question: string): boolean {
  const text = chkHalves(chkPlain(question)), kinds = chkKinds(text), size = (v: number) => (v >= 14 && v < 23) || (v >= 44 && v <= 75);
  return kinds.some((k) => k.ring) || (!CHK_OTHER.test(text) && chkFigures(text).some((f) => size(f.vals[0]) && !CHK_MM.test(chkAround(text, f)[1]) && chkIsRingSize(text, kinds, f, false)));
}

// A text without its conversions of a ring size (";" for each sign, so positions hold). In a line that holds both sizes of a pair, the
// two that stand nearest to each other are the conversion, when they are near and in one sentence. Once it is there, the Russian size
// goes everywhere, and the European one where it is said to be a size ("in 57", "размер 57"). Any other 57 stays: it may be a weight or a count.
const CHK_CONVERSION = 40;
const CHK_BREAK = /[!?\n]|(?<=\p{L}{3}|\d)\.(?=\s)/u;
const CHK_IN = /(?<![\p{L}\d-])(?:in|sizes?|в|размер\p{L}*)[\s:№]{1,3}$/iu;
export function withoutSizes(text: string, pairs: ChkPair[]): string {
  let body = chkPlain(text);
  if (!pairs.length) return body;
  const read = chkHalves(body), may = chkFigures(read).filter((f) => chkMayBeSize(read, f));
  const european = (f: ChkFig) => { const [before, after] = chkAround(read, f); return !CHK_LONE.test(after) && !CHK_MM.test(after) && !CHK_TOLD.test(before); };
  for (const [ru, eu] of pairs) {
    const both = may.filter((f) => f.vals[0] === ru || (f.vals[0] === eu && european(f)));
    const nearest = new Map<number, { f: ChkFig; gap: number }>(); // by the line: the answer and the client's text may each hold one
    let line = 0, seen = 0;
    for (let i = 1; i < both.length; i++) {
      const [a, b] = [both[i - 1], both[i]], between = read.slice(a.to, b.from);
      line += read.slice(seen, b.from).split("\n").length - 1;
      seen = b.from;
      if (a.vals[0] === b.vals[0] || between.length > CHK_CONVERSION || CHK_BREAK.test(between)) continue;
      if (between.length < (nearest.get(line)?.gap ?? Infinity)) nearest.set(line, { f: a.vals[0] === eu ? a : b, gap: between.length });
    }
    if (!nearest.size) continue;
    const told = new Set([...nearest.values()].map((x) => x.f));
    for (const f of both) if (f.vals[0] === ru || told.has(f) || CHK_IN.test(chkAround(read, f)[0])) body = body.slice(0, f.from) + ";".repeat(f.to - f.from) + body.slice(f.to);
  }
  return body;
}

// Where the names with digits in them (references made of digits: 5555500, 333444-5555) stand in a text, exactly as written.
function chkNamed(body: string, names: string[]): [number, number][] {
  const at: [number, number][] = [], part = /[\p{L}\d]/u;
  for (const name of new Set(names.map((n) => chkPlain(n).trim()))) {
    if (!/\d/.test(name)) continue;
    for (let i = body.indexOf(name); i >= 0; i = body.indexOf(name, i + name.length)) {
      if (!part.test(body.charAt(i - 1)) && !part.test(body.charAt(i + name.length))) at.push([i, i + name.length]);
    }
  }
  return at;
}

// names: references and names of the pieces found. A number that is written as one of them, with no money beside it, is not a price.
export function foreignPrices(text: string, questions: string[], names: string[] = []): string[] {
  // digits glued to Latin letters are a reference (OR100234), not an amount
  const isPrice = (f: ChkFig, s: string) => f.money || f.mult >= 1e6 || (f.vals[0] >= 100000 && !/[A-Za-z]-?$/.test(s.slice(Math.max(0, f.from - 2), f.from)));
  const asked = new Set<number>();
  for (const q of questions.map(chkPlain)) for (const f of chkFigures(q)) {
    const price = isPrice(f, q);
    for (const v of [...f.vals, ...f.or]) if (v >= 1000 || (price && f.vals.includes(v))) asked.add(v);
  }
  const body = chkUnlisted(chkPlain(text)), refs = chkNamed(body, names);
  const isName = (f: ChkFig) => !f.money && refs.some(([from, to]) => from <= f.start && f.end <= to);
  return [...new Set(chkFigures(body).filter((f) => isPrice(f, body) && !f.vals.some((v) => asked.has(v)) && !isName(f)).map((f) => body.slice(f.start, f.end)))];
}
