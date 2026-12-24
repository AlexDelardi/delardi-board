/* ===========================================================================
   Add a client, over the CRM's page. The form is addclient.js, which the till has too (there registry/src/client.js does
   what this file does here): on the kit's controller, so that the focus goes into the form, stays in it and goes back to
   the button, and the page behind is shut. Escape and a press beside it ask first when something is typed (typing.js).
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
