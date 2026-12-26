// A stand-in for crm-api v12, with invented clients only — nothing here is a
// real person, and the sales people's names are invented too. It serves the
// screens the tests drive: the list, the card, the checklists, and adding a
// client by hand (with the duplicate guard).
const TOKEN = "d".repeat(64), TOKEN_VIEW = "v".repeat(64), TOKEN_REP = "r".repeat(64), TOKEN_MANAGER = "m".repeat(64);
// v12: sales people are shown by name, former ones kept and marked as left.
const reps = [
  { label: "Zz Former 1", active: false }, { label: "Zz Former 2", active: false },
  { label: "Zz Former 3", active: false }, { label: "Zz Former 4", active: false },
  { label: "Zz Former 5", active: false }, { label: "Zz Former 6", active: false },
  { label: "Zz Rep A.", active: true }, { label: "Zz Rep B.", active: true },
  { label: "Shared (store)", active: true },
];
const REP_A = "Zz Rep A.", REP_B = "Zz Rep B.";
const NAMES = [
  ["Zz-Соколова Мария Андреевна", "Zz-Соколова Мария", "F", "1986-04-12"],
  ["Zz-Иванова Екатерина Сергеевна", "Zz-Иванова Екатерина", "F", "1979-10-02"],
  ["Zz-Рахимов Тимур Бахтиёрович", "Zz-Рахимов Тимур", "M", "1974-06-25"],
  ["Zz-Юсупова Нигора Акбаровна", "Zz-Юсупова Нигора", "F", "1990-11-08"],
  ["Zz-Ким Дина Викторовна", "Zz-Ким Дина", "F", "1983-02-19"],
  ["Zz-Каримов Азиз Рустамович", "Zz-Каримов Азиз", "M", "1981-09-30"],
  ["Zz-Петрова Анна Игоревна", "Zz-Петрова Анна", "F", "1992-03-14"],
  ["Zz-Назарова Дильноза Шухратовна", "Zz-Назарова Дильноза", "F", "1988-07-21"],
  ["Zz-Волкова Светлана Павловна", "Zz-Волкова Светлана", "F", "1976-12-05"],
  ["Zz-Усманов Шерзод Акмалович", "Zz-Усманов Шерзод", "M", "1985-05-17"],
  ["Zz-Ли Виктория Дмитриевна", "Zz-Ли Виктория", "F", "1993-08-09"],
  ["Zz-Хамидова Зарина Фарходовна", "Zz-Хамидова Зарина", "F", "1987-01-28"],
  ["Zz-Орлова Татьяна Николаевна", "Zz-Орлова Татьяна", "F", "1972-04-03"],
  ["Zz-Садыкова Малика Улугбековна", "Zz-Садыкова Малика", "F", "1991-06-11"],
  ["Zz-Белова Ирина Олеговна", "Zz-Белова Ирина", "F", "1984-09-22"],
  ["Zz-Турсунов Жахонгир Алишерович", "Zz-Турсунов Жахонгир", "M", "1978-02-07"],
];
const SEG = ["Champion", "Loyal", "Cannot lose", "At risk - high value", "Needs attention", "New high-value", "Hibernating", "At risk"];
const LIFE = ["Active", "Active", "At risk", "Lapsed", "Active", "At risk", "Dormant", "Lapsed"];
const SPEND = [412000000, 318500000, 276900000, 241000000, 198400000, 173200000, 151800000, 134600000,
  118300000, 97500000, 86200000, 74900000, 63100000, 52400000, 41800000, 28600000];
const phone = (i) => "+99890" + String(1230000 + i * 48271).slice(-7);
const CH = ["visit", "call", "telegram", "whatsapp"];

function build(i) {
  const [col, mkt, g, dob] = NAMES[i];
  const kind = i % 4;                 // 0 decision, 1 confirm, 2 clean, 3 checked
  const owner = i % 3 === 2 ? "Shared (store)" : i % 2 ? REP_B : REP_A;
  const c = {
    client_id: "DLD-" + String(1 + i).padStart(4, "0"), record_type: "client", record_state: kind === 3 ? "confirmed" : "open",
    in_colibri: true, in_marketing: kind !== 2, in_telegram: i % 3 === 0, name_telegram: i % 3 === 0 ? mkt : null,
    merged_into: null, state_reason: null, state_by: null, state_at: null,
    name_colibri: col, name_marketing: kind === 0 ? mkt.split(" ")[0] + " " + mkt.split(" ")[1] : kind === 2 ? null : mkt,
    name_confirmed: kind >= 2 ? col : null, name_flag: kind === 0 ? "conflict" : kind === 1 ? "gap" : kind === 2 ? "none" : "client",
    phone_colibri: phone(i), phone_marketing: kind === 2 ? null : phone(i), phone_confirmed: kind === 3 ? phone(i) : null,
    phone_telegram: i % 3 === 0 ? phone(i) : null, phone_flag: kind === 2 ? "gap" : kind === 3 ? "client" : "agreed",
    gender_colibri: g, gender_marketing: kind === 2 ? null : g, gender_confirmed: kind >= 2 ? g : null,
    gender_flag: kind === 2 ? "gap" : "agreed",
    dob_colibri: dob, dob_marketing: kind === 1 ? null : kind === 0 ? dob.slice(0, 8) + String(Number(dob.slice(8)) + 1).padStart(2, "0") : dob,
    dob_confirmed: kind >= 2 ? dob : null, dob_flag: kind === 0 ? "conflict" : kind === 1 ? "gap" : kind === 2 ? "none" : "client",
    patronymic: col.split(" ")[2] || null, email: null,
    channel_raw: "Telegram", marketing_consent: null, purchase_for_raw: "Себе", awareness_source_raw: "Рекомендация знакомых",
    online_interest_raw: "Нет, предпочитаю покупать в бутике", brand_preference_raw: ["Messika", "Bulgari", "Hublot", null][i % 4],
    form_submitted_at: kind === 2 ? null : "2024-11-0" + (1 + (i % 8)) + "T10:" + (10 + i) + ":00+00:00", form_duplicate: false,
    first_purchase_at: "202" + (2 + (i % 3)) + "-0" + (1 + (i % 8)) + "-1" + (i % 9),
    last_purchase_at: "2026-0" + (1 + (i % 9)) + "-" + String(2 + (i % 26)).padStart(2, "0"),
    purchase_occasions: 1 + (i % 6), items_bought: 1 + (i % 9), lifetime_spend_uzs: SPEND[i],
    abc_class: i < 5 ? "A" : i < 11 ? "B" : "C", rfm_segment: SEG[i % SEG.length], lifecycle_status: LIFE[i % LIFE.length],
    related_party: i === 7, advisors_seen: 1 + (i % 3), do_not_contact: i === 5, contact_note: i === 5 ? "Asked us not to call." : null, referred_by: null,
    reviewed_by: kind === 3 ? "Zz Rep A." : null, reviewed_at: kind === 3 ? "2026-09-28T11:20:00Z" : null,
    created_at: "2026-09-18T13:00:00Z", updated_at: "2026-09-3" + (i % 2) + "T09:0" + (i % 9) + ":00Z",
    client_owner: owner, historic_owner: owner, assigned_owner: owner, assigned_by: "Zz Admin", assigned_at: "2026-09-21T08:19:41Z",
    assignment_reason: owner === "Shared (store)" ? "rule: lapsed or dormant — shared win-back list" : "rule: balanced by spend",
    owner_active: true,
  };
  c.phone_in_colibri = !!c.phone_colibri; c.phone_in_marketing = !!c.phone_marketing; c.phone_in_telegram = !!c.phone_telegram;
  c.added_by_hand = false; c.how_met = null;
  return c;
}
const SUR = ["Абдуллаева", "Миронова", "Исмаилова", "Громова", "Турсунова", "Левина", "Юлдашева", "Корнилова", "Насырова", "Третьякова",
  "Шарипова", "Данилова", "Хакимова", "Егорова", "Мухаммадиева", "Савельева"];
const FIRST = ["Дилноза", "Алина", "Камила", "Юлия", "Севара", "Наталья", "Мадина", "Полина", "Зухра", "Евгения",
  "Нодира", "Алёна", "Лола", "Ксения", "Гульнора", "Арина"];
