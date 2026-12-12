/* ===========================================================================
   Stock — Photos on the piece sheet (Editor mode, spec 2026-11-30, Stock editor mode).
   Under the editor blocks a Photos block shows the photos of the piece's design colour (stock-api `photos`) and, with the
   edit right, adds one (`photo_add`), makes one main (`photo_main`) or removes one (`photo_remove`); each answer is the
   whole list and the block is redrawn from it. Photos belong to the colour, so every piece of it shows them.
   S.pc.ed.ph = { list (null until loaded), base (photo_base), main (main_thumb: the design's one main photo, the thumb the list
                  cards show; it may be a photo of another colour, not listed), loading, loadErr, err (a refusal),
                  up (a photo is on its way) }. Remove asks first, with the kit's confirm (kitConfirm);
   Make main is done at once and offers the kit's undo bar (kitUndo).
   The actions share the editor's one in-flight flag, ed.busy.
   The page shrinks a photo itself (shrinkPhoto) so the iPad sends two small files, not the camera's original.
   ========================================================================= */
Object.assign(RU, {
  "Photos": "Фотографии",
  "Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales.":
    "Фотографии относятся к цвету модели: они видны у каждого изделия этого цвета в Складе, Каталоге и Продажах.",
  "Could not load the photos.": "Не удалось загрузить фотографии.",
  "No photos yet.": "Фотографий пока нет.",
  "Main": "Главное",
  "All colours": "Все цвета",
  "Make main": "Сделать главным",
  "Remove": "Удалить",
  "Remove this photo?": "Удалить это фото?",
  "This cannot be undone.": "Это нельзя отменить.",
  "Shown for every colour of this design.": "Оно показывается для всех цветов этой модели.",
  "The main photo is the one the lists show for this design.": "Главное фото — то, которое списки показывают для этой модели.",
  "Remove photo": "Удалить фото",
  "Keep photo": "Оставить фото",
  "Add photo": "Добавить фото",
  "Uploading…": "Загрузка…",
  "Choose a photo.": "Выберите фотографию.",
  "Main photo changed.": "Главное фото изменено.",
  "Could not undo.": "Не удалось отменить.",
  "That photo is no longer there.": "Этого фото больше нет.",
  "The piece is no longer open.": "Изделие больше не открыто.",
  // refusals of the API and of the database (cat_photo_add, cat_photo_main, cat_photo_remove), shown as they come
  "This colour already has 12 photos.": "У этого цвета уже 12 фотографий.",
  "That photo is not of this design.": "Этого фото нет у этой модели.",
  "This piece has no design in the Catalogue.": "У этого изделия нет модели в Каталоге.",
  "The photo is missing its file.": "У фото нет файла.",
  "A photo is missing or too large.": "Фото не передано или слишком большое.",
  "Photos must be WebP or JPEG, both the same.": "Фото должны быть WebP или JPEG, оба в одном формате.",
  // the read-only photos on the piece sheet, for every viewer
  "Open the full photo": "Открыть фото целиком",
  "No photo": "Нет фото",
});

const PH_MAX = 12;                       // photos to a colour
const PH_BYTES = 25 * 1024 * 1024;       // a file bigger than this is not tried
const PH_FULL = 1200, PH_THUMB = 400;    // the long side of the two pictures sent

