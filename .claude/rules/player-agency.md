---
paths:
  - "app/agency/**"
  - "components/agency/**"
  - "lib/agencyRead.js"
---

# Contract Negotiations (Player Agency owner screens; named "Player talks" until Dec 5)

UI test batch 46, December 5, 2026. The owner's side of the Player Agency engine: requests and his
answers, extension talks and offers, free-agency bids, and the conversation history.

- **Every agency table and function is closed to client roles.** The screens reach the engine only
  through the `edfl_agency_*` functions, which find the caller's team from `auth.uid()` and return
  only what that team may see. Always the session client (`lib/agencyRead.js`, `app/agency/actions.js`);
  never `adminClient()`, which has no `auth.uid()`.
- **No sealed number is ever shown or derived**: no ask, draw, markup or reputation points. The
  owner sees the agent's lines, the player's reaction in words, and for free agency the interest
  level (Low, Medium, High). Do not add a figure the functions do not return, and never compute one
  from a reaction.
- **Another team's talks and conversations are invisible** (Lewis, Dec 5): the functions return
  null for them, and the pages say "No talk of yours here" without saying whether one exists.
- **The deal card's PPV, total and guaranteed share come from `edfl_agency_terms_preview()`**; no JS
  computes money or PPV. The agent's lines are database text, rendered verbatim; only the comparable
  player's name is turned into a card link, using the name returned beside the line.
- **Negotiation is the first tab** of the contract sheet (Lewis, Dec 5). Which request answers are
  offered comes from the database (the review period allows open talks or decline only).
- **The switch is in the database** (`agency.settings` key `owner_screens`). Off, every write refuses
  and the inbox says nothing can be sent. The test site also has a test-only clock offset
  (`ui_clock`) so it acts as the review period; live ships neither row switched on.
- **A signed extension writes its contract in the database** (Lewis ruled Dec 5: written
  automatically, through the league's normal contract checks). `edfl_agency_make_offer` calls the
  writer when he signs; a refused check refuses the whole offer and the page shows the sentence it
  returns. The talk page draws the new contract from `edfl_agency_talk().contract`, every figure
  (bonus, cap, PPV) as the database returns it. A signed raise writes its contract the same way
  (Lewis, Dec 6; PAM-36). Mid-season it splits the season by weeks: weeks already played at the old
  pay, the rest at the new. No raise covers a contract's final season or a rookie contract.
- **Offers take roster and option bonuses** (Lewis, Dec 5 11:50 PM; batch 52): terms keys `roster`
  and `option` per year. No option bonus in year 1; no year-1 roster bonus on a free-agency bid or a
  raise signed in season (FA-14). The contract writer files option bonuses in `contract_option_bonuses`,
  whose own triggers build the proration and void years. The form mirrors these; the database decides.
- **The builder shows where it stands** (same message): his last stated ask (`standing.ask`, verbatim)
  and the owner's last offer (`standing.last_offer`) on the Length and Money tabs, and a counter starts
  from the last offer's terms. Do not remove it: an owner building a counter must not have to
  remember the ask.
- **No wait between offers** (Lewis, Dec 6 9:29 AM; amends PAM-82): the sizes' wait_days are 0, so no
  next-offer time is stored or shown.
- **Offers: a first offer and up to three counters** (Lewis, Dec 6 6:49 PM; amends PAM-81). The talk page
  draws one solid chip per counter left (`edfl_agency_talk().counters`); a used counter's chip is
  removed, never greyed or hollow (Lewis rejected the patience bar and its mockups). Low offers are not
  tracked on screen: the agent warns in the conversation. He walks on an offensively low offer, a
  second low offer, or a failed third counter. **After a walk the owner gets one last offer**
  (`edfl_agency_talk().last_offer`, `edfl_agency_last_offer`), which signs only at 125% of his ask or
  more (Lewis, Dec 6 6:53 PM). The builder sends it in place of a normal offer; the database decides.