const PATR = ["Рустамовна", "Сергеевна", "Фарходовна", "Андреевна", "Шухратовна", "Николаевна", "Акмаловна", "Дмитриевна"];
for (let k = 0; k < 32; k++) {
  const sur = SUR[k % SUR.length], first = FIRST[(k * 5 + 3) % FIRST.length], patr = PATR[k % PATR.length];
  NAMES.push([sur + " " + first + " " + patr, sur + " " + first, "F", "19" + (70 + (k % 25)) + "-" + String(1 + (k % 12)).padStart(2, "0") + "-" + String(2 + (k % 26)).padStart(2, "0")]);
  SPEND.push(Math.round(26000000 / (1 + k * 0.12)));
}
const DB = NAMES.map((_, i) => build(i));
// Two more invented records for the client's page alone (redesign, Dec 2026): they are served by `client` and the
// card's own actions, never by a list, so the list's counts stay what the checks expect. RICH_ID has purchases across
// four brands, notes, contacts, a Telegram summary and personal data in full; BARE_ID is a prospect with a phone only.
const RICH_ID = "DLD-0901", BARE_ID = "DLD-0902";
const DEMO = (() => {
  const rich = build(0);
  Object.assign(rich, { client_id: RICH_ID, record_state: "confirmed", name_colibri: "Zz-Ахмедова Лейла Тимуровна", name_marketing: "Zz-Ахмедова Лейла",
    name_confirmed: "Zz-Ахмедова Лейла Тимуровна", name_telegram: "Zz Leyla", name_flag: "client", phone_colibri: "+998901239901", phone_marketing: "+998901239901",
    phone_confirmed: "+998901239901", phone_telegram: "+998931239902", phone_flag: "client", dob_colibri: "1984-12-27", dob_marketing: "1984-12-27",
    dob_confirmed: "1984-12-27", dob_flag: "client", gender_confirmed: "F", gender_flag: "client", in_telegram: true, brand_preference_raw: "Messika, Bulgari",
    first_purchase_at: "2022-05-14", last_purchase_at: "2026-11-21", purchase_occasions: 7, items_bought: 9, lifetime_spend_uzs: 486500000,
    abc_class: "A", rfm_segment: "Champion", lifecycle_status: "Active", advisors_seen: 2, client_owner: REP_A, historic_owner: REP_A, assigned_owner: REP_A,
    contact_note: "Prefers Telegram; calls only after 18:00.", referred_by: "DLD-0004", reviewed_by: REP_A, reviewed_at: "2026-10-02T11:20:00Z" });
  const bare = build(1);
  Object.assign(bare, { client_id: BARE_ID, record_type: "prospect", record_state: "open", in_colibri: false, in_marketing: true, in_telegram: false,
    name_colibri: null, name_marketing: "Zz-Сафарова Нилуфар", name_confirmed: null, name_telegram: null, name_flag: "none",
    phone_colibri: null, phone_marketing: "+998901239903", phone_confirmed: null, phone_telegram: null, phone_flag: "none",
    gender_colibri: null, gender_marketing: null, gender_confirmed: null, gender_flag: "none", dob_colibri: null, dob_marketing: null, dob_confirmed: null, dob_flag: "none",
    patronymic: null, channel_raw: null, purchase_for_raw: null, awareness_source_raw: null, online_interest_raw: null, brand_preference_raw: null,
    form_submitted_at: null, first_purchase_at: null, last_purchase_at: null, purchase_occasions: 0, items_bought: 0, lifetime_spend_uzs: 0,
    abc_class: null, rfm_segment: null, lifecycle_status: null, advisors_seen: 0, client_owner: REP_B, historic_owner: null, assigned_owner: REP_B,
    assignment_reason: "manual", added_by_hand: true, how_met: null, created_at: "2026-12-08T10:00:00Z" });
  for (const c of [rich, bare]) { c.phone_in_colibri = !!c.phone_colibri; c.phone_in_marketing = !!c.phone_marketing; c.phone_in_telegram = !!c.phone_telegram; }
  return { [RICH_ID]: rich, [BARE_ID]: bare };
})();
const find = (id) => DB.find((c) => c.client_id === id) || DEMO[id];

// contacts, personal data and important dates for the cards we photograph
const CONTACTS = [
  { id: 11, client_id: "DLD-0901", contacted_on: "2026-12-09", by: REP_A, channel: "telegram", note: "Sent the photos of the new Move pieces; she will come on Saturday with her sister.", logged_by: REP_A, can_remove: false },
  { id: 12, client_id: "DLD-0901", contacted_on: "2026-11-21", by: REP_A, channel: "visit", note: "Bought the bracelet. Tried the matching ring, size 16.5.", logged_by: REP_A, can_remove: false },
  { id: 13, client_id: "DLD-0901", contacted_on: "2026-10-18", by: REP_B, channel: "call", note: "Invited to the private evening on 2 November.", logged_by: REP_A, can_remove: false },
  { id: 14, client_id: "DLD-0901", contacted_on: "2026-08-30", by: REP_A, channel: "whatsapp", note: null, logged_by: REP_A, can_remove: false },
  { id: 15, client_id: "DLD-0901", contacted_on: "2026-06-12", by: REP_B, channel: "visit", note: "Watch service collected.", logged_by: REP_B, can_remove: false },
  { id: 1, client_id: "DLD-0001", contacted_on: "2026-09-29", by: REP_A, channel: "call", note: "Invited to the Messika evening on 10 October — will confirm this week.", logged_by: REP_A, can_remove: false },
  { id: 2, client_id: "DLD-0001", contacted_on: "2026-08-14", by: REP_B, channel: "visit", note: "Tried the Move Uno bracelet, left her ring size.", logged_by: REP_B, can_remove: false },
  { id: 3, client_id: "DLD-0001", contacted_on: "2026-06-02", by: REP_A, channel: "telegram", note: null, logged_by: REP_A, can_remove: false },
  { id: 4, client_id: "DLD-0003", contacted_on: "2026-09-18", by: REP_B, channel: "whatsapp", note: "Asked about a watch for his wife's anniversary.", logged_by: REP_B, can_remove: false },
];
const PERSONAL = {
  "DLD-0901": { ring_sizes: [16.5, 17], wrist_cm: 16, necklace_cm: 45, sizes_note: "Wears rings on the index finger",
    sizes_by: REP_A, sizes_at: "2026-10-20T09:00:00Z", metals: ["white_gold", "rose_gold"], stones: ["diamonds"], styles: ["classic"],
    fav_brands: "Messika Move, Bulgari Serpenti", dislikes: "Nothing too large", prefs_note: null,
    prefs_by: REP_A, prefs_at: "2026-10-20T09:00:00Z", address: "Tashkent, Zz street 12, flat 30",
    address_by: REP_B, address_at: "2026-09-15T12:00:00Z",
    about: "Comes with her sister. Prefers an appointment after 18:00. Collects bracelets.",
    about_by: REP_A, about_at: "2026-10-20T09:05:00Z" },
  "DLD-0001": { ring_sizes: [16.5, 17], wrist_cm: 16, necklace_cm: 45, sizes_note: "Wears rings on the index finger",
    sizes_by: REP_A, sizes_at: "2026-09-20T09:00:00Z", metals: ["white_gold", "rose_gold"], stones: ["diamonds"], styles: ["classic"],
    fav_brands: "Messika Move, Bulgari Serpenti", dislikes: "Nothing too large", prefs_note: "Buys for herself, usually before a trip",
    prefs_by: REP_A, prefs_at: "2026-09-20T09:00:00Z", address: "Tashkent, Yunusabad 4, building 12, flat 30",
    address_by: REP_B, address_at: "2026-09-15T12:00:00Z",
    about: "Comes with her sister. Prefers an appointment after 18:00. Collects bracelets — three Messika pieces so far.",
    about_by: REP_A, about_at: "2026-09-20T09:05:00Z" },
};
const DATES = [
  { id: 11, client_id: "DLD-0901", kind: "anniversary", label: null, month: 12, day: 30, year: 2012, added_by: REP_A },
  { id: 12, client_id: "DLD-0901", kind: "child_birthday", label: "daughter Zz Laylo", month: 3, day: 3, year: 2016, added_by: REP_A },
  { id: 1, client_id: "DLD-0001", kind: "anniversary", label: null, month: 10, day: 11, year: 2014, added_by: REP_A },
  { id: 2, client_id: "DLD-0001", kind: "child_birthday", label: "daughter Laylo", month: 12, day: 3, year: 2016, added_by: REP_A },
];
// Telegram chats suggested for a record (none unless a test puts one here: mock.SUGGESTED).
const SUGGESTED = Object.create(null);
const EVENTS = Object.assign(Object.create(null), {
  "DLD-0901": [
    { id: 31, client_id: "DLD-0901", at: "2026-12-11T12:30:00Z", actor: REP_A, action: "note", field: null, old_value: null, new_value: null, note: "Looking for a gift for her sister before the New Year: earrings, white gold, up to 40 m." },
    { id: 30, client_id: "DLD-0901", at: "2026-12-09T15:10:00Z", actor: REP_A, action: "contact_logged", field: null, old_value: null, new_value: "telegram", note: "2026-12-09" },
    { id: 29, client_id: "DLD-0901", at: "2026-11-21T16:40:00Z", actor: REP_A, action: "contact_logged", field: null, old_value: null, new_value: "visit", note: "2026-11-21" },
    { id: 28, client_id: "DLD-0901", at: "2026-11-02T19:05:00Z", actor: REP_B, action: "note", field: null, old_value: null, new_value: null, note: "Came to the private evening, liked the Serpenti necklace. Not ready to decide yet." },
    { id: 27, client_id: "DLD-0901", at: "2026-10-20T09:05:00Z", actor: REP_A, action: "personal_set", field: "about", old_value: null, new_value: null, note: "about" },
    { id: 26, client_id: "DLD-0901", at: "2026-10-20T09:00:00Z", actor: REP_A, action: "personal_set", field: "sizes", old_value: null, new_value: null, note: "ring_sizes,wrist_cm" },
    { id: 25, client_id: "DLD-0901", at: "2026-10-18T10:15:00Z", actor: REP_A, action: "contact_logged", field: null, old_value: null, new_value: "call", note: "2026-10-18" },
    { id: 24, client_id: "DLD-0901", at: "2026-09-05T11:00:00Z", actor: REP_A, action: "note", field: null, old_value: null, new_value: null, note: "Asked to be told when the rose gold Move ring arrives." },
    { id: 23, client_id: "DLD-0901", at: "2026-10-02T11:20:00Z", actor: REP_A, action: "field_resolved", field: "name", old_value: null, new_value: "Zz-Ахмедова Лейла Тимуровна", note: "client:colibri" },
  ],
  "DLD-0001": [
    { id: 9, client_id: "DLD-0001", at: "2026-09-29T15:10:00Z", actor: REP_A, action: "contact_logged", field: null, old_value: null, new_value: "call", note: "2026-09-29" },
    { id: 8, client_id: "DLD-0001", at: "2026-09-20T09:05:00Z", actor: REP_A, action: "personal_set", field: "about", old_value: null, new_value: null, note: "about" },
    { id: 7, client_id: "DLD-0001", at: "2026-09-20T09:00:00Z", actor: REP_A, action: "personal_set", field: "sizes", old_value: null, new_value: null, note: "ring_sizes,wrist_cm" },
    { id: 6, client_id: "DLD-0001", at: "2026-09-19T14:02:00Z", actor: "Zz Rep A.", action: "note", field: null, old_value: null, new_value: null, note: "Looking for a gift for her sister in December." },
    { id: 5, client_id: "DLD-0001", at: "2026-09-18T10:40:00Z", actor: "Zz Rep A.", action: "field_resolved", field: "name", old_value: null, new_value: "Соколова Мария Андреевна", note: "client:colibri" },
  ],
});
// The lines as crm-api gives them from the view crm_lines (wave 3.4): `brand` is the Catalogue's where the line is
// matched, `brand_stored` the label Colibri stored; `ticket_id` / `ticket_no` the Cash Registry ticket, when there is one.
// Invented: the bracelet was sold through ticket ZZ-T-101; the watch is stored as "Zz Old Label" but the Catalogue
// says Bulgari; the 2023 earrings have no ticket.
const TICKET_1 = "0e0e0e0e-1111-4222-8333-444455556666";
const THUMB = (m, v) => "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/" + m + "/" + v + "/1-400.webp";
const RICH_LINES = [
  ["2026-11-21", "Messika", "Bracelet", "Браслет MOVE UNO PAVE", 61400000, 0.05, REP_A, "Q0006", "Q0006-WG", "Aurelle Rivière bracelet, white gold", "Браслет Aurelle Rivière, белое золото"],
  ["2026-08-30", "Bulgari", "Necklace / pendant", "Колье SERPENTI VIPER", 112000000, 0, REP_A, "Q0011", "Q0011-RG", "Zz Serpentine necklace, rose gold", "Колье Zz Serpentine, розовое золото"],
  ["2026-03-07", "Messika", "Ring", "Кольцо MOVE ROMANE", 38900000, 0.07, REP_B, "Q0007", "Q0007-RG", "Aurelle Rivière ring, rose gold", "Кольцо Aurelle Rivière, розовое золото"],
  ["2025-12-19", "Hublot", "Watch", "Часы CLASSIC FUSION 33", 96500000, 0.03, REP_A, null, null, null, null],
  ["2025-12-19", "Messika", "Earrings", "Серьги MOVE CLASSIQUE", 29640000, 0.05, REP_A, "Q0008", "Q0008-WG", "Aurelle Rivière earrings, white gold", "Серьги Aurelle Rivière, белое золото"],
  ["2025-03-21", "Bulgari", "Watch", "Часы SERPENTI TUBOGAS", 87500000, 0, REP_B, "Q0010", null, null, null],
  ["2024-06-02", "Zz Atelier", "Necklace / pendant", "Подвеска ZZ PETITE", 14800000, 0.1, REP_B, null, null, null, null],
  ["2023-12-14", "Messika", "Ring", "Кольцо MY TWIN", 27300000, 0, REP_A, null, null, null, null],
  ["2022-05-14", "Zz Atelier", "Bracelet", "Браслет ZZ CORDE", 18460000, 0, REP_B, null, null, null, null],
].map(([sold_at, brand, category, item, gross, disc, advisor, m, v, en, ru], k, all) => ({ id: 900 + all.length - k, client_id: RICH_ID, sold_at, brand, category, item, qty: 1,
  gross_uzs: gross, discount_pct: disc, net_uzs: Math.round(gross * (1 - disc)), advisor, article: m ? m.replace("Q", "Q-") : null, cat_model_id: m, cat_variant_id: v,
  cat_name_en: en, cat_name_ru: ru, cat_thumb_url: v ? THUMB(m, v) : null, brand_stored: brand, ticket_line_id: null, ticket_id: null, ticket_no: null }));