/* ------------------------------------------------------------- shrinking */
// Whether this browser writes WebP: null until the first photo is shrunk, then remembered for the page load, so a browser
// that cannot (older Safari) does not encode every photo twice.
let phWebp = null;
// The picture as the browser decodes it, turned as its EXIF says (a camera photo is often stored sideways):
// createImageBitmap, else an Image from an object URL.
async function decodePhoto(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { /* the Image route below */ } }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("The picture cannot be read.")); img.src = url; });
    return img;
  } finally { URL.revokeObjectURL(url); }
}
// The picture drawn with its long side at most `long` (a smaller one is not enlarged) and exported at quality 0.85.
// → { blob (null when the browser gives none), w, h }. The canvas is emptied straight after, so the iPad frees its memory.
async function photoBlob(pic, sw, sh, long, type) {
  const k = Math.min(1, long / Math.max(sw, sh));
  const c = document.createElement("canvas");
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); }      // JPEG has no transparency
  g.drawImage(pic, 0, 0, w, h);
  try {
    return { blob: await new Promise((ok) => c.toBlob(ok, type, 0.85)), w, h };
  } finally { c.width = 0; c.height = 0; }
}
// Both pictures in `type`, or null when the browser does not write that type (no blob, or a blob of another type).
async function photoPair(pic, sw, sh, type) {
  const good = (x) => !!(x.blob && x.blob.type === type);
  const full = await photoBlob(pic, sw, sh, PH_FULL, type);
  if (!good(full)) return null;
  const thumb = await photoBlob(pic, sw, sh, PH_THUMB, type);
  return good(thumb) ? [full, thumb] : null;
}
const blobBase64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1]);
  r.onerror = () => no(new Error("The picture cannot be read."));
  r.readAsDataURL(blob);
});
// → { full_b64, thumb_b64, width, height } (width and height of the large picture; base64 without the data: prefix).
// WebP; where the browser does not write WebP (older Safari: no blob, or a PNG) both pictures are JPEG, so they are always the
// same format. Once WebP has failed the page goes straight to JPEG (phWebp).
async function shrinkPhoto(file) {
  const pic = await decodePhoto(file);
  try {
    const sw = pic.naturalWidth || pic.width, sh = pic.naturalHeight || pic.height;
    if (!sw || !sh) throw new Error("The picture is empty.");
    let pair = null;
    if (phWebp !== false) {
      pair = await photoPair(pic, sw, sh, "image/webp");
      phWebp = !!pair;
    }
    if (!pair) pair = await photoPair(pic, sw, sh, "image/jpeg");
    if (!pair) throw new Error("The picture cannot be exported.");
    const [full, thumb] = pair;
    return { full_b64: await blobBase64(full.blob), thumb_b64: await blobBase64(thumb.blob), width: full.w, height: full.h };
  } finally { if (pic.close) pic.close(); }
}

/* ------------------------------------------------------------- the state */
const phState = (ed) => ed.ph || (ed.ph = { list: null, base: "", main: null, loading: false, loadErr: null, err: null, up: false });
// every photo answer is { photos, main_thumb, photo_base }
const phTake = (ph, o) => {
  ph.list = o.photos || []; ph.main = o.main_thumb || null; ph.base = o.photo_base || "";
  // the viewer's copy of the same photos follows every answer (an add, a new main, a removal), so a redraw that
  // starts a fresh Editor block from it (after saving a field) never brings an older list back
  const pc = S.pc, vw = pc && pc.vw;
  if (vw && vw.list && pc.ed && pc.ed.ph === ph) { vw.list = ph.list; vw.main = ph.main; vw.base = ph.base; }
};
const PH_ADD_MS = 60000;                 // photo_add's time limit: two pictures on a slow line (other calls: 20 s)

// The photos of the piece's design colour; `quiet` (after a refusal or a lost answer) keeps what is on screen and says nothing
// when it fails. `then(ph)` runs on the new list before it is drawn.
async function loadPhotos(pc, ed, quiet, then) {
  const ph = phState(ed);
  if (!quiet) ph.loading = true;
  try {
    const o = await api("photos", { piece_id: pc.d.piece.piece_id });
    if (!stillHere(pc) || pc.ed !== ed) return;
    phTake(ph, o); ph.loading = false; ph.loadErr = null;
    if (then) then(ph);
  } catch (e) {
    if (!stillHere(pc) || pc.ed !== ed) return;
    ph.loading = false;
    if (quiet) return;
    ph.loadErr = tr("Could not load the photos.") + " " + e.message;
  }
  renderPiece();
}

