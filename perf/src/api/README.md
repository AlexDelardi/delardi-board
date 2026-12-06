# perf-api

POST JSON `{action, token?, …}` to the `perf-api` edge function (`verify_jwt` off). The session token comes from the single sign-in on the tools page; the function asks the database to check it (`ses_check`, tool `perf`). There is no passcode entrance here any more: `unlock` is an unknown action (400). Browsers are answered only from our own pages (403 otherwise).
Errors: `{error}` with 400 (bad request), 401 (no or lost session), 403 (no right: `This account does not have access to Performance.`, or for `save_month` and `mark_ticket` without the edit right `This account cannot edit Performance.`, whether this service or the database refuses), 409 (a refusal written for the screen), 500.

| Action | Body | Answer |
|---|---|---|
| `health` | | `{ok}` |
| `ping` | `token` | `{ok, name, can_edit}`: `can_edit` is the person's right to change targets and mark tickets |
| `span` | | `{first, last}`: the first and last month with tickets |
| `month` | `month` (`YYYY-MM`) | the month document, below |
| `save_month` | `month`, `inputs` | the month document, recomputed |
| `mark_ticket` | `month`, `ticket_id`, `mark: {basis?, seller?, client_id?, note?}` | the month document, recomputed |

Rights (`board_users`, read afresh on every call, in one read): `can_view_performance` for every action but `health`; `can_edit_performance` as well for `save_month` and `mark_ticket`, checked before anything else of the action is read or written.

`inputs`: `{plan_uzs, plan_tickets, plan_large_tickets, plan_large_uzs, visits, visits_appointment, fx, note,
sellers: [{seller, plan_uzs, commission, programme_counts: {key: n}, paid_uzs}]}`. What is sent replaces what was
there; an empty value clears it; a seller not sent is removed. Every change is logged (`perf_input_log`).

## The month document (`perf_month`)
`month`, `fx`, `large_from_uzs`, `inputs`, `cur`, `ly`, `ytd`, `ytd_ly` (each a period: `net, gross, net_usd, discount_pct,
tickets, units, upt, atv, asp, multi_item_share, large{tickets,net}, base{tickets,net,avg}, clients,
lifecycle{new,returning,recaptured,no_record → {tickets,net}}, excluded{tickets,net}`), `plan{plan,attainment,gap}|null`,
`funnel{visits,visits_appointment,conversion}`, `trend[13]{month,net,net_usd,tickets,atv,upt,discount_pct,plan,visits,conversion}`,
`bridge{ly,plan}` (each `{from,to,tickets,mix,size}` or null; the three parts add up to `to − from`),
`excluded[]{basis,tickets,net}`, `tickets[]` (every ticket of the month with `basis, basis_by, seller, client_id, lifecycle,
days_since, net, units, large, marked`), `incentive|null` (`scheme, store, sellers[], total`).

All money is whole so'm. No cost or margin.

## Added 23 Nov 2026

| Action | Body | Answer |
|---|---|---|
| `year` | `token`, `year` (number) | `perf_year`: twelve months, the year to date against the same months last year, plan, bridge |
| `brands` | `token`, and `month` ("YYYY-MM") or `year` (number) | `perf_brands`: per brand net, share, units, discount, last year, stock on hand, arrivals of the year; arrivals by year; what is on hand by arrival year |

Arrivals are loaded by hand with `perf_load_arrivals` from Colibri's arrival report; there is no action for it.
