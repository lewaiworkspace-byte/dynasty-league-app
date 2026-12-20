---
paths:
  - "app/**/*.js"
  - "components/**/*.js"
---

# Page and component patterns

Decisions about how pages read, fail and render that apply across the app.

- **Do not hard-code a year range, a count, or a first and last season** for a strip built
  from data. That assumption has been wrong twice.
- **Text an owner reads never states the number of teams as a literal.** Count the rows the
  page loaded, or name no number. The league's size is data, and a literal goes wrong silently
  the day it changes.
- **Do not unwrap the nested elements in a history cell** — every child of that cell is a
  flex item, and bare siblings lay the lines out side by side instead of stacked.
- **A page's reads do not all fail the same way, deliberately.** A read that *is* a
  panel's content fails closed — no panel, a banner instead, because an empty table looks
  like a working one. A read that only *supplies settings* fails open — the page renders on
  its fallback and says so, naming the value in use when it changes which controls are
  offered. **Do not make these consistent** in either direction.
- **A message written for verbatim display is rendered unchanged.** Do not paraphrase it
  or rebuild the sentence from the counts beside it.
- **"How is this calculated" is the explain icon, and only the explain icon**
  (`components/ExplainButton.js`; Lewis, November 11, 2026: "a simple symbol that will be used
  throughout the app ... subtle ... I don't want it taking up a lot of space"). A 16px circled
  "i" beside a heading or figure opens a small card titled "How this is calculated" with an X.
  **Never put an explanatory paragraph on the page, and never draw a second icon for this**; put
  `edfl-explain-host` on the row the card should span (the heading row `.edfl-explain-h`). The
  caller writes the words; a count of teams in them comes from data, never a literal.
  **The card spans its host only if nothing between the button and the host is positioned**
  (position relative, absolute, fixed or sticky; the card measures itself against the NEAREST
  positioned ancestor). **Never make the host a narrow element** (a tile, a label cell, an icon
  slot). November 21, 2026 (batch 30): the Roster spot "why" cards on the Mini Player Card
  (`.mpc-spot-why` was absolute), the League Finances tiles (`.lf-tile` was its own host) and the
  Book's market label (`.bk-lb`) opened as 30 to 100px slivers on a phone. The fix lives in
  the dated kit.css block; keep the icon in the button's grid cell, the host on the row.
- **Player cards, matchups, team pages and trades open in the pop-up sheet**
  (`components/SheetHost.js`, mounted once in `app/layout.js`; Lewis, November 11, 2026, "like
  Sleeper ... swipe it down to exit"). It catches plain same-tab `<a>` clicks to `/player/<id>`,
  `/matchup/<week>/<id>`, `/team/<id>` and `/trades/<id>` (never `/trades/new`) and shows the
  real page in a same-origin iframe named `edfl-sheet`, where `html[data-in-sheet]` hides the
  app chrome (kit.css, November 11 block). **Keep those links plain anchors with no `target`**
  (a target, `download`, `data-sheet="off"`, a modifier key, or a link inside the app bar, the
  crumbs or any `<nav>` is left alone; the top bar's tabs are a `<nav>` and its two logos sit in
  `.edfl-topbar`). **Do not convert it to intercepting
  routes**: they re-host the page inside the page behind, so its crumb portal, Server Action
  redirects and `router.refresh()` act on the wrong page. Each sheet pushes a history entry
  with the same URL, spread from `history.state` so Next's `__NA` marker survives (without it
  Next reloads on back). The sheet decides and reads nothing; every gate stays on the page.
  **Closing waits for each back step to land** (a popstate, or the frame's `stepped` message)
  before firing the next, and gives up by closing in place, never by another `back()`
  (December 20, 2026: a 160ms timer queued two backs on a slow phone and landed one page too
  early). **Do not put a short timer back in charge of `history.back()`.** A sheet opened from
  another sheet shows a Back button beside the X.
  **Batch 10:** a plain `/player/<id>` link opens `/player/<id>/mini` (the Mini Player Card,
  player-card.md); `data-full-card`, a query or a hash keeps the full card. `/player/<id>/injury`
  is a sheet page too, and so are `/players/claim/<placement>` (batch 11, the Players screen's
  claim sheet), `/players/offer/<player id>` (Option C, December 3, 2026, the offer sheet) and
  `/player/<id>/option` (December 13, 2026, the Fifth Year Option sheet); closing any of them
  refreshes the page behind. An iframe named `edfl-panel` (the Roster tab's laptop panel) is marked
  in-sheet the same way (`app/layout.js`), and its links open the sheet over the page.
- **Do not re-sort or re-key an already-sorted list** returned ordered by the view.
- **Unrecognised statuses fall through to the raw string** rather than being guessed at.
- **A team's circle is `components/TeamDisc.js`, never a hand-made span of letters** (UI test
  batch 16, November 14, 2026, Lewis: the team logos go in every tri-graph circle). It draws
  `public/team-logos/<ABBREV>.webp` over the tri-graph, so a team without a logo file still
  shows its letters; it keeps no list of teams. Pass the disc's own size class (`kit-disc`,
  `lgx-disc`, `tdk-disc`). A new logo is a 128px circle-cut WebP named by the tri-graph.
- **A list of players is `components/PlayerRow.js` in a `ul.rc-list`, never a `.ledger` table**
  (Lewis, December 5, 2026: "update everywhere that has this old version of displaying players").
  Below 640px a `.ledger` stacks each player into a card of upper-case label/value lines; the
  row is the Roster tab's own (badge, face, name, dim lines, figures right), wearing its `rc-*`
  classes so the two cannot drift. Buttons go in its `action`, under the link and never inside
  it; a figure on the right names its unit in an `rc-colhead` line above the list. A sortable
  grid of figures (`/values`) is a grid, not a list of players, and stays a table. `/stats` was
  one until December 13, 2026; it is now a leaders list with a stat strip (stats-and-imports.md).
  A PlayerRow that opens in place rather than linking uses its `onPress`.
  Faces come from `lib/playerFaces.js` (one filtered read, fails open to initials) or a Sleeper
  id the page already reads.