// The action wrote a line to the piece's History: the piece is read again (as the sheet does after a field save) and only its
// History is replaced, so what is typed in the editor blocks stays. A failed read changes nothing and says nothing.
async function photoHistory(pc, ed) {
  try {
    const d = await api(act("piece"), { piece_id: pc.d.piece.piece_id });
    if (!stillHere(pc) || pc.ed !== ed || !pc.d || !d || !Array.isArray(d.changes)) return;
    pc.d.changes = d.changes; pc.d.events = d.events;
    renderPiece();
  } catch (e) { /* the History shows the new line the next time the sheet is opened */ }
}
// One photo action at a time, on the editor's flag. `work` answers { photos, photo_base }.
async function photoRun(pc, upload, work) {
  const ed = pc.ed, ph = ed.ph;
  ph.err = null; ph.up = upload; ed.busy = true;
  renderPiece();
  try {
    const o = await work();
    if (S.locked || !stillHere(pc) || pc.ed !== ed) return;
    phTake(ph, o); ph.up = false; ed.busy = false;
    renderPiece();
    photoHistory(pc, ed);
  } catch (e) {
    if (S.locked) return;
    const msg = e.local ? e.message : edRefusal(e);
    if (!stillHere(pc) || pc.ed !== ed) { toast(msg, true); return; }
    ph.up = false; ed.busy = false; ph.err = msg;
    renderPiece();
    if (e.status === 409) loadPhotos(pc, ed, true);          // the list on screen may be stale
    else if (upload && e.status === 0 && !e.local) {
      // no answer (timeout or network): the server may have stored the photo all the same. The list is asked again, and a
      // photo that is new in it means the upload went through, so the error goes.
      const before = new Set(ph.list.map((x) => x.id));
      loadPhotos(pc, ed, true, (p) => { if (p.list.some((x) => !before.has(x.id))) p.err = null; });
    }
  }
}
const photoReady = (pc) => !!(pc && pc.d && editing() && pc.ed && pc.ed.ph && pc.ed.ph.list && !pc.ed.busy);

