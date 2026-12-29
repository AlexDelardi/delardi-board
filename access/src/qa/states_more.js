// The screens Devices, Notices and Logins in all their states, on invented data, in the shape of a state of qa/lib/v4tools.cjs
// ({ name, hash, tab, here, prep, act }; tasks/src/qa/states.js is the pattern). state(name) gives one by its name.
// here: what only this state draws (all of them). prep: a change to the stand-in first. act: steps on the page. mine: this browser is
// device 11 (its marker is put in the browser's storage before the page starts). errs: the stand-in answers 500 on purpose.
// Run by itself it takes pictures: node qa/states_more.js <folder> [name …] (W=390,1280 LANGS=en,ru).
"use strict";
const { mock } = require("./lib");

const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => async (page) => { await page.waitForSelector(sel); await page.click(sel); };
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
const row = (id) => `#devices tr[data-id="${id}"]`;
const type = (id, text) => steps(click(row(id) + " .dev-edit"), (page) => page.fill("#dev-input", text));

const LONG = "Zz iPad на витрине у входа, второй этаж";
const EIGHT = ["Zz Person One", "Zz Person Two", "Zz Очень Длинное Имя Двойная-Фамилия", "Zz Person Four", "Zz Person Five", "Zz Person Six", "Zz Person Seven", "Zz Person Eight"];
function manyDevices(m) {
  m.devices[1].name = LONG; m.devices[2].people = EIGHT;
  m.devices.push({ id: 1014, name: "ZzAAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDD", label: "Firefox on Android", people: EIGHT.slice(0, 2), created_by: "Zz Lena Lead", first_seen_at: "2031-02-11T08:00:00Z", last_used_at: "2031-03-01T05:10:00Z" });
  m.devices.push({ id: 1015, name: null, label: null, people: [], created_by: null, first_seen_at: "2031-02-11T08:00:00Z", last_used_at: null });
}
// every kind, read and unread, with its values; one of them long; and enough for "Show older"
function manyNotices(m) {
  m.notices.length = 0;
  const at = (i) => new Date(Date.UTC(2031, 2, 1) + i * 3600e3).toISOString(), boss = "Zz Tessa Boss";
  for (let i = 0; i < 120; i++) m.note("new_device", "Signed in on a new device: Chrome on Android.", { at: at(-200 + i), read: true, person: "Zz Rita Rep", ip: "203.0.113.41" });
  [["new_device", { device: 33, label: "Chrome on Android" }, "Zz Rita Rep"], ["device_forgotten", { device: 12, name: "Old till iPad", label: "Safari on iPad" }, boss], ["signin_pause_address", { count: 5 }], ["signin_pause_outside", { count: 20 }],
    ["signin_pause_device", { device: 12, count: 5 }], ["signin_pause_person", { count: 40 }, "Zz Lena Lead"], ["crm_export", { who: "Zz Lena Lead", list: "list", rows: 312, phones: true }, "Zz Lena Lead"], ["passcode_shown", { who: boss, whose: "Zz Rita Rep" }, boss],
    ["device_dropped", { device: 9, name: null, label: "Safari on iPhone" }, "Zz Очень Длинное Имя Двойная-Фамилия"], ["device_full", { count: 8, label: "Safari on Mac" }, "Zz Rita Rep"], ["passcode_replaced", { who: boss, whose: "Zz Peter Peek" }, boss]]
    .forEach(([kind, data, person], i) => m.note(kind, "x", { at: at(i), data, person, ip: person === boss ? null : "2001:db8:85a3:8d3:1319:8a2e:370:7348", read: i < 5 }));
  m.note("discount", "Discount above 10% by Zz Rita Rep on ticket 1042: highest 12%. Reason: Zz regular client. Lines: 1.", { at: at(20), person: "Zz Rita Rep" });
}
// runs on the page: fourteen people, all eight tools, a long name, large figures
/* global S, renderAll */
function manyLogins() {
  const d = S.logins.data;
  d.tools = ["registry", "inventory", "crm", "catalogue", "tasks", "performance", "labels", "access"];
  const names = ["Zz Person One", "Zz Очень Длинное Имя Двойная-Фамилия", "Zz Person Three", "Zz Person Four", "Zz Person Five", "Zz Person Six", "Zz Person Seven", "Zz Person Eight", "Zz Person Nine", "Zz Person Ten"];
  names.forEach((name, i) => { const tools = Object.fromEntries(d.tools.map((t, k) => [t, { allowed: (i + k) % 3 > 0, logins: (i * 7 + k * 5) % 4 ? (i + 1) * (k + 3) * (i === 1 ? 40 : 1) * ((i + k) % 3 > 0) : 0 }]));
    d.people.push({ name, active: true, last_at: "2031-03-02T11:00:00Z", last_tool: "performance", tools, logins_n: Object.values(tools).reduce((a, c) => a + c.logins, 0) }); });
  for (let i = 0; i < 20; i++) d.recent.push({ at: new Date(Date.UTC(2031, 1, 27) - i * 3600e3).toISOString(), who: names[i % 10], tool: d.tools[i % 8] });
  renderAll();
}

