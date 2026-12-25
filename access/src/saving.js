/* Delardi Access — saving.js
   What is typed and not saved, the ways out that ask about it, and the passing message. */
function toast(msg, isErr) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 4200);
}
// Typed and not saved (ui/unsaved.js asks before every way out while it is): the person form differs from what was
// loaded, or a device name being typed differs from the saved one.
function panelDirty() {
  const P = S.panel;
  return !S.locked && !!P && JSON.stringify(P.form) !== P.orig;
}
function deviceDirty() {
  const st = S.devices;
  return !S.locked && !!st && st.editing !== null && !!st.edit && st.edit.dirty();
}
const typingDirty = () => panelDirty() || deviceDirty();
// Leave was said: the typing is dropped (the panel closes, the device name goes back).
function dropTyping() {
  if (panelDirty()) closePanel();
  if (deviceDirty()) S.devices.edit.drop();
}
// A link inside the tool (a tab, See rights): the unsaved question first; on Leave the typing is dropped. A new tab is
// left alone.
function linkGo(e, then) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  kitUnsavedAsk(LANG).then((ok) => { if (!ok) return; dropTyping(); if (then) then(); location.hash = href; });
}
