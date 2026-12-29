// Checks for labels/src/tagwords.js (what a tag says) without a browser. tagwords.js is a plain page script that uses nothing
// of the page, so it is read and run here as it stands. Whether a text fits on a line is the caller's business (the page
// measures it in the tag font); here a stand-in counts characters. Every serial, article and name is invented.
// Run from anywhere:  node labels/src/qa/tagwords.test.cjs   (qa/run-all.sh runs this)
const fs = require("fs"), path = require("path");

let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };

const NAMES = ["priceFull", "priceMln", "caratText", "codeGroups", "materialText", "materialLines", "splitSerial", "splitBrand", "nameWithoutBrand"];
const FILE = path.join(__dirname, "..", "tagwords.js");
if (!fs.existsSync(FILE)) {
  check("labels/src/tagwords.js is there", false, "no such file");
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(1);
}
const SRC = fs.readFileSync(FILE, "utf8");
const W = new Function(SRC + "\n; return { " + NAMES.join(", ") + " };")();
check("tagwords.js gives its nine functions and names nothing of the page",
  NAMES.every((n) => typeof W[n] === "function") && !/\b(document|window)\b/.test(SRC), NAMES.filter((n) => typeof W[n] !== "function"));

// Every case is [what is asked, what must come back]; the line of a group names the cases that came back otherwise.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function group(name, cases, ask) {
  const wrong = cases.map(([arg, want]) => ({ asked: arg, want, got: ask(arg) })).filter((c) => !same(c.got, c.want));
  check(name + " (" + cases.length + " cases)", cases.length > 0 && wrong.length === 0, wrong);
}

group("priceFull: so'm in full with a space between thousands, nothing for no price", [
  [850000, "850 000"], [115171875, "115 171 875"], [1250000000, "1 250 000 000"], [999, "999"], [1000, "1 000"], [0, "0"],
  [null, ""], [undefined, ""],
], W.priceFull);
group("priceMln: millions with two decimals, a comma and a space between thousands, nothing for no price", [
  [850000, "0,85 млн сум"], [115171875, "115,17 млн сум"], [1250000000, "1 250,00 млн сум"], [48500000, "48,50 млн сум"],
  [1234560000, "1 234,56 млн сум"], [115175000, "115,18 млн сум"], [999999999, "1 000,00 млн сум"], [0, "0,00 млн сум"],
  [null, ""], [undefined, ""],
], W.priceMln);
group("caratText: two decimals and a comma, rounded as the figure is written, nothing for no carats", [
  [0.45, "0,45 ct"], [2, "2,00 ct"], [12.345, "12,35 ct"], [12.3, "12,30 ct"], [1.005, "1,01 ct"],
  [null, ""], [undefined, ""], [0, ""], [0.004, ""],
], W.caratText);
group("codeGroups: the 12 digits in three groups of four", [
  ["200000000011", ["2000", "0000", "0011"]], ["212345678905", ["2123", "4567", "8905"]],
], W.codeGroups);

// The wording of the materials.
const METALS = [
  ["white_gold", "Белое золото"], ["yellow_gold", "Жёлтое золото"], ["rose_gold", "Розовое золото"], ["gold", "Золото"],
  ["platinum", "Платина"], ["silver", "Серебро"], ["steel", "Сталь"], ["titanium", "Титан"], ["aluminium", "Алюминий"],
  ["ceramic", "Керамика"], ["carbon", "Карбон"], ["rubber", "Каучук"], ["leather", "Кожа"],
];
group("materialText: every metal key alone, with a capital", METALS.map(([key, word]) => [[key], word]), W.materialText);
group("materialText: golds of several colours are said once, the other materials follow, \"и\" before the last", [
  [["white_gold", "rose_gold"], "Белое и розовое золото"],
  [["white_gold", "yellow_gold", "rose_gold"], "Белое, жёлтое и розовое золото"],
  [["rose_gold", "steel"], "Розовое золото и сталь"],
  [["steel", "rubber"], "Сталь и каучук"],
  [["titanium", "ceramic", "rubber"], "Титан, керамика и каучук"],
  [["steel", "rose_gold"], "Розовое золото и сталь"],
  [["white_gold", "rose_gold", "steel"], "Белое и розовое золото и сталь"],
  [["ceramic", "gold"], "Керамика и золото"],
], W.materialText);
group("materialText and materialLines: a key without a word gives null, no key gives nothing", [
  [["bronze"], [null, null]], [["white_gold", "bronze"], [null, null]], [["Steel"], [null, null]], [["toString"], [null, null]],
  [[], ["", []]],
], (keys) => [W.materialText(keys), W.materialLines(keys, () => true)]);