DEMO[RICH_ID].lifetime_spend_uzs = RICH_LINES.reduce((a, l) => a + l.net_uzs, 0);
const CHATS = {
  [RICH_ID]: [{ ref: "zz-chat-901", display_name: "Zz Leyla", link_status: "phone", decided_by: null, decided_at: null, as_of: "2026-12-01", segment: "VIP buyer",
    language: "Russian", first_contact: "2023-02-11", last_client_message: "2026-12-09", last_contact: "2026-12-09", messages_from_client: 148, messages_from_boutique: 173,
    inquiries: 12, replies_over_24h: 1, never_answered: 0, broadcasts_received: 9, interest_brands: ["Messika", "Bulgari"], max_discount_pct: 7, flags: [],
    phone: "+998931239902", last_client_excerpt: "Спасибо, в субботу приедем с сестрой, посмотрим серьги.", purchase_signal: true }],
};
const MISSED = {
  [RICH_ID]: [{ id: 901, status: "open", asked_at: "2026-09-05", kind: "awaiting", brand: "Messika", late: false, answered: true, first_reply_minutes: 14,
    excerpt: "А кольцо Move в розовом золоте когда будет?", status_by: null, status_at: null }],
};
// Pieces reserved for a client, now and before (crm_client_reservations). The days are counted from today: a page says of a
// reservation whether its day has come.
const dayOn = (n) => new Date(Date.now() + (5 + 24 * n) * 3600e3).toISOString().slice(0, 10);
const resPiece = (n, more) => ({ piece_id: "00000000-0000-4000-8000-00000000070" + n, brand: "Zz Aurelle", article: "Q-0006-WG", item: "Zz Rivière", category: "Bracelet", serial: "ZZ-70" + n, size: null,
  cat_model_id: "Q0006", cat_variant_id: "Q0006-WG", cat_name_en: "Aurelle Rivière bracelet, white gold", cat_name_ru: "Браслет Aurelle Rivière, белое золото", cat_thumb_url: null, ...more });
