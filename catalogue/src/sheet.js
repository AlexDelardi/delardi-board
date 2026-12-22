/* ===========================================================================
   The panel of the selection's sheet: who it is for, whether prices show, and
   the PDF ready to share or save before the tap. The file is drawn in pdf.js,
   the printed sheet in selection.js.
   ========================================================================= */
Object.assign(RU, {
  "The sheet": "Лист для клиента",
  "Client's name": "Имя клиента",
  "Optional, not kept. Left empty, the sheet says “{d}”.": "Необязательно, не сохраняется. Если оставить пустым, на листе будет «{d}».",
  "Show prices": "Показывать цены",
  "Preparing…": "Готовим…",
  "Share PDF": "Поделиться PDF",
  "Save PDF": "Сохранить PDF",
  "Print": "Печать",
  "The PDF can be sent straight to Telegram or saved to Files.": "PDF можно сразу отправить в Telegram или сохранить в „Файлы“.",
  "The PDF is saved to your downloads.": "PDF сохранится в загрузках.",
  "Could not prepare the PDF.": "Не удалось подготовить PDF.",
  "Sharing did not work here. The PDF is saved to your downloads.": "Поделиться не удалось. PDF сохранён в загрузках.",
});

/* -------------------------------------------------------------- the sheet */
// A small panel first: who it is for and whether prices show. Nothing typed here is kept.
// The sheet leaves as a PDF file (pdf.js). The file is made as soon as the panel opens and again when an option
// changes, because the share sheet only opens from a call made straight from the tap: at the tap the file must exist.
function openSheetOptions(lines) {
  kitUndoClear();   // the sheet is made of the list as it is now: an Undo still on offer would change the list behind it
  S.selSheet = { who: "", prices: !S.hide, lines, busy: false, file: null, pdfText: null, pdfPages: 0, pdfPhotos: 0, failed: false, job: null, timer: null, pics: new Map(), urls: [] };
  // known before the first file is ready, for the line that says where the PDF goes; asked again of the real file
  try { S.selSheet.share = sheetCanShare(new File([""], "Delardi_Selection.pdf", { type: "application/pdf" })); } catch (e) { S.selSheet.share = false; }
  const o = S.selSheet, box = o.box = el("div", { class: "panel sheet sel-sheet", role: "dialog", "aria-modal": "true" });
  renderSheetOptions();
  // under a mouse the cursor is in the name; on a touch screen the keyboard would come up over the button
  openPanel(box, { focus: sheetDesk() ? "#sheet-who" : null, opener: ".sel-actions .btn.primary", closed: sheetClosing });
  sheetPrepare(o);
}
// Printing stays for a desk computer (a mouse): there the print window works, and it is what the sheet always did.
const sheetDesk = () => !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
// The sheet is emptied when the panel closes, not on "afterprint": an iPad reports the print as over before it has drawn the preview.
function sheetClosing() { sheetDrop(S.selSheet); S.selSheet = null; $("#print").innerHTML = ""; }
const closeSheetOptions = leavePanel;
function sheetCanShare(file) {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { return false; }
}
// Delardi_Selection_<who>_<dd.mm.yyyy>.pdf. Of the name only letters (Cyrillic too), digits, "-" and "_" stay, a space
// becomes "_", 40 characters at most: a name that every phone and messenger takes. No name typed, no name in it.
function sheetFileName(who) {
  const d = new Date(), two = (n) => String(n).padStart(2, "0");
  const safe = [...String(who || "").trim().replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_-]/gu, "")].slice(0, 40).join("");
  return "Delardi_Selection_" + (safe ? safe + "_" : "") + two(d.getDate()) + "." + two(d.getMonth() + 1) + "." + d.getFullYear() + ".pdf";
}
// The file on hand no longer says what the panel says: it is let go and the button waits. A making still under way is
// stopped, and its answer is not taken even if it comes (o.job tells whose turn it is).
function sheetStale(o) {
  if (o.job) o.job.abort();
  o.job = null; o.file = null; o.pdfText = null; o.failed = false;
  clearTimeout(o.timer);
  sheetButton(o);
}
function sheetPrepare(o) {
  sheetStale(o);
  const job = o.job = new AbortController();
  const who = o.who.trim();
  pdfSheet(o.lines, { who, prices: o.prices }, { signal: job.signal, pics: o.pics }).then((made) => {
    if (S.selSheet !== o || o.job !== job) return;
    o.file = new File([made.blob], sheetFileName(who), { type: "application/pdf" });
    o.pdfText = made.text; o.pdfPages = made.pages; o.pdfPhotos = made.photos;
    o.share = sheetCanShare(o.file);
    sheetButton(o);
  }).catch(() => {
    if (S.selSheet !== o || o.job !== job) return;
    o.failed = true; sheetButton(o);   // the panel says so itself: a message over it would lie on its own "Try again"
  });
}
// The main button and the line under the options, as things stand: waiting, ready to share or to save, or to try again.
function sheetButton(o) {
  const btn = $("#sheet-go"), hint = $("#sheet-hint");
  if (!btn || S.selSheet !== o) return;
  // a button that is switched off drops the focus: it is given back when the file is there ("Try again" by the keyboard)
  const wait = !o.file && !o.failed;
  if (wait && document.activeElement === btn) o.held = true;
  btn.disabled = wait;
  if (!wait && o.held) { o.held = false; if (document.activeElement === document.body) btn.focus(); }
  btn.setAttribute("aria-busy", !o.file && !o.failed ? "true" : "false");
  btn.textContent = o.failed ? tr("Try again") : !o.file ? tr("Preparing…") : tr(o.share ? "Share PDF" : "Save PDF");
  if (hint) hint.classList.toggle("err", o.failed);
  if (hint) hint.textContent = o.failed ? tr("Could not prepare the PDF.") : tr(o.share ? "The PDF can be sent straight to Telegram or saved to Files." : "The PDF is saved to your downloads.");
}
// Into the downloads, through a link to the file held in memory. The address is given back when the panel closes
// (or a minute on): at once would be too soon for a browser still reading the file.
function sheetSave(o) {
  const url = URL.createObjectURL(o.file);
  o.urls.push(url);
  const a = el("a", { href: url, download: o.file.name, class: "sr-only" });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { URL.revokeObjectURL(url); o.urls = o.urls.filter((u) => u !== url); }, 60000);
}
// The tap on the main button. Nothing is awaited before navigator.share: Safari opens the share sheet only then.
function sheetHand(o) {
  if (o.failed) { sheetPrepare(o); return; }
  if (!o.file) return;
  if (!o.share) { sheetSave(o); return; }
  // one share sheet at a time: a second tap before it shows would be refused by the browser and read as a failure
  if (o.sharing) return;
  const file = o.file;
  let asked;
  o.sharing = true;
  try { asked = navigator.share({ files: [file], title: "Delardi · " + tr("A selection for you") }); } catch (e) { asked = Promise.reject(e); }
  Promise.resolve(asked).then(() => { o.sharing = false; }, (e) => {
    o.sharing = false;
    // the person closed the share sheet, or one is already open: nothing went wrong
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    if (S.selSheet !== o || o.file !== file) return;
    sheetSave(o);
    toast(tr("Sharing did not work here. The PDF is saved to your downloads."));
  });
}
// The panel is going: whatever is being made stops, and what was held for it is given back.
function sheetDrop(o) {
  if (!o) return;
  if (o.job) o.job.abort();
  o.job = null; o.file = null;
  clearTimeout(o.timer);
  for (const u of o.urls) URL.revokeObjectURL(u);
  o.urls = [];
  for (const pic of o.pics.values()) if (pic && pic.close) pic.close();
  o.pics.clear();
}
// Drawn once, and again only in another language (then the file is made again too): a page drawn again behind the panel
// leaves the name, the cursor and the focus alone.
function renderSheetOptions() {
  const o = S.selSheet;
  if (!o || o.lang === LANG) return;
  const again = !!o.lang; o.lang = LANG;
  // a change makes the file on hand out of date at once; the new one is made when the typing pauses
  const who = el("input", { type: "text", id: "sheet-who", maxlength: "80", autocomplete: "off", value: o.who, placeholder: tr("Client's name"), "aria-describedby": "sheet-who-hint", oninput: (e) => {
    const was = o.who.trim(); o.who = e.target.value;
    if (o.who.trim() === was) return;
    sheetStale(o); o.timer = setTimeout(() => sheetPrepare(o), 400);
  } });
  o.box.setAttribute("aria-label", tr("The sheet"));
  o.box.replaceChildren(panelHead(tr("The sheet")),
    el("div", { class: "scroll" }, [
      el("div", { class: "grp" }, [el("label", { class: "lbl", for: "sheet-who", text: tr("Prepared for") }), who,
        el("p", { class: "sel-hint", id: "sheet-who-hint", text: tr("Optional, not kept. Left empty, the sheet says “{d}”.", { d: tr("Delardi client") }) })]),
      el("div", { class: "grp" }, [el("label", { class: "check" }, [el("input", { type: "checkbox", id: "sheet-prices", checked: o.prices ? "checked" : null, onchange: (e) => { o.prices = e.target.checked; sheetPrepare(o); } }), tr("Show prices")])]),
      el("p", { class: "sel-hint", id: "sheet-hint", "aria-live": "polite" }),
    ]),
    el("footer", {}, [
      el("button", { class: "btn", type: "button", onclick: leavePanel, text: tr("Cancel") }),
      sheetDesk() ? el("button", { class: "btn", id: "sheet-print", type: "button", onclick: async (e) => {
        // The print window takes the page as it is at that instant, and a picture just put on the sheet has not arrived yet:
        // the sheet is built, its pictures are waited for, and only then does it go to print.
        const btn = e.currentTarget; if (btn.disabled) return;
        // what the sheet says is fixed here: the name and the prices switch are held until it has gone to print
        const held = [...document.querySelectorAll(".sel-sheet input")];
        held.forEach((i) => { i.disabled = true; });
        btn.disabled = true; btn.textContent = tr("Preparing…");
        buildPrintSheet(o.lines, { who: o.who.trim(), prices: o.prices });
        await sheetPictures();
        held.forEach((i) => { i.disabled = false; });
        btn.disabled = false; btn.textContent = tr("Print");
        if (S.selSheet === o && document.activeElement === document.body) btn.focus();
        if (S.selSheet === o) window.print();
      }, text: tr("Print") }) : null,
      el("button", { class: "btn primary", id: "sheet-go", type: "button", disabled: "disabled", onclick: () => sheetHand(o), text: tr("Preparing…") }),
    ]));
  if (again) sheetPrepare(o); else sheetButton(o);
}
