/* ===========================================================================
   Add a client, over the CRM's page. The form is addclient.js, which the till has too (there registry/src/client.js does
   what this file does here): on the kit's controller, so that the focus goes into the form, stays in it and goes back to
   the button, and the page behind is shut. Escape and a press beside it ask first when something is typed (typing.js).
   Its save is a write as any other (sendWrite, app.js): after 20 seconds the form is free, the request stays under way, the next
   press in that form waits for it and takes its late answer, so nobody is added twice. A form opened since is another client and
   does not wait: the service itself refuses a number or a name that is on file.
   ========================================================================= */
let addLayer = null;
const drawAddClient = renderAddClient, dropAddClient = closeAddClient;
renderAddClient = function () {
  if (!S.add) return;
  const fresh = !$("#addwrap"), back = fresh && opener();
  drawAddClient();
  if (!fresh) return;
  const host = $("#addwrap");
  addLayer = kitLayer(host, { focus: "#add-name", scrim: host.firstChild, remove: false, fallback: back,
    canClose: () => { if (!S.addBusy) closeAddAsk(); return false; } });
  toastPlace();                                      // the lines that stay make room for it, and it for them
};
closeAddClient = function (fromHistory, then) {
  const layer = addLayer, host = $("#addwrap");
  addLayer = null;
  if (host) host.hidden = true;                      // first out of sight, then the focus goes back
  if (layer) layer.close(!S.locked);
  dropAddClient(fromHistory, then);
  if (host) toastPlace();
};

/* ---------------------------------------------------- the save, its answer late */
const NEW = "";                                      // where a client who has no number yet stands among the writes under way
let addSent = null;                                  // the last one sent: its form, what stood in it, over (it has ended), and what came after the limit
const addHolds = (e) => e && JSON.stringify([e.name, e.phone, e.gender, e.dobText, e.owner, e.how, e.note].map(typedText));
const callPlain = call;
// the form's own request (addSubmit, addclient.js); sendWrite's, which says how long it waits, goes through
call = (action, payload, limit, times) => (action === "client_add" && !times ? sendNew(payload) : callPlain(action, payload, limit, times));
async function sendNew(payload) {
  const e = S.add, session = S.session, holds = addHolds(e);
  const was = addSent && addSent.form === e ? addSent : null;
  if (was && !was.over) {
    await inTime(was.ends, apiLimit() * 0.75);
    if (S.locked || S.session !== session || S.add !== e) throw unsent(tr("the form was closed first."));
    if (!was.over) throw notYet(true);
  }
  if (was && was.holds === holds && was.err) { addSent = null; throw was.err; }
  if (was && was.id && !payload.force) {             // the earlier one is on file: this is it, or the person says that it is another
    if (was.holds === holds) return was.data;
    throw Object.assign(new Error(tr("Already on file") + ": " + was.id), { status: 409 });
  }
  const now = addSent = { form: e, session, holds, over: false };
  now.ends = new Promise((done) => { now.end = () => { now.over = true; done(); }; });
  try { const r = await sendWrite(NEW, "client_add", payload, (data, err) => { now.end(); lateNew(now, data, err); }); now.end(); return r; }
  catch (x) { if (!x.cut) now.end(); throw x.status === undefined ? new Error(tr(NO_ANSWER)) : x; }      // an answer that broke off on its way
}
// The answer after the limit. The form still holds what was sent: it goes on as after any answer. Typed on since: it says that
// the first is on file. Left: a line instead of the one that said that it is not known.
function lateNew(w, data, err) {
  if (S.locked || S.session !== w.session || (err && lostAnswer(err))) return;
  Object.assign(w, { data, err, id: data && data.client.client_id });
  if (!S.add || S.add !== w.form) {
    for (const n of document.querySelectorAll("#toast-stay > div")) if ([NO_ANSWER, RU[NO_ANSWER]].includes(n.firstChild.textContent)) toastStayOff(n);
    if (err) toastStay(tr("Add a client") + ": " + err.message);
    else { toast(tr("Saved: {id}.", { id: w.id })); refreshBehind(); }
    return;
  }
  if (S.addBusy) return;                             // the next press waits for this one (sendNew)
  if (addHolds(w.form) === w.holds) { addSubmit(false); return; }
  S.addErr = err ? null : tr("Already on file") + ": " + w.id;
  S.add.onFile = err ? null : [w.id];
  renderAddClient();
}