const RESERVED = {
  [RICH_ID]: {
    now: [
      resPiece(1, { until: dayOn(-2), note: "Zz will decide with her husband", price_uzs: 48200000, since: dayOn(-9) + "T09:00:00Z", by: REP_A, size: "17" }),
      resPiece(2, { until: dayOn(3), note: null, price_uzs: 30000000, since: dayOn(-1) + "T09:00:00Z", by: REP_B }),
      resPiece(3, { until: null, note: null, price_uzs: null, since: dayOn(0) + "T03:00:00Z", by: null, cat_model_id: null, cat_variant_id: null, cat_name_en: null, cat_name_ru: null, item: null, article: null, brand: null })],
    before: [
      resPiece(4, { since: "2026-11-12T09:00:00Z", to: "2026-11-15T09:00:00Z", by: REP_A, ended: "bought", sold_at: "2026-11-15T09:05:00Z", ticket_id: TICKET_1, ticket_no: "ZZ-T-101" }),
      resPiece(5, { since: "2026-10-28T09:00:00Z", to: "2026-11-03T09:00:00Z", by: REP_B, ended: "released", sold_at: null, ticket_id: null, ticket_no: null }),
      resPiece(6, { since: "2026-10-04T09:00:00Z", to: "2026-10-04T12:00:00Z", by: REP_B, ended: "changed", sold_at: null, ticket_id: null, ticket_no: null })],
  },
};
const reservations = (id) => RESERVED[id] || { now: [], before: [] };
const transactions = (id) => {
  if (id === RICH_ID) return RICH_LINES;
  if (id === BARE_ID) return [];
  const i = DB.findIndex((c) => c.client_id === id);
  const base = [
    { id: 3, client_id: id, sold_at: "2026-07-09", brand: "Messika", category: "Bracelet", item: "Браслет MOVE UNO из белого золота с бриллиантами", qty: 1, gross_uzs: 59250000, discount_pct: 0.07, net_uzs: 55103000, advisor: REP_A, article: "Q-0006-WG", cat_model_id: "Q0006", cat_variant_id: "Q0006-WG", cat_name_ru: "Браслет Aurelle Rivière, белое золото", cat_name_en: "Aurelle Rivière bracelet, white gold", cat_thumb_url: "https://hugduzqwyqwryicfzipu.supabase.co/storage/v1/object/public/catalogue-photos/Q0006/Q0006-WG/1-400.webp",
      brand_stored: "Messika", ticket_line_id: "0e0e0e0e-aaaa-4bbb-8ccc-ddddeeeeffff", ticket_id: TICKET_1, ticket_no: "ZZ-T-101" },
    { id: 2, client_id: id, sold_at: "2025-03-21", brand: "Bulgari", category: "Watch", item: "Часы SERPENTI TUBOGAS", qty: 1, gross_uzs: 87500000, discount_pct: 0, net_uzs: 87500000, advisor: REP_B, article: "Q-0010", cat_model_id: "Q0010", cat_variant_id: null,
      brand_stored: "Zz Old Label", ticket_line_id: null, ticket_id: null, ticket_no: null },
    { id: 1, client_id: id, sold_at: "2023-12-14", brand: "Messika", category: "Earrings", item: "Серьги MOVE CLASSIQUE", qty: 1, gross_uzs: 31200000, discount_pct: 0.05, net_uzs: 29640000, advisor: REP_A, brand_stored: "Messika", ticket_line_id: null, ticket_id: null, ticket_no: null },
  ];
  const c = DB[i];
  // A record the team typed in has no Colibri history until the refresh brings one.
  if (!c || c.added_by_hand || !c.in_colibri) return [];
  return base.slice(0, 1 + ((i + 2) % 3));
};
function queueRow(c) {
  const flags = [c.name_flag, c.phone_flag, c.gender_flag, c.dob_flag];
  const conflict_fields = flags.filter((f) => f === "conflict").length;
  const gap_fields = flags.filter((f) => f === "gap").length;
  const review_status = c.record_state === "confirmed" ? "checked" : conflict_fields ? "decision" : gap_fields ? "confirm" : "clean";
  const last = CONTACTS.filter((x) => x.client_id === c.client_id).sort((a, b) => (a.contacted_on < b.contacted_on ? 1 : -1))[0];
  return {
    client_id: c.client_id, record_type: c.record_type, record_state: c.record_state, in_colibri: c.in_colibri, in_marketing: c.in_marketing,
    abc_class: c.abc_class, rfm_segment: c.rfm_segment, lifecycle_status: c.lifecycle_status, client_owner: c.client_owner, owner_active: true,
    lifetime_spend_uzs: c.lifetime_spend_uzs, last_purchase_at: c.last_purchase_at, conflict_fields, gap_fields,
    settled_fields: 4 - conflict_fields - gap_fields, queue_class: conflict_fields ? "conflict" : gap_fields ? "gap" : "clean",
    reviewed_by: c.reviewed_by, reviewed_at: c.reviewed_at, updated_at: c.updated_at, related_party: false, historic_owner: c.historic_owner,
    review_status, display_name: c.name_confirmed || c.name_colibri || c.name_marketing, merged_into: null, state_reason: null,
    in_telegram: !!c.in_telegram, last_contact_on: last ? last.contacted_on : null, last_contact_by: last ? last.by : null,
    last_contact_channel: last ? last.channel : null,
    added_by_hand: !!c.added_by_hand, how_met: c.how_met || null,
    do_not_contact: !!c.do_not_contact, related_party: !!c.related_party,
  };
}
function totals() {
  const rows = DB.map(queueRow);
  const b = (s) => rows.filter((r) => r.review_status === s).length;
  return { records: rows.length, clients: rows.length, prospects: 0, leads: 12,
    decision: b("decision"), confirm: b("confirm"), clean: b("clean"), checked: b("checked"),
    set_aside: 0, done: b("clean") + b("checked"), deleted: 0, merged: 0, conflict: b("decision"), gap: b("confirm"),
    conflict_fields: rows.reduce((a, r) => a + r.conflict_fields, 0), gap_fields: rows.reduce((a, r) => a + r.gap_fields, 0) };
}
function card(id) {
  const c = find(id);
  const q = queueRow(c);
  const lines = transactions(id);
  const by_brand = {}, by_category = {};
  for (const l of lines) {
    (by_brand[l.brand] ??= { lines: 0, net: 0 }); by_brand[l.brand].lines++; by_brand[l.brand].net += l.net_uzs;
    (by_category[l.category] ??= { lines: 0, net: 0 }); by_category[l.category].lines++; by_category[l.category].net += l.net_uzs;
  }
  return {
    client: { ...c }, queue: q, transactions: lines, reservations: reservations(id),
    contacts: CONTACTS.filter((x) => x.client_id === id).sort((a, b) => (a.contacted_on < b.contacted_on ? 1 : -1)),
    personal: PERSONAL[id] || null,
    important_dates: DATES.filter((d) => d.client_id === id),
    telegram: { chats: CHATS[id] || [], suggested: SUGGESTED[id] || [], missed: MISSED[id] || [] },
    events: EVENTS[id] || [],
    field_meta: (EVENTS[id] || []).filter((e) => e.action === "field_resolved")
      .reduce((a, e) => { a[e.field] = { by: e.actor, at: e.at, basis: "client", source: "colibri" }; return a; }, {}),
    duplicates: [],
    rollup: { lines: lines.length, net: lines.reduce((a, l) => a + l.net_uzs, 0), by_brand, by_category },
  };
}
function listRows(body, except) {
  let rows = DB.map(queueRow);
  if (Array.isArray(body.statuses) && body.statuses.length && except !== "status") rows = rows.filter((r) => body.statuses.includes(r.review_status));
  else if (body.status && body.status !== "active" && body.status !== "all" && except !== "status") {
    if (body.status === "done") rows = rows.filter((r) => r.review_status === "clean" || r.review_status === "checked");
    else rows = rows.filter((r) => r.review_status === body.status);
  }
  if (body.abc_class && except !== "abc") rows = rows.filter((r) => r.abc_class === body.abc_class);
  if (Array.isArray(body.abc_classes) && body.abc_classes.length && except !== "abc") rows = rows.filter((r) => body.abc_classes.includes(r.abc_class));
  if (body.lifecycle_status && except !== "lifecycle") rows = rows.filter((r) => r.lifecycle_status === body.lifecycle_status);
  if (Array.isArray(body.lifecycles) && body.lifecycles.length && except !== "lifecycle") rows = rows.filter((r) => body.lifecycles.includes(r.lifecycle_status));
  if (body.rfm_segment && except !== "segment") rows = rows.filter((r) => r.rfm_segment === body.rfm_segment);
  if (Array.isArray(body.segments) && body.segments.length && except !== "segment") rows = rows.filter((r) => body.segments.includes(r.rfm_segment));
  if (body.client_owner && except !== "owner") rows = rows.filter((r) => r.client_owner === body.client_owner);
  if (Array.isArray(body.owners) && body.owners.length && except !== "owner") rows = rows.filter((r) => body.owners.includes(r.client_owner));
  if (body.owner_status === "unassigned") rows = rows.filter((r) => r.client_owner === "Shared (store)");
  if (body.not_contacted) rows = rows.filter((r) => !r.last_contact_on);
  if (body.added === "only") rows = rows.filter((r) => r.added_by_hand);
  if (body.added === "exclude") rows = rows.filter((r) => !r.added_by_hand);
  // "bought brand X": the brand as crm_lines gives it (the Catalogue's for a matched line), as crm-api asks it
  if (body.brand) rows = rows.filter((r) => transactions(r.client_id).some((l) => l.brand === body.brand));
  if (body.do_not_contact === "exclude") rows = rows.filter((r) => !find(r.client_id).do_not_contact);
  if (body.related === "exclude") rows = rows.filter((r) => !find(r.client_id).related_party);
  if (body.birth_month) {
    // v13: the best date on file, like the view
    rows = rows.filter((r) => {
      const c = find(r.client_id);
      const d = c.dob_confirmed || c.dob_colibri || c.dob_marketing;
      return d && Number(d.slice(5, 7)) === Number(body.birth_month);
    });
  }
  if (body.q) {
    const raw = String(body.q).trim();
    const d = raw.replace(/\D/g, "");
    if (/^[\d\s+\-]+$/.test(raw) && d.length >= 4) {
      // v12: the real API searches the four phone columns by digits alone.
      const byPhone = new Set(DB.filter((c) => [c.phone_colibri, c.phone_marketing, c.phone_confirmed, c.phone_telegram]
        .some((x) => digitsOf(x).includes(d))).map((c) => c.client_id));
      rows = rows.filter((r) => byPhone.has(r.client_id) || r.client_id.toLowerCase().includes(d));
    } else {
      const w = raw.toLowerCase();
      rows = rows.filter((r) => r.client_id.toLowerCase().includes(w) || String(r.display_name || "").toLowerCase().includes(w));
    }
  }
  if (Array.isArray(body.ids)) rows = rows.filter((r) => body.ids.includes(r.client_id));
  return rows;
}
const digitsOf = (x) => String(x || "").replace(/\D/g, "");
const nameKey = (x) => String(x || "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я ]/g, "").split(/\s+/).filter(Boolean).sort().join(" ");
let nextPrs = 1;
// The server's own guard, in miniature: a number or a name already on file.
function clientAdd(body, actor) {
  const name = String(body.name || "").trim();
  if (!/\p{L}[^]*\p{L}/u.test(name)) return [409, { error: "Write the client's name." }];
  const d = digitsOf(body.phone);
  if (body.phone && (d.length < 7 || d.length > 15)) return [409, { error: "That is not a phone number." }];
  if (body.dob && body.dob > "2008-12-31") return [409, { error: "That date of birth is outside the plausible range." }];
  const owner = String(body.owner || "Shared (store)");
  if (!reps.find((r) => r.label === owner && r.active)) return [409, { error: "Choose a current sales rep or the shared list." }];
  if (!body.force) {
    const hits = DB.filter((c) => (d && d.length >= 4 && [c.phone_colibri, c.phone_marketing, c.phone_confirmed, c.phone_telegram]
        .some((x) => digitsOf(x).includes(d))) || nameKey(c.name_colibri || c.name_marketing) === nameKey(name))
      .map((c) => c.client_id).slice(0, 5);
    if (hits.length) return [409, { error: "Already on file: " + hits.join(", ") + ". Open that record, or say it is a different person." }];
  }
  const id = "PRS-" + String(nextPrs++).padStart(3, "0");
  const c = {
    client_id: id, record_type: "prospect", record_state: "open", in_colibri: false, in_marketing: true, in_telegram: false,
    name_colibri: null, name_marketing: name, name_confirmed: null, name_flag: "gap",
    phone_colibri: null, phone_marketing: body.phone || null, phone_confirmed: null, phone_telegram: null,
    phone_flag: body.phone ? "gap" : "none",
    gender_colibri: null, gender_marketing: body.gender || null, gender_confirmed: null, gender_flag: body.gender ? "gap" : "none",
    dob_colibri: null, dob_marketing: body.dob || null, dob_confirmed: null, dob_flag: body.dob ? "gap" : "none",
    patronymic: null, email: null, channel_raw: null, purchase_for_raw: null, awareness_source_raw: null,
    online_interest_raw: null, brand_preference_raw: null, form_submitted_at: null, form_duplicate: false,
    first_purchase_at: null, last_purchase_at: null, purchase_occasions: null, items_bought: null, lifetime_spend_uzs: null,
    abc_class: null, rfm_segment: null, lifecycle_status: null, related_party: false, advisors_seen: null,
    do_not_contact: false, contact_note: null, referred_by: null, reviewed_by: null, reviewed_at: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    client_owner: owner, historic_owner: owner, assigned_owner: owner, assigned_by: actor, assigned_at: new Date().toISOString(),
    assignment_reason: "manual: added by hand", owner_active: true,
    added_by_hand: true, how_met: body.how_met || null, name_telegram: null,
  };
  c.phone_in_colibri = false; c.phone_in_marketing = !!c.phone_marketing; c.phone_in_telegram = false;
  DB.push(c);
  EVENTS[id] = [{ id: 900 + DB.length, client_id: id, at: new Date().toISOString(), actor, action: "created_by_hand",
    field: null, old_value: null, new_value: owner, note: body.how_met || null }];
  if (body.note) EVENTS[id].unshift({ id: 901 + DB.length, client_id: id, at: new Date().toISOString(), actor,
    action: "note", field: null, old_value: null, new_value: null, note: body.note });
  return [200, card(id)];
}

const bdOf = (id) => {
  const c = find(id);
  const d = c.dob_confirmed || c.dob_colibri || c.dob_marketing;
  return d ? { day: Number(d.slice(8, 10)), month: Number(d.slice(5, 7)), year: Number(d.slice(0, 4)), conf: !!c.dob_confirmed }
           : { day: 99, month: null, year: null, conf: false };
};
// The shape crm_export_rows returns, with the owner already a label.
function exportRow(c, withPhones, ord) {
  const q = queueRow(c);
  const all = [c.phone_confirmed, ...String(c.phone_colibri || "").split(";"), c.phone_marketing, c.phone_telegram]
    .map((x) => String(x || "").trim()).filter((x) => digitsOf(x).length >= 7);
  const seen = new Set(), uniq = [];
  for (const n of all) { const d = digitsOf(n); if (!seen.has(d)) { seen.add(d); uniq.push(n); } }
  const b = bdOf(c.client_id);
  return {
    sort_ord: ord, client_id: c.client_id, display_name: q.display_name,
    phone_main: withPhones ? (uniq[0] || null) : null,
    phones_other: withPhones ? uniq.slice(1) : null,
    birth_day: b.month ? b.day : null, birth_month: b.month, birth_year: b.month ? b.year : null, birth_confirmed: b.conf,
    client_owner: q.client_owner, owner_active: true, record_type: c.record_type, review_status: q.review_status,
    abc_class: c.abc_class, rfm_segment: c.rfm_segment, lifecycle_status: c.lifecycle_status,
    lifetime_spend_uzs: c.lifetime_spend_uzs, purchase_occasions: c.purchase_occasions,
    first_purchase_at: c.first_purchase_at, last_purchase_at: c.last_purchase_at,
    last_contact_on: q.last_contact_on, last_contact_by: q.last_contact_by, last_contact_channel: q.last_contact_channel,
    do_not_contact: !!c.do_not_contact, in_telegram: !!c.in_telegram,
    added_by_hand: !!c.added_by_hand, how_met: c.how_met || null, related_party: !!c.related_party,
  };
}

// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
function signIn(pass) {
  const expires_at = new Date(Date.now() + 8 * 3600e3).toISOString();
  if (pass === "viewer") return { token: TOKEN_VIEW, name: "Viewer", expires_at, can_edit: false };
  if (pass === "manager") return { token: TOKEN_MANAGER, name: "Zz Rep A.", expires_at, can_edit: true };
  if (pass === "rep") return { token: TOKEN_REP, name: "Zz Rep A.", expires_at, can_edit: true };
  return { token: TOKEN, name: "Tester", expires_at, can_edit: true };
}
function handle(body) {
  const a = body.action;
  if (![TOKEN, TOKEN_VIEW, TOKEN_REP, TOKEN_MANAGER].includes(body.token)) return [401, { error: "That session is not valid. Enter your passcode again." }];
  // a test sets failNext to an action's name: that action's next call fails once, as a refused write would
  if (module.exports.failNext && module.exports.failNext === a) { module.exports.failNext = null; return [500, { error: "Zz could not save." }]; }
  const editor = body.token !== TOKEN_VIEW;
  const actor = body.token === TOKEN_REP || body.token === TOKEN_MANAGER ? "Zz Rep A." : body.token === TOKEN_VIEW ? "Viewer" : "Tester";
  if (a === "client_add") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    return clientAdd(body, actor);
  }
  if (a === "resolve_field") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    if (!body.field || !body.source || !body.basis) return [400, { error: "Say which field, which value and how it was confirmed." }];
    const c = find(body.id);
    if (body.source === "value") c[body.field + "_confirmed"] = body.value;
    c[body.field + "_flag"] = "confirmed";
    return [200, card(body.id)];
  }
  if (a === "set_state" || a === "assign_owner") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    const c = find(body.id);
    // the database's guard (3.4-3): a record with purchases is never deleted
    if (a === "set_state" && body.state === "deleted" && transactions(body.id).length) {
      return [409, { error: "This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside." }];
    }
    if (a === "set_state" && body.state === "deleted" && reservations(body.id).now.length) {
      return [409, { error: "A piece is reserved for this client, so the record cannot be deleted. Put the piece back in stock first." }];
    }
    if (a === "set_state") { c.record_state = body.state; c.state_by = actor; c.state_at = new Date().toISOString(); c.state_reason = body.reason || null; }
    else if (c.client_owner === body.owner) return [409, { error: "That is already the owner." }];
    else { c.client_owner = c.assigned_owner = body.owner; c.assigned_by = actor; }
    return [200, card(body.id)];
  }
  if (a === "set_contact") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    const now = { do_not_contact: !!body.do_not_contact, contact_note: body.contact_note || null, referred_by: body.referred_by || null }, c = find(body.id);
    if (Object.keys(now).every((k) => (c[k] || null) === (now[k] || null))) return [409, { error: "Nothing has changed." }];      // as crm_set_contact does
    Object.assign(c, now);
    return [200, card(body.id)];
  }
  // v13: the export right is its own. The tester holds it; the rep who can edit
  // does not, which is how two of the floor reps stand on the real system.
  const canExport = body.token === TOKEN;
  if (a === "reference") return [200, { name: actor, can_edit: editor, can_import: false, can_export: canExport,
    my_rep: body.token === TOKEN_REP || body.token === TOKEN_MANAGER ? REP_A : null, sales_reps: reps,
    value_mappings: [], totals: totals(), activity: { week: 23, today: 6 } }];
  if (a === "export") {
    if (!canExport) return [403, { error: "Your account cannot download client lists." }];
    const rows = listRows(body);
    if (body.kind === "birthdays") {
      rows.sort((x, y) => {
        const dx = bdOf(x.client_id), dy = bdOf(y.client_id);
        return (dx.day - dy.day) || String(x.display_name).localeCompare(String(y.display_name));
      });
    } else rows.sort((x, y) => y.lifetime_spend_uzs - x.lifetime_spend_uzs);
    if (!rows.length) return [400, { error: "Nothing to download: no record matches these filters." }];
    const withPhones = body.phones !== false;
    return [200, {
      rows: rows.map((r, i) => exportRow(find(r.client_id), withPhones, i + 1)),
      total: rows.length, kind: body.kind === "birthdays" ? "birthdays" : "list", with_phones: withPhones,
      exported_by: actor, exported_at: new Date().toISOString(), truncated: false,
    }];
  }
  if (a === "stats") {
    const rows = DB.map(queueRow);
    const sum = (rs) => rs.reduce((x, r) => x + r.lifetime_spend_uzs, 0);
    const own = (o) => rows.filter((r) => r.client_owner === o);
    return [200, { basis: "retail — related parties excluded", clients: rows.length, total_spend: sum(rows),
      median_spend: 74900000, top_decile_share: 0.41, repeat_clients: rows.filter((r) => r.lifetime_spend_uzs > 90000000).length,
      related_party: { clients: 0, spend: 0 }, orphaned: { clients: 0, spend: 0, by_lifecycle: {}, by_abc: {} },
      by_abc: {}, by_segment: {}, by_lifecycle: {},
      by_owner: { REP_A: { clients: own(REP_A).length, spend: sum(own(REP_A)) },
        REP_B: { clients: own(REP_B).length, spend: sum(own(REP_B)) },
        "Shared (store)": { clients: own("Shared (store)").length, spend: sum(own("Shared (store)")) } } }];
  }
  // v13: enough of an Insights payload to render the page, so the birthdays
  // block (and the month download in it) can be checked like anything else.
  if (a === "cockpit") {
    // the stand-in's logins: the rep opens her own only; the manager is a rep who may choose; the director may choose;
    // a viewer has neither
    const own = body.token === TOKEN_REP || body.token === TOKEN_MANAGER ? REP_A : null;
    const canPick = body.token === TOKEN || body.token === TOKEN_MANAGER;
    const all = [REP_A, REP_B], reps = canPick ? all : [];
    if (body.rep && !canPick && body.rep !== own) return [409, { error: "Your account opens its own cockpit only." }];
    const rep = canPick ? (body.rep || own) : own;
    if (!rep) return [200, { rep: null, own, reps, can_pick: canPick }];
    if (!all.includes(rep)) return [404, { error: "No sales rep with that name." }];
    const mine = DB.map(queueRow).filter((r) => r.client_owner === rep && !["merged", "deleted"].includes(r.review_status));
    const id = (i) => (mine[i] || mine[0]).client_id, nm = (i) => (mine[i] || mine[0]).display_name;
    return [200, { rep, own, reps, can_pick: canPick, as_of: "2026-10-16", days: 230,
      summary: { clients: mine.length, spend: mine.reduce((t, r) => t + (r.lifetime_spend_uzs || 0), 0), contacted_30d: 2, never_contacted: 3, overdue: 1, dates_next_30: 2, reservations: 2, follow_ups: 2, missed_open: 1 },
      dates: [
        { client_id: id(1), name: nm(1), kind: "child_birthday", label: null, on: "2026-10-13", in_days: -3, confirmed: true, years: null, do_not_contact: false },
        { client_id: id(0), name: nm(0), kind: "birthday", label: null, on: "2026-10-16", in_days: 0, confirmed: true, years: 40, do_not_contact: false },
        { client_id: id(2), name: nm(2), kind: "anniversary", label: "Wedding", on: "2026-10-27", in_days: 11, confirmed: true, years: 12, do_not_contact: true },
        { client_id: id(3), name: nm(3), kind: "birthday", label: null, on: "2026-11-02", in_days: 17, confirmed: false, years: null, do_not_contact: false }],
      reservations: [
        { ...resPiece(8, { size: "54" }), client_id: id(1), name: nm(1), until: dayOn(-4), in_days: -4 },
        { ...resPiece(9), client_id: id(0), name: nm(0), until: dayOn(0), in_days: 0 }],
      to_contact_total: 4,
      to_contact: [
        { client_id: id(0), name: nm(0), reason: "overdue", days_since: 301, last_contact_on: "2025-12-19", last_purchase_at: "2026-03-02", spend: 412000000, lifecycle: "At risk", abc: "A", record_type: "client" },
        { client_id: id(1), name: nm(1), reason: "never", days_since: null, last_contact_on: null, last_purchase_at: "2025-06-11", spend: 96000000, lifecycle: "Lapsed", abc: "B", record_type: "client" },
        { client_id: id(2), name: nm(2), reason: "never", days_since: null, last_contact_on: null, last_purchase_at: null, spend: 0, lifecycle: null, abc: null, record_type: "prospect" },
        { client_id: id(3), name: nm(3), reason: "never", days_since: null, last_contact_on: null, last_purchase_at: "2024-01-20", spend: 12000000, lifecycle: "Dormant", abc: "C", record_type: "client" }],
      follow_ups: [
        { client_id: id(1), name: nm(1), sold_at: "2026-10-13", days_since: 3, stage: "two_days", items: 1, net: 31500000 },
        { client_id: id(0), name: nm(0), sold_at: "2026-08-10", days_since: 67, stage: "two_months", items: 2, net: 88000000 }],
      missed: [{ id: 7, client_id: id(2), name: nm(2), asked_at: "2026-10-10T09:00:00Z", kind: "not_in_stock", brand: "Zz Brand", excerpt: "Asked for the bracelet in size 17.", do_not_contact: true }] }];
  }
  if (a === "insights") {
    const live = DB.filter((c) => !["merged", "deleted"].includes(queueRow(c).review_status));
    const dated = live.filter((c) => c.dob_confirmed || c.dob_colibri || c.dob_marketing);
    const greet = dated.filter((c) => !c.do_not_contact);
    const byMonth = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1, rows = greet.filter((c) => bdOf(c.client_id).month === m);
      return { month: m, clients: rows.length, spend: rows.reduce((a, c) => a + c.lifetime_spend_uzs, 0),
        to_confirm: rows.filter((c) => !c.dob_confirmed).length };
    });
    const soon = greet.slice(0, 4).map((c, i) => ({
      client_id: c.client_id, display_name: queueRow(c).display_name, record_type: c.record_type,
      date: "2026-10-2" + (i + 1), days: i + 2, owner: c.client_owner, abc: c.abc_class,
      lifecycle: c.lifecycle_status, segment: c.rfm_segment, spend: c.lifetime_spend_uzs,
      confirmed: !!c.dob_confirmed,
    }));
    return [200, {
      as_of: "2026-10-15", basis: "retail",
      last_recalculated: { ran_at: "2026-10-15T00:05:00Z", as_of: "2026-10-15", trigger: "nightly" },
      headline: { clients: live.length, spend: live.reduce((a, c) => a + c.lifetime_spend_uzs, 0), active_12m: 9,
        repeat: 11, repeat_share: 0.37, priority: 8, priority_spend: 21040000000, birthdays_30: soon.length },
      grid: [], segments: [], owners: [], years: [], frequency: [], multi_brand: [],
      brands: [], categories: [], brand_years: [], brand_pairs: [],
      // multi_brand is a list of buckets, not an object

      birthdays: {
        on_file: greet.length, confirmed: greet.filter((c) => c.dob_confirmed).length,
        to_confirm: greet.filter((c) => !c.dob_confirmed).length,
        missing: live.length - dated.length, do_not_contact: dated.length - greet.length,
        by_month: byMonth, upcoming: soon,
      },
    }];
  }
  if (a === "clients") {
    const rows = listRows(body);
    const cols = { name: "display_name", status: "review_status", abc: "abc_class", segment: "rfm_segment", lifecycle: "lifecycle_status",
      owner: "client_owner", last: "last_purchase_at", spend: "lifetime_spend_uzs", contact: "last_contact_on", id: "client_id" };
    if (body.order_by && cols[body.order_by]) {
      const k = cols[body.order_by], s = body.dir === "asc" ? 1 : -1;
      rows.sort((x, y) => (x[k] == null ? 1 : y[k] == null ? -1 : (x[k] < y[k] ? -1 : x[k] > y[k] ? 1 : 0) * s));
    } else if (!body.sort || body.sort === "spend") rows.sort((x, y) => y.lifetime_spend_uzs - x.lifetime_spend_uzs);
    const off = body.offset || 0, lim = body.limit || 50;
    return [200, { rows: rows.slice(off, off + lim), total: rows.length, limit: lim, offset: off }];
  }
  if (a === "client") return [200, card(body.id)];
  if (a === "facets") {
    const col = { status: "review_status", abc: "abc_class", segment: "rfm_segment", lifecycle: "lifecycle_status", owner: "client_owner" }[body.column];
    const rows = listRows(body, body.column), counts = {};
    for (const r of rows) counts[r[col] == null ? "" : r[col]] = (counts[r[col] == null ? "" : r[col]] || 0) + 1;
    return [200, { column: body.column, values: Object.entries(counts).map(([value, count]) => ({ value, count })).sort((x, y) => y.count - x.count) }];
  }
  if (a === "peek") return [200, { record: queueRow(find(body.id)) }];
  // the card's own removals and links, enough for the kit's confirms (3.4-4)
  if (a === "merge" || a === "contact_remove" || a === "date_remove" || a === "telegram_link") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    if (a === "merge") { find(body.drop).record_state = "merged"; return [200, card(body.keep)]; }
    if (a === "contact_remove") { const i = CONTACTS.findIndex((x) => x.id === body.contact); if (i >= 0) CONTACTS.splice(i, 1); }
    if (a === "date_remove") { const i = DATES.findIndex((x) => x.id === body.date); if (i >= 0) DATES.splice(i, 1); }
    if (a === "telegram_link") { const l = SUGGESTED[body.id] || []; SUGGESTED[body.id] = l.filter((x) => x.ref !== body.chat); }
    return [200, card(body.id)];
  }
  // the page's own writes, enough for the redesign's checks: a note, a logged contact, an important date, a personal group, a missed request
  if (a === "add_note" || a === "contact_add" || a === "personal_set" || a === "date_add" || a === "missed_status") {
    if (!editor) return [403, { error: "Your account can view client records but not change them." }];
    if (a === "add_note") (EVENTS[body.id] ??= []).unshift({ id: 5000 + Math.floor(Math.random() * 1e6), client_id: body.id, at: new Date().toISOString(), actor, action: "note", field: null, old_value: null, new_value: null, note: body.note });
    if (a === "contact_add") CONTACTS.push({ id: 5000 + CONTACTS.length, client_id: body.id, contacted_on: body.on, by: actor, channel: body.channel, note: body.note || null, logged_by: actor, can_remove: true });
    if (a === "date_add") DATES.push({ id: 6000 + DATES.length, client_id: body.id, kind: body.kind, label: String(body.label || "").trim().slice(0, 80) || null, month: body.month, day: body.day, year: body.year || null, added_by: actor });
    if (a === "missed_status") { const m = (MISSED[body.id] || []).find((x) => x.id === body.missed); if (m) Object.assign(m, { status: body.status, status_by: actor, status_at: new Date().toISOString() }); }
    if (a === "personal_set") {
      const v = body.values || {}, g = body.group, p = (PERSONAL[body.id] ??= {});
      if (g === "sizes") Object.assign(p, { ring_sizes: v.ring_sizes || [], wrist_cm: v.wrist_cm ?? null, necklace_cm: v.necklace_cm ?? null, sizes_note: v.note || null });
      else if (g === "prefs") Object.assign(p, { metals: v.metals || [], stones: v.stones || [], styles: v.styles || [], fav_brands: v.fav_brands || null, dislikes: v.dislikes || null, prefs_note: v.note || null });
      else p[g] = v[g] || null;
      p[g + "_by"] = actor; p[g + "_at"] = new Date().toISOString();
    }
    return [200, card(body.id)];
  }
  return [400, { error: "Unknown action: " + a }];
}
// Fuller answers for the checks that measure tables (qa/seen.js): the same calls, with the marks, the long names and the
// figures the plain stand-in leaves out. Nothing else asks for them, so the other checks' counts stay as they are.
const LONG_NAME = "Zz-Константинопольская-Мухаммаджонова Александра Владиславовна", LONG_OWNER = "Zz-Александрова-Рахматуллаева Екатерина";
const zip = (keys, rows) => rows.map((r) => Object.fromEntries(keys.split(" ").map((k, i) => [k, r[i]])));
// the list: one row of every kind (a chat lead, a merged, a deleted and a set-aside record, added by the team, a prospect, a
// related party, do not contact), long names and owners, an owner who left, large sums, contacts
const RICH = {
  "DLD-0001": { display_name: LONG_NAME, lifetime_spend_uzs: 12846500000, last_contact_on: "2026-09-29", last_contact_channel: "call", last_contact_by: REP_A },
  "DLD-0002": { client_owner: "Zz Former 1", owner_active: false }, "DLD-0003": { client_owner: LONG_OWNER },
  "DLD-0004": { review_status: "lead", record_type: "prospect", in_telegram: true, in_colibri: false, in_marketing: false, abc_class: null, rfm_segment: null, lifecycle_status: null, last_purchase_at: null, lifetime_spend_uzs: null },
  "DLD-0005": { related_party: true, do_not_contact: true, in_telegram: true }, "DLD-0007": { added_by_hand: true, how_met: "Boutique visit", record_type: "prospect", display_name: LONG_NAME },
  "DLD-0009": { review_status: "merged", merged_into: "DLD-0003" }, "DLD-0010": { review_status: "deleted" }, "DLD-0011": { review_status: "set_aside", record_state: "parked" },
  "DLD-0012": { added_by_hand: true, how_met: "Recommended by a client", record_type: "prospect", do_not_contact: true, client_owner: LONG_OWNER, rfm_segment: "At risk - high value", lifecycle_status: "At risk", last_contact_on: "2026-09-30" },
};
const richRows = (rows) => rows.map((r) => (RICH[r.client_id] ? { ...r, ...RICH[r.client_id] } : r));
function richCockpit(d) {
  const name = (list, i) => list.map((r, k) => (k === i ? { ...r, name: LONG_NAME } : r));
  return { ...d, dates: name(d.dates, 2), follow_ups: name(d.follow_ups, 0), missed: name(d.missed, 0),
    to_contact: name(d.to_contact, 0).map((r, i) => (i ? r : { ...r, days_since: 1301, spend: 12846500000 })) };
}
const BRANDS = [["Zz Aurelle", 9120e6, 64, 141], ["Zz Halden Genève", 7340e6, 38, 52], ["Zz Orsetti", 5210e6, 44, 87], ["Zz Maison Verlaine", 3100e6, 29, 40],
  ["Zz Tubogas", 2280e6, 21, 25], ["Zz Atelier", 1410e6, 19, 31], ["Zz Corde", 760e6, 11, 14], ["Zz Petite", 420e6, 9, 11], ["Unassigned", 980e6, 23, 30]];