// One or two lines. The stand-in: a line fits when it has no more than so many characters.
const upTo = (n) => (text) => text.length <= n;
const lines = ([keys, n]) => W.materialLines(keys, upTo(n));
group("materialLines: what fits stays on one line", [
  [[["white_gold"], 12], ["Белое золото"]],
  [[["white_gold", "rose_gold"], 22], ["Белое и розовое золото"]],
  [[["titanium", "ceramic", "rubber"], 24], ["Титан, керамика и каучук"]],
], lines);
group("materialLines, golds only: the break is before \"золото\" when the colours then fit on the first line", [
  [[["white_gold", "rose_gold"], 16], ["Белое и розовое", "золото"]],
  [[["white_gold", "yellow_gold", "rose_gold"], 23], ["Белое, жёлтое и розовое", "золото"]],
  [[["yellow_gold"], 8], ["Жёлтое", "золото"]],
], lines);
group("materialLines, else: the break is before the last \"и\", so no line ends in it", [
  [[["rose_gold", "steel"], 16], ["Розовое золото", "и сталь"]],
  [[["white_gold", "yellow_gold", "rose_gold"], 16], ["Белое, жёлтое", "и розовое золото"]],
  [[["ceramic", "gold"], 10], ["Керамика", "и золото"]],
  [[["titanium", "ceramic", "rubber"], 16], ["Титан, керамика", "и каучук"]],
], lines);
group("materialLines, failing both: the break is at the most even space", [
  [[["steel", "ceramic", "carbon", "rubber"], 20], ["Сталь, керамика,", "карбон и каучук"]],
  [[["steel", "ceramic", "carbon", "rubber"], 5], ["Сталь, керамика,", "карбон и каучук"]],
], lines);

group("splitSerial: cut at the . - / or space nearest the middle, the sign staying on the first line; in the middle when there is none", [
  ["AB.123-45/6789012345", ["AB.123-45/", "6789012345"]],
  ["ZZ00000000000011111111111199", ["ZZ000000000000", "11111111111199"]],
  ["ZZ000000111111", ["ZZ00000", "0111111"]],
  ["ZZ0000001111111", ["ZZ000000", "1111111"]],
  ["000.ZZ.0000.ZZ-ZZZ00.00.0000", ["000.ZZ.0000.ZZ-", "ZZZ00.00.0000"]],
  ["ZZ000000 11111111", ["ZZ000000", "11111111"]],
], W.splitSerial);
group("splitSerial: a sign near one end is no place to cut, the serial is then cut in the middle", [
  ["ZZ-0000000000", ["ZZ-0000", "000000"]],
  ["0000000000-ZZ", ["0000000", "000-ZZ"]],
  ["ZZ0000000000-", ["ZZ00000", "00000-"]],
  ["ZZ 0000000000", ["ZZ 0000", "000000"]],
  ["Z-0000000000/Z", ["Z-00000", "00000/Z"]],
  ["ZZ-WMZZ00AB00CD00EF00GH00KLMN", ["ZZ-WMZZ00AB00CD", "00EF00GH00KLMN"]],
  ["A-00000000000011111111111111", ["A-000000000000", "11111111111111"]],
], W.splitSerial);
group("splitSerial: a sign at the very edge of the middle third is still taken (one line twice as long as the other), one character further out is not", [
  ["ZZZZ-0000000000", ["ZZZZ-", "0000000000"]],
  ["ZZZZ-00000000000", ["ZZZZ-000", "00000000"]],
  ["000000000-ZZZZZ", ["000000000-", "ZZZZZ"]],
  ["0000000000-ZZZZZ", ["00000000", "00-ZZZZZ"]],
  ["ZZZZZ 0000000000", ["ZZZZZ", "0000000000"]],
], W.splitSerial);
group("splitBrand: cut at the space, or after the hyphen, that leaves the two lines most even; one line when there is neither", [
  ["Stephen Webster", ["Stephen", "Webster"]],
  ["Girard-Perregaux", ["Girard-", "Perregaux"]],
  ["Fabio Collection", ["Fabio", "Collection"]],
  ["Zz Maison de Zzz", ["Zz Maison", "de Zzz"]],
  ["Chronoswiss", ["Chronoswiss"]],
], W.splitBrand);

group("nameWithoutBrand: the brand goes, in whatever case it is written, and nothing else", [
  [["Кольцо Zz Brand Solitaire, белое золото", "Zz Brand"], "Кольцо Solitaire, белое золото"],
  [["Кольцо zz brand Solitaire, белое золото", "Zz Brand"], "Кольцо Solitaire, белое золото"],
  [["Кольцо ZZ BRAND Solitaire, белое золото", "Zz Brand"], "Кольцо Solitaire, белое золото"],
  [["Zz Brand кольцо Solitaire", "Zz Brand"], "кольцо Solitaire"],
  [["Кольцо Solitaire, Zz Brand", "Zz Brand"], "Кольцо Solitaire"],
  [["Кольцо Solitaire Zz Brand, белое золото", "Zz Brand"], "Кольцо Solitaire, белое золото"],
  [["Кольцо, Zz Brand, белое золото", "Zz Brand"], "Кольцо, белое золото"],
  [["Кольцо Zz Brandy Solitaire", "Zz Brand"], "Кольцо Zz Brandy Solitaire"],
  [["Кольцо Solitaire, белое золото", "Zz Brand"], "Кольцо Solitaire, белое золото"],
  [["Кольцо Zz (Brand) Solitaire", "Zz (Brand)"], "Кольцо Solitaire"],
  [["Кольцо Solitaire", null], "Кольцо Solitaire"],
  [[null, "Zz Brand"], ""],
], ([name, brand]) => W.nameWithoutBrand(name, brand));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
