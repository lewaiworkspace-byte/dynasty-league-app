---
paths:
  - "app/stats/**"
  - "app/admin/import-stats/**"
  - "app/admin/sync-players/**"
  - "app/api/cron/stats-sync/**"
  - "lib/statsImport.js"
  - "lib/statsHelpers.js"
---

# Stats, imports and the player sync

One importer, two season lists from one source, and two 2026 numbers that are not the same.

- **Importable and publishable seasons come from `importableSeasons()`** (read from
  `league_config` via `seasonWindow()`): importable adds the season in progress, publishable is
  completed years only -- see the `seasonWindow()` entry below. **Never hardcode a season list.**
- **The import window is not the league window** (December 13, 2026; Lewis: stats "back to
  1999"). Importable runs from `NFLVERSE_FIRST_SEASON` (the source's first weekly file) to the
  current season; publishable runs from `league_config.first_league_season` (data, never a
  constant). A season before the first league season is history: it is importable, never
  publishable (`publish_edfl_season_results()` refuses it too), and a player the importer has
  to create for it is `players.is_historical`. **Every reader that lists players excludes
  `is_historical`** (Players rows, `search_players()`, the prospect and value-chart name
  matchers, the admin contract finder, the data exports' player lists); a new list must too.
  A pre-league name match only books onto a Sleeper row that already has stats at the same
  position, so an old namesake never lands on a rookie.
- **A stat the source does not carry is unknown, not zero.** A column missing from the file, or
  one of `ALWAYS_RECORDED` that is zero on every row of a season (2005 has no targets), is
  stored as null; a null scored stat makes that game's and season's points null, never 0.
- **Season totals are stored** in `edfl_player_season_totals` (kept current by triggers on
  `player_game_stats` and `edfl_scoring_settings`, refreshed per season by the importer);
  `edfl_player_season_stats` is a view over it with its old columns first, so readers did not
  change. Points by source (`passing_points`, `rushing_points`, `receiving_points`,
  `other_points`, and `_ppg`) are computed in `edfl_game_fantasy_points` from the scoring
  settings -- **never a second copy of the rates in JS** -- and add up to `fantasy_points`
  exactly (a CHECK on the table). Fumbles sit in other: the data cannot split them by play.
- **`/stats` reads one pre-built pack per position** (`edfl_stats_packs`, unpacked by
  `lib/statsPack.js`), rebuilt by `edfl_build_stats_packs()` after every import and every full
  totals refresh. History made "All" for WR four times the rows; paging them as row objects was
  four times slower, the pack is not. **Do not go back to paging the view for the position read**;
  it stays only as the fallback when no pack exists. A new column on the page needs adding to
  the pack's column list in the database.
- **The player sync never overwrites a `gsis_id` a row already has** — Sleeper has carried
  wrong ones; the crosswalk trigger fills what is missing.
- **The league id is read from config, never hardcoded.**

- **`lib/statsImport.js` is the one importer**, called only by the daily cron
  `/api/cron/stats-sync` (vercel.json `0 11 * * *`, `CRON_SECRET`, fails closed), which imports
  the current league year up to the March 1 rollover. It writes through the service-role client,
  so the caller's own check is the whole gate. **`/admin/import-stats` has no Import buttons**
  (December 16, 2026; Lewis: the import page "is not needed", once 1999-2026 were in): it is
  the Publish Season Results page only. Do not put the buttons back. **Do not move it back into a `'use server'` file** -- every export
  there is a callable endpoint.
- **Importable and publishable are now two lists from one source.** `seasonWindow()` reads
  `league_config`: importable = every completed league year **plus the current one**;
  publishable = completed only. `publish_edfl_season_results()` refuses a season
  `>= current_season_year` in the database too (`stats_live_01`), because "stats exist" no
  longer means "the season is over". **Never offer Publish for the current season.**
- **Player identity on import: gsis, then a guarded name match, then create.** A Sleeper row
  with no valid gsis id (rookies, recent signings, Sleeper's wrong ids) used to get a second,
  stats-only player row -- the mechanism behind the August duplicates. The importer now books
  those stats on the single Sleeper row with the same normalised name (suffixes dropped) that
  agrees on position **or** NFL team, and reports every such match by name. **It never writes
  `gsis_id`** onto that row; identity columns stay the sync's and the crosswalk trigger's.
- **Two 2026 numbers, and they are not the same number.** `player_week_scores` is the official
  EDFL score (rostered players, decides matchups): Sleeper's own points for Weeks 1–2, and from
  Week 3 the league's own scoring of raw stat lines (`edfl_score_final_stats()`, written by the
  `edfl_final_stats_sync` job). Every week is attributed by the player's roster spot at his own
  kickoff (`edfl_roster_at()`), never by a later sync. `edfl_game_fantasy_points`
  / `edfl_player_season_stats` are nflverse stat lines scored by the view (every player). They
  can differ after a stat correction; the pages say so. **Do not merge them.**
- **The `/stats` season buttons are read** (`fetchStatSeasons()`, `league_config`), not a
  constant. The free agents dataset carries this season's production (`cur_*`) beside last
  season's; `stats_games` now defaults to the season in progress.
- **`/stats` is the stats board** (December 13, 2026; Lewis picked option D on the canvas "Stats
  page options", replacing the Option C rows he had picked that morning, and asked to ship it the
  same evening): a leaders list, one row per player with a strip of up to five stats the owner
  picks (each a total or per game), a time frame menu (this season, last season, a season, all
  time, a custom season/week range), a "Ranked by" menu, and a tap-open panel (points by source,
  more stats, the game log, the player card). Tapping a strip stat ranks by it; again flips the
  order. Reads and sums are in `lib/statsBoard.js`: a season or all time from the packs; a custom
  range from `edfl_stats_range()` (whole seasons from the stored totals, only cut end seasons game
  by game; never sum `edfl_game_fantasy_points` over a long span in the app, it took 7.5 s); the
  game log from `edfl_player_game_log()`; the chosen stats from `my_stats_columns()` /
  `save_my_stats_columns()` (per team and position; this browser's copy stands in for an
  observer). Total TDs and completion % are worked out there from summed columns; completion %
  has no per game figure and ranks only players with a quarter of the leader's attempts. It
  draws 50 rows at a time and reads faces and NFL teams only for the rows on screen. Seasons come
  from `league_config` and the stored totals, never a constant. `/stats/player/<id>` (Every
  season) is one card per season under a Career card, using `displayColsFor()` and `niceLabel()`
  in `lib/statsHelpers.js`. **Do not bring the wide table back for phones.**
- **The stats pages read once per visit** (December 13, 2026; Lewis: no lag). `fetchSeasonStats()`
  reads each position's seasons once and cuts every season filter, FLEX and career totals from
  that copy; `fetchPlayerStats()` and `fetchScoringLines()` keep each player's reads. All live in
  `lib/statsHelpers.js`'s in-memory `remember()` until a reload; a failed read is not kept.
- **The EDFL scoring stats** (first downs, 2-pt, sacks, incompletions, fumbles, return TDs, field
  goals by distance, PATs) come from `edfl_game_fantasy_points`, regular season only, summed per
  season by `fetchScoringLines()` and drawn by `components/ScoringBoxes.js` on both pages. They
  are not ranked by yet. Since stats_hist_01 the season view carries them per season (and the
  points by source), so a page can rank by them without summing games.
