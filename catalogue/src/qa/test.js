// Checks for the Delardi Catalogue page, offline, in Chromium through Playwright. catalogue-api is replaced by mock.js
// (invented data); page.js holds what the areas share; each area is a file in areas/ and opens its own pages.
//   cd catalogue/src && python3 build.py && node qa/test.js          every area, one after the other
//   node qa/test.js list design                                      only these
const { chromium } = require("playwright");
const { score } = require("./page");

const AREAS = ["shell", "start", "list", "filters", "design", "client", "reports", "selection", "sheet", "held", "pieces", "reserve", "folds", "ask", "ends"];

(async () => {
  const asked = process.argv.slice(2), unknown = asked.filter((a) => !AREAS.includes(a));
  if (unknown.length) { console.error("no such area: " + unknown.join(", ") + " (" + AREAS.join(", ") + ")"); process.exit(2); }
  const browser = await chromium.launch();
  for (const a of asked.length ? AREAS.filter((x) => asked.includes(x)) : AREAS) {
    const was = score();
    await require("./areas/" + a)(browser);
    const now = score();
    console.log(`  ${a}: ${now.pass - was.pass} passed, ${now.fail - was.fail} failed`);
  }
  await browser.close();
  const { pass, fail } = score();
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
