/* Delardi Performance — dates.js
   Where a month or a year stands, always by the boutique's day (Tashkent): running, over, or ahead (not begun). Every
   screen asks here, whatever the service sends; "so far", "to go" and "the whole year" follow from it. */
const thisMonth = () => { const t = tashkentDay(new Date().toISOString()); return t.y + "-" + String(t.m).padStart(2, "0"); };
const thisYear = () => Number(thisMonth().slice(0, 4));
const standing = (x, now) => (x === now ? "running" : x < now ? "over" : "ahead");
const monthState = (m) => standing(String(m).slice(0, 7), thisMonth());
const yearState = (y) => standing(Number(y), thisYear());
// The last month and the last year the lists offer: the running one from its first day on, sales or no sales yet.
const lastMonth = () => (thisMonth() > S.span.last ? thisMonth() : S.span.last);
const lastYear = () => Number(lastMonth().slice(0, 4));
const firstYear = () => Number(S.span.first.slice(0, 4));
// Inputs run one month ahead: the month after the running one, or after the last one with tickets if that is later.
const inputsLast = () => addMonths(lastMonth(), 1);
const monthsDown = (first, last) => { const out = []; for (let m = last; m >= first; m = addMonths(m, -1)) out.push(m); return out; };
