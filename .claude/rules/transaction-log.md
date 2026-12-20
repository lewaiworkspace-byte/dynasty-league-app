---
paths:
  - "app/transactions/**"
  - "app/actions/**"
  - "app/player/**"
---

# The transaction log and the player feed

One rendering for everyone, and a kind vocabulary written twice.

- **The transaction log renders identically for everyone.** There is no per-viewer branch
  anywhere on the page. **Do not add an officer-only column, filter or action to it.** If
  one is ever wanted it belongs in the Admin section.
- **The "Under review" panel** (Rule Book v3.0 7.10, December 20, 2026) sits above the log
  when `league_config.review_period_on` is on: every open trade, extension and restructure in
  its Review Period, from `loadReviews()` (`app/reviews/actions.js`), each a
  `components/ReviewBox.js`. It is the same for every owner: the Flag button is drawn on every
  item `flaggable` (decided on the server from the window, not a client clock) and a party who
  presses it gets the database's refusal. **The officer's ruling is not here**; it is on
  `/admin/reviews`. A failed read shows its error, never an empty panel. Reviews are not feed
  kinds; the move itself reaches the log when it is applied.

- **The feed's kind vocabulary is written twice and reconciled by diff, never by eye.**
  The database whitelist and the transaction log's label map are one list in two
  languages, and a disagreement is **silent** — a dropped kind never reaches the page.
  Change both in the same commit and compare them one-for-one; the database's
  unmapped-kinds function is the standing alarm.
- **A spelling the view cannot emit is deleted from the map, not kept as a fallback.**
  A dead entry makes the map look more complete than it is, which is the defect that hid
  a whole acquisition route once. If a retired kind ever returns, the unmapped-kinds
  alarm reports it — that is what the alarm is for.
- **The log's eight tiles (`GROUPS` in `TransactionLog.js`) are a second map of the same
  kinds**, each kind in exactly one tile (December 13, 2026 redesign, Lewis approved the canvas).
  A kind in no tile still shows under All with its raw spelling, never hidden; add a new kind to
  a tile in the same commit that labels it. The tiles become `p_kinds`, so filtering stays in
  the database: **do not filter the loaded page in JavaScript.**
- **The page reads newest first only, by design.** The sort control was removed with the
  redesign; the cursor (occurred_at, log_id) is the paging contract. "Season" starts at the
  current season's first League Calendar entry, read, never written as a date; if that read
  fails the page opens on All.
- **`signed_poach` is emitted by the player feed and deliberately excluded from the
  league log's whitelist** — the `poached` event row already carries the move. It is
  mapped on the player page's tone map and absent from the league log's label map, and
  that asymmetry is correct.
- **`signed_playoff_from_waivers` follows the same rule** (pwire_12, December 19, 2026): the
  new playoff contract a team signs after claiming a cut player is player-feed only, because
  the `waived_claimed` row on the old contract carries the move. `signed_playoff` (an unsigned
  player signed off the playoff wire) is on the league log, in the Signings tile, and on Mort.
- **Map a kind before its first occurrence, not after.** Several kinds are labelled while
  still holding zero rows. They read as dead code and are not: the first time one occurs
  is a bad moment to discover the league log has no word for it.
- **The Action Log's type map (`app/actions/page.js`) is a third list of the same kind.**
  `commissioner_actions.action_type` is free text with no check, and there is no
  unmapped-types alarm, so an unlabelled type shows its raw spelling silently. Diff the map
  against every literal a database function logs plus every type already in the table
  (some were written once by hand in a correction), in the same batch as the change that
  adds a type. Retired types stay mapped while their rows remain in the log.
  December 20, 2026 added `review_approved`, `review_rejected` (`review_rule`),
  `treasurer_granted`, `treasurer_revoked` (`set_treasurer`), `pvc_flag_corrected` and
  `pvc_flag_dismissed` (`pvc_flag_answer`), read from the live function bodies.
- **The Action Log's load error and its empty-state sentence are exclusive.** The sentence
  renders only after a read that succeeded with no rows. A failed read leaves no rows too, and
  printing "No commissioner actions have been recorded yet." under the error tells every owner
  the commissioner has done nothing. Do not fold the two branches back together.
