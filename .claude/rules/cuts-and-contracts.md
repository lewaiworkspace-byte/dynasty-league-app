---
paths:
  - "app/team/**"
  - "app/admin/cuts/**"
  - "app/admin/new-contract/**"
  - "app/admin/fix-contracts/**"
  - "app/admin/restructure/**"
  - "app/restructure/**"
  - "app/fifth-year-option/**"
  - "app/player/**/option/**"
  - "app/admin/fifth-year-option/**"
  - "components/RestructureForm.js"
  - "lib/contractMath.js"
  - "lib/deadCapPreview.js"
  - "lib/optionBonusApply.js"
  - "lib/ppvMath.js"
  - "lib/leagueMinimum.js"
  - "lib/restructureRoster.js"
  - "lib/thirtyPercentRule.js"
---

# Cuts, contracts, restructures and options

Contract writes, the cut dialog, PPV weights and the Fifth Year Option.

- **What is drawn and what is permitted are different tests.** `can_decide` from
  `fifth_year_option_status()` decides whether the option's buttons are *drawn*; the functions
  refuse a foreign roster by name regardless.
- **The Fifth Year Option lives on the player card, not on a page of its own** (Lewis,
  December 13, 2026). The `/fifth-year-option` board is retired and its route only redirects
  to the owner's Team HQ; **do not bring a board back**. The card's Contract box carries the
  status line for every viewer, the owner's Actions box a "5th Year Option" button, and the
  button opens `/player/<id>/option` (the deal card with the option season added, Exercise and
  Decline). `app/fifth-year-option/actions.js` keeps the Server Actions, which the sheet and
  the officers' reversal panel import. **Exercising extends the same contract** (Rule Book
  5.9(e), `edfl_add_real_year`); no screen may say it writes a new one.

- **Contract writes happen in a fixed order** — contract, then years, then bonuses. **Do
  not invert it.** Bonuses must land after the years they belong to, because the deferred
  triggers read them at COMMIT.
- **A transaction-local flag is set once and never cleared.** Clearing it before commit is
  what made deferred triggers fire with the flag already gone. **Do not "tidy up" by
  resetting it.**

- **Rule 5.23(d) is the database's, and the cut dialog only reports it.** Once the
  player's NFL game this week has kicked off, `cut_player()` turns an immediate cut into
  an end-of-week designation by itself. The dialog calls `edfl_cut_timing_forced()` with
  the preview, shows its sentence verbatim and disables "Cut now". **Do not compute a
  kickoff in JavaScript** and do not offer "Cut now" when the sentence is present.
- **PPV weights are fetched from their table, never hardcoded.** The fallback constant is
  a failed-fetch cushion, **not** a source of truth, and must be kept equal to the table
  by hand. Three copies of those weights is what once let a form label a 680 deal as 501.
- **`CutPlayerDialog`'s forgiven rows are half-away and its settlement rows round up.** That
  line was drawn in the file before R-12 existed — its own comment calls a forgiven amount
  "a roll-up and not a settlement figure" — and R-12 agrees with it. The four `.row-note`
  rows are money nobody is charged and nobody may spend.

- **The restructure screen offers only what the database will do** (UI test batch 13, Option B;
  Lewis, November 13, 2026: "the app should not offer a restructure that doesn't meet all the
  rules"). `lib/restructureRoster.js` asks `max_restructure()` at the longest spread for every
  allowed contract; one whose maximum is zero is listed under "Not offered" with the database's
  binding limit, the slider stops at the maximum for the chosen spread, and a preview that is
  refused or fails a test disables the button with the reason. **There is no Rule checks section
  on this screen; do not add one back** (the component is parked for Contract Builder and
  Contract Extensions). **One press executes** — no review step, by Lewis's choice — and the
  button is live only once the preview for exactly that amount and spread is back clean.
  **No "later seasons are estimates" line:** a restructure's future cap hits are exact. The
  explanations live in the explain icon's cards, never as paragraphs.
- **A restructure waits out the Review Period** (Rule Book v3.0 7.10, December 20, 2026) when
  `league_config.review_period_on` is on: `restructure_contract` checks it in full, opens a
  `review_items` row and returns `pending_review` with `review_ends_at` instead of applying it,
  and `RestructureForm` says so with the date. `edfl_review_tick` applies it when the window
  ends unflagged or an officer approves (it is priced then). Compliance is judged at submission
  (`edfl_review_cap_excused`). An extension from Contract Negotiations waits the same way;
  a raise does not.
