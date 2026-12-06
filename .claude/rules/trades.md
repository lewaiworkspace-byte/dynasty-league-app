---
paths:
  - "app/trades/**"
  - "app/admin/trades/**"
  - "lib/tradeStatus.js"
---

# Trades

The shared impact cards and what each trade table answers.

- **`/trades` is the Trades home** (Trades rework, UI test, December 2026; Lewis's "Trades rework
  (Sleeper layout)" canvas): the league trade block (`TradeBlockList.js`, rows from
  `edfl_trade_block_rows()`, a position filter and a sort that only choose and order those rows),
  "Interest in your players" (`edfl_my_trade_interest()`: only the holder sees which teams), and
  every trade as a card (waiting on you with Review and Counter, in progress, your drafts,
  history). Each team name on a card is its own `.trade-team` nowrap span (batch 3's lesson).
  Lewis deletes explanatory footnotes on these screens: an explanation goes in the explain icon.
- **The trade icon is one button everywhere** (`components/TradeIconButton.js`,
  `iconActions.js`): your player, on or off the block (`trade_block_set`, source `card`); anyone
  else's, your interest on or off (`edfl_trade_interest_toggle()`: league-visible, back to
  private when withdrawn). The picture after a tap is re-read from
  `edfl_team_roster_trade_icons()`, never guessed.
- **`/trades/partners` is Pick trade partners** (Sleeper's Select Trade Partners): a column per
  team from `edfl_trade_partner_rows()`, which also says whether each contract can be traded now
  (`can_trade`, `blocked_label` "No longer under contract", Lewis, December 5, 2026). Start trade
  proposal opens `/trades/new?teams=&with=&picks=`.
- **A counter is `/trades/new?counter=<trade id>`**: the builder starts with the offer's own
  assets (read only while it is open and this team has not answered) and Send calls
  `counter_trade()`, which declines the offer as "Countered" and sends the draft together.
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
- **`/trades/new?with=<contract ids>` starts the trade with those players in it** (UI test batch
  22, the Watchlist's Trade button; since the Trades rework a comma list, own players included,
  with `?picks=` and `?teams=`). TradeDesk only uses ids that are rows the page read
  (`edfl_trade_targets()`, the unused picks); anything else is dropped. It is a starting point,
  never a decision.
- **No trade balance, odds of acceptance or "worth" on the desk** (Lewis, November 11, 2026). The
  builder's money chart draws `trade_savings()`'s own fields for your team (`cap_added`,
  `cap_if_kept`, `dead_cap`) once the trade is reviewed; nothing is netted in JavaScript.
  "Review trade" is the draft write and `TradeImpactCards` the rule checks, as before.
- **Every trade card shows every applicable season** (Lewis, December 5, 2026: "impacts for all
  applicable years"): `SeasonImpact.js` inside `TradeImpactCards`, one column per season, rows
  Takes on / Sheds / Dead money / Net and a Total, with a Cap / Owner Cash switch, all
  `trade_savings()` verbatim. It is drawn on the builder, the trade page and the officer's page
  alike; keep it inside the shared component.
