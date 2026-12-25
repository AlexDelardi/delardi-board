// Pictures of the built page in every state, on invented data (qa/lib/v4tools.cjs and qa/states.js):
//   node qa/shots.js <folder> [states] [widths] [languages]
//   node qa/shots.js /tmp/shots my,task-full 390,1280 ru     (left out or "all": every one; 360,390,768,1024,1280,1440; en,ru)
// FULL=1: the whole page, not only the window. TOUCH=1: every state on a touch screen (else only those that say so).
// PAGE=<file>: another built page than tasks/index.html. JOBS=n: pages at once (default 4).
"use strict";
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = require("../../../qa/lib/v4tools.cjs");
const EXTRA = require("./states");

const HEIGHT = { 360: 720, 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900 };
// the state "error" has no tasks on purpose, only the reason why (v4tools waits for the tasks)
T.TOOLS.tasks.ready = () => typeof S !== "undefined" && (!!S.doc || !!S.err) && !!document.querySelector("main .screen") && !document.querySelector("main [aria-busy=true]");
const known = EXTRA.concat(T.TOOLS.tasks.states.filter((x) => !EXTRA.some((y) => y.name === x.name)));
// the same browser, its windows with a finger: v4tools opens every page with a mouse
const finger = (browser) => ({ newContext: (o) => browser.newContext({ ...o, hasTouch: true, isMobile: true }) });
// Open one state, still: no movement, no blinking cursor. → what v4tools gives; faults: what went wrong and was not meant to.
async function open(browser, state, w, lang, transform) {
  const o = await T.open(state.touch || process.env.TOUCH ? finger(browser) : browser, { tool: "tasks", state, lang, w, h: HEIGHT[w] || 900, transform });
  await o.page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" });
  await o.page.evaluate(() => document.fonts.ready);
  o.faults = o.errors.filter((e) => !(state.errs && /answers 500/.test(e)) && !(state.refuses && /answers 409/.test(e)));
  return o;
}
module.exports = { known, open };
if (require.main !== module) return;

const [dir, names, widths, langs] = process.argv.slice(2);
if (!dir) { console.error("node qa/shots.js <folder> [states] [widths] [languages]"); process.exit(2); }
const pick = (s, all) => (!s || s === "all" ? all : s.split(","));
const states = pick(names, known.map((s) => s.name)).map((n) => { const s = known.find((x) => x.name === n); if (!s) { console.error("no state " + n + " (there are: " + known.map((x) => x.name).join(", ") + ")"); process.exit(2); } return s; });
const other = process.env.PAGE ? fs.readFileSync(process.env.PAGE, "utf8").replace("<head>", "<head><script>window.__HUB_OFF = true;</script>") : null;

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  const jobs = [];
  for (const state of states) for (const lang of pick(langs, ["en", "ru"])) for (const w of pick(widths, ["360", "390", "768", "1024", "1280", "1440"]).map(Number)) jobs.push([state, lang, w]);
  let n = 0, bad = 0;
  await Promise.all(Array.from({ length: Number(process.env.JOBS) || 4 }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const [state, lang, w] = j, name = [state.name, w, lang].join("-");
      try {
        const o = await open(browser, state, w, lang, other ? () => other : null);
        // the whole page is taken from its top: scrolled down, the window that grows for the picture leaves the header now here, now there
        if (process.env.FULL) { await o.page.evaluate(() => scrollTo(0, 0)); await o.page.waitForTimeout(100); }
        await o.page.screenshot({ path: path.join(dir, name + ".png"), fullPage: !!process.env.FULL });
        if (o.faults.length) { bad++; console.log(name + ": " + o.faults.join(" | ")); }
        await o.close();
        n++;
      } catch (e) { bad++; console.log(name + ": " + e.message.split("\n")[0]); }
    }
  }));
  await browser.close();
  console.log(n + " pictures in " + dir + (bad ? ", " + bad + " with a fault" : ""));
  process.exit(bad ? 1 : 0);
})();
