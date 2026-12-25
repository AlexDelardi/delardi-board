/* Delardi Access — parts.js
   What several screens are built of: a sheet over the page, the head of a screen, what stands there while the data is on its way. */
/* ----------------------------------------------------------------- dialogs
   modal(id, title, body, foot): a sheet over the page (not inside #app, so a
   redraw of the page leaves it open). A yes / no question is the kit's kitConfirm()
   (ui/confirm.js). fixed: the sheet has no × and a tap on the scrim does nothing (it closes only by its own button). */
function modal(id, title, body, foot, cls, fixed) {
  const old = document.getElementById(id);
  if (old) old.remove();
  const close = () => { const h = document.getElementById(id); if (h) h.remove(); };
  const host = el("div", { id, class: "modal-wrap" + (cls ? " " + cls : "") },
    el("div", { class: "modal-scrim", onclick: fixed ? null : close, onmousedown: fixed ? (e) => e.preventDefault() : null }),   // fixed: a tap leaves focus where it is
    el("section", { class: "modal" + (cls ? " " + cls : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": id + "-title" },
      el("div", { class: "modal-head" },
        el("h3", { id: id + "-title", text: title }),
        fixed ? null : el("button", { class: "btn subtle close", type: "button", id: id + "-close", "aria-label": tr("Close"), onclick: close, text: "×" })),
      el("div", { class: "modal-body" }, body),
      foot ? el("div", { class: "modal-foot" }, foot) : null));
  document.body.appendChild(host);
  return { host, close };
}

// parent.append() writes null and arrays as text; this skips the former and flattens the latter.
function put(parent, ...kids) {
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) parent.append(k);
  return parent;
}
/* A screen: its title with how old it is, what chooses or adds at the right, why the last reading brought nothing, and what it
   holds, which stands in frames. kind: the slot it is drawn from (data.js). */
function screenBox(name, title, kind, tools) {
  const st = S[kind], mark = typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null, at = st.data && { t: fmtTime(st.at) };
  return put(el("section", { class: "screen", id: "screen-" + name }),
    el("div", { class: "page-head" },
      el("div", { class: "page-name" }, el("h1", { class: "title", text: title }), mark,
        at ? el("span", { class: "fresh" }, el("span", { class: "small", id: "as-of", text: tr("As of {t}", at) }), el("span", { class: "small as-of-day", text: fmtDate(st.at) }),
          el("button", { type: "button", class: "btn quiet", id: "refresh", disabled: st.busy ? true : null, onclick: askAgain, text: tr(st.busy ? "Refreshing…" : "Refresh") })) : null),
      tools ? el("div", { class: "page-tools" }, tools) : null),
    at && st.err && !isOld(kind) ? el("p", { class: "notice", role: "alert", id: "stale-err", text: st.err + " " + tr("What stands below is from {t}.", at) }) : null);
}
// What a screen shows while its data is loading or could not be loaded. → true when it should stop there. ids: "doc", "devices", …
function pending(sec, kind, ids) {
  const st = S[kind];
  if (st.err && (!st.data || isOld(kind))) {
    sec.append(el("div", { class: "frame err-box", role: "alert", id: ids + "-err" }, el("p", { text: st.err }), el("button", { type: "button", class: "btn", onclick: () => load(kind), text: tr("Try again") })));
    return true;
  }
  if (st.data) return false;
  if (!st.busy) { st.busy = true; queueMicrotask(() => load(kind)); }
  sec.append(el("p", { class: "frame loading", role: "status", "aria-busy": "true", id: ids + "-loading", text: tr("Loading…") }));
  return true;
}
// Over what is still the answer to the choice before (another period, another kind of notices).
const oldNote = (kind) => (isOld(kind) ? el("p", { class: "old-note", role: "status", "aria-busy": "true", text: tr("Loading… What stands below is still the choice before.") }) : null);
