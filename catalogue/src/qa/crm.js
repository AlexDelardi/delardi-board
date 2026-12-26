// crm-api as Find client in the Catalogue asks it (catalogue/src/crmclients.js), with invented clients. setCrm(o): { can_edit }
// signs in to it; false: nobody is. crmLog: what was asked. crmGate.answer: the next answer instead, [status, words] or "offline"; crmGate.ref: () => for the next "reference" alone, a promise of true (as always) or false (refused).
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";
let CLIENTS = [], session = null;
const crmLog = [], crmGate = { answer: null, hold: null, ref: null };
const row = (id, name, owner, last) => ({ client_id: id, display_name: name, client_owner: owner, last_purchase_at: last, record_type: "client", phone: "+99890111" + id.slice(-4) });
function setCrm(o) {
  crmLog.length = 0; Object.assign(crmGate, { answer: null, hold: null, ref: null });
  CLIENTS = [row("DLD-0002", "Zz Соколова Мария", "Zz Rep A.", "2026-11-20"), row("DLD-0003", "Zz Соколов Игорь", "Shared (store)", null)];
  session = o ? { token: "crm-token", can_edit: !!o.can_edit, name: "Zz Tester", expires_at: new Date(Date.now() + 36e5).toISOString() } : null;
  return session;
}
const card = (c) => ({ client: { client_id: c.client_id, record_state: c.record_state || "open", name_colibri: c.display_name, client_owner: c.client_owner, last_purchase_at: c.last_purchase_at }, queue: { display_name: c.display_name },
  transactions: c.last_purchase_at ? [{ sold_at: c.last_purchase_at, brand: "Aurelle", cat_name_en: "Zz ring", cat_name_ru: "Zz кольцо", net_uzs: 31500000, ticket_line_id: "zz-line" }] : [],
  rollup: { lines: c.last_purchase_at ? 1 : 0, net: c.last_purchase_at ? 31500000 : 0 }, events: [], personal: { about: "Zz likes sapphires" }, important_dates: [{ kind: "anniversary", month: 6, day: 5, year: 2015 }] });
function handle(b) {
  crmLog.push(b);
  if (crmGate.answer) { const a = crmGate.answer; crmGate.answer = null; return a === "offline" ? a : [a[0], { error: a[1] }]; }
  if (!session || b.token !== session.token) return [401, { error: "Your session has expired. Enter your passcode again." }];
  if (b.action === "reference") return [200, { my_rep: "Zz Rep A.", sales_reps: [{ label: "Zz Rep A.", active: true }, { label: "Zz Rep B.", active: true }] }];
  if (b.action === "clients") return [200, { rows: CLIENTS.filter((c) => [c.client_id, c.display_name, c.phone].join(" ").toLowerCase().includes(String(b.q).toLowerCase())).slice(0, b.limit || 8) }];
  if (b.action === "client") { const c = CLIENTS.find((x) => x.client_id === b.id); return c ? [200, card(c)] : [404, { error: "No record with that reference." }]; }
  if (b.action === "client_add") {
    if (CLIENTS.some((c) => c.display_name === b.name) && !b.force) return [409, { error: "Already on file: " + CLIENTS.find((c) => c.display_name === b.name).client_id + ". Open that record, or say it is a different person." }];
    const c = row("PRS-900" + CLIENTS.length, b.name, b.owner, null); CLIENTS.push(c); return [200, card(c)];
  }
  return [400, { error: "Unknown action: " + b.action }];
}
async function route(page) {
  await page.route(API, async (r) => {
    const b = JSON.parse(r.request().postData() || "{}"), wait = b.action === "reference" && crmGate.ref;
    if (wait) crmGate.ref = null;
    let a = handle(b);
    if (wait && !(await wait())) a = [500, { error: "Zz down" }];
    if (crmGate.hold) await crmGate.hold;
    if (a === "offline") return r.abort("internetdisconnected").catch(() => {});
    await r.fulfill({ status: a[0], contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(a[1]) }).catch(() => {});
  });
}
const signedIn = () => session, nameOf = (id) => (CLIENTS.find((c) => c.client_id === String(id).toUpperCase()) || {}).display_name;
const crmClient = (id) => CLIENTS.find((c) => c.client_id === id);
module.exports = { crmClient, setCrm, crmLog, crmGate, route, signedIn, nameOf };
