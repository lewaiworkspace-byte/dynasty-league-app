---
paths:
  - "app/player/**"
  - "components/PlayerLink.js"
  - "lib/playerHeadshot.js"
---

# The Player Card

Opened in the pop-up sheet, rounded two ways on purpose, and honest about a player on waivers.

- **The Value box is Option H** (UI test batch 32, November 21, 2026; Lewis's canvas "EDFL Player
  Cards (test site): Mini and Full"): four tiles (Value, Cost / Worth, Average, each with its
  explain icon), the Worth curve with the Cost line, the green (red when negative) gap and the
  dotted Average line, the "Value down $N since <anchor date>" chip with his position rank by
  Worth, the Value-rank chip, and "See Full Player Value Chart" (a link to `/values?view=weekly`).
  **Worth** = the latest weekly chart's per-year value; **Cost** = the average yearly cap charge of
  his active contract (void years left out); **Value** = Worth - Cost; **Average** = the average
  Worth of the position's average starters (QB 10, RB 20, WR 40, TE 20, K 10, by weekly rank).
  Ranks are by Value, at his position and among all players with an active contract (ties share a
  rank; chart players with no contract are left out). **Every figure is a column of
  `edfl_player_value_box()` or `edfl_player_value_series()`** (test migrations pvbox_01, pvbox_02);
  `ValueBox.js` draws them and adds, subtracts and ranks nothing. **These are drawn in dollars**
  (Lewis, Nov 21: "Show the Worth, Value, Cost, and Average in $"), the one place PPV wears a dollar
  sign; money-and-dates.md still holds for every other PPV figure. A player not on the weekly chart
  falls back to the older Value box (`WeeklyValueLine`, published-chart figures).