// Make main is done at once and offers the kit's undo bar: Undo makes the photo that was main before main again. Only
// when that photo is one of this colour's list (the design's main may be a photo of another colour, whose id the page
// does not have): else no bar. The bar ends when the piece page is left or another piece opens (piece.js closePiece,
// showPiece), when Editor mode goes off and on lock; Undo still checks that the same piece and editor are on screen.
async function photoMain(pc, id) {
  if (!photoReady(pc)) return;
  const ed = pc.ed, ph = ed.ph;
  const prev = ph.main ? ph.list.find((x) => x.path_thumb === ph.main) : null;
  const prevId = prev && prev.id !== id ? prev.id : null;
  kitUndoClear();                                            // an older bar's photo may no longer be what it was
  await photoRun(pc, false, () => api("photo_main", { piece_id: pc.d.piece.piece_id, photo_id: id }));
  if (prevId === null || ph.err || !stillHere(pc) || pc.ed !== ed || !ed.ph.list) return;
  const piece = pc.d.piece.piece_id;
  kitUndo({ text: tr("Main photo changed."), lang: LANG, undo: () => photoMainBack(pc, ed, piece, prevId) });
}
// The reverse, read as things are when Undo is pressed: the same piece page and editor, the photo still listed.
async function photoMainBack(pc, ed, piece, prevId) {
  if (!stillHere(pc) || pc.ed !== ed || !editing() || !pc.d || pc.d.piece.piece_id !== piece) throw new Error(tr("The piece is no longer open."));
  if (ed.busy) throw new Error(tr("Could not undo."));
  if (!ed.ph || !ed.ph.list || !ed.ph.list.some((x) => x.id === prevId)) throw new Error(tr("That photo is no longer there."));
  const ph = ed.ph;
  ph.err = null; ed.busy = true;
  renderPiece();
  try {
    const o = await api("photo_main", { piece_id: piece, photo_id: prevId });
    if (S.locked || !stillHere(pc) || pc.ed !== ed) return;
    phTake(ph, o); ed.busy = false;
    renderPiece();
    photoHistory(pc, ed);
  } catch (e) {
    if (S.locked) throw e;
    if (stillHere(pc) && pc.ed === ed) { ed.busy = false; renderPiece(); if (e.status === 409) loadPhotos(pc, ed, true); }
    throw new Error(edRefusal(e));
  }
}
// Remove asks first; on yes the photo goes, if the sheet, its editor and the photo are all still there.
async function photoAsk(pc, id) {
  if (!photoReady(pc)) return;
  const ed = pc.ed, x = ed.ph.list.find((p) => p.id === id);
  if (!x) return;
  const ok = await kitConfirm({ title: tr("Remove this photo?"),
    body: [tr("This cannot be undone."), x.variant_id === null ? tr("Shown for every colour of this design.") : null],
    ok: tr("Remove photo"), cancel: tr("Keep photo"), danger: true, lang: LANG });
  if (!ok || !photoReady(pc) || pc.ed !== ed || !ed.ph.list.some((p) => p.id === id)) return;
  photoRun(pc, false, () => api("photo_remove", { piece_id: pc.d.piece.piece_id, photo_id: id }));
}
// A file was chosen: a picture of a sensible size is shrunk and sent; anything else is "Choose a photo." and nothing is sent.
function photoPicked(pc, input) {
  const file = input.files && input.files[0];
  input.value = "";                                          // so the same file can be chosen again
  if (!file || !photoReady(pc)) return;
  if (!/^image\//.test(file.type) || file.size > PH_BYTES) { pc.ed.ph.err = tr("Choose a photo."); renderPiece(); return; }
  photoRun(pc, true, async () => {
    let pics;
    try { pics = await shrinkPhoto(file); } catch (e) { throw Object.assign(new Error(tr("Choose a photo.")), { local: true }); }
    return api("photo_add", Object.assign({ piece_id: pc.d.piece.piece_id }, pics), { limit: PH_ADD_MS });
  });
}

/* ------------------------------------------------------------- the block */
function photoItem(pc, ph, ed, x, main) {
  const every = x.variant_id === null;
  const off = ed.busy ? true : null;
  return el("li", { "data-photo": String(x.id) },
    el("img", { src: ph.base + x.path_thumb, loading: "lazy", alt: "" }),
    main ? el("span", { class: "ph-tag", text: tr("Main") }) : null,
    every ? el("span", { class: "ph-tag", text: tr("All colours") }) : null,
    el("div", { class: "ph-acts" },
      main ? null : el("button", { type: "button", class: "btn", "data-photo-main": String(x.id), disabled: off, onclick: () => photoMain(pc, x.id), text: tr("Make main") }),
      el("button", { type: "button", class: "btn", "data-photo-remove": String(x.id), disabled: off, onclick: () => photoAsk(pc, x.id), text: tr("Remove") })));
}
function photosBlock(pc, d, p) {
  const ed = edState(pc), ph = phState(ed);
  const head = [el("h3", { class: "lbl", text: tr("Photos") }),
    el("p", { class: "small", text: tr("Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales.") }),
    el("p", { class: "small", text: tr("The main photo is the one the lists show for this design.") })];
  if (!p.model_id || !p.variant_id) return el("section", { class: "pc-sec", id: "pc-photos" }, head, el("p", { class: "small", text: tr("This piece has no design in the Catalogue.") }));
  // what the read-only strip already read for this colour is used, not asked again
  const vw = pc.vw;
  if (!ph.list && !ph.loading && vw && vw.list && vw.key === p.model_id + "/" + p.variant_id) { ph.list = vw.list; ph.base = vw.base; ph.main = vw.main; }
  if (!ph.list && !ph.loading && !ph.loadErr) loadPhotos(pc, ed);
  if (!ph.list) {
    return el("section", { class: "pc-sec", id: "pc-photos" }, head, ph.loadErr
      ? el("div", { class: "pc-opts-err" }, el("p", { class: "form-err", id: "pc-photos-loaderr", role: "alert", text: ph.loadErr }),
        el("button", { type: "button", class: "btn", id: "pc-photos-retry", onclick: () => { ph.loadErr = null; renderPiece(); }, text: tr("Try again") }))
      : el("p", { class: "small", text: tr("Loading…") }));
  }
  // the design's one main photo; when it is a photo of another colour, no photo here carries the tag
  const full = ph.list.filter((x) => x.variant_id !== null).length >= PH_MAX;       // photos of no colour do not count
  const noAdd = ed.busy || full ? true : null;
  return el("section", { class: "pc-sec", id: "pc-photos" }, head,
    ph.list.length ? el("ul", { class: "ph-grid" }, ph.list.map((x) => photoItem(pc, ph, ed, x, !!ph.main && x.path_thumb === ph.main)))
      : el("p", { class: "small", text: tr("No photos yet.") }),
    el("label", { class: "btn act ph-add", "aria-disabled": noAdd ? "true" : null },
      el("input", { type: "file", id: "pc-photo-add", class: "sr-only", accept: "image/*", disabled: noAdd, onchange: (ev) => photoPicked(pc, ev.target) }),
      el("span", { text: tr(ph.up ? "Uploading…" : "Add photo") })),
    full ? el("p", { class: "small", text: tr("This colour already has 12 photos.") }) : null,
    errLine("pc-photos-err", ph.err));
}

/* ------------------------------------------------ the photos for every viewer
   On the overview of a real piece, outside Editor mode, the photos of the piece's colour (then the design's without a colour),
   read with the same `photos` action (view right). The design's main photo (main_thumb) goes first and larger; a tap opens the
   full picture in a new tab. A colour with no photo shows the design's main photo when it has one, else the placeholder.
   In Editor mode the Photos block above replaces it (one photo display at a time); the two share what was read: the strip
   starts from the editor's list when there is one (it is the newest), and the editor starts from the strip's.
   Never in training: a made-up piece has no design.
   S.pc.vw = { key (model/colour it was read for), list, base, main, loading, err }. */
function viewPhotos(pc) {
  const p = pc.d.piece, key = p.model_id + "/" + p.variant_id;
  if (!pc.vw || pc.vw.key !== key) pc.vw = { key, list: null, base: "", main: null, loading: false, err: null };
  const ph = pc.ed && pc.ed.ph;
  if (ph && ph.list) { pc.vw.list = ph.list; pc.vw.base = ph.base; pc.vw.main = ph.main; }
  return pc.vw;
}
async function loadViewPhotos(pc, vw) {
  vw.loading = true; vw.err = null;
  try {
    const o = await api("photos", { piece_id: pc.d.piece.piece_id });
    if (!stillHere(pc) || pc.vw !== vw) return;
    phTake(vw, o);
  } catch (e) {
    if (!stillHere(pc) || pc.vw !== vw) return;
    vw.err = tr("Could not load the photos.") + " " + e.message;
  }
  vw.loading = false;
  renderPiece();
}
function photoStrip(pc, d, p) {
  if (S.training || editing()) return null;
  const box = (...kids) => el("section", { class: "pc-sec", id: "pc-view-photos", "aria-label": tr("Photos") }, el("div", { class: "phv" }, kids));
  const none = () => box(el("span", { class: "thumb none", text: tr("No photo") }));
  if (!p.model_id || !p.variant_id) return none();
  const vw = viewPhotos(pc);
  // a file missing from the bucket: a grey tile in its place, not a broken-image icon
  const gone = (e) => e.target.replaceWith(el("span", { class: "thumb none", "aria-hidden": "true" }));
  if (!vw.list && !vw.loading && !vw.err) loadViewPhotos(pc, vw);
  if (vw.err) {
    return el("section", { class: "pc-sec", id: "pc-view-photos" },
      el("p", { class: "form-err", role: "alert", text: vw.err }),
      el("button", { type: "button", class: "btn", id: "pc-view-photos-retry", onclick: () => { vw.err = null; renderPiece(); }, text: tr("Try again") }));
  }
  if (!vw.list) return box(el("span", { class: "thumb none", text: tr("Loading…") }));
  if (!vw.list.length) {
    return vw.main ? box(el("span", { class: "phv-one" }, el("img", { src: vw.base + vw.main, loading: "lazy", alt: "", onerror: gone }))) : none();
  }
  const at = vw.list.findIndex((x) => !!vw.main && x.path_thumb === vw.main);
  const order = at > 0 ? [vw.list[at]].concat(vw.list.slice(0, at), vw.list.slice(at + 1)) : vw.list;
  return box(order.map((x, i) => el("a", { class: i === 0 ? "phv-main" : null, href: vw.base + x.path_full, target: "_blank", rel: "noopener",
    "aria-label": tr("Open the full photo"), "data-photo": String(x.id) },
    el("img", { src: vw.base + x.path_thumb, loading: "lazy", alt: "", onerror: gone }))));
}
