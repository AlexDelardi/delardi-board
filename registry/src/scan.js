/* ===========================================================================
   Scanning a tag with the iPad's camera (design note of 29 Dec 2026)
   The Scan button beside the search opens the back camera in a panel. The page itself reads the QR (vendor/jsQR.js), and
   takes only the code of a Delardi tag (tagCodeOk): it goes through the till's search as a typed code and Enter would
   (sale.js enterCode), and the camera closes with it. Any other QR is said to be no Delardi tag, and the camera looks on.
   The picture stays on the device: a frame is drawn on a canvas in memory, read, and drawn over by the next one. Nothing
   of it is sent or kept.
   The camera never outlives the panel: every way out of it ends in scanEnd, or is seen by the next look (scanLook).
   ========================================================================= */
Object.assign(RU, {
  "Scan": "Скан",
  "Scan a tag": "Сканировать бирку",
  "Starting the camera…": "Включаем камеру…",
  "Point the camera at the QR on the tag. The piece is added to the sale by itself.": "Наведите камеру на QR-код на бирке. Изделие добавится в продажу само.",
  "Hold the tag about a hand's width from the camera, in good light.": "Держите бирку на расстоянии ладони от камеры, при хорошем свете.",
  "This is not a Delardi tag": "Это не бирка Delardi",
  "Added: {what}": "Добавлено: {what}",
  "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again.":
    "Камера для этой страницы не разрешена. Разрешите камеру для этого сайта в настройках браузера и попробуйте ещё раз.",
  "No camera was found on this device.": "На этом устройстве камера не найдена.",
  "The camera could not be started. Close other apps that use it and try again.":
    "Не удалось включить камеру. Закройте другие приложения, которые её используют, и попробуйте ещё раз.",
  "Details: {why}": "Подробности: {why}",
});
const SCAN_EVERY = 150;                            // ms between two looks at the picture
const SCAN_PART = 0.6;                             // the square that is read: its side, of the picture's shorter side
const SCAN_SIDE = 720;                             // px: a larger square is made smaller before it is read
const SCAN_HINT = 10000;                           // ms without a read until the help line gives the hint, from the first picture or the last wrong read
const SCAN_WRONG = 3000;                           // ms the help line says that a QR is not a Delardi tag, from the last read of such a one
const SCAN_NOPIC = 6000;                           // ms after the camera was given without any picture: it has failed
const SCAN_FAILS = 5;                              // looks that fail one after another: the reader does not work here
const SCAN_CAMERA = { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } };
let scanOn = null;                                 // the opening on screen: { host, video, square, help, stream, timer, since (given), seen (first picture), wrong (last read of another QR), fails, told }

