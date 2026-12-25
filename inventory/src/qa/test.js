// Checks for the Inventory page against qa/mock.js, a stand-in for stock-api. Run from inventory/src after a build:
//   python3 build.py && node qa/test.js            everything, with one count at the end
//   node qa/test.js review import                  one screen or several: shell, start, list, review, samedesign, piece, editor, import
//   ONLY="review queue" node qa/test.js            only the groups whose name holds these words
// Each screen's checks are in their own file, qa/<screen>.js; what they share is in qa/lib.js.
const { chromium } = require("playwright");
const { check, counts, results, leaks, unrouted, sinkProxy } = require("./lib");

const SCREENS = ["shell", "start", "list", "review", "samedesign", "piece", "editor", "import"];
const asked = process.argv.slice(2);
const unknown = asked.filter((s) => !SCREENS.includes(s));
if (unknown.length) { console.error("no such screen: " + unknown.join(", ") + " (there are: " + SCREENS.join(", ") + ")"); process.exit(2); }

(async () => {
  const sink = await sinkProxy();
  const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:" + sink.address().port } });
  let groups = 0;
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    groups++;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, e.message.split("\n")[0]); }
  };
  for (const s of SCREENS) if (!asked.length || asked.includes(s)) await require("./" + s)(run, browser);

  await browser.close();
  if (!groups) { console.error("nothing to run: no group's name holds \"" + process.env.ONLY + "\""); process.exit(2); }
  if (leaks.length) console.log("network: the local proxy refused " + leaks.length + " connection(s) (speculative preconnects): " + [...new Set(leaks)].join(", "));
  check("network: every call to the API host was answered by the mock, none went to the network", unrouted.length === 0, unrouted.slice(0, 5).join(" | ") + " (" + unrouted.length + ")");
  sink.close();
  const { pass, fail } = counts();
  console.log(results.join("\n"));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
