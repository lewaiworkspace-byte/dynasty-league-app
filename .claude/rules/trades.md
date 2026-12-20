---
paths:
  - "app/trades/**"
  - "app/admin/trades/**"
  - "lib/tradeStatus.js"
---

# Trades

The shared impact cards and what each trade table answers.

- **An accepted trade waits out the Review Period** (Rule Book v3.0 7.10; Lewis, December
  19-20, 2026), when `league_config.review_period_on` is on. `accept_trade` opens a
  `review_items` row at the last acceptance; `edfl_review_tick` (every minute) executes it when
  the window ends unflagged, or on an officer's approval of a flag or an expedited request, and
  marks it `rejected` on an officer's rejection (status `rejected`, "Rejected on review"). **The
  officer Execute step is gone while a review is open**: `execute_trade` refuses then, and
  `AdminTradePanel` takes `inReview` to hide Approve and point at `/admin/reviews`. Only
  `execute_trade_core` executes (service role). The trade page draws the review as a
  `ReviewBox` with "Request expedited review" for a party only; who may flag and when is the
  database's. `stalledOnRecusal` means an accepted trade with **no** review (switch off, or a
  trade accepted before it). Veto: access.md.

- **`/trades` is a list of ledger rows, not a `.ledger` table** (Lewis, December 13, 2026,
  "A. Ledger rows" on the Trades page redesign canvas; the table stacked into TEAMS / ASSETS /
  WHEN / STATUS label cards on a phone). Each trade is a `<details>` row: the other team's
  disc, who, a one-line count, the short status chip (`tradeStatusShortLabel()`) and the date;
  open, it shows You send / You get (or one group per receiving team when the trade has three
  teams or the viewer is not in it) as `PlayerRow`s, and links to `/trades/<id>` for every
  action. **The list does not act**: accept, decline and the rest stay on the trade's page, so
  the list never grows a second write path. `<details>` keeps the page a server component.
  Each team name in the row is still its own nowrap `.trade-team` span (UI test batch 3), so a
  long pairing breaks between teams, never inside a name.
- **A decline reason is shown only because RLS already limits who sees a declined trade**
  (`can_view_trade()`: declined and cancelled offers stay between their parties). The row
  says so beside the reason. Do not add a filter of its own, and do not show a decline reason
  anywhere a non-party can read it.
- **A shared impact component stays shared.** An owner reads those figures before
  accepting; the officer reads them before executing. Two renderers would drift and an
  owner would accept one set of numbers while another was acted on.
- **Do not fold the "what did I give up" table into the "what do I have" table.** They are
  different questions and one table with a flag answers neither cleanly.
- **`TradeImpactCards`' `money` prop is the FORMATTER, not a boolean.** Its three rows round
  differently and must: cap before/after are `cap_used`, a charge, so `formatCost`; cash
  before/after are `cash_available`, room, so `formatRoom`; the roster row is a headcount and
  passes `false`. The cap ceiling is a league constant and stays half-away. The cash
  direction is the load-bearing one — `trade_impact()` sets `cash_ok` from
  `(cash_after >= 0)`, so a team at `-$0.33` must not print `$0` beside a Blocked chip.
  **`ImpactRow` is module-private with exactly three call sites; check that before changing
  its props.**
- **`/trades/new` is the Trade desk** (UI test batch 14, November 14, 2026; Lewis's GM's Office
  canvas, boards TrF-390, TrF-1280, TrG-390): your needs, the multi-pick search and the builder.
  On a phone they are two views of one page; from 1024px three columns, by CSS alone. **Needs
  come only from `edfl_team_needs()` and the search only from `edfl_trade_targets()`** (test
  database, Database Reference §15): `app/trades/NeedsTiles.js` draws and words their rows and
  never counts a starter, and the filters' OR-within / AND-across rule is the function's. Do not
  add a client copy of the need definition or of the filter logic.
- **`/trades/new?with=<contract id>` starts the trade with that player on his team's side**
  (UI test batch 22, November 15, 2026: the Watchlist's Trade button). TradeDesk takes it as
  `startWith` and only uses an id that is one of `edfl_trade_targets()`'s rows and not the
  owner's own, building the same asset `addPlayer()` builds; anything else opens the desk empty.
  It is a starting point, never a decision.
- **No trade balance, odds of acceptance or "worth" on the desk** (Lewis, November 11, 2026). The
  builder's money chart draws `trade_savings()`'s own fields for your team (`cap_added`,
  `cap_if_kept`, `dead_cap`) once the trade is reviewed; nothing is netted in JavaScript.
  "Review trade" is the draft write and `TradeImpactCards` the rule checks, as before.
