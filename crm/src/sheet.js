/* ===========================================================================
   A phone's forms: every form on the client's page opens as a panel from the bottom with Save and Cancel pinned; a delete, a
   merge and "Merge with another record" take the whole screen. The panel stands above the keyboard.
   ========================================================================= */
Object.assign(RU, {
  "{field}, {action}": "{field}, {action}",
  "decide": "решить",
  "confirm": "подтвердить",
  "add": "добавить",
  "change": "изменить",
  "Set {id} aside": "Отложить {id}",
  "Delete {id}?": "Удалить {id}?",
  "Merge with another record": "Объединить с другой записью",
});
// Forms that open as a bottom panel on a phone, and those that take the screen.
const SHEET_KINDS = ["field", "park", "delete", "merge", "lookup", "owner", "contact", "note"];
const FULL_KINDS = ["delete", "merge", "lookup"];
function sheetMode() { return !!(S.edit && SHEET_KINDS.includes(S.edit.kind) && isPhone()); }
function sheetTitle(c) {
  const e = S.edit;
  if (e.kind === "field") {
    const flag = c[e.field + "_flag"] || "none";
    const action = flag === "conflict" ? "decide" : flag === "gap" ? "confirm" : flag === "none" ? "add" : "change";
    return tr("{field}, {action}", { field: tr(FIELD_LABEL[e.field]), action: tr(action) });
  }
  if (e.kind === "park") return tr("Set {id} aside", { id: c.client_id });
  if (e.kind === "delete") return tr("Delete {id}?", { id: c.client_id });
  if (e.kind === "merge") return tr("Merge two records");
  if (e.kind === "lookup") return tr("Merge with another record");
  if (e.kind === "owner") return tr("Change owner");
  if (e.kind === "contact") return tr("Contact");
  if (PERSONAL_KINDS.includes(e.kind)) return personalSheetTitle();
  return tr("Add a note");
}
// The record the panel is about, in one line, for the full-screen steps.
function sheetContext(c) {
  return el("p", { class: "sheet-ctx" }, [el("b", { text: bestName(c) }), " · " + c.client_id + " · " + fmtSum(c.lifetime_spend_uzs)]);
}
// The panel's place on the client's page. It is there while a form is open in it, whatever is drawn again beside it, and
// open means open on kitLayer: the focus stays in, the page behind is shut, Escape and a press beside it close the form
// (closeEditAsk: with typing in it, the question first). The focus goes back to the button at the end of renderDrawer.
let sheetLayer = null;
function sheetWrap(on) {
  let wrap = $("#drawer .sheet-wrap");
  if (on && !wrap) {
    wrap = el("div", { class: "sheet-wrap" }, [el("div", { class: "sheet-scrim" })]);
    $("#drawer").append(wrap);
  }
  if (!on && wrap) { sheetOff(); wrap.remove(); wrap = null; }
  return wrap;
}
function sheetOff() {
  const l = sheetLayer;
  sheetLayer = null;
  document.documentElement.classList.remove("sheet-on", "sheet-full");
  if (l) l.close(false);
}
function fillSheet(wrap, data) {
  const c = data.client, e = S.edit;
  const full = FULL_KINDS.includes(e.kind);
  let body;
  if (e.kind === "field") body = [fieldForm(c, e.field, c[e.field + "_flag"] || "none", (data.field_meta || {})[e.field])];
  else if (e.kind === "park" || e.kind === "delete") body = [sheetContext(c), stateForm(c)];
  else if (e.kind === "merge") body = [sheetContext(c), el("div", { class: "dup" }, [dupCard(e.peek), mergeForm(c, e.peek)])];
  else if (e.kind === "lookup") body = [sheetContext(c), lookupForm(c, e)];
  else if (e.kind === "owner") body = [ownerEditor(c)];
  else if (e.kind === "contact") body = [contactForm(c, e)];
  else if (PERSONAL_KINDS.includes(e.kind)) body = personalSheetBody(data);
  else body = [noteForm(e)];
  const old = wrap.querySelector(".sheet"), sheet = el("section", { class: "sheet" + (full ? " full" : "") + (old ? " still" : ""), role: "dialog", "aria-modal": "true",
    "aria-labelledby": "sheet-title", "data-kind": e.kind, tabindex: "-1" }, [
    el("div", { class: "sheet-head" }, [
      el("h3", { id: "sheet-title", text: sheetTitle(c) }),
      el("button", { class: "btn subtle close", type: "button", "aria-label": tr("Close"), disabled: S.busy ? true : null,
        onclick: closeEditAsk, text: "×" }),
    ]),
    el("div", { class: "sheet-body" }, body),
  ]);
  if (old) old.replaceWith(sheet); else wrap.append(sheet);
  document.documentElement.classList.add("sheet-on");
  document.documentElement.classList.toggle("sheet-full", full);
  if (sheetLayer) kitLayerCover();                  // what was drawn beside it is shut too
  else sheetLayer = kitLayer(wrap, { focus: ".sheet", scrim: wrap.firstChild, remove: false, canClose: () => { if (!S.busy) closeEditAsk(); return false; }, onClose: () => { sheetLayer = null; } });
}
// iPhone keyboards cover a fixed panel rather than resizing the page, so the
// panel is lifted by the keyboard's height. (Android resizes the page itself:
// see interactive-widget in the viewport tag.)
(function keyboardLift() {
  const vv = window.visualViewport;
  if (!vv) return;
  const set = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty("--kb", kb + "px");
    toastPlace();
  };
  vv.addEventListener("resize", set); vv.addEventListener("scroll", set);
})();
