// The stand-in for hub-api (the home page's sign-in service), held in memory: invented people only. Shared by qa/hub.cjs
// and qa/lib/v4tools.cjs. world() makes one server's state; hub(world, body) answers one call as [status, json].
"use strict";
// The tools map as hub-api answers it: each tool once, under its id (hub_tools); an old label is still accepted as input.
const ALL = { registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, labels: true, access: true, crm_edit: true, catalogue_manage: true };
const REP = Object.assign({}, ALL, { inventory: false, performance: false, access: false, crm_edit: false, catalogue_manage: false });
const ID_OF = { sales: "registry", stock: "inventory", perf: "performance" };   // as tool_id() resolves an old label

function world() {
  return { codes: { boss: "Zz Tessa Boss", rep: "Zz Rita Rep" }, tools: { "Zz Tessa Boss": Object.assign({}, ALL), "Zz Rita Rep": Object.assign({}, REP) }, sessions: {}, calls: [], toolCalls: [],
    hubDown: false, news: null, registry: null, seen: [], seenStatus: 200, seenFirstStatus: 0, seenDelay: 0, toolStatus: 401, toolDelay: 0, n: 0, touchStatus: 0, unread: 0, deviceBack: null };
}
function hub(w, body) {
  w.calls.push(body);
  const s = body.token ? w.sessions[body.token] : null;
  if (body.action === "unlock") {
    const name = w.codes[body.passcode];
    if (body.passcode === "flood") return [429, { error: "Too many wrong passcodes. Try again in 15 minutes." }];
    if (body.passcode === "pause") return [429, { error: "Sign-in is paused for 15 minutes. Try again later." }];
    if (!name) return [401, { error: "That passcode is not right." }];
    const token = "tok" + (++w.n) + "-" + "x".repeat(40);
    w.sessions[token] = name;
    const out = { token, name, expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: w.tools[name], notices_unread: w.unread };
    if (w.deviceBack !== null) out.device = w.deviceBack;
    if (w.registry) out.registry = w.registry;
    if (w.news) out.news = w.news;
    return [200, out];
  }
  if (body.action === "lock") { delete w.sessions[body.token]; return [200, { ok: true }]; }
  if (body.action === "touch" && w.touchStatus) return [w.touchStatus, { error: "stand-in answer" }];   // the answer to force: 400, 403, 429, 500
  if (!s || !w.tools[s]) return [401, { error: "Sign in to continue." }];
  if (body.action === "me") return [200, Object.assign({ name: s, expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: w.tools[s], notices_unread: w.unread }, w.registry ? { registry: w.registry } : {})];
  if (body.action === "seen") {
    // the service's rule: ids is an array of at most 20 positive whole numbers
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length > 20 || !ids.every((n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0)) return [400, { error: "ids must be a list of at most 20 positive whole numbers." }];
    w.seen.push(ids); if (w.seenFirstStatus && w.seen.length === 1) return [w.seenFirstStatus, { error: "stand-in failure" }];
    return w.seenStatus === 200 ? [200, { ok: true }] : [w.seenStatus, { error: "stand-in failure" }]; }
  if (body.action === "open") return [200, { ok: true, allowed: !!w.tools[s][ID_OF[body.tool] || body.tool] }];
  if (body.action === "touch") return [200, { ok: true }];
  return [400, { error: "Unknown action" }];
}
module.exports = { ALL, REP, ID_OF, world, hub };
