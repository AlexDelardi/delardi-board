/* ===========================================================================
   Stock — Photos on the piece sheet (Editor mode, spec 2026-11-30, Stock editor mode).
   Under the editor blocks a Photos block shows the photos of the piece's design colour (stock-api `photos`) and, with the
   edit right, adds one (`photo_add`), makes one main (`photo_main`) or removes one (`photo_remove`); each answer is the
   whole list and the block is redrawn from it. Photos belong to the colour, so every piece of it shows them.
   S.pc.ed.ph = { list (null until loaded), base (photo_base), loading, loadErr, err (a refusal), up (a photo is on its way),
                  confirm (the photo id being asked about) }. The actions share the editor's one in-flight flag, ed.busy.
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
  "Remove this photo? This cannot be undone.": "Удалить это фото? Это нельзя отменить.",
  "Remove photo": "Удалить фото",
  "Keep photo": "Оставить фото",
  "Add photo": "Добавить фото",
  "Uploading…": "Загрузка…",
  "Choose a photo.": "Выберите фотографию.",
  // refusals of the API and of the database (cat_photo_add, cat_photo_main, cat_photo_remove), shown as they come
  "This colour already has 12 photos.": "У этого цвета уже 12 фотографий.",
  "That photo is not of this design.": "Этого фото нет у этой модели.",
  "This piece has no design in the Catalogue.": "У этого изделия нет модели в Каталоге.",
  "The photo is missing its file.": "У фото нет файла.",
  "A photo is missing or too large.": "Фото не передано или слишком большое.",
  "Photos must be WebP or JPEG, both the same.": "Фото должны быть WebP или JPEG, оба в одном формате.",
});

const PH_MAX = 12;                       // photos to a colour
const PH_BYTES = 25 * 1024 * 1024;       // a file bigger than this is not tried
const PH_FULL = 1200, PH_THUMB = 400;    // the long side of the two pictures sent

/* ------------------------------------------------------------- shrinking */
// The picture as the browser decodes it: createImageBitmap, else an Image from an object URL.
async function decodePhoto(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) { /* the Image route below */ } }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("The picture cannot be read.")); img.src = url; });
    return img;
  } finally { URL.revokeObjectURL(url); }
}
// The picture drawn with its long side at most `long` (a smaller one is not enlarged) and exported at quality 0.85.
async function photoBlob(pic, sw, sh, long, type) {
  const k = Math.min(1, long / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext("2d");
  if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }      // JPEG has no transparency
  g.drawImage(pic, 0, 0, c.width, c.height);
  const blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The picture cannot be exported."))), type, 0.85));
  return { blob, w: c.width, h: c.height };
}
const blobBase64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1]);
  r.onerror = () => no(new Error("The picture cannot be read."));
  r.readAsDataURL(blob);
});
// → { full_b64, thumb_b64, width, height } (width and height of the large picture; base64 without the data: prefix).
// WebP; where the browser cannot write WebP (older Safari) both pictures are JPEG, so they are always the same format.
async function shrinkPhoto(file) {
  const pic = await decodePhoto(file);
  try {
    const sw = pic.naturalWidth || pic.width, sh = pic.naturalHeight || pic.height;
    if (!sw || !sh) throw new Error("The picture is empty.");
    const both = async (type) => [await photoBlob(pic, sw, sh, PH_FULL, type), await photoBlob(pic, sw, sh, PH_THUMB, type)];
    let [full, thumb] = await both("image/webp");
    if (full.blob.type !== "image/webp" || thumb.blob.type !== "image/webp") [full, thumb] = await both("image/jpeg");
    return { full_b64: await blobBase64(full.blob), thumb_b64: await blobBase64(thumb.blob), width: full.w, height: full.h };
  } finally { if (pic.close) pic.close(); }
}

/* ------------------------------------------------------------- the state */
const phState = (ed) => ed.ph || (ed.ph = { list: null, base: "", loading: false, loadErr: null, err: null, up: false, confirm: null });

// The photos of the piece's design colour; `quiet` (after a refusal) keeps what is on screen and says nothing when it fails.
async function loadPhotos(pc, ed, quiet) {
  const ph = phState(ed);
  if (!quiet) ph.loading = true;
  try {
    const o = await api("photos", { piece_id: pc.d.piece.piece_id });
    if (!stillHere(pc) || pc.ed !== ed) return;
    ph.list = o.photos || []; ph.base = o.photo_base || ""; ph.loading = false; ph.loadErr = null;
  } catch (e) {
    if (!stillHere(pc) || pc.ed !== ed) return;
    ph.loading = false;
    if (quiet) return;
    ph.loadErr = tr("Could not load the photos.") + " " + e.message;
  }
  renderPiece();
}

