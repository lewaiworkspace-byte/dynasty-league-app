---
paths:
  - "app/free-agency/**"
  - "app/poaching/**"
  - "app/bids/**"
  - "components/OfferForm.js"
  - "components/PoachAlert.js"
  - "lib/contractAssistant.js"
  - "lib/poachAction.js"
  - "components/DealBars.js"
  - "app/players/offer/**"
---

# Free agency and poaching

Sealed windows, the one offer form, and poaching as free agency on a practice squad player.

- **The read-only observer sees both boards with no offer control** (October 7, 2026): both
  pages pass `readOnly={Boolean(viewer.observer)}`, and the boards then draw no "Make an
  offer" or "Bid", and the offer sheet draws no form for an observer. Presentation only; the writes
  refuse the observer on their own. Key it on the viewer's observer flag, never on a missing
  `myTeamId`.
- **Every offer and every poach bid is made in the offer sheet, `/players/offer/<player id>`**
  (Option C, December 3, 2026; Lewis: "Lets deploy this version of in season free agency,
  waiver claim, and poaching"). SheetHost opens it in the pop-up sheet from the Players screen,
  the Watchlist, both player cards and both boards; every one of those is a plain link to it.
  `loadOfferSheet()` reads one player in at most three short rounds: a practice squad row makes
  it a poach bid, no active contract an offer, anything else no form. The bid is offered only
  where the poaching board would offer one (`poachActionFor()` in `lib/poachAction.js`, shared
  with the board, in `edfl_poach_eligible()`'s order). `/free-agency?offer=` and
  `/poaching?bid=` redirect to it. **Do not mount the form on a board again or bring back the
  pool, the name search or the contract index**: each load of `/free-agency` walked every
  contract in the league for them, and the Players screen's Free agents view replaces them.
- **The form is Option C: a deal card over Length, Style and Money tabs** (the contract actions
  canvas). The card always shows PPV and, per season, a stacked cash bar with the cash above and
  the cap charge below (`components/DealBars.js`, which the claim sheet draws too). Style is the
  three GM styles from `lib/contractAssistant.js`, built at the deal's current value; on a poach
  bid only Pay As You Go is offered, because the other two need roster or option bonuses
  (5.17(d)). Money holds the bonus, void seasons, one grid of every season's four figures, and
  the cap and cash per season, because owners change money and bonuses together. **Tab order is
  Length, Style, Money by ruling.** The form reads nothing; a tab or stepper costs no request.
  Its cap and cash figures are a full-season preview of the deal as typed, and option-bonus
  proration past the last season is one "After" figure, never seasons the client invents
  (database-boundary.md).
- **`/free-agency`'s and `/poaching`'s rules live in the explain card beside each heading**
  (Lewis, December 4, 2026: the intro paragraphs and the sealed-offer notes combined,
  simplified and hidden behind the info icon; Free Agency's one-time "opened early" banner
  deleted; Poaching's exposure rules moved into its card). Do not put the paragraphs back on
  either page. Poaching's card reads the rookie premium from `league_config`, never a literal.
- **`/poaching` leads with its open windows** (Lewis, December 4, 2026: "There is an open
  poaching window, but the window is not showing up"; until then a live window was only a WINDOW
  OPEN chip far down the league list). An "Open windows" section under the lead card lists every
  squad row with a `live_window_id`, with its clock, the owner's own bid chip and the offer sheet
  link. Drawn only when one is open; it shows no bid count and no opener.
- **Sealed things stay sealed, including from officers.** Open-window offers show a
  contested flag and never a count — in a ten-team league a count leaks who is in. **Do
  not add a count, and do not add a commissioner-only peek.**
- **Losing bidders are named in both acquisition systems once the result is settled**
  (commissioner rulings). A verified auction tier's results name every bidding team, winning
  or losing (`auction_tier_results`), and a losing, withdrawn or passed-over *free agency*
  offer **names the team** once its window resolves. **Do not anonymise either.** Until then
  both stay sealed: a tier's bids until the tier is verified, and offer rows until the window
  resolves — every join carries that predicate, and dropping it would make the league log
  differ by viewer.
- **Poaching is free agency on a practice squad player, not a separate system.** A poach
  bid is an ordinary `submit_fa_offer` call; the database routes it and opens a window
  with `window_kind = 'poach'`. **Poach-ness is read from the window's kind, never from
  the offer** — `offer_kind` is `'active'` on every poach bid. Do not add a poach flag to
  the offer or a second RPC.
- **There is no Withdraw, on purpose.** Rule 5.14(d): an offer can only be replaced by a
  higher one. `withdraw_fa_offer` still exists and **refuses every call by design** — do
  not "fix" it and do not re-add the button. Historical `withdrawn` rows and the
  `fa_offer_withdrawn` feed kind remain and stay mapped.
- **Who opened a window is sealed until it resolves.** The board view returns
  `opened_by` null while a window is open or closed-unresolved, and the table column is
  sealed by grant. The page prints "Sealed". Do not look the opener up another way.
- **The preview gate lives in the database.** `preview_fa_window` refuses a non-officer
  and refuses before `closes_at`, because its ranking *is* the sealed offers. The page's
  officer check is presentation. Preview and resolve run the same award code, so they
  cannot disagree — do not reimplement the ranking in the client.
- **The poach checks on the offer form are advisory.** `edfl_poach_offer_valid` is the
  rule; the form mirrors it so an owner sees the problem before submitting. When the two
  disagree, the database is right and the form is the defect.
- **The practice squads list comes from `poachable_players`, authenticated only.** Its
  `poaching_open` flag is the calendar test; the section's visibility is never a clock in
  JavaScript.
- **Resolve notices key off `outcome`, not `result`.** `outcome` is one of `awarded`,
  `voided`, `poached`, `retained_by_bid`, `retained_on_rookie_contract`; `result` only
  says awarded or void and cannot tell a poach from a retention. Only a window that carries
  `retain_bar_ppv` (the old rookie bar) can end `retained_on_rookie_contract` or post the
  opener's $75 fine; keep both mapped for those windows, and never describe either as the
  current rule.
- **A rival bid on a rookie contract must reach the rookie floor (PO-19), and the holder's
  bid is exempt.** The floor is stamped on the window when it opens
  (`free_agent_windows.rookie_bid_floor_ppv`, on the board view) and, before a window
  exists, shown from `poachable_players.bid_floor_ppv`; its percentage is
  `league_config.poach_rookie_bid_premium`. `edfl_poach_offer_valid` refuses a non-holder
  bid below it at submission. **Print a floor rounded UP to the cent, never down, and never
  write the percentage as a literal** — read it. A window carries the bar or the floor,
  never both; which one a bid faces is decided per window, never by date in JavaScript.

- **Do not simplify the offer-status reducer.** It once read "withdrawn" for an offer that
  was still standing, because a later re-submission was not accounted for.

- **The emails and DMs are composed and sent by the database**
  (`poach_notice_text`, the `edfl_poach_notify` cron). Dianna's #insider-threat post was
  retired with Insider Threat (Lewis, December 16, 2026). They reuse the
  compliance outbox, so `/notifications`' recent list shows them; its `KIND_LABEL` map carries
  the three `poach_*` kinds. **Nothing in this repo sends a poach notice.**

- **The one owner-visible sentence on `/poaching` that assumed a Tuesday opening is gone.**
  The lead card now says *"what the opening exposes"*; the opening instant is the calendar
  row's, read through `league_calendar` (`opensAt`), and it moved once already (to Wednesday
  noon). **Never write a weekday into poaching copy.**
- **`poachActionFor()` (`lib/poachAction.js`, the board's `actionFor()` and the offer sheet) applies the exclusions in the database's order** —
  waivers, pending cut, exempt, grace, market closed, own player. A live window outranks the
  exemption and the grace (an exemption cannot close a window), which is why both tests carry
  `!r.live_window_id`. Keep the order in step with `edfl_poach_eligible()`.

- **There is exactly one offer form and exactly one `submit_fa_offer` caller in the repo.**
  `components/OfferForm.js` is mounted only by the offer sheet; a poach bid is an ordinary free
  agency offer that the database routes. **Do not add a second form, a
  second payload builder or a second caller** — two forms against one RPC is how the two
  screens start disagreeing about what a legal offer is.
