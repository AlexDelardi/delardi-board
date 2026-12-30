// Checks for labels/src/qr.js (the QR code of a tag) without a browser. qr.js is a plain page script that uses nothing of
// the page, so it is read and run here as it stands. What it draws is compared square by square with what the Python
// library segno draws for the same 200 tag codes: fixtures/qr.json, written by fixtures/make_qr.py and never by hand.
// Run from anywhere:  node labels/src/qa/qr.test.cjs   (qa/run-all.sh runs this)
const fs = require("fs"), path = require("path");

let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };

const { tagCodeOk, qrMatrix } = new Function(fs.readFileSync(path.join(__dirname, "..", "qr.js"), "utf8") + "\n; return { tagCodeOk, qrMatrix };")();
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "qr.json"), "utf8"));

// The fixture itself: a list that lost its codes or its rows must not pass as "all equal".
const shaped = FIX.filter((f) => /^[0-9]{12}$/.test(f.code) && f.rows.length === 21 && f.rows.every((r) => /^[01]{21}$/.test(r)));
check("the fixture holds 200 different codes, each with 21 rows of 21 squares",
  FIX.length === 200 && shaped.length === 200 && new Set(FIX.map((f) => f.code)).size === 200, { codes: FIX.length, shaped: shaped.length });

const notOk = FIX.filter((f) => tagCodeOk(f.code) !== true).map((f) => f.code);
check("tagCodeOk is true for every fixture code", notOk.length === 0, notOk.slice(0, 5));

// The first row that differs from segno's, or -1; a refusal or a wrong shape counts as row 0.
function differs(f) {
  let rows;
  try { rows = qrMatrix(f.code); } catch (e) { return 0; }
  if (!Array.isArray(rows) || rows.length !== 21) return 0;
  return f.rows.findIndex((r, i) => rows[i] !== r);
}
const unequal = FIX.map((f) => ({ code: f.code, row: differs(f) })).filter((x) => x.row !== -1);
check("qrMatrix draws segno's squares for every fixture code: " + (FIX.length - unequal.length) + " of " + FIX.length + " codes equal",
  unequal.length === 0, unequal.slice(0, 5));
check("asked again after all the others, the first code gives the same squares (nothing is kept between two codes)", differs(FIX[0]) === -1);

// What is not a tag code. RIGHT is the code of running number 1.
const RIGHT = FIX[0].code;
const REFUSED = [
  ["11 digits", RIGHT.slice(0, 11)],
  ["13 digits", RIGHT + "0"],
  ["a first digit 3", "3" + RIGHT.slice(1)],
  ["a first digit 3 with the check digit of its own eleven", "300000000018"],
  ["a letter in the middle", RIGHT.slice(0, 6) + "O" + RIGHT.slice(7)],
  ["a letter at the end", RIGHT.slice(0, 11) + "x"],
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => String(d) !== RIGHT[11]).map((d) => ["the last digit " + d, RIGHT.slice(0, 11) + d]),
  ["null", null],
  ["a number", Number(RIGHT)],
  ["nothing", undefined],
  ["an empty text", ""],
  ["a space before", " " + RIGHT],
  ["a space after", RIGHT + " "],
  ["a line break after", RIGHT + "\n"],
  ["a list holding a right code", [RIGHT]],
];
check("23 things that are not a tag code are tried, the nine wrong last digits of 200000000011 among them",
  RIGHT === "200000000011" && REFUSED.length === 23 && REFUSED.filter(([name]) => name.startsWith("the last digit ")).length === 9, REFUSED.length);

const accepted = REFUSED.filter(([, code]) => tagCodeOk(code) !== false).map(([name]) => name);
check("tagCodeOk is false for each of them", accepted.length === 0, accepted);

function refusal(code) {
  try { qrMatrix(code); } catch (e) { return e instanceof Error ? e.message : "not an Error"; }
  return "drawn";
}
const drawn = REFUSED.map(([name, code]) => [name, refusal(code)]).filter(([, said]) => said !== "not a tag code");
check("qrMatrix throws \"not a tag code\" for each of them and draws nothing", drawn.length === 0, drawn);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
