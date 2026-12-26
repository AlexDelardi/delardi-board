// Checks for the CRM against a stand-in for crm-api and crm-cockpit (qa/mock.js). Run from crm/src after a build:
//   python3 build.py && node qa/test.js            everything, with one count at the end
//   node qa/test.js list client                    one part or several: base, lock, start, list, listview, add, export, phone, unsaved, client, reservations, overview, page, views, links, seen, answers, forms, rights, reach, whole, points, ends, late
//   ONLY="unsaved phone" node qa/test.js           only the groups whose name holds these words
// Each part's checks are in their own file, qa/<part>.js; what they share is in qa/lib.js. No part needs another, so
// several can run at the same time.
const { chromium } = require("playwright");
const { check, counts, results } = require("./lib");

const PARTS = ["base", "lock", "start", "list", "listview", "add", "export", "phone", "unsaved", "client", "reservations", "overview", "page", "views", "links", "seen", "answers", "forms", "rights", "reach", "whole", "points", "ends", "late"];
const asked = process.argv.slice(2);
const unknown = asked.filter((s) => !PARTS.includes(s));
if (unknown.length) { console.error("no such part: " + unknown.join(", ") + " (there are: " + PARTS.join(", ") + ")"); process.exit(2); }

(async () => {
  const browser = await chromium.launch();
  let groups = 0;
  const run = async (name, fn) => {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    groups++;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, (process.env.LONG ? e.stack : e.message.split("\n")[0])); }
  };
  // every part starts from the stand-in's own data, whatever ran before it
  for (const s of PARTS) if (!asked.length || asked.includes(s)) { require("./mock").reset(); await require("./" + s)(run, browser); }

  await browser.close();
  if (!groups) { console.error("nothing to run: no group's name holds \"" + process.env.ONLY + "\""); process.exit(2); }
  const { pass, fail } = counts();
  // written out before the end: through a pipe a long list is cut off by process.exit
  process.stdout.write(`${results.join("\n")}\n\n${pass} passed, ${fail} failed\n`, () => process.exit(fail ? 1 : 0));
})().catch((e) => { console.error(e); console.log(results.join("\n")); process.exit(2); });
