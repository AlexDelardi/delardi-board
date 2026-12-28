// The Catalogue assistant's service (assistant-api), without Deno, a database or Claude: the real sources, compiled with
// esbuild and run in Node. So far: the pure guardrails of assistant-check.ts (what is hidden from a question before it
// leaves, and which figures and prices of an answer have no source). Every value here is invented.
//
// Run from the repository root:  NODE_PATH=/opt/npm-tools/node_modules node qa/assistant.cjs
const esbuild = require("esbuild");
const fs = require("fs"), path = require("path"), vm = require("vm");
const API = path.join(__dirname, "..", "catalogue/src/api");
let pass = 0, fail = 0;
const check = (name, ok, detail) => { ok ? pass++ : fail++; if (!ok) console.log("FAIL " + name + (detail === undefined ? "" : "  -> " + JSON.stringify(detail))); };
const eq = (got, want, name) => check(name || JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want), got);

// the sources share one script, as the tests of the service will need: exports and imports are stripped
const load = (files, names, globals = {}) => {
  const src = files.map((f) => fs.readFileSync(path.join(API, f), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n")
    + `\n;globalThis.__out = { ${names.join(", ")} };`;
  const ctx = vm.createContext({ ...globals });
  vm.runInContext(esbuild.transformSync(src, { loader: "ts", format: "cjs" }).code, ctx, { filename: "assistant-api" });
  return ctx.__out;
};

// ===== pure functions: assistant-check.ts =====
function pureChecks() {
  const c = load(["assistant-check.ts"], ["maskPersonal", "figuresIn", "foreignFigures", "foreignPrices"]);
  // arrays come from another vm context: JSON compares them by content
  const mask = (s, want) => eq(c.maskPersonal(s), want, "mask: " + s);
  const same = (s) => mask(s, s);
  const figs = (text, allowed, want = []) => eq(c.foreignFigures(text, allowed), want, "figures: " + text + " | " + allowed.join(" | "));
  const prices = (text, q, want = []) => eq(c.foreignPrices(text, q), want, "prices: " + text + " | " + q.join(" | "));

  // --- masking
  mask("клиент +998 90 123-45-67 ждёт", "клиент [hidden] ждёт");
  mask("998901234567 / zz@example.com / DLD-0012", "[hidden] / [hidden] / [hidden]");
  same("AM-R-1042, 48 600 000, 0.75 ct, size 52");
  for (const phone of ["+998901234567", "+998(90)1234567", "+998 (90) 123 45 67", "+7 (495) 123-45-67", "8 (495) 123-45-67", "998 90 123 45 67", "998 90 1234567",
    "90 123 45 67", "90-123-45-67", "90.123 45 67", "(90) 123-45-67", "90 123 4567", "901234567", "90 1234567", "123-45-67", "+998\u00a090\u00a0123\u201145\u201167"]) mask("тел. " + phone + ", ok", "тел. [hidden], ok");
  mask("(+998901234567)", "([hidden])");
  mask("(998901234567)", "([hidden])");
  mask("Zz.Name+1@example.org.", "[hidden].");
  mask("dld-0012 и DLD 7", "[hidden] и [hidden]");
  for (const keep of ["31 500 000 so'm", "1 250 000 000 сум", "450000000", "48600000", "120 000 000 - 150 000 000", "30000000-50000000", "2026-12-28 14:05", "28.12.2026",
    "sizes 52 54 56 58 60", "16-18 cm, 750, 18K, OR057", "AM-R-104200001", "48 600 000 (2024)", "weight 6.20 g", "$1,250,000.00", "ref 1042-2050"]) same(keep);

  // a phone beside other figures
  mask("номер 90 123 45 67 90 000 000", "номер [hidden] 90 000 000");
  mask("size 52 90 123 45 67", "size 52 [hidden]");
  mask("998-90-123-45-67 1", "[hidden] 1");
  mask("998901234567 2 шт", "[hidden] 2 шт");
  same("(52) 31 500 000");

  // --- figuresIn
  const values = (s, want) => eq(c.figuresIn(s), want, "values: " + s);
  values("6,20 and 6.2", [6.2, 6.2]);
  values("31 500 000 / 31\u00a0500\u00a0000 / 31\u202f500\u202f000 / 31\u2009500\u2009000", [31500000, 31500000, 31500000, 31500000]);
  values("31,500,000 / 31.500.000 / 1,234.50 / 1.234,50", [31500000, 31500000, 1234.5, 1234.5]);
  values("50 млн, 50 million, 50 mln, 50m, 31,5 млн, 1,2 млрд, 500 тыс", [50000000, 50000000, 50000000, 50000000, 31500000, 1200000000, 500000]);
  values("size 52 31 500 000", [52, 31500000]);
  values("16-18 cm", [16, 18]);
  values("30–50 млн", [30000000, 50000000]);
  values("18K, 750, AM-R-1042, OR057", [18, 750, 1042, 57]);
  values("14:05", [14, 5]);
  values("50 mm, 50 м, 2.5 m chain", [50, 50, 2.5]);

  // --- figures without a source
  figs("Вес 6,20 г", ['{"weight_g":"6.2"}']);
  figs("Вес 6,3 г", ['{"weight_g":"6.2"}'], ["6,3"]);
  figs("Weight 6.200 g, 1,250 ct", ['{"weight_g":6.2,"ct":"1.25"}']);
  figs("Sizes 52, 54 and 56", ['{"sizes":[52,54,56]}']);
  figs("Sizes 100 and 200", ['{"a":[100,200]}']);
  figs("Length 16-18 cm", ['{"length":"16–18 cm"}']);
  figs("Length 16-19 cm", ['{"length":"16-18 cm"}'], ["19"]);
  figs("AM-R-1042, OR057, 18K gold, 750", ['{"article":"AM-R-1042","b":"OR057","metal":"18K 750"}']);
  figs("AM-R-1043", ['{"article":"AM-R-1042"}'], ["1043"]);
  figs("18K gold", ['{"karat":18}']);
  figs("Expected 28.12.2026 at 14:05", ['{"eta":"2026-12-28T14:05:00"}']);
  figs("Ожидается 28.12", ['{"eta":"2026-12-28"}']);
  figs("Expected 29.12.2026", ['{"eta":"2026-12-28"}'], ["29"]);
  figs("1. Zz ring\n2) Zz band\n  3. Zz cuff", ['{"rows":[]}']);
  figs("Found:\n1. 7 g", ['{"g":6}'], ["7"]);
  figs("Zz ring (size 57) is here", ['{"size":"52"}'], ["57"]);
  figs("Цена 31 500 000", ['{"price":31500000}']);
  figs("Under 50 million", ["до 50 000 000?"]);
  figs("До 50 млн", ["under 50m?"]);
  figs("31,5 млн", ['{"p":"31500000"}']);
  figs("Water resistance 50 m", ['{"water_m":50}']);
  figs("Size 52 or 54", ["sizes 52,54?"]);
  figs("9,9 and 9,9", [], ["9,9"]);
  figs("Zz has no figures", []);

  // --- prices the person did not name
  prices("One pair under 50 million.", ["earrings under 50 million?"]);
  prices("It costs 31 500 000 so'm.", ["earrings under 50 million?"], ["31 500 000 so'm"]);
  prices("Стоит 31,5 млн", [], ["31,5 млн"]);
  prices("Серьги до 50 млн есть.", ["серьги до 50 000 000?"]);
  prices("Under 50\u202f000\u202f000 UZS", ["до 50 млн"]);
  prices("Between 30 and 50 million", ["between 30 and 50 million?"]);
  prices("От 30 до 50 млн", ["30-50 млн"]);
  prices("30–60 млн", ["30-50 млн"], ["60 млн"]);
  prices("$30-60", ["$30"], ["60"]);
  for (const [text, found] of [["Price: $500.", "$500"], ["€ 1 200 only", "€ 1 200"], ["USD 900", "USD 900"], ["900 USD", "900 USD"], ["900$", "900$"], ["700 сум", "700 сум"],
    ["700 сумов", "700 сумов"], ["700 soʻm", "700 soʻm"], ["700 долларов", "700 долларов"], ["about 50m", "50m"], ["about 50 mln", "50 mln"], ["31 500 000 сум", "31 500 000 сум"],
    ["31,500,000", "31,500,000"], ["31500000", "31500000"], ["31,5 миллиона сумов", "31,5 миллиона сумов"], ["500k", "500k"], ["500 тысяч", "500 тысяч"], ["100 000", "100 000"]]) prices(text, [], [found]);
  // a size or a count before a dash is not the lower end of a price range
  prices("Zz ring, size 52 - 700 сум", ["700 сум?"]);
  prices("Zz ring, size 52 — 700 сум", ["700 сум?"]);
  prices("Zz ring 17 — 50 млн", ["до 50 млн"]);
  prices("Размер 17 - 50 млн", ["до 50 млн"]);
  prices("size 16-18 - 31 500 000 so'm", [], ["31 500 000 so'm"]);
  prices("500-900 сум", [], ["500", "900 сум"]);
  figs("Zz ring 17 — 50 млн", ['{"size":"17"}', "до 50 млн"]);
  prices("Size 52, 6,20 г, 750, 18K, 99 999, 2 сумки, 16 mm, 50 м, AM-R-1042, OR100234, 28.12.2026, 14:05", []);
  prices("Water resistant to 50 m", []);
  prices("Ref AM-R-100234", []);
  prices("It is $52.", ["size 52?"], ["$52"]);
  prices("1 000 000 UZS 2 pieces", ["до 1 000 000 UZS"]);
  prices("Yes, 500 $ is the limit", ["under 500 dollars?"]);
  prices("1. 45 000 000\n2. 45 000 000", [], ["45 000 000"]);
}

pureChecks();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
