// The old addresses (sales/, stock/, perf/) forward to the new ones (registry/, inventory/, performance/): every alias in
// ui/registry.json has a tiny page that goes to the tool's own address at once, keeping the query and the place (#...).
// Pages are served from the repository under a made-up address, as qa/hub.cjs does; the new tool pages are stood in for by a
// blank page so that nothing but the navigation can be asked for. Run from the repository root:  node qa/forward.cjs
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const BASE = "https://tools.test/delardi-board/";
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, "ui", "registry.json"), "utf8"));
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  -> " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const STUB = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>stand-in</title></head><body>stand-in</body></html>";

async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ javaScriptEnabled: opts.js !== false, viewport: { width: 390, height: 780 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const seen = [];
  page.on("request", (r) => seen.push({ url: r.url(), type: r.resourceType() }));
  const ids = REG.map((t) => t.id);
  await ctx.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== "https://tools.test") return r.fulfill({ status: 404, body: "" });
    const rel = decodeURIComponent(u.pathname.replace("/delardi-board/", ""));
    if (rel === "" || ids.includes(rel.split("/")[0]) && !REG.some((t) => t.aliases.includes(rel.split("/")[0]))) return r.fulfill({ status: 200, contentType: "text/html", body: STUB });
    const f = path.join(ROOT, rel.endsWith("/") ? rel + "index.html" : rel);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ status: 200, contentType: "text/html", body: fs.readFileSync(f) });
  });
  return { ctx, page, seen };
}
const where = (page) => { const u = new URL(page.url()); return u.pathname.replace("/delardi-board", "") + u.search + u.hash; };

(async () => {
  const browser = await chromium.launch();
  const pairs = REG.flatMap((t) => t.aliases.map((a) => ({ alias: a, id: t.id, t })));
  check("there are old addresses to forward", pairs.length >= 3, pairs.map((p) => p.alias).join());
  for (const { alias, id, t } of pairs) {
    check(alias + ": the new address " + id + "/ exists in the repository", fs.existsSync(path.join(ROOT, id, "index.html")));
    const file = path.join(ROOT, alias, "index.html");
    check(alias + ": the forwarding page exists", fs.existsSync(file));
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    check(alias + ": the page is small, noindex, with a content-security rule", html.length < 2000 && /<meta name="robots" content="noindex/.test(html) && /Content-Security-Policy/.test(html) && /default-src 'none'/.test(html), html.length);
    check(alias + ": no comment, no key, nothing from outside", !/<!--|\/\*|\/\/ /.test(html.replace(/https?:\/\/[^\s"']*/g, "")) && !/eyJ|supabase|apikey|sb_[a-z]|https?:\/\//i.test(html));

    for (const [label, tail] of [["front page", ""], ["a place", "#/ticket/abc"], ["query and place", "?x=1#/a?b=2"], ["only a query", "?x=1"], ["an address in the query", "?next=https://evil.test/&to=//evil.test#//evil.test"]]) {
      const { ctx, page, seen } = await open(browser);
      await page.goto(BASE + "?start");
      await page.goto(BASE + alias + "/" + tail);
      await page.waitForURL((u) => u.pathname.startsWith("/delardi-board/" + id + "/"));
      check(alias + ": " + label + " lands on " + id + "/ with the same query and place", where(page) === "/" + id + "/" + tail, where(page));
      if (label === "front page") {
        await page.goBack();
        check(alias + ": Back does not return to the forwarding page", where(page) === "/?start", where(page));
        const asked = seen.filter((s) => !(s.type === "document" && /^https:\/\/tools\.test\/delardi-board\/(\?start|(registry|inventory|performance|crm|catalogue|tasks|labels|access|sales|stock|perf)\/)/.test(s.url)));
        check(alias + ": nothing is asked of the network but the navigation", asked.length === 0, asked);
      }
      if (label === "an address in the query") check(alias + ": nothing from the query decides where it goes", seen.every((s) => new URL(s.url).origin === "https://tools.test"), seen.map((s) => s.url));
      await ctx.close();
    }

    const { ctx, page } = await open(browser, { js: false });
    await page.goto(BASE + alias + "/?x=1#/a");
    const links = await page.$$eval("a", (as) => as.map((a) => ({ href: a.href, text: a.textContent })));
    check(alias + ": without scripts it stays and shows one link to the new address", links.length === 1 && links[0].href === BASE + id + "/", links);
    check(alias + ": the link reads in English and in Russian", links.length === 1 && /[A-Za-z]{4}/.test(links[0].text) && /[А-Яа-я]{4}/.test(links[0].text) && links[0].text.includes(t.short.en) && links[0].text.includes(t.short.ru), links);
    await ctx.close();
  }
  await browser.close();
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
