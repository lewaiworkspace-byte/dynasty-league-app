---
paths:
  - "app/*.css"
  - "app/**/*.css"
  - "app/layout.js"
  - "components/AppBar.js"
  - "components/ThemeToggle.js"
  - "components/ui/**"
---

# The design system and the stylesheets

Tokens, themes and how the stylesheets grow. Loads with any stylesheet, the layout and the app bar.

### The design system

`app/layout.js` loads `globals.css`, then `tokens.css`, then `kit.css`. **`globals.css` is
untouched and stays that way**: every rule in it reads its colours through variables, so
`tokens.css` repaints all 1,765 lines without editing one. The old look is two one-line
deletions away in `app/layout.js` — drop the `tokens.css` import for the old palette, drop
`className="edfl-app"` from `<body>` for the old shapes — and either works alone.

- **Both token blocks are `html:root`-prefixed**, making them (0,2,1) against
  `globals.css`'s own (0,2,0). They win on **specificity**, not on the order Next.js
  concatenates CSS chunks in, which nothing guarantees. **Do not drop the `html`.**
- **Dark is the base**, via `:not([data-theme="light"])`, which also matches the
  no-attribute case — so the palette does not depend on the inline theme script having run.
- **Since UI test batch 1 (October 17, 2026) the bar, the hero and the rail FOLLOW THE
  THEME** (Lewis, October 10: light mode fully light, header included). `--hero` and the
  `--bar-*` tokens now carry the theme's own values, and the literal-hex hero and rail rules
  higher in `kit.css` are overridden at its foot. The September rule — that those surfaces
  were permanently dark and read literal hexes — is retired; **do not re-add a literal hex to
  the bar or the hero.** The palette is Design System v2 (Drive › EDFL 2.0 › UI Refresh,
  tokens.json v2), written into `tokens.css` under the September variable NAMES so nothing that
  reads them changed: `--neon` is teal (the one action colour), `--brass` is gold (attention),
  the money colours are v2's, and dead money is a saturated red that sits on a red notice
  ground (`--st-bad-bg`) when it must land on a dark card.
- **The reflow is scoped to `.edfl-app` on `<body>`.** Its one idea: **a link navigates, a
  button acts** — `a.btn` is a quiet tile, `button.btn` is the neon action. It needed no
  page edits because the markup already distinguished them.
- **Neon is the action colour and nothing else wears it**; one per screen, and it is the
  thing you can press. **Gold is attention** — a figure still moving, a count at its limit.
  Hence a matchup leader is *brighter* rather than coloured, and a bare link is body ink
  with an underline and neon only on hover.
- **Colour on a roster row means CONTRACT TYPE, never position**, and marks the exceptions:
  practice squad marked, veteran free agency unmarked; **a rookie deal is marked
  by its word badge, not a colour** (October 10 — teal now means "press here", so
  `--ct-rookie` is plain ink). Keyed on `contract_type`, **not `roster_status`** — different
  facts, and the table shows the second as its own tag. The three-colour version is rejected
  permanently: its blue and violet were `--c-cap` and `--c-ppv`, and a currency colour means
  one thing everywhere. **The player-row edge (`.rc-row`) is the exception, by ruling (Lewis,
  December 5, 2026: the ink edge "looks black"):** 6px, solid teal for a rookie deal, solid
  orange for a practice squad deal (indigo read too close to teal), and half teal (top), half
  orange (bottom) for a rookie deal still practice squad eligible this season (`rc-ct-rookie-ps`, from `taxi_eligibility_status`:
  `ps_rule_subject` and not `locked`). Edge-only tokens `--rc-edge-*` in `kit.css`; the
  `--ct-*` tokens, which also colour text, stay ink. Do not move the edge back to ink.
- **`globals.css` has no rule for an unclassed `<a>`**, so every bare link rendered in the
  browser's default blue. `kit.css` fixes it with `.edfl-app a:not([class])`, and
  **`:not([class])` is the whole of the scoping** — anything with a class already has a
  rule and this must not reach it.
