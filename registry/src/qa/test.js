// Checks for the Sales page (the till) against qa/mock.js, a stand-in for sales-api and crm-api. Run from registry/src
// after a build:
//   python3 build.py && node qa/test.js            everything, with one count at the end
//   node qa/test.js pay outcome                    one screen or several: shell, start, sale, scan, sell, pay, outcome, attempt, tickets, admin, clients
//   ONLY="set total" node qa/test.js               only the groups whose name holds these words
// Each screen's checks are in their own file, qa/<screen>.js; what they share is in qa/lib.js.
const { chromium } = require("playwright");
const { check, counts, results } = require("./lib");

const SCREENS = ["shell", "start", "sale", "scan", "sell", "pay", "outcome", "attempt", "tickets", "admin", "clients"];
const asked = process.argv.slice(2);
const unknown = asked.filter((s) => !SCREENS.includes(s));
if (unknown.length) { console.error("no such screen: " + unknown.join(", ") + " (there are: " + SCREENS.join(", ") + ")"); process.exit(2); }

(async () => {
  const browser = await chromium.launch();
  let groups = 0;
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    groups++;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0]); }
  };
  for (const s of SCREENS) if (!asked.length || asked.includes(s)) await require("./" + s)(run, browser);

  await browser.close();
  if (!groups) { console.error("nothing to run: no group's name holds \"" + process.env.ONLY + "\""); process.exit(2); }
  const { pass, fail } = counts();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
