# perf-api

POST JSON `{action, token?, …}` to the `perf-api` edge function (`verify_jwt` off). The session token comes from the single sign-in on the tools page; the function asks the database to check it (`ses_check`, tool `perf`). There is no passcode entrance here any more: `unlock` is an unknown action (400). Browsers are answered only from our own pages (403 otherwise).
Errors: `{error}` with 400 (bad request), 401 (no or lost session), 403 (no right: `This account does not have access to Performance.`, or for `save_month`, `save_payout` and `mark_ticket` without the edit right `This account cannot edit Performance.`, whether this service or the database refuses), 409 (a refusal written for the screen), 500.

| Action | Body | Answer |
|---|---|---|
| `health` | | `{ok}` |
| `ping` | `token` | `{ok, name, can_edit}`: `can_edit` is the person's right to change targets and mark tickets |
| `span` | | `{first, last}`: the first and last month with tickets |
| `month` | `month` (`YYYY-MM`) | the month document, below |
| `save_month` | `month`, `inputs` | the month document, recomputed |
| `save_payout` | `month`, `seller`, `programme_counts: {key: n}`, `paid_uzs` | the month document, recomputed |
| `mark_ticket` | `month`, `ticket_id`, `mark: {basis?, seller?, client_id?, note?}` | the month document, recomputed |

Rights (`board_users`, read afresh on every call, in one read): `can_view_performance` for every action but `health`; `can_edit_performance` as well for `save_month`, `save_payout` and `mark_ticket`, checked before anything else of the action is read or written.

`inputs`: `{plan_uzs, plan_tickets, plan_large_tickets, plan_large_uzs, visits, visits_appointment, fx, note,
sellers?: [{person_id, share_pct, commission, eligible}]}`. The month's own figures are replaced by what is sent; an
empty value clears it. Every change is logged (`perf_input_log`).

The target split (`sellers`, since wave 4.1): one row per person, in the order of the screen. `person_id` is one of
`inputs.people` in the month document; `share_pct` is above 0 and up to 100 with at most two decimals. With at least
one row the store plan must be set and the shares must total exactly 100, else 409 `Shares must add up to 100%.`.
A person appears once (`A person can be in the split only once.`) and must be on the list
(`That person is not on the list of salespeople.`). The personal target is worked out by the database (store plan ×
share, the last row takes the rounding). `sellers` left out or null leaves the split on file untouched (a month saved
before the split keeps its typed plans); `[]` empties it. A row that is not sent is removed, unless it holds programme
counts or a paid amount: 409 `A person with programme counts or a paid amount saved for this month cannot leave the
split. Clear them on the Incentive screen first.` The old row shape (`{seller, plan_uzs}`) is refused with 400.

`save_payout`: for one row of the month's split (`seller` as the month document names it), the programme counts typed
over the tickets (`{key: whole number}`; a key left out or null goes back to the tickets) and `paid_uzs` (null clears
it). Each of the two is optional: one that is not sent stays as it is on file. A plan save never changes these. A name outside the split: 409 `That person is not in this month's target split.
Add them on the Inputs screen first.` Logged (`perf_input_log`, what `payout`).

## The month document (`perf_month`)
`month`, `fx`, `large_from_uzs`, `inputs`, `cur`, `ly`, `ytd`, `ytd_ly` (each a period: `net, gross, net_usd, discount_pct,
tickets, units, upt, atv, asp, multi_item_share, large{tickets,net}, base{tickets,net,avg}, clients,
lifecycle{new,returning,recaptured,no_record → {tickets,net}}, excluded{tickets,net}`), `plan{plan,attainment,gap}|null`,
`funnel{visits,visits_appointment,conversion}`, `trend[13]{month,net,net_usd,tickets,atv,upt,discount_pct,plan,visits,conversion}`,
`bridge{ly,plan}` (each `{from,to,tickets,mix,size}` or null; the three parts add up to `to − from`),
`excluded[]{basis,tickets,net}`, `tickets[]` (every ticket of the month with `basis, basis_by, seller, client_id, lifecycle,
days_since, net, units, large, marked`), `incentive|null` (`scheme, store, sellers[], total`).

`inputs.sellers[]`: `{seller, name, person_id, share_pct, share_derived, plan_uzs, commission, eligible,
programme_counts, paid_uzs}` in the order of the split. A row saved before the split has no `person_id`, and its
`share_pct` is worked out from its typed plan (`share_derived: true`). `inputs.people[]`: `{person_id, name, label,
seller}`, the people who can be given a target (active people whose sales-rep name in Access is an active sales rep).
`inputs.prev_sellers[]`: the split of the month before, `{seller, person_id, on_list, share_pct, commission, eligible}`,
for "Copy last month". `incentive.sellers[]` also carry `eligible` (false: the programmes pay nothing, the counts stay),
`in_split`, `person_id` and `share_pct`. `incentive.scheme.rules` holds the programmes (`key, label, label_ru, pays, max,
rule`), `person_cap`, `bands` and `guardrail`.

All money is whole so'm. No cost or margin.

## Added 23 Nov 2026

| Action | Body | Answer |
|---|---|---|
| `year` | `token`, `year` (number) | `perf_year`: twelve months, the year to date against the same months last year, plan, bridge |
| `brands` | `token`, and `month` ("YYYY-MM") or `year` (number) | `perf_brands`: per brand net, share, units, discount, last year, stock on hand, arrivals of the year; arrivals by year; what is on hand by arrival year |

Arrivals are loaded by hand with `perf_load_arrivals` from Colibri's arrival report; there is no action for it.
