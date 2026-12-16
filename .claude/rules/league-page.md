---
paths:
  - "app/league/**"
---

# The League page

Five summary boxes, each linking to its full page (UI test batch 15, Lewis, November 14,
2026, Option B of the Claude Design canvas "EDFL League tab (test site)").

- **The boxes and their order are Lewis's**: Playoff Preview, Standings, Key Injuries, Recent
  Transactions, Cap Space, Key Dates (phone order; Lewis, December 7, 2026: "Move the Playoff
  Preview to the top of the League tab". From 1024px the Playoff Preview runs across the top,
  then Standings, Key Injuries and Cap Space, then Recent Transactions and Key Dates). **Matchups and scores are not on this page** and do not come back
  here: they get a section of their own. Each box is a summary; the full page it links to
  is the authority, and a figure here never disagrees with it because both read the same view.
- **Every read is one call, `edfl_league_page_reads(since, now, tx_cap)`, through the session
  client** (UI test batch 44, November 22, 2026; it was eleven requests in three rounds). It runs
  as the signed-in viewer (SECURITY INVOKER), and each part is `{ data, error }`, so each box
  still fails on its own. `league_injury_report`, `league_transaction_log` and
  `player_week_projections` are granted to `authenticated` only: through the anon client they
  return nothing, and an empty Key Injuries box reads as "nobody is hurt". **Do not move the call
  to `lib/supabaseClient.js`.** A new box's read becomes a part of the function (in the project
  chat), not a request of its own. If the whole call fails, every box shows its message.
- **Each box fails on its own.** A read that is a box's content fails that box closed (an error
  line in the box); a failed points read leaves the list in place and says it is not in points
  order. **Do not wrap the page in one error banner** -- one bad view would blank five boxes.
- **The orderings are Lewis's display choices, not league rules**, and live in
  `leagueModel.js`, nowhere else: Key Injuries by 2026 EDFL points (rostered players with a
  designation); Recent Transactions over the last seven days, signings and practice-squad
  promotions (`roster_active` with `detail.from_status = 'taxi'`) by next week's projection,
  every other move by points per game, extensions with the other moves, a player once on his
  newest move, and never in both groups; lost and withdrawn offers left out. "Next week" is the
  first league week whose `first_game_at` is still ahead.
- **Key Dates read `league_calendar` rows with `source = 'event'` only**; the weekly "Week N
  begins" rows are `source = 'week'` and Lewis asked for them to stay off. A window open now is
  listed at the day it closes. Every date label is the view's own Eastern string.
- **The cap in the Cap Space title is `league_cap_settings.fantasy_salary_cap` for the current
  season, never a literal** (Lewis: "set it up so that it automatically updates each year").
  Room is `formatRoom`, as on the Salary Cap page.
- **The Record | PPG | Point Total | Full switch is four radio inputs and CSS** (Lewis, December 7,
  2026; kit.css blocks of November 14 and December 7). Record is the default: record, win
  percentage, games back from the first row, the same rows in the same order. The switch sits on its
  own row under the box head because four labels do not fit beside the title on a phone. It
  needs no client code and reads no clock; keep it that way.
- **Full is the old `/standings` page, folded in** (Lewis, December 7, 2026: "The Full should
  incorporate what is in the 'Full Standings' link ... match the style of the other three ... make
  each column sortable. Then remove the old link/page"). `StandingsFull.js` is the box's only
  client code: every column the page had (W, L, T, PCT, PF, PA, DIFF, PPG, STRK) except DIV, dropped December 7 because 2026 has no divisions (Lewis); bring it back only when he asks, drawn in
  the box's type and colours, sortable by tapping a heading. Sorting is presentation only; the
  default order is the view's `league_rank`. Its columns come from the standings part of
  `edfl_league_page_reads` (division, win_pct, streak, points_per_game added December 7).
  **`/standings` is now only a redirect to `/league#standings`**, kept so old links land here;
  do not rebuild a page there. The page's footnotes (points against derived, a week counts once
  final) are not on screen: Lewis deletes explanatory text from screens. Figures are whole numbers cut
  toward zero (Lewis: "round down to whole numbers"), so a -56.21 difference reads -56.
- **The explanations are behind the explain icon beside the heading**, never a paragraph on the
  page (ui-patterns.md). A team count in them comes from data, never a literal.
- **The Playoff Preview (Lewis, December 6, 2026: Option C of the canvas "EDFL League tab:
  playoff preview options") draws seeds it is given and decides none.** Every seed is
  `edfl_playoff_seeds` through the `playoffs` part of `edfl_league_page_reads`; the seeding rule,
  including a season's method (the 2026 ruling PB-4/PB-5 ranks everyone together), lives in the
  database (`playoff_seeding_rules`). `playoffPreview` in `leagueModel.js` only lays the seeds
  into the bracket's fixed pairings (byes 1 and 2; wild card 3 v 6, 4 v 5; Toilet Bowl 7 v 10,
  8 v 9) and works out the points-for gaps in the race for seed 6 (seed 6 goes on points for).
  The chip naming this week's game between two race teams was removed December 7 (Lewis). **Never compute a seed in
  JavaScript**, even to fill a gap: a missing part is an error line in the box.
- **The seed 6 race is live while a regular-season week is played** (Lewis, December 13, 2026:
  "have the playoff picture keep updating the points for"). The `playoffs` part carries
  `live_week` and `live_points` (that week's running `team_week_scores`); `playoffPreview` adds
  them to each race team's finished-weeks points for, re-orders the race, and the leader reads
  "Leads" instead of "In" because the seeds themselves still come from final weeks only.
  `LiveRefresh.js` re-reads the page every minute while the race is live and the tab is visible.
- **The Playoff Bracket takes the Playoff Preview's place once seeds are written** (Lewis,
  December 16, 2026: "Need to build the playoff brackets and matchups in the app"). The
  `bracket` part of `edfl_league_page_reads` (migration `matchups_03_playoff_weeks`) carries
  `league_playoff_bracket`'s games, the written `playoff_seeds` and the playoff weeks; it is empty
  of seeds until the regular season is final, and the preview shows until then.
  `bracketModel.js` places each game the database paired in its slot and labels the slots a later
  week fills ("Wild card winner"). **It never pairs a game or picks a winner**:
  `edfl_playoff_bracket_advance` does both, tie-breaks included. The box marks who advanced and
  draws **no points** (scores stay on Matchups, above); each paired game links to its matchup.
