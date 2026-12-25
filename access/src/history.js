/* Delardi Access — history.js
   What was changed, by whom and when: the lines of the history, under Rights for everybody and in the card for one person. */
function historyLine(h) {
  const v = (x) => (blank(x) ? tr("empty") : x);
  let what;
  if (h.action === "right") what = tr(RIGHT_LABEL[h.field] || h.field) + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile" && h.field === "sells") what = tr("Sells") + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile") what = tr(h.field === "rep" ? "Sales rep name" : "Role") + ": " + v(h.old_value) + " → " + v(h.new_value);
  else if (h.action === "active") what = tr(h.new_value === "true" ? "switched on" : "switched off");
  else if (h.action === "add") what = tr("added");
  else if (h.action === "passcode") what = tr("new passcode");
  else if (h.action === "passcode_view") what = tr("passcode looked up");
  else what = h.action;
  return el("li", { class: "h-line", "data-action": h.action },
    el("span", { class: "h-when num", text: fmtDate(h.at) + ", " + fmtTime(h.at) }), el("span", { class: "h-who", text: h.actor }), el("span", { class: "h-person", text: h.person }), el("span", { class: "h-what", text: what }));
}
/* The history of one person, for their card (card.js): a part of the card, or null while it has nothing to show. */
function historyBox(personId) { return null; }
