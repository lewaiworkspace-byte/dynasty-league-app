---
paths:
  - "app/waivers/**"
  - "lib/waiverPriority.js"
  - "app/players/claim/**"
---

# The waiver wire

The wire shows what the run will do.

- **The waiver wire's priority chip calls `waiver_priority_order` with the RUN's arguments,
  not the defaults.** The function defaults both parameters to null, meaning "this season,
  every week so far". `waiver_run_preview()` — which `waiver_run_apply()` calls, and whose
  answer it stores as `priority_snapshot` — asks for `(season_year, week_number - 1)`. Called
  bare, the chip would disagree with the run the moment the current week's scores landed.
  **When a page shows the result of a function the engine also calls, pass the engine's
  arguments.** Since October 7, 2026 the run and its arguments come from one place,
  `nextScheduledWaiverRun()` and `waiverPriorityArgs()` in `lib/waiverPriority.js`, which Team
  HQ's tile calls too. If `waiver_run_preview()` changes its call, `waiverPriorityArgs()`
  changes in the same batch.
- **The claim sheet is the only claim form** (Option C, December 3, 2026). The wire's Place a
  claim and Change your claim are plain links to `/players/claim/<placement>`; the board's own
  inline form, which lacked the 5.15(i) acknowledgement, is gone. The sheet draws the claimed
  contract as an Option C deal card (`components/DealBars.js`) from `edfl_waiver_claim_preview`'s
  own figures, with no cap line on a season that carries an option bonus (the preview does not
  say how it prorates), and the priority the run will use. **Do not add a second claim form.**
- **`loadWaiverState()` reads in rounds of what each read depends on** (December 3, 2026):
  runs, roster, cut previews and teams; then what the runs carry; then the players named. It was
  fourteen reads one after another, and the claim sheet waits on it too. Keep each round to a
  handful (data-fetching.md).
- **The Players screen's claim sheet submits through `submitClaim` here** (UI test batch 11), and
  takes its cut options from `loadWaiverState()` and its relief wording from `reliefText()`
  (exported from `WaiverBoard.js`). One path into `submit_waiver_claim()`; do not add a second
  claim action.
- **Unsigned players on the playoff wire (PW-1, December 2026) use the same claim sheet**, in its
  unsigned mode at `/players/claim/player-<playerId>`: terms and the acknowledgement sentence come
  from `edfl_unsigned_claim_terms`, the submit is `submitUnsignedClaim` → `submit_unsigned_claim`
  (which files the claim through `submit_waiver_claim`). Their placements are sealed by RLS until
  the run, so the wire shows one only to a team that claimed him, labelled "Unsigned · playoff
  contract", never "waived by". Playoff runs are daily: the wire also lists pending placements of
  later scheduled playoff runs, each with its own run; My claims stays on the next run because
  `reorder_waiver_claims` orders one run at a time.
- **Week 17 claims are for the four teams still playing (Lew, Dec 13 2026).** The rule is
  `edfl_playoff_team_may_claim(team, season, week)`, applied by `submit_waiver_claim` and by
  `edfl_players_rows_v3`'s `action`. The wire page asks the same function per run week only to
  hide "Place a claim" and the priority chip; never re-derive it from the bracket in JS. Playoff
  contract cash is per week from `edfl_unsigned_claim_terms` (`weekly_cash`, `cash_by_week`),
  never a constant.
