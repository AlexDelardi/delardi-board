// The CRM's checks, the states of qa/states.js: every one is reached and drawn on a phone and on a computer, in Russian,
// with no script error; each has its own name.
// Run by qa/test.js: node qa/test.js reach
const { check } = require("./lib");
const { open } = require("./shots");
const STATES = require("./states");

module.exports = async (run, browser) => {
  await run("reach", async () => {
    const jobs = STATES.flatMap((state) => [390, 1280].map((w) => [state, w])), lost = [];
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let j = jobs.shift(); j; j = jobs.shift()) {
        const [state, w] = j;
        try {
          const o = await open(browser, state, w, "ru");
          const missing = await o.page.evaluate((here) => here.filter((s) => ![...document.querySelectorAll(s)].some((n) => n.getClientRects().length)), [].concat(state.here));
          if (missing.length || o.faults.length) lost.push(state.name + " " + w + ": " + missing.concat(o.faults).join(" | "));
          await o.close();
        } catch (e) { lost.push(state.name + " " + w + ": " + e.message.split("\n")[0]); }
      }
    }));
    check("states: every screen of qa/states.js is reached and drawn, with no script error", STATES.length > 70 && lost.length === 0, lost.join(" || "));
    check("states: every name is there once", new Set(STATES.map((s) => s.name)).size === STATES.length);
  });
};
