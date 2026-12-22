// Report an error, and the owner's review of the reports.
//   node qa/test.js reports
const { ok, open, unlock, count, settle, PAGE, API, MODELS, quiet } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------ a report, and its review
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    // report an error
    await page.click(".report-btn");
    ok(await page.isVisible(".sheet.report"), "the report panel opens");
    await page.click(".sheet.report button[type=submit]");
    ok((await page.textContent(".sheet.report .err")).includes("Say what is wrong"), "an empty report is refused");
    await page.selectOption("#rep-field", "metal_colour");
    await page.fill("#rep-msg", "This one is rose gold.");
    await page.click(".sheet.report button[type=submit]");
    await page.waitForSelector(".sheet.report", { state: "detached" });
    const rep = log.filter((x) => x.action === "report_create").at(-1);
    ok(rep && rep.field_key === "metal_colour" && rep.message === "This one is rose gold." && rep.model_id === ring.model_id, "the report reaches the API", rep);
    ok((await page.textContent("#toast")).includes("report is in"), "the report is thanked");
    await page.click(".report-btn"); await page.goBack(); await settle(page);
    ok(!(await page.isVisible(".sheet.report")), "back closes the report panel");
    ok(await page.isVisible(".mp-top"), "and stays on the model page");

    // the owner's review
    await page.goto(PAGE + "#/"); await page.waitForSelector(".reports-link");
    ok((await page.textContent(".reports-link")).includes("1"), "the start screen counts the open reports");
    await page.click(".reports-link"); await page.waitForSelector(".rep");
    ok(await count(page, ".rep") === 1, "the report is listed");
    ok((await page.textContent(".rep")).includes("rose gold"), "with what was said");
    await page.click(".rep button:has-text('Fixed')"); await page.waitForSelector(".empty");
    ok(await count(page, ".rep") === 0, "a fixed report leaves the open list");
    await page.click(".seg a:has-text('Fixed')"); await page.waitForSelector(".rep");
    ok(await page.isVisible(".rep button:has-text('Reopen')"), "a fixed report can be reopened");
    await page.click(".rep .rep-model"); await page.waitForSelector(".mp-top");
    ok((await page.evaluate(() => location.hash)).includes(ring.model_id), "a report leads to its model");
    quiet(errors, "the reports");
    await ctx.close();
  }
};
