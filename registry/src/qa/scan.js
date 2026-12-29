// Scanning a QR with the camera of the iPad at the till: the reader in the page (vendor/jsQR.js, built in by build.py).
const { check, setup, BUILT } = require("./lib");
const { QR } = require("./qr");
const V = { width: 1024, height: 768 };
const LICENCE = "/*! jsQR 1.4.0, Apache-2.0, https://github.com/cozmo/jsQR */";

module.exports = async (run, browser) => {
  await run("scan: the reader in the page", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, V);
    const read = await page.evaluate((rows) => {
      const s = 3, quiet = 4, w = (rows.length + 2 * quiet) * s;
      const c = document.createElement("canvas"); c.width = c.height = w;
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, w); g.fillStyle = "#000";
      rows.forEach((r, y) => [...r].forEach((b, x) => { if (b === "1") g.fillRect((x + quiet) * s, (y + quiet) * s, s, s); }));
      const found = jsQR(g.getImageData(0, 0, w, w).data, w, w, { inversionAttempts: "dontInvert" });
      return found && found.data;
    }, QR.one.rows);
    check("scan: the reader reads a QR drawn on a canvas", read === QR.one.text, read);
    check("scan: and finds nothing on a white picture", await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = c.height = 200;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 200, 200);
      return jsQR(g.getImageData(0, 0, 200, 200).data, 200, 200, { inversionAttempts: "dontInvert" }) === null;
    }));
    check("scan: the built page holds the reader's licence line once", BUILT.split(LICENCE).length === 2, BUILT.split(LICENCE).length - 1);
    check("scan: the page asked for nothing else", !foreign.length, foreign.join());
    check("scan: no script errors", !errors.length, errors.join());
    await ctx.close();
  });
};