function richInsights(d) {
  const lives = ["Active", "At risk", "Lapsed", "Dormant"];
  const n = [[12, 7, 5, 3], [16, 11, 14, 6], [121, 118, 130, 0]], sum = [[19.8e9, 15.2e9, 14.1e9, 11.9e9], [3.1e9, 1.7e9, 2.2e9, 0.6e9], [0.8e9, 0.5e9, 0.9e9, 0]];
  return { ...d,
    headline: { ...d.headline, active: 27, active_spend: 11840e6 },
    grid: ["A", "B", "C"].flatMap((abc, i) => lives.map((lifecycle, j) => ({ abc, lifecycle, clients: n[i][j], spend: sum[i][j] }))),
    segments: zip("segment clients spend named shared left", [["Cannot lose", 14, 9860e6, 3, 9, 2], ["At risk - high value", 11, 7420e6, 7, 4, 0], ["Champion", 9, 8210e6, 9, 0, 0],
      ["New high-value", 6, 2140e6, 6, 0, 0], ["Needs attention", 12, 1530e6, 8, 4, 0], ["Loyal", 21, 3870e6, 20, 1, 0], ["New client", 118, 640e6, 118, 0, 0]]),
    owners: zip("owner kind clients spend a_class active at_risk lapsed dormant priority birthdays_30", [[LONG_OWNER, "rep", 141, 12.4e9, 11, 122, 109, 16, 14, 19, 14],
      [REP_B, "rep", 38, 9.7e9, 9, 19, 10, 7, 2, 8, 3], ["Shared (store)", "shared", 52, 6.1e9, 5, 3, 8, 29, 12, 7, 2], ["Zz Former 1", "left", 12, 2.8e9, 2, 5, 3, 3, 1, 1, 0]]),
    years: [[2022, 48, 6.1e9, 1.2e9], [2023, 41, 7.4e9, 2.9e9], [2024, 36, 8.8e9, 4.6e9], [2025, 30, 7.9e9, 5.1e9], [2026, 17, 5.2e9, 3.8e9]]
      .map(([year, new_clients, revenue, back]) => ({ year, new_clients, revenue, returning_revenue: back, new_revenue: revenue - back })),
    frequency: zip("bucket clients spend", [["1", 84, 6.2e9], ["2", 31, 5.4e9], ["3-4", 19, 7.8e9], ["5+", 9, 11.6e9]]),
    multi_brand: zip("bucket clients spend", [["0", 9, 0.7e9], ["1", 88, 9.1e9], ["2", 31, 9.4e9], ["3+", 15, 11.8e9]]),
    brands: zip("brand revenue clients lines", BRANDS),
    categories: zip("category revenue clients lines", [["Bracelet", 8.1e9, 61, 98], ["Watch", 7.4e9, 40, 49], ["Ring", 6.2e9, 58, 90], ["Necklace / pendant", 4.9e9, 33, 41], ["Bracelet element", 3.3e9, 37, 52], ["Unassigned", 0.7e9, 14, 18]]),
    brand_years: BRANDS.flatMap(([brand, rev]) => [2022, 2023, 2024, 2025, 2026].map((year, i) => ({ brand, year, revenue: Math.round(rev * [0.15, 0.22, 0.26, 0.21, 0.16][i]) }))),
    brand_pairs: [{ a: "Zz Aurelle", b: "Zz Orsetti", clients: 14 }, { a: "Zz Aurelle", b: "Zz Halden Genève", clients: 9 }],
    birthdays: { ...d.birthdays, upcoming: d.birthdays.upcoming.map((u, i) => (i === 1 ? { ...u, display_name: LONG_NAME, owner: LONG_OWNER, segment: "At risk - high value" } : u)) },
    telegram: { as_of: "2026-08-14", chats: 612, linked: 171, to_confirm: 23, leads: { total: 214, buyers: 31, hot: 18, warm: 72, cold: 93, with_phone: 66 },
      missed: { total: 146, open: 58, clients: 97, in_file: 41, first: "2023-02-01", last: "2026-08-10" },
      by_kind: zip("kind requests clients in_file", [["not_carried", 61, 48, 19], ["not_in_stock", 38, 30, 14], ["awaiting", 21, 17, 6], ["late_reply", 26, 22, 9]]),
      not_carried: zip("brand requests clients in_file", [["Zz Maison Verlaine", 22, 17, 6], ["Zz Cartel", 19, 15, 5]]),
      by_year: zip("year requests late", [[2023, 22, 4], [2024, 41, 9], [2025, 38, 8], [2026, 19, 5]]) } };
}
function handleRich(body) {
  const [status, d] = handle(body);
  if (status !== 200) return [status, d];
  if (body.action === "clients") return [200, { ...d, rows: richRows(d.rows) }];
  if (body.action === "cockpit" && d.rep) return [200, richCockpit(d)];
  if (body.action === "insights") return [200, richInsights(d)];
  return [status, d];
}
// The whole stand-in for the states (qa/states.js) and the pictures: handleRich, and what a full shop has more of. The
// Cockpit has every kind of date, step and request and more clients to contact than it shows; the list has clients whose
// owner left and related parties to count; the longest record (LONG_ID) has long names in every place of its page.
const LONG_ID = "DLD-0008";
const moreNames = [LONG_NAME, "Zz-Абдурахманова-Садыкова Мухаббат Зафаровна", "Zz-Искандаров Фаррух Шавкатович", "Zz-Мирзаева Ситора Нодировна", "Zz-Тен Маргарита Валентиновна", "Zz-Рузиев Отабек Хамидуллаевич"];
// Who is who, here: a name in the Cockpit, in the list and on the client's own page belongs to one reference, with one
// "do not contact" (qa/points.js opens every row and compares). MORE: people the plain list does not have; each reads and
// writes the record it is made from.
const FULL = { ...RICH, "DLD-0007": { ...RICH["DLD-0007"], do_not_contact: true }, [LONG_ID]: { display_name: LONG_NAME, client_owner: LONG_OWNER, lifetime_spend_uzs: 12846500000 } };
const MORE = Object.fromEntries([["DLD-0801", "DLD-0017", "Zz-Соколова Мария Андреевна"], ["DLD-0802", "DLD-0023", moreNames[1], 486500000], ["DLD-0803", "DLD-0025", moreNames[2], 318500000],
  ["DLD-0804", "DLD-0029", moreNames[3], 96000000], ["DLD-0805", "DLD-0031", moreNames[4], 41800000], ["DLD-0806", "DLD-0035", moreNames[5], 9300000], ["DLD-0807", "DLD-0037", "Zz-Петрова Анна Игоревна"], ["DLD-0808", "DLD-0041", LONG_NAME, 1204600000]]
  .map(([id, from, display_name, lifetime_spend_uzs]) => [id, { from, display_name, ...(lifetime_spend_uzs ? { lifetime_spend_uzs } : {}) }]));