- **The app bar is one black row of 60px holding every tab** (UI test batch 38, November 22,
  2026: Lewis's canvas "EDFL compact top bar options", Round 2, option F; black since batch 17,
  "I don't want the top banner any bigger than it is now"). Left, the EDFL round logo
  (`public/brand/edfl-logo.webp`, 40px) opens League Office; in the middle Players · Team ·
  League · Matchups · EDFL Bets, each a 22px line icon (EDFL Bets the betting logo) over an
  11px label; right, the owner's team logo opens Settings, with a teal ring when Settings is
  open and a compliance dot (green, red, grey). `components/SectionNav.js` draws them, the
  kit.css batch 38 block styles them. It is black in both themes. The breadcrumb row and the
  compliance and windows pills are rows of their own beneath it. **There is no view row and no
  office row**, so nothing is fixed to the foot but the TEST SITE banner, and anything that
  floats at the foot (the Players Filters tab's `--pb-foot`, the Undo bar, the bet slip tray)
  sits above that banner (on `main`, without the banner, on the safe-area inset alone). **Do not bring back a second row of tabs, top or bottom.** **Adding a control to the bar
  means measuring it at 390px**, not looking at it; batch 1 measured the shell at 390 and 1280
  in both themes on a static fixture (scrollWidth = clientWidth, every ink at 4.5:1).
  **In the installed app the bar pays 24px of black above the row, on top of the safe-area inset**
  (Lewis, December 4, 2026: the icons sat against the iPhone status bar and looked obscured, and 12px was not enough; the
  dated `display-mode: standalone` block at the foot of kit.css). Do not take it back to the bare inset.
- **The team badge in the bar is never hidden, at any width** (batch 2, October 18: an old
  `.edfl-whoami{display:none}` under 641px hid it on every phone). Since batch 17 it is the
  team's logo disc (`TeamDisc`, the tri-graph underneath for a team without a logo), with the
  full name in its label; a login with no team gets the football-gear Settings mark in its
  place. Sign out is on the Settings page (batch 38). Below 361px the side logos and the tab
  labels shrink; no tab is dropped.
- **The Commissioner Portal button is not in the bar** (batch 17): League Office draws it for
  an officer, full name at every width, three states and count unchanged.

- **`kit.css` grows by APPENDING a dated block and touching nothing above it.** Every batch
  since the design layer has done that, and it is the only reason an SR-38 complete-file
  replacement of a 45KB stylesheet is checkable: the diff is one hunk at the end. **A new
  component class carries an owned prefix** — `.kit-`, `.edfl-`, `.mk-` — and is defined
  there. **Never add a rule to `globals.css`, and never redefine a class it owns**: `.pc-*`
  alone is nineteen classes worn by files your batch may not be touching.
- **To change how an existing class looks, scope the override to `.edfl-app`** and say in the
  comment what it overrides and why.
- **Prefer a real class to `:has()`** for a layout rule. It works in every browser this app
  supports, but a layout rule that silently does nothing on an older one is not worth the
  elegance when a class on the element costs nothing.
- **Verify a layout by MEASURING it, not by looking at a screenshot.** `scrollWidth` against
  `clientWidth`, and every element's `getBoundingClientRect()` against the viewport, at each
  breakpoint. A screenshot cannot show overflow because the overflow is off the frame — which
  is how the app bar overflowed every phone for a week, and how `/cap-sheet` dragged the whole
  page sideways by 68px for far longer. **An element crossing the viewport edge is only a
  defect if it is not inside a scroll container**: walk up to the nearest ancestor with
  `overflow-x: auto|scroll` before reporting it.
- **Check every ink against every surface it lands on.** The same token sits on the page
  background, on a card and on a raised cell, and those are three different contrast tests.
  `--ink-3` passed against one and failed AA against the other two.
  **Dark `--accent-rust` is `#FF6B6B`, not Design System v2's `#FF4545`** (UI test batch 4,
  October 19): it is text (`.void-tag`, `.row-note.bad`, `.ps-tag.spent`, `.btn-danger`) and
  `#FF4545` measured 4.33 on `--surface` (the owner card's "YOU" tag) and 3.82 on
  `--surface-2`. `#FF6B6B` clears every dark ground (lowest 4.67, on `--surface-2`). Dead
  money is `--c-dead`, a different token, and keeps `#FF4545`. **Do not put it back to the
  v2 value.**


### Inventories and one shared colour rule

- **`grep '^\.'` against `globals.css` is not a class inventory** — it misses every
  rule inside a media query and every indented line. Search anywhere on the line. This
  produced a false "class missing" report once.
- **The team-name colour on `/scoreboard` (and the retired `/standings`) is one rule in `kit.css`**
  (`.edfl-app a.team-name`), not in `globals.css`. The unclassed-anchor rule is scoped
  `a:not([class])` and `.team-name` carries a class, so without it every team name rendered in
  the user agent's default link blue at 1.3:1 — it was never a palette problem. The week
  picker is a wrapping grid at the foot of the page; **do not make it a scrolling row again**.