function scanButton() {
  return el("button", { type: "button", class: "btn", id: "scan-btn", onclick: openScan },
    el("span", { class: "scan-ic", "aria-hidden": "true", html: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6V2h4M14 2h4v4M18 14v4h-4M6 18H2v-4"/><path d="M6 6h3v3H6zM11 6h3v3h-3zM6 11h3v3H6zM11.5 11.5h2.5v2.5"/></svg>' }), tr("Scan"));
}
// Draws the panel, or draws it afresh in place when it is open (modal): the focus stays in it.
const scanPanel = (body) => modal("scan", tr("Scan a tag"), body, [el("button", { type: "button", class: "btn", id: "scan-cancel", onclick: closeScan }, tr("Cancel"))]);
async function openScan() {
  scanEnd(scanOn);
  const me = scanOn = { stream: null, timer: 0, since: 0, seen: 0, wrong: 0, fails: 0, told: false };
  me.video = el("video", { playsinline: true, muted: true, autoplay: true });
  me.video.muted = true;                           // the attribute alone does not mute a video made by a script, and Safari plays only a mute one by itself
  me.square = el("span", { class: "scan-square", "aria-hidden": "true", hidden: true });
  me.help = el("p", { class: "scan-help", id: "scan-help", role: "status", text: tr("Starting the camera…") });
  me.host = scanPanel([el("div", { class: "scan-cam" }, me.video, me.square), me.help]).host;
  let stream;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new DOMException("no camera here", "NotFoundError");
    stream = await navigator.mediaDevices.getUserMedia(SCAN_CAMERA);
  } catch (e) {
    if (scanLives(me)) scanRefused(scanName(e));
    return;
  }
  me.stream = stream;
  if (!scanLives(me)) { scanEnd(me); return; }     // allowed only after the panel was closed: never shown
  // a camera that ends by itself (another app takes it, the permission is taken back) would leave a dead picture
  stream.getTracks().forEach((t) => t.addEventListener("ended", () => { if (scanLives(me)) scanRefused("ended"); }));
  me.video.srcObject = stream;
  me.video.play().catch((e) => {                   // an AbortError is no failure: the panel is closed already, or the picture starts anew
    if (!scanLives(me) || (e && e.name === "AbortError")) return;
    scanFault(me, "the picture does not play", e);
    scanRefused("play " + scanName(e));
  });
  me.since = Date.now();
  scanLook(me);
}
function closeScan() { scanEnd(scanOn); closeModal("scan"); }
const scanLives = (me) => me === scanOn && me.host.isConnected;
// The camera of this opening off, and no more looks at it.
function scanEnd(me) {
  if (!me) return;
  clearTimeout(me.timer);
  if (me.stream) me.stream.getTracks().forEach((t) => t.stop());
  me.video.srcObject = null;
  if (scanOn === me) scanOn = null;
}
const scanName = (e) => (e && e.name) || "unknown";
// What failed, in full, is in the console, once for each opening; the panel has only a short code of it (scanRefused).
function scanFault(me, what, e) {
  if (me.told) return;
  me.told = true;
  console.error("Scan: " + what + (e === undefined ? "" : ": " + String(e)));
}
// The camera off, and in place of the picture why, with Try again. code: the name of the refusal of getUserMedia, or what
// failed after the camera was given. Words that do not say the cause have the code under them, for whoever is asked for help.
function scanRefused(code) {
  scanEnd(scanOn);
  const cause = { NotAllowedError: "The camera is not allowed for this page. Allow the camera for this site in the browser's settings, then try again.",
    NotFoundError: "No camera was found on this device." }[code], words = cause || "The camera could not be started. Close other apps that use it and try again.";
  scanPanel([el("p", { role: "alert", text: tr(words) }),
    cause ? null : el("p", { class: "small", id: "scan-why", text: tr("Details: {why}", { why: code }) }), el("div", {}, tryAgain("scan-again", openScan))]);
}
// One look at the picture, and the next one 150 ms after it is done.
function scanLook(me) {
  if (!scanLives(me)) { scanEnd(me); return; }     // the panel is gone, whatever closed it
  let text = "";
  try { text = scanRead(me); me.fails = 0; } catch (e) {               // one frame that cannot be read is no read: the next one is looked at
    scanFault(me, "the picture could not be read", e);
    if (++me.fails >= SCAN_FAILS) { scanRefused("reader " + scanName(e)); return; }
  }
  if (tagCodeOk(text)) { closeScan(); enterCode(text, "camera"); return; }
  if (text) me.wrong = Date.now();                 // neither searched nor shown
  if (!me.seen && Date.now() - me.since >= SCAN_NOPIC) { scanFault(me, "no picture came"); scanRefused("no-picture"); return; }
  if (me.seen) scanHelp(me);
  me.timer = setTimeout(() => scanLook(me), SCAN_EVERY);
}
// The line under the picture, from the first picture on.
function scanHelp(me) {
  const now = Date.now();
  const words = me.wrong && now - me.wrong < SCAN_WRONG ? tr("This is not a Delardi tag")
    : now - Math.max(me.seen, me.wrong) >= SCAN_HINT ? tr("Hold the tag about a hand's width from the camera, in good light.")
    : tr("Point the camera at the QR on the tag. The piece is added to the sale by itself.");
  if (me.help.textContent !== words) me.help.textContent = words;       // written once: it is read out when it changes
}
// The code of a Delardi tag: 2, ten digits of the running number, and the check digit. The rule is the database's
// (lbl_tag_code_ok); this is its twin.
function tagCodeOk(text) {
  if (!/^2[0-9]{11}$/.test(text)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += Number(text[i]) * (i % 2 ? 1 : 3);
  return (10 - sum % 10) % 10 === Number(text[11]);
}
// The text of the QR in the middle square of the picture, "" when there is none.
function scanRead(me) {
  const v = me.video, w = v.videoWidth, h = v.videoHeight;
  if (!w || !h || v.readyState < 2) return "";
  if (!me.seen) me.seen = Date.now();
  const side = Math.round(Math.min(w, h) * SCAN_PART), px = Math.min(side, SCAN_SIDE);
  scanSquare(me, side);
  if (!me.canvas) { me.canvas = document.createElement("canvas"); me.ctx = me.canvas.getContext("2d", { willReadFrequently: true }); }
  if (me.canvas.width !== px) me.canvas.width = me.canvas.height = px;
  me.ctx.drawImage(v, (w - side) / 2, (h - side) / 2, side, side, 0, 0, px, px);
  const found = jsQR(me.ctx.getImageData(0, 0, px, px).data, px, px, { inversionAttempts: "dontInvert" });
  return found ? found.data.replace(/[\u0000-\u001F\u007F]+/g, " ").trim() : "";
}
// The square on the screen is that same part of the picture, which fills its box (object-fit: cover, css/scan.css). Set at
// every look: the picture changes its shape when the iPad is turned.
function scanSquare(me, side) {
  const v = me.video, shown = side * Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight);
  me.square.style.width = me.square.style.height = shown + "px";
  me.square.hidden = false;
}
// Another screen and the page in the background close it. Lock closes every sheet by itself (app.js lockDown).
window.addEventListener("hashchange", closeScan);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") closeScan(); });