const selfOf = (id) => { const c = find(MORE[id] ? MORE[id].from : id), { from, ...own } = MORE[id] || FULL[id] || {}; return { ...queueRow(c), ...own, client_id: id }; };
function fullCockpit(d) {
  const marked = (rows) => rows.map((r) => ({ ...r, do_not_contact: !!selfOf(r.client_id).do_not_contact }));
  if (d.rep !== REP_A) return { ...d, dates: marked(d.dates), missed: marked(d.missed) };
  const people = (rows, ids) => rows.map((r, i) => { const c = selfOf(ids[i]); return { ...r, client_id: ids[i], name: c.display_name, ...("do_not_contact" in r ? { do_not_contact: !!c.do_not_contact } : {}), ...(r.spend ? { spend: c.lifetime_spend_uzs } : {}) }; });
  const more = { do_not_contact: false };
  return { ...d, summary: { ...d.summary, clients: 141, spend: 31460000000, contacted_30d: 38, never_contacted: 43, overdue: 14, dates_next_30: 6, follow_ups: 3, missed_open: 4 },
    dates: people(d.dates.concat([
      { ...more, kind: "partner_birthday", label: null, on: "2026-11-06", in_days: 21, confirmed: true, years: null },
      { ...more, kind: "other", label: "Zz открытие галереи современного искусства", on: "2026-11-12", in_days: 27, confirmed: true, years: 5 }]),
    ["DLD-0013", "DLD-0801", "DLD-0007", "DLD-0019", "DLD-0802", "DLD-0803"]),
    reservations: people(d.reservations, ["DLD-0801", "DLD-0001"]),
    to_contact_total: 57,
    to_contact: people(d.to_contact.concat(moreNames.map((name, i) => ({ reason: i % 2 ? "overdue" : "never", days_since: i % 2 ? 231 + i * 97 : null,
      last_contact_on: i % 2 ? "2026-0" + (1 + (i % 2)) + "-14" : null, last_purchase_at: "202" + (3 + (i % 3)) + "-0" + (1 + i) + "-21", spend: 1,
      lifecycle: ["Active", "At risk", "Lapsed", "Dormant"][i % 4], abc: "AABBCC"[i], record_type: "client" }))),
    ["DLD-0001", "DLD-0013", "DLD-0807", "DLD-0019", "DLD-0808", "DLD-0802", "DLD-0803", "DLD-0804", "DLD-0805", "DLD-0806"]),
    follow_ups: people(d.follow_ups.concat([{ sold_at: "2026-10-01", days_since: 15, stage: "two_weeks", items: 3, net: 1204600000 }]), ["DLD-0001", "DLD-0801", "DLD-0804"]),
    missed: people(d.missed.concat([
      { id: 8, asked_at: "2026-10-04T12:00:00Z", kind: "not_carried", brand: "Zz Maison Verlaine", excerpt: "Спрашивала колье с сапфиром к дню рождения сестры, просила прислать фотографии и цену, когда такое появится." },
      { id: 9, asked_at: "2026-09-21T15:30:00Z", kind: "awaiting", brand: null, excerpt: null },
      { id: 10, asked_at: "2026-09-15T10:00:00Z", kind: "not_in_stock", brand: "Zz Brand", excerpt: "Asked for the ring in size 54, then not to be called any more." }]).map((r) => ({ ...r, do_not_contact: false })), ["DLD-0001", "DLD-0805", "DLD-0806", "DLD-0007"]) };
}
// A client's page of the full stand-in says of the person what the list and the Cockpit say.
// What was saved since (SAVED) is the record's own again.
const SAVED = new Set();
function fullSelf(id, d) {
  if (!MORE[id] && !FULL[id]) return d;
  const own = Object.fromEntries(Object.entries(MORE[id] || FULL[id]).filter(([k]) => !SAVED.has(id + " " + k)));
  const { from, display_name, review_status, last_contact_on, last_contact_channel, last_contact_by, ...rest } = own, state = { merged: "merged", deleted: "deleted" }[review_status];
  const client = { ...d.client, ...rest, client_id: id, ...(display_name ? { name_colibri: display_name, name_marketing: display_name, name_confirmed: display_name } : {}),
    ...(state ? { record_state: state } : {}), ...(state || rest.record_state ? { state_by: REP_A, state_at: "2026-10-02T09:00:00Z", state_reason: "Zz the same person twice" } : {}) };
  const said = d.queue && d.queue.review_status;                       // a state or a save of the test's own wins over the list's
  if (d.client.record_state !== "open" && d.client.record_state !== "confirmed") Object.assign(client, { record_state: d.client.record_state, merged_into: d.client.merged_into, state_by: d.client.state_by, state_at: d.client.state_at, state_reason: d.client.state_reason });
  return { ...d, client, queue: { ...d.queue, ...rest, client_id: id, ...(display_name ? { display_name } : {}), review_status: review_status || said }, ...(rest.lifetime_spend_uzs === null ? { transactions: [] } : {}) };
}
function fullClient(d) {
  const c = { ...d.client, name_colibri: LONG_NAME, name_marketing: LONG_NAME, name_confirmed: LONG_NAME, client_owner: LONG_OWNER, historic_owner: "Zz Former 1", assigned_owner: LONG_OWNER, lifetime_spend_uzs: 12846500000,
    contact_note: "Пишет только в Telegram, звонить после 18:00; дома помощница, про подарки при ней не говорить." };
  return { ...d, client: c, queue: { ...d.queue, display_name: LONG_NAME, client_owner: LONG_OWNER, lifetime_spend_uzs: 12846500000 } };
}
function handleFull(body) {
  const id = body.id, from = MORE[id] ? MORE[id].from : id, was = find(from) ? { ...find(from) } : null, [status, d] = handleRich(from === id ? body : { ...body, id: from });
  if (status !== 200) return [status, d];
  if (was) for (const k of Object.keys(was)) if (find(from)[k] !== was[k]) SAVED.add(id + " " + (k === "name_confirmed" ? "display_name" : k));
  if (body.action === "clients") return [200, { ...d, rows: d.rows.map((r) => (FULL[r.client_id] ? { ...r, ...FULL[r.client_id] } : r)) }];
  if (body.action === "cockpit" && d.rep) return [200, fullCockpit(d)];
  if (body.action === "stats") return [200, { ...d, orphaned: { ...d.orphaned, clients: 14, spend: 310500000 }, related_party: { clients: 6, spend: 900000000 } }];
  if (body.action === "client" && id === LONG_ID) return [200, fullClient(d)];
  if (d.client && d.queue && id) return [200, fullSelf(id, d)];
  return [status, d];
}
// The data as it was when this file was read, put back in place: the parts of a run (qa/test.js) share one stand-in, and what
// one of them saves is not the next one's business.
const STORES = [DB, DEMO, CONTACTS, PERSONAL, DATES, SUGGESTED, EVENTS, CHATS, MISSED, RESERVED], FRESH = structuredClone(STORES), first = nextPrs;
function reset() {
  structuredClone(FRESH).forEach((was, i) => {
    const now = STORES[i];
    if (Array.isArray(now)) now.splice(0, now.length, ...was);
    else { for (const k of Object.keys(now)) delete now[k]; Object.assign(now, was); }
  });
  nextPrs = first;
  SAVED.clear();
}
module.exports = { reset, handle, handleRich, handleFull, signIn, record: find, selfOf, CONTACTS, DATES, SUGGESTED, RESERVED, RICH_ID, BARE_ID, LONG_ID };
