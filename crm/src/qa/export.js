// The CRM's checks, downloads: the list and the birthdays as a workbook, and who may take them out.
// Run by qa/test.js: node qa/test.js export
const { partOf, HAVE_OPENPYXL, openWith, partsOf, sheetRows, setColumnFilter, clearFilters, grabDownload, check, setup,
  settled } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- downloading the list (v13)
  await run("export 1: downloading the list", async () => {
    const { ctx, page, calls, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    check("export: the button sits in the filter bar", await page.isVisible('.toolbar [data-act="export"]'));

    // narrow the list first: the file must be what the screen says, not everything
    await setColumnFilter(page, "abc", ["A"]);
    await settled(page);
    const shown = Number((await page.textContent(".listbar")).match(/of\s+(\d+)/)[1]);
    await page.click('.toolbar [data-act="export"]');
    await page.waitForSelector("#expwrap .expbox");
    const dlg = await page.textContent("#expwrap");
    check("export: the dialog counts what will leave", dlg.includes(shown + " records will be downloaded"), dlg.slice(0, 220));
    check("export: the dialog names the filters in force", dlg.includes("class A"), dlg.slice(0, 220));
    check("export: it says the download is logged and the administrator is told", dlg.includes("The download is logged, and the administrator is told."));
    check("export: phone numbers are off until ticked", (await page.isChecked("#expwrap input[type=checkbox]")) === false);
    await page.check("#expwrap input[type=checkbox]");

    calls.length = 0;
    const got = await grabDownload(page, () => page.click("#expwrap button[type=submit]"));
    const sent = calls.find((c) => c.action === "export");
    check("export: the request carries the screen's own filters", sent && sent.abc_class === "A" && sent.phones === true
      && sent.limit === undefined, JSON.stringify(sent));
    check("export: the dialog closes itself", !(await page.$("#expwrap")));
    check("export: the file is named for the filter and the day",
      /^Delardi_clients_.*\d{4}-\d{2}-\d{2}\.xlsx$/.test(got.name), got.name);

    const parts = partsOf(got.file);
    check("export: it is a workbook, and the zip is sound",
      parts[0] !== undefined && !String(parts[0]).startsWith("BAD:")
      && ["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]
        .every((f) => parts.includes(f)), parts.join(" "));
    const rows1 = sheetRows(partOf(got.file, "xl/worksheets/sheet1.xml"));
    check("export: one heading row and one row per record", rows1.length === shown + 1, rows1.length + " vs " + (shown + 1));
    const head = rows1[0];
    check("export: the headings are the call sheet's",
      head[0] === "Reference" && head[1] === "Name" && head[2] === "Phone" && head[4] === "Birthday"
      && head[5] === "Birthday confirmed" && head[6] === "Owner" && head[12] === "Lifetime spend, UZS"
      && head[head.length - 1] === "Related party" && head.length === 23, head.join("|"));
    const first = rows1[1];
    check("export: a record reads as it does on screen",
      /^DLD-\d{4}$/.test(first[0]) && first[1].length > 3 && /^\+998 \d\d/.test(first[2])
      && /^(Zz Rep A\.|Zz Rep B\.|Shared \(store\))$/.test(first[6]), first.slice(0, 7).join("|"));
    check("export: spend is a number, not text", /^\d+$/.test(first[12]), first[12]);
    const xml1 = partOf(got.file, "xl/worksheets/sheet1.xml");
    check("export: the header is frozen and the table filters", xml1.includes('state="frozen"') && xml1.includes("<autoFilter"));
    if (HAVE_OPENPYXL) {
      const wb = openWith(got.file);
      check("export: a spreadsheet library opens it and agrees",
        wb.sheets.length === 2 && wb.rows === shown + 1 && wb.cols === 23 && wb.head[0] === "Reference"
        && wb.freeze === "A2" && /^A1:W\d+$/.test(wb.filter), JSON.stringify(wb).slice(0, 220));
      check("export: spend arrives as a number and a date as a date",
        typeof wb.spend === "number" && /^\d{4}-\d{2}-\d{2}/.test(wb.date), wb.spend + " / " + wb.date);
    } else {
      check("export: a spreadsheet library opens it and agrees", true, "skipped: openpyxl not installed");
      check("export: spend arrives as a number and a date as a date", true, "skipped: openpyxl not installed");
    }
    const about = sheetRows(partOf(got.file, "xl/worksheets/sheet2.xml")).map((r) => r.join(" ")).join("\n");
    check("export: the second sheet says what made the file",
      about.includes("class A") && about.includes("Tester") && about.includes("Included")
      && about.includes("Do not forward outside the company"), about.slice(0, 200));

    // without the numbers: as it opens, untouched
    await page.click('.toolbar [data-act="export"]');
    await page.waitForSelector("#expwrap .expbox");
    check("export: opened again, the numbers are off again", (await page.isChecked("#expwrap input[type=checkbox]")) === false);
    calls.length = 0;
    const plain = await grabDownload(page, () => page.click("#expwrap button[type=submit]"));
    const rowsP = sheetRows(partOf(plain.file, "xl/worksheets/sheet1.xml"));
    check("export: untouched, the request asks for no numbers", (calls.find((c) => c.action === "export") || {}).phones === false);
    check("export: without the tick both number columns are left out",
      rowsP[0].length === 21 && !rowsP[0].includes("Phone") && !rowsP[0].includes("Other numbers"), rowsP[0].join("|"));
    check("export: and no number is anywhere in the file",
      !sheetRows(partOf(plain.file, "xl/worksheets/sheet1.xml")).some((r) => r.some((c) => /\+998/.test(c))));
    check("export: the second sheet says the numbers were left out",
      sheetRows(partOf(plain.file, "xl/worksheets/sheet2.xml")).map((r) => r.join(" ")).join("\n").includes("Left out"));

    // everything, so the awkward records show up
    await clearFilters(page);
    await settled(page);
    await page.click('.toolbar [data-act="export"]');
    await page.waitForSelector("#expwrap .expbox");
    await page.check("#expwrap input[type=checkbox]");     // the columns below count the two number columns
    const all = await grabDownload(page, () => page.click("#expwrap button[type=submit]"));
    const rowsA = sheetRows(partOf(all.file, "xl/worksheets/sheet1.xml"));
    const dnc = rowsA.find((r) => r[19] === "Yes");
    check("export: a do-not-contact record is in the file, marked", !!dnc, "none found");
    const rel = rowsA.find((r) => r[22] === "Yes");
    check("export: a related party is marked too", !!rel, "none found");
    const toConfirm = rowsA.find((r) => r[5] === "No" && r[4]);
    check("export: a birthday nobody has confirmed is in, and says so", !!toConfirm, "none found");

    // the birthday list for one month, as the Insights block asks for it
    const bd = await grabDownload(page, () => page.evaluate(() => openExport({
      kind: "birthdays", count: 3, name: "december",
      title: "Birthdays in December",
      params: { birth_month: 12, do_not_contact: "exclude", status: "all", related: "exclude" },
    })).then(() => page.check("#expwrap input[type=checkbox]")).then(() => page.click("#expwrap button[type=submit]")));
    check("export: the birthday file is named for the month", /^Delardi_birthdays_december_/.test(bd.name), bd.name);
    const rowsB = sheetRows(partOf(bd.file, "xl/worksheets/sheet1.xml")).slice(1);
    const months = [...new Set(rowsB.map((r) => r[4].split(".")[1]))];
    check("export: it holds that month and nothing else", months.length === 1 && months[0] === "12", months.join(","));
    const days = rowsB.map((r) => Number(r[4].split(".")[0]));
    check("export: sorted by day of the month", days.every((d, i) => i === 0 || days[i - 1] <= d), days.join(","));
    check("export: do-not-contact is left out of a greeting list", !rowsB.some((r) => r[19] === "Yes"));
    check("export: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------- the birthday list, where Insights keeps it
  await run("export 2: the birthday list, where Insights keeps it", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 1000 }, { view: "insights" });
    await page.waitForSelector("#ins-host[aria-busy='false']");
    const note = await page.textContent("#ins-birthdays ~ .ins-grid .note, .ins-grid .note");
    check("birthdays: the block counts every date and says how many are unchecked",
      /dates on file/.test(note) && /still to confirm/.test(note), note);
    check("birthdays: an unconfirmed date is marked in the next 30 days",
      (await page.textContent(".bdays")).includes("date to confirm"));
    check("birthdays: the month picker is there with its counts",
      (await page.textContent("#bd-month")).includes("client"));
    await page.selectOption("#bd-month", "12");
    const bdFile = await grabDownload(page, async () => {
      await page.click('[data-act="export-birthdays"]');
      await page.waitForSelector("#expwrap .expbox");
      await page.check("#expwrap input[type=checkbox]");
      return page.click("#expwrap button[type=submit]");
    });
    check("birthdays: the month downloads from the block", /^Delardi_birthdays_/.test(bdFile.name), bdFile.name);
    const bdRows = sheetRows(partOf(bdFile.file, "xl/worksheets/sheet1.xml"));
    check("birthdays: the file holds December and says so on the second sheet",
      bdRows.slice(1).every((r) => r[4].split(".")[1] === "12")
      && sheetRows(partOf(bdFile.file, "xl/worksheets/sheet2.xml")).map((r) => r.join(" ")).join(" ").includes("December"),
      bdRows.slice(1, 3).map((r) => r[4]).join(","));
    check("birthdays: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------- a viewer cannot
  await run("export 5: no number while the list is not read", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    const says = async (put) => {
      await page.evaluate(put); await page.click('.toolbar [data-act="export"]'); await page.waitForSelector("#expwrap .expbox");
      const n = await page.$$eval("#expwrap .exp-count", (ns) => ns.map((x) => x.textContent).join());
      await page.keyboard.press("Escape"); await page.waitForSelector("#expwrap .expbox", { state: "detached" });
      return n;
    };
    const read = await says(() => {}), failed = await says(() => { S.error = "Zz broken."; renderListHost(); }), waits = await says(() => { S.error = null; S.loading = true; renderListHost(); });
    check("export: the number is the one of the list on screen; a list that failed or is on its way has none", read === "48 records will be downloaded" && failed === "" && waits === "", [read, failed, waits].join(" | "));
    check("export: no number: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("export 3: a viewer cannot", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { pass: "viewer" });
    await settled(page);
    check("viewer: no add button", !(await page.$('[data-act="add-client"]')));
    check("viewer: no download button", !(await page.$('[data-act="export"]')));
    check("viewer: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------- a sales rep edits but does not take data out
  await run("export 4: a sales rep edits but does not take data out", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { pass: "rep" });
    await settled(page);
    check("rep: can add a client", await page.isVisible('[data-act="add-client"]'));
    check("rep: cannot download the list", !(await page.$('[data-act="export"]')));
    check("rep: the server refuses an export anyway", await page.evaluate(async () => {
      try { await call("export", { status: "all" }); return false; } catch (e) { return /cannot download/i.test(e.message); }
    }));
    check("rep: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