// One photo action at a time, on the editor's flag. `work` answers { photos, photo_base }.
async function photoRun(pc, upload, work) {
  const ed = pc.ed, ph = ed.ph;
  ph.err = null; ph.confirm = null; ph.up = upload; ed.busy = true;
  renderPiece();
  try {
    const o = await work();
    if (S.locked || !stillHere(pc) || pc.ed !== ed) return;
    ph.list = o.photos || []; ph.base = o.photo_base || ""; ph.up = false; ed.busy = false;
    renderPiece();
  } catch (e) {
    if (S.locked) return;
    const msg = e.local ? e.message : edRefusal(e);
    if (!stillHere(pc) || pc.ed !== ed) { toast(msg, true); return; }
    ph.up = false; ed.busy = false; ph.err = msg;
    renderPiece();
    if (e.status === 409) loadPhotos(pc, ed, true);          // the list on screen may be stale
  }
}
const photoReady = (pc) => !!(pc && pc.d && editing() && pc.ed && pc.ed.ph && pc.ed.ph.list && !pc.ed.busy);

function photoMain(pc, id) {
  if (!photoReady(pc)) return;
  photoRun(pc, false, () => api("photo_main", { piece_id: pc.d.piece.piece_id, photo_id: id }));
}
function photoAsk(pc, id) {
  if (!photoReady(pc)) return;
  pc.ed.ph.confirm = id; pc.ed.ph.err = null;
  renderPiece();
}
function photoRemove(pc, id) {
  if (!photoReady(pc) || pc.ed.ph.confirm !== id) return;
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
    return api("photo_add", Object.assign({ piece_id: pc.d.piece.piece_id }, pics));
  });
}

/* ------------------------------------------------------------- the block */
function photoItem(pc, ph, ed, x, main) {
  const asked = ph.confirm === x.id;
  const off = ed.busy ? true : null;
  return el("li", { "data-photo": String(x.id) },
    el("img", { src: ph.base + x.path_thumb, loading: "lazy", alt: "" }),
    main || x.variant_id === null ? el("span", { class: "ph-tag", text: tr(main ? "Main" : "All colours") }) : null,
    asked ? el("div", { class: "ph-ask", role: "group" },
      el("p", { class: "small", text: tr("Remove this photo? This cannot be undone.") }),
      el("div", { class: "ph-acts" },
        el("button", { type: "button", class: "btn danger", id: "pc-photo-remove-yes", disabled: off, onclick: () => photoRemove(pc, x.id), text: tr("Remove photo") }),
        el("button", { type: "button", class: "btn", id: "pc-photo-remove-no", disabled: off, onclick: () => { ph.confirm = null; renderPiece(); }, text: tr("Keep photo") })))
      : el("div", { class: "ph-acts" },
        main ? null : el("button", { type: "button", class: "btn", "data-photo-main": String(x.id), disabled: off, onclick: () => photoMain(pc, x.id), text: tr("Make main") }),
        el("button", { type: "button", class: "btn", "data-photo-remove": String(x.id), disabled: off, onclick: () => photoAsk(pc, x.id), text: tr("Remove") })));
}
function photosBlock(pc, d, p) {
  const ed = edState(pc), ph = phState(ed);
  const head = [el("h3", { class: "lbl", text: tr("Photos") }),
    el("p", { class: "small", text: tr("Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales.") })];
  if (!p.model_id || !p.variant_id) return el("section", { class: "pc-sec", id: "pc-photos" }, head, el("p", { class: "small", text: tr("This piece has no design in the Catalogue.") }));
  if (!ph.list && !ph.loading && !ph.loadErr) loadPhotos(pc, ed);
  if (!ph.list) {
    return el("section", { class: "pc-sec", id: "pc-photos" }, head, ph.loadErr
      ? el("div", { class: "pc-opts-err" }, el("p", { class: "form-err", id: "pc-photos-loaderr", role: "alert", text: ph.loadErr }),
        el("button", { type: "button", class: "btn", id: "pc-photos-retry", onclick: () => { ph.loadErr = null; renderPiece(); }, text: tr("Try again") }))
      : el("p", { class: "small", text: tr("Loading…") }));
  }
  const mainId = (ph.list.find((x) => x.variant_id !== null) || {}).id;
  const full = ph.list.filter((x) => x.variant_id !== null).length >= PH_MAX;       // photos of no colour do not count
  const noAdd = ed.busy || full ? true : null;
  return el("section", { class: "pc-sec", id: "pc-photos" }, head,
    ph.list.length ? el("ul", { class: "ph-grid" }, ph.list.map((x) => photoItem(pc, ph, ed, x, x.id === mainId)))
      : el("p", { class: "small", text: tr("No photos yet.") }),
    el("label", { class: "btn act ph-add", "aria-disabled": noAdd ? "true" : null },
      el("input", { type: "file", id: "pc-photo-add", class: "sr-only", accept: "image/*", disabled: noAdd, onchange: (ev) => photoPicked(pc, ev.target) }),
      el("span", { text: tr(ph.up ? "Uploading…" : "Add photo") })),
    full ? el("p", { class: "small", text: tr("This colour already has 12 photos.") }) : null,
    errLine("pc-photos-err", ph.err));
}
