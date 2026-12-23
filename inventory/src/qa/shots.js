// Pictures of the built page in every state, on invented data (qa/lib/v4tools.cjs and qa/states.js):
//   node qa/shots.js <folder> [states] [widths] [languages]
//   node qa/shots.js /tmp/shots piece-sold,import-errors 390,1280 ru     (left out or "all": every one; 390,768,1024,1280,1850; en,ru)
// FULL=1: the whole page, not only the window. PAGE=<file>: another built page than inventory/index.html.
"use strict";
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = require("../../../qa/lib/v4tools.cjs");
const EXTRA = require("./states");

const [dir, names, widths, langs] = process.argv.slice(2);
if (!dir) { console.error("node qa/shots.js <folder> [states] [widths] [languages]"); process.exit(2); }
const pick = (s, all) => (!s || s === "all" ? all : s.split(","));
const HEIGHT = { 360: 720, 390: 844, 768: 1024, 1024: 768, 1280: 800, 1850: 1000 };
const known = T.TOOLS.inventory.states.concat(EXTRA.filter((x) => !T.TOOLS.inventory.states.some((y) => y.name === x.name)));
const states = pick(names, known.map((s) => s.name)).map((n) => { const s = known.find((x) => x.name === n); if (!s) { console.error("no state " + n + " (there are: " + known.map((x) => x.name).join(", ") + ")"); process.exit(2); } return s; });
const other = process.env.PAGE ? fs.readFileSync(process.env.PAGE, "utf8").replace("<head>", "<head><script>window.__HUB_OFF = true;</script>") : null;

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  let n = 0, bad = 0;
  for (const state of states) for (const lang of pick(langs, ["en", "ru"])) for (const w of pick(widths, ["390", "768", "1024", "1280", "1850"]).map(Number)) {
    const name = [state.name, w, lang].join("-");
    try {
      const o = await T.open(browser, { tool: "inventory", state, lang, w, h: HEIGHT[w] || 900, transform: other ? () => other : null });
      await o.page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" });
      await o.page.evaluate(() => document.fonts.ready);
      await o.page.screenshot({ path: path.join(dir, name + ".png"), fullPage: !!process.env.FULL });
      if (o.errors.length) { bad++; console.log(name + ": " + o.errors.join(" | ")); }
      await o.close();
      n++;
    } catch (e) { bad++; console.log(name + ": " + e.message.split("\n")[0]); }
  }
  await browser.close();
  console.log(n + " pictures in " + dir + (bad ? ", " + bad + " with a fault" : ""));
  process.exit(bad ? 1 : 0);
})();
