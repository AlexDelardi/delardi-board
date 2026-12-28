# perf-api

POST JSON `{action, token?, …}` to the `perf-api` edge function (`verify_jwt` off). The session token comes from the single sign-in on the tools page; the function asks the database to check it (`ses_check`, tool `perf`). There is no passcode entrance here any more: `unlock` is an unknown action (400). Browsers are answered only from our own pages (403 otherwise).
Errors: `{error}` with 400 (bad request), 401 (no or lost session), 403 (no right: `This account does not have access to Performance.`, or for `save_month`, `save_payout`, `mark_ticket`, `rule_add` and `rule_remove` without the edit right `This account cannot edit Performance.`, or for `my` `This account does not have access to My performance.` and, with `as`, `This account cannot look at another person's figures.`, or for the three managers' actions `This account does not have access to the managers' KPIs.`, whether this service or the database refuses), 409 (a refusal written for the screen), 500.

| Action | Body | Answer |
|---|---|---|
| `health` | | `{ok}` |
| `ping` | `token` | `{ok, name, can_edit, tabs: {view, edit, my, managers}}`: `can_edit` is the person's right to change targets and mark tickets; `tabs` says what the person may see (`view`: every Performance screen; `my`: the "My performance" tab; `managers`: the Managers tab). Answered for a holder of `can_view_performance` or `can_view_my_performance` |
| `my` | `month?` (`YYYY-MM`; left out: the current month), `as?` (a person's id, "View as") | the person's own month, below |
| `managers` | `month?` (`YYYY-MM`; left out: the current month) | the managers' scorecards of the month, below |
| `save_manager_card` | `card` | the month's scorecards, recomputed |
| `delete_manager_card` | `card_id` (number) | the month's scorecards, recomputed |
| `span` | | `{first, last}`: the first and last month with tickets |
| `month` | `month` (`YYYY-MM`) | the month document, below |
| `save_month` | `month`, `inputs` | the month document, recomputed |
| `save_payout` | `month`, `seller`, `programme_counts: {key: n}`, `paid_uzs` | the month document, recomputed |
| `mark_ticket` | `month`, `ticket_id`, `mark: {basis?, seller?, client_id?, note?}` | the month document, recomputed |
| `rules` | | the "Whose sale it is" rules, below |
| `rule_add` | `rule: {kind: 'client' \| 'note', pattern, basis, note?}` or `rule: {kind: 'seller', pattern, person_id}` | the rules, read again |
| `rule_remove` | `list` (`basis` or `seller`), `id` (number) | the rules, read again |

Rights (`board_users`, read afresh on every call, in one read): `can_view_performance` for every action but `health`, `ping`, `my` and the three managers' actions; `can_edit_performance` as well for `save_month`, `save_payout`, `mark_ticket`, `rule_add` and `rule_remove`, checked before anything else of the action is read or written. `my` needs `can_view_my_performance` and nothing else; a person who holds only that right is refused (403) on every other action.

Every action and the right it needs (a column of `board_users`; "session" means a valid session token for an active person):

| Action | Needs |
|---|---|
| `health` | nothing |
| `ping` | session, and `can_view_performance` or `can_view_my_performance` |
| `my` | `can_view_my_performance`; with `as`, also `can_view_performance` and `can_edit_performance` |
| `span`, `month`, `year`, `brands`, `rules` | `can_view_performance` |
| `save_month`, `save_payout`, `mark_ticket`, `rule_add`, `rule_remove` | `can_view_performance` and `can_edit_performance` |
| `managers`, `save_manager_card`, `delete_manager_card` | `can_view_performance` and `can_view_manager_kpis` |

The database functions behind `my`, the saves, the rules and the managers' actions check the same rights again.

`my` ("My performance", `perf_my`): whose figures come back is decided from the session, never from the page. `as` is accepted only from a holder of the edit right and must be a person of the `view_as` list; anyone else who sends it gets 403. Answer: `{month, this_month, months[], name, preview, estimate, days_left, month_over, state: 'ok' | 'no_target', view_as?: [{person_id, name}]}` and, with `state: 'ok'`, `target_uzs, sold_uzs, to_go_uzs, attainment, fx, target_usd, sold_usd, to_go_usd, commission_applies, commission: {rate, next_at, next_rate, to_next_uzs} | null, store: {attainment, guardrail}, eligible, programmes: [{key, label, label_ru, count, paid_count, max, pays, amount}], programmes_total, person_cap`, and `big_ticket?: {tickets: [{ticket_no, sold_at, net, amount}], amount, over_usd, rate}` (the big ticket bonus: the person's own receipts above the threshold, and the rule; only when the month's scheme has a valid rule and the person is eligible). It never carries another person's figures or tickets, a client, "Paid", a commission amount, or any amount of the store.

The rules (`rules`, `rule_add`, `rule_remove`; database: `perf_rules`, `perf_rule_add`, `perf_rule_remove`). Answer:
`{since, can_edit, people: [{person_id, name, label, seller}], marks, marks_recent, basis: [{id, kind, pattern, basis, note,
client_name, added_by, added_at, tickets}], seller: [{id, pattern, seller, seller_name, on_list, added_by, added_at, tickets}]}`.
`tickets`: the posted tickets sold since `since` (12 months back) that the rule decides today. `basis` rules leave a sale out
of the retail basis (`kind` `client`: `pattern` is a client reference; `note`: words in the ticket's note); `seller` rules give
a sale to the person whose tickets carry the name `seller`. The answer holds client references and names: it goes only to
holders of `can_view_performance`, like the ticket list. Each rule also carries `tickets_all` (the tickets of all time it
decides) and `paid_months` (in how many months of those tickets a payout is already typed as paid): a rule added or removed
changes how every ticket is counted from the next read, past months and paid months included.
`mark_ticket`: the seller must be a person with the Sells tick in Access, switched on or a former seller (sent by
label, sales-rep name, name or Colibri spelling, in any case; the correction stores the person's link and name), else
a name a ticket carries that is no one, or the one already saved on that ticket (stored unlinked, as before); anything
else is 409 `Choose the seller from the list.` (Wave 5, slice 5.3b.)

The managers' scorecards (`managers`, `save_manager_card`, `delete_manager_card`; database: `perf_managers`,
`perf_save_manager_card`, `perf_delete_manager_card`) need `can_view_manager_kpis`, which counts only with
`can_view_performance`. Seeing or editing Performance without it: 403, here and again in the database.
Answer: `{month, this_month, month_over, people: [{person_id, name}], stores: [{store_id, name}], cards[]}`. A card:
`{card_id, person_id, name, month, currency, start_date, end_date, stores[], note, bonus, placeholder, lines[], subtotal,
proration: {from, to, days, days_in_month, factor}, total, max_total, paid, difference, updated_by, updated_at}`; a line:
`{pos, kind, label, label_ru, weight_pct, config, share, actual, target, attainment, result, payout}` (`kind`
`store_target`: result `step | not | no_target`, with `step` `{n, from_pct, pays_pct}` and `stores_counted`;
`discount`: `met | not | no_data`, actual and target in %; `recaptured`, `new_clients`: `met | not`, with `from` and
`to`; `manual`: `met | not | pending`). `placeholder: true` is a card with no lines ("KPIs not yet confirmed").
Money (since 4.1b): a line's share = bonus × weight_pct ÷ 100 (`share` is it rounded, for the screen); its payout =
the share × the step's `pays_pct` ÷ 100 (store target), or the whole share when met (the other rules), or 0, each
rounded to a whole amount; subtotal = their sum; total = subtotal × days counted ÷ days in the month, rounded;
`max_total` = bonus × days counted ÷ days in the month, rounded (what the card pays when every line is met).
`card` for `save_manager_card`: `{month, person_id, card_id?, currency?, start_date?, end_date?, stores?, note?, bonus?,
paid?, lines: [{kind, label?, label_ru?, weight_pct, config}]}`; the card and its lines are replaced whole. `card_id`
left out makes a new card (409 `This person already has a card for this month.` if there is one). With lines, the
weights add up to exactly 100 and the bonus is required. `config` by rule (anything else is dropped): `store_target`
`{steps: [{from_pct, pays_pct}]}` (1 to 3 steps; % of the plan, % of the line's share); `discount` `{max_pct}`;
`recaptured`, `new_clients` `{target, from?, to?}`; `manual` `{target, actual_manual?}` (a manual line needs a
label). Amounts are whole numbers. What the database
refuses comes back as 409 with its sentence. Both changes are logged (`perf_input_log`, what `manager_card` and
`manager_card_delete`).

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
`earlier_sellers[]`: `{seller, name}`, added by this service to every answer that is the month document (`month`,
`save_month`, `save_payout`, `mark_ticket`; `perf_earlier_sellers`): the former sellers (the Sells tick in Access, switched
off) linked to a posted ticket of the store's last 24 months, once each, by label (`seller` and `name` are both the
label), for the "Earlier sellers" group of the seller list in "Correct ticket". (Wave 5, slice 5.3b; before, the names
the tickets carried that were not a person of `inputs.people`.)

`inputs.sellers[]`: `{seller, name, person_id, share_pct, share_derived, plan_uzs, commission, eligible,
programme_counts, paid_uzs}` in the order of the split. A row saved before the split has no `person_id`, and its
`share_pct` is worked out from its typed plan (`share_derived: true`). `inputs.people[]`: `{person_id, name, label,
seller}`, the people who can be given a target: the switched-on people with the Sells tick in Access, `seller` and
`label` their sales-rep name, else their name (wave 5, slice 5.3b; before, active people whose sales-rep name was an active
sales rep of the old seller list).
`inputs.prev_sellers[]`: the split of the month before, `{seller, person_id, on_list, share_pct, commission, eligible}`,
for "Copy last month". `incentive.sellers[]` also carry `eligible` (false: the programmes pay nothing, the counts stay),
`in_split`, `person_id` and `share_pct`. `incentive.scheme.rules` holds the programmes (`key, label, label_ru, pays, max,
rule`), `person_cap`, `bands` and `guardrail`.

The big ticket bonus: when `incentive.scheme.rules.big_ticket` is a valid rule (`{over_usd, rate}`: two numbers above 0, `rate` at most
1), every `incentive.sellers[]` carries `big_ticket: {tickets: [{ticket_no, sold_at, net, amount}], amount}` and `incentive.total` carries
`big_ticket` (the sum); each `total` and `pct_of_sales` include it. `tickets` are the seller's retail receipts with a net above `over_usd`
× 12 000 so'm, by day and number; `amount` is `net` × `rate` in whole so'm. Not eligible: `tickets: []`, `amount: 0`. With no valid rule
none of these keys is sent.

All money is whole so'm. No cost or margin.

## Added 23 Nov 2026

| Action | Body | Answer |
|---|---|---|
| `year` | `token`, `year` (number) | `perf_year`: twelve months, the year to date against the same months last year, plan, bridge |
| `brands` | `token`, and `month` ("YYYY-MM") or `year` (number) | `perf_brands`: per brand net, share, units, discount, last year, stock on hand, arrivals of the year; arrivals by year; what is on hand by arrival year |

Arrivals are loaded by hand with `perf_load_arrivals` from Colibri's arrival report; there is no action for it.
