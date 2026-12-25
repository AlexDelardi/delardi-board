// Every screen of qa/states.js, at three widths: it is reached, nothing slides or is cut off, everything to tap is 44 px, no text
// under 11 px, no script errors. (Run by qa/test.js.)
const { mock, check, setup, shot } = require("./lib");
const { STATES } = require("./states");

module.exports = async (run, browser) => {
  for (const [w, h, lang] of [[360, 780, "ru"], [820, 1100, "en"], [1280, 900, "ru"]]) for (const s of STATES) {
    if (s.from && w < s.from) continue;
    await run("look " + s.name + " " + w, async () => {
      mock.reset(); if (s.prep) s.prep(mock);
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { keep: true, lang, hash: s.hash, pass: s.pass });
      if (s.act) await s.act(page, mock);
      for (const sel of s.here) await page.waitForSelector(sel);
      const bad = await page.evaluate(() => {
        const box = document.querySelector(".kit-confirm, .modal") || document.querySelector("#main"), all = [...box.querySelectorAll("*")].filter((n) => n.getClientRects().length), name = (n) => n.id || n.className || n.localName;
        const own = (n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
        return { slides: document.documentElement.scrollWidth > innerWidth + 1, cut: all.filter((n) => own(n) && (n.getBoundingClientRect().right > innerWidth + 1 || (getComputedStyle(n).display !== "inline" && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1 && n.localName !== "select"))).map(name),
          small: all.filter((n) => n.matches("button, a, input, select") && Math.min(n.getBoundingClientRect().height, n.getBoundingClientRect().width) < 43.5).map(name), tiny: all.filter((n) => own(n) && parseFloat(getComputedStyle(n).fontSize) < 11).map(name) };
      });
      check(`look ${s.name} ${w} ${lang}: whole, nothing slides, 44 px, 11 px`, !bad.slides && !bad.cut.length && !bad.small.length && !bad.tiny.length && !errors.length, { ...bad, errors });
      await shot(page, "look-" + s.name + "-" + w + "-" + lang, s.kind === "page");
      await ctx.close();
    });
  }
};
