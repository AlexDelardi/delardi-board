/* Delardi Task tracker — dates.js
   Days and times as they are written and compared: always the boutique's day (Tashkent), whatever the device says. */
// Dates on screens: "16 Nov 2026" / "16 ноя 2026", always the boutique's day (Tashkent).
// Month names come from fixed lists, not from Intl, whose Russian short months carry a dot.
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
};
const TZ = "Asia/Tashkent";
function tashkentDay(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d)) parts[p.type] = p.value;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}
function fmtDate(iso) {
  if (blank(iso)) return "—";
  const t = tashkentDay(iso);
  if (!t) return "—";
  return t.d + " " + MONTHS[LANG === "ru" ? "ru" : "en"][t.m - 1] + " " + t.y;
}
function fmtDateNum(iso) {
  const t = blank(iso) ? null : tashkentDay(iso);
  if (!t) return "—";
  return String(t.d).padStart(2, "0") + "." + String(t.m).padStart(2, "0") + "." + t.y;
}
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// The boutique's day, as "YYYY-MM-DD".
function todayStr() { const t = tashkentDay(new Date().toISOString()); return t.y + "-" + String(t.m).padStart(2, "0") + "-" + String(t.d).padStart(2, "0"); }
function addDays(s, n) { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// "24 Nov" for a date this year, "24 Nov 2027" otherwise; today, tomorrow and yesterday by name.
function dayLabel(s) {
  if (blank(s)) return "";
  const t = todayStr();
  if (s === t) return tr("today");
  if (s === addDays(t, 1)) return tr("tomorrow");
  if (s === addDays(t, -1)) return tr("yesterday");
  const m = MONTHS[LANG === "ru" ? "ru" : "en"][Number(s.slice(5, 7)) - 1];
  return Number(s.slice(8, 10)) + " " + m + (s.slice(0, 4) === t.slice(0, 4) ? "" : " " + s.slice(0, 4));
}
// Which group of "My tasks" a due date falls in.
function dueGroup(s) {
  if (blank(s)) return "none";
  const t = todayStr();
  return s < t ? "overdue" : s === t ? "today" : s <= addDays(t, 7) ? "week" : "later";
}