const st = (name, here, more) => { const at = "#/" + name.split("-")[0]; return { name, hash: at, tab: at, here: [].concat(here), kind: "page", ...more }; };
const STATES = [
  st("devices", row(11) + " .dev-here", { mine: true }),
  st("devices-many", row(1014), { mine: true, prep: manyDevices }),
  st("devices-rename", "#dev-input", { act: type(12, "Zz Desk") }),
  st("devices-saving", row(12) + " .dev-input:disabled", { prep: (m) => { m.delay.device_rename = 60000; }, act: steps(type(12, "Zz Desk"), click(".dev-save")) }),
  st("devices-forget", ".kit-confirm", { mine: true, kind: "dialog", act: click(row(11) + " .dev-forget") }),
  st("devices-empty", "#devices-empty", { prep: (m) => { m.devices.length = 0; } }),
  st("devices-loading", "#devices-loading", { prep: (m) => { m.delay.devices = 60000; } }),
  st("devices-error", "#devices-err", { errs: true, prep: (m) => { m.failNext = "devices"; } }),
  st("notices", "#notices .is-unread"),
  st("notices-many", "#notices-older", { prep: manyNotices }),
  st("notices-kind", "#notices", { prep: manyNotices, act: steps(wait("#notices"), (page) => page.selectOption("#n-kind", "device_full"), (page) => page.waitForFunction(() => document.querySelectorAll("#notices > li").length === 1)) }),
  st("notices-empty", "#notices-empty", { prep: (m) => { m.notices.length = 0; } }),
  st("notices-loading", "#notices-loading", { prep: (m) => { m.delay.notices = 60000; } }),
  st("notices-error", "#notices-err", { errs: true, prep: (m) => { m.failNext = "notices"; } }),
  st("logins", "#usage"),
  st("logins-many", "#recent", { act: async (page) => { await page.waitForSelector("#usage"); await page.evaluate(manyLogins); } }),
  st("logins-none", "#recent-empty", { act: async (page) => { await page.waitForSelector("#usage"); await page.evaluate(() => { S.logins.data.recent = []; renderAll(); }); } }),
  st("logins-loading", "#logins-loading", { prep: (m) => { m.delay.logins = 60000; } }),
  st("logins-error", "#logins-err", { errs: true, prep: (m) => { m.failNext = "logins"; } }),
];
const state = (name) => STATES.find((s) => s.name === name);
module.exports = { STATES, state };

// Opens a state in a page of its own → { ctx, page, errors, foreign }.
async function openState(browser, s, { w = 1280, h = 900, lang = "en" } = {}) {
  const { setup } = require("./lib");
  mock.reset();
  if (s.prep) s.prep(mock);
  const r = await setup(browser, { width: w, height: h }, { lang, keep: true, hash: s.mine ? "" : s.hash });
  if (s.mine) await r.page.evaluate(([m, to]) => { localStorage.setItem("delardi_device", m); location.hash = to; }, [mock.MARKER, s.hash]);
  if (s.act) await s.act(r.page, mock);
  for (const sel of s.here) await wait(sel)(r.page);
  return r;
}
module.exports.openState = openState;

if (require.main === module) (async () => {
  const [dir, ...only] = process.argv.slice(2), fs = require("fs"), path = require("path");
  if (!dir) { console.error("node qa/states_more.js <folder> [name …]"); process.exit(2); }
  fs.mkdirSync(dir, { recursive: true });
  const browser = await require("playwright").chromium.launch();
  for (const s of STATES.filter((x) => !only.length || only.includes(x.name))) for (const lang of (process.env.LANGS || "en,ru").split(",")) for (const w of (process.env.W || "390,820,1280,1850").split(",").map(Number)) {
    const { ctx, page } = await openState(browser, s, { w, lang });
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(dir, [s.name, lang, w].join("-") + ".png"), fullPage: s.kind === "page" });
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