- **The Mini Player Card** (`app/player/[playerId]/mini/`, UI test batch 10, November 11, 2026;
  Lewis: "This is perfect, we will refer to this as the 'Mini Player Card'") **opens wherever a
  player is tapped** (his ruling, 3:01 PM: "anywhere"): `SheetHost` turns a plain `/player/<id>`
  link into `/player/<id>/mini`, and its "Full player card ›" link (under the name), marked
  `data-full-card`, opens the full card one step further. Use that name in code, rule files and
  notes. From the top (batch 34, the canvas as drawn): **the header** -- photo, name,
  `POS • TEAM · Bye Week N`, "Owned by" (another owner's player), the status tags, "Full player
  card ›", then the holding team's logo and, own player only, the **Active / IR / PS control**
  (`RosterSpot.js`, a small pill; below 380px it takes its own row); projected points for the
  next five weeks with each opponent (`@` away, `(N)` neutral, Bye); **the season on one line**
  (Starts x/y, PPG, PPG trend = `edfl_player_card_summary.trend_slope` with its explain icon,
  Total points); **the contract** ("<Type> · Year X of Y" beside the title, void years excluded;
  Cap hit and Cash on one line; no team-name line; the **Amount saved** table); Actions.
- **Amount saved** (batch 37, both cards: Mini contract box, Full card under the year-by-year
  table; `AmountSaved.js`): rows If cut / If traded, this season and next, cap and cash, every
  figure a row of `edfl_player_amount_saved(contract)`. Rulings (Lewis, Nov 22): **if cut, the
  dead-money rules for both seasons, including the post-June 1 split** (`compute_cut_savings`,
  the Cut dialog's engine); **if traded, his salary leaving with him** (the giving-team leg of
  `trade_savings`: kept charge minus accelerated bonus proration). Saved prints with
  `formatRoom`, as the Cut dialog; a negative saving is a cost. Never compute these here. **No cut or trade box** (Lewis: "Remove this
  section, it is too much"): contract and trade actions stay on the full card. **Every button's
  state is a row of `edfl_roster_spot_options(contract)`**, a rolled-back dry run of
  `set_roster_status` (current, current_fine, allowed, allowed_fine, refused with the engine's
  sentence behind the control's one explain icon); **do not re-check a rule here.** The control
  is `RosterSpot.js`, drawn by both cards (the Full card under its header, own player, not while
  on waivers): change it there, never fork it. Rulings IR-1 to IR-3 (Nov
  11): no designation, NA or DNR = IR greyed (the database refuses it everywhere); Questionable =
  pressable with the warning that $25 falls at his kickoff unless he becomes Doubtful, Out, IR
  or PUP; on IR without a qualifying designation the IR button is **red**, with the fine warning
  under the buttons and the explain icon linking Rule Book 3.4 and 6.7. A press asks once, then
  calls `setRosterStatus`. The poach exemption and the hold are here too. Its reads:
  `edfl_player_upcoming`, `edfl_player_card_summary`, `edfl_player_season_stats`,
  `contract_year_computed`, `taxi_eligibility_status`, `roster_injury_status`.
- **The injury report** (`app/player/[playerId]/injury/`, batch 10) opens from a roster row's
  white pill: designation and since when, nature, notes, **Prognosis "No source yet"** (the
  source is Lewis's ruling, open), NFL roster status, and the last five weeks from
  `edfl_player_injury_weeks()` (labels from the database). Never infer a prognosis.
- **The full card's Cut link** (batch 10): Cut goes to `/team/<id>?tab=roster&cut=<contract>`
  (the Cut dialog opens there). Move left the Full card (batch 32); the Active / IR / PS control
  under its header moves him (batch 34).
- **The Player Card's top row is not a way back.** A tap on a player's name opens the card in
  the pop-up sheet over the page the reader came from (`components/SheetHost.js`, November 11,
  2026; it replaced the August 27 new-tab decision), and the sheet's X, a swipe down or the
  phone's back gesture closes it. The row exists for arrivals by pasted URL, bookmark,
  Ctrl/Cmd-click or phone history, where the card is a page of its own. **Do not replace it
  with a history-based or `?from=` back link**: inside the sheet that would navigate the frame,
  and as a page the card cannot know its origin. **`PlayerLink` carries no `target`**; a target
  tells the sheet to leave the link alone, so putting `_blank` back silently restores new tabs.
- **The player card's terms strip and its season tables round differently, and both are
  right.** The strip and the contract history describe a **deal** — its total value, its
  average, its signing bonus, its guaranteed money — which R-12 names as a ledger figure. The
  season tables are **charges** and round up. They can differ by a dollar on the same
  contract. **If they ever round the same way, one of them is wrong.**
- **`MarketValueTab`'s two Change cells call `formatMoneyDelta` and then strip the `$`.**
  That is deliberate: the helper is being used for its signed `+/-` and its grouping, not as
  currency, and the strip is what keeps a PPV delta from rendering as money. **Remove the
  whole call or leave it alone; do not remove the `.replace()`.**

- **The Player Card says "On waivers" for the same player**, in place of the Taxi Squad / IR
  chip, with a one-line note of who waived him and when claims resolve, and **hides the practice
  squad weeks warning** while he is on the wire. `app/player/[playerId]/loadCard.js` reads the same
  predicate on `header.current_contract_id`; `player_card_header.roster_status` is unchanged and
  still reports the spot he was cut from. A failed read prints an error, never the old chip alone.

- **The card is one page with no tabs (UI test batch 6, November 10, 2026; Lewis's pick on
  the Player Card canvas).** A header (headshot, name, start rate) and six boxes in Lewis's
  order -- Actions, This season, Contract, Value, Stats, History -- with jump buttons that
  wrap on a phone (every one on screen) and run down the side from 900px. **Do not bring the
  tabs back or reorder the boxes**; both are his rulings. Everything else the old Contract tab
  had is unchanged on `/player/<id>/contract` ("Full contract details"), and both pages read
  through `loadCard.js` so they cannot disagree (SR-62). `ContractBox` reads and rounds
  exactly as `ContractTab` does; **change one, change the other**.
- **The full card reads in one call, `edfl_player_page_reads(player, season, actions)`** (December
  22, 2026; live migrations speed_16, speed_17), from `loadCard.js`, as the signed-in owner. Each
  part is `{ data, error }`. If the call or its header part fails, the old separate reads run.
  **A changed column changes in both places.** `edfl_roster_spot_options` stays its own request (a
  dry run that rolls back). The Mini card does not use it.
- **Every card has an Actions box** (UI test batch 32, November 21, 2026; Lewis's canvas and his
  notes "Just grey out things that aren't a capability yet" and "Yes, add an Actions box"; this
  supersedes the batch 6 and batch 10 notes that the Actions box was the owner's only and that the
  Mini card had none). **Own player:** Restructure (`/restructure`), Extend, Pay cut, Trade block,
  Trade (the Trade desk, `/trades/new`; the Mini card draws it as his trade-block icon) and
  Cut/Waive (the Roster tab's Cut dialog, `?tab=roster&cut=<contract>`). Extend, Pay cut and Trade
  block are **not built and are drawn greyed** (dashed, disabled); Move left the Full card (the Mini
  card's Roster spot buttons do it). **Another owner's player:** Watch (the Roster/Players clipboard,
  `toggleWatchlist`), Trade (his trade-block icon, opens `/trades/new?with=<contract id>`), Poach
  (`/poaching?bid=<id>`) and Claim (`/players/claim/<placement>`), each with an explain icon; Poach
  and Claim are open only when `edfl_players_rows_v3()` (p_ids) says `action` is `poach` / `claim`,
  otherwise greyed. **The buttons decide nothing:** `loadActions.js` reads the database's columns
  (`edfl_players_rows_v3`, `edfl_watchlist_ids`, `edfl_team_roster_trade_icons`); a failed read
  greys the buttons and says why. On the Mini card the box sits last, and is left out for his own
  player while he is on waivers. `?tab=actions` lands on it.
  **Do not mount the cut or move dialogs here** without the roster read they need.
- **The Fifth Year Option is on the card** (December 13, 2026; Lewis retired the board for it).
  `loadActions.js` calls `fifth_year_option_status(contract)` for a rookie contract only and
  passes it through `optionView()` (`FifthYearOption.js`), which keeps the board's window (the
  option season is next season) plus any decision on record. **Contract box, every viewer:**
  one line, open / undecided / exercised / declined with tier and price (`OptionNote`; Full card
  above the year-by-year table, Mini card under Cap hit and Cash). **Actions box, own player,
  only when `can_decide`:** a full-width "5th Year Option" button above the grid
  (`OptionDecide`), drawn only then and never greyed, opening `/player/<id>/option`. The sheet
  draws the Option C deal card (`DealBars`) from `contract_year_computed` plus one fully
  guaranteed bar for the option season, with **no cap line on that bar**: what the added season
  charges is the database's to work out when it is exercised. Every rule is the database's.
- **The holding team's logo** sits at the header's right on both cards (batch 34). **Another
  owner's player** also shows "Owned by <team>" under the identity line (Mini and Full), has no
  Roster spot control. **Value sits above Contract on every Full card** (another owner's player
  since batch 32; his own since batch 37, Lewis's ruling Nov 22). Everything else on the two
  cards is the same.
- **Full-card details** (batch 32): the jump buttons are one row that never wraps on a phone; the
  Contract box shows the contract type with "Year X of Y" under it, on the right of its heading; the
  "If cut now" note and the Stats note sit behind the one explain icon (`ExplainButton`); the
  History bids note is gone from the Full card (it stays on Full contract details); the Projected
  points and season boxes are the Mini card's only. Batch 37: the season chart's "What he scored
  for an EDFL team" note and the contract table's provisional-cap footnote are gone (Lewis:
  "Remove", "delete"); the provisional sentence lives in the contract's explain card.
- **The header shows START RATE, not PPV or tier** (Lewis, November 9). Start rate = final weeks
  his points counted in his EDFL team's best-ball lineup / final weeks he was on an EDFL active
  roster, for the current season once a week of it is final, otherwise the last season. It and
  the This season chart (actual, projected, trend over finished weeks) come from
  `edfl_player_card_summary` and `edfl_player_card_weeks`, and Pos Rk on Stats from
  `edfl_player_season_ranks`: **no score is summed and no trend is fitted in JavaScript.**
  **These functions exist on the TEST database only** (November 2026); the Database Reference
  must name them, and the live database must carry them, before this card is re-cut for `main`.
- **The Stats box always has a row for the current season** (Lewis, December 13, 2026). The
  season view has no row for a year he played no regular-season game, so `StatsTab` draws a
  0-game row for `currentSeason` when he has other seasons (counts 0, Pos Rk dashed). The card
  passes `currentSeason` only once `edfl_player_card_summary` reports the current league year,
  so a new year shows no empty row before it kicks off. **Do not drop it** as "a row the view
  doesn't have": that is the bug Lewis reported (a player on IR all year lost his 2026 line).
- **Losing auction bids fold into one line in History** (`TransactionsTab` with `foldBids`;
  Lewis, November 10). The fold only counts the bids the feed returned to this reader; it
  changes nothing about who sees which bid.
- **History shows contract actions only** (Lewis, December 14, 2026: "History on the player card
  should only show contract actions, not roster actions"). `TransactionsTab` drops every row
  whose `source` is `roster_moves` (Active / IR / taxi moves), by source so a new roster kind is
  dropped too. Roster moves still appear on `/transactions`. **Do not put them back on the card.**
- **Headshots are Sleeper's CDN thumbnails by URL** (`lib/playerHeadshot.js`), initials when
  there is none, **never a broken-image icon, never stored, never `next/image`** — that would
  need `sleepercdn.com` in `next.config.js`'s `remotePatterns`, and that file belongs to the
  PWA batch.
