---
paths:
  - "app/settings/**"
  - "app/notifications/**"
  - "app/admin/owner-activity/**"
  - "components/AutoIrForm.js"
  - "components/NotificationPrefsForm.js"
  - "components/ComplianceAlert.js"
  - "components/OwnerInfoDialog.js"
  - "components/OwnerInfoPanel.js"
  - "components/ownerInfoActions.js"
  - "app/office/owners/**"
  - "app/team-logo/**"
  - "components/ThemeToggle.js"
  - "components/StartPageForm.js"
  - "components/TeamLogoForm.js"
  - "components/FeedbackForm.js"
  - "components/AskEdflBox.js"
  - "lib/askEdfl.js"
  - "lib/askCitations.js"
  - "components/ConnectorPanel.js"
  - "components/SignOutEverywhereButton.js"
---

# Settings, notices and owner information

The owner's settings page, compliance notices, automatic IR, and owner cards.

- **The last-active band is a band, never a time**, for everyone but yourself and the
  officers.
- **The login email has no visibility toggle and must not be given one.** It is the
  credential half of the login, not a way to reach somebody.
- **Owner-card editing defaults to self-edit only.** A future mount that forgets the prop
  gets self-edit, never officer editing by accident. **Do not change the default and do
  not pass the all-scope value anywhere else.** Three mounts since November 11, 2026 (UI test
  batch 7): `/settings` (default, the owner's own row only), `/office/owners` (`editScope="none"`:
  every card, no Edit button, a line pointing to Settings; Lewis: "Owner directory moves to the
  League Office, but adjusting the individual owner's inputs is under Settings") and
  `/admin/owner-activity` (`'all'`). **Team HQ no longer mounts it; do not put it back there.**
- **The owner-card grid is `minmax(0,1fr)` under 560px, never a bare `1fr`** (batch 2,
  October 18): a `1fr` track cannot shrink below the card's content and pushed the page
  sideways on phones under 368px. The card head wraps there, and the team name may break.
- **The owner cards' stylesheet is injected with `dangerouslySetInnerHTML`, never as
  `<style>{OWNER_INFO_CSS}</style>`** (UI test batch 4, October 19). The text-child form
  escaped batch 2's `.oi-card-head>div` to `&gt;` on the server, hydration failed on every page
  that mounts the panel (then Team HQ, `/settings`, `/admin/owner-activity`), and the theme was lost.
  **Do not "simplify" it back.**

- **Settings is a menu plus one page per setting** (UI test batch 74, December 13, 2026; Lewis picked
  option B v2: "Hide all the explanations behind info icons"). `/settings` = team card (→ `/settings/logo`),
  then Your team (`notifications`, `roster`, `contact`), The app (`start`, `appearance`, `devices`, `/install`),
  More (`ai`, `/data`, `help`), then Sign out. Notifications first (Lewis). **No paragraph under a title**: every
  explanation is an `ExplainButton` with its row as host (`SettingsHead.js` for the title's one).
  **`/notifications` redirects to `/settings/notifications`** because every email and DM since October
  links there — do not delete the route. `app/notifications/actions.js` stays where it is.
- **Start page is saved on the account** (`my_start_page()` / `save_my_start_page`, default `league`).
  `middleware.js` and `app/page.js` both map league|team|matchups|players → `/league`, `/owner`,
  `/matchups`, `/players`; change the two together.
- **Appearance Auto = no `edfl-theme` in localStorage**; layout.js's pre-paint script then follows the
  device live. Never store `'auto'`.
- **Team logos**: `TeamDisc` asks `/team-logo/<ABBREV>`, which redirects to the team-logos Storage object
  named by `teams.logo_path` (`team_logo_paths()`, kept five minutes by `lib/teamLogoPaths.js`; a logo change clears it) or to `public/team-logos/<ABBREV>.webp`. The upload
  goes from the browser into the team's own folder (bucket policy), then `set_my_team_logo(path)`.
- **Connector keys live only on `/settings/ai`** (Lewis: moved from Data Center, no duplicate).
  **The Data Center's only door is the Settings row under Connect an AI** (Lewis, December 14, 2026:
  "Move the data center link to the Settings page, under Connect an AI"); it left "Every page", and `/data`
  lights the team logo, not the League logo. **Help and
  feedback** (the manuals + `submit_app_feedback`, officers read `officer_app_feedback()`) moved off League
  Office's tiles; they stay in its "Every page" index.
- **Ask EDFL heads Help and feedback** (Lewis, December 14, 2026: "Add the AI powered search function to
  the help and feedback page"; "Use Haiku for the model"). `lib/askEdfl.js` sends the question to
  `claude-haiku-5-5` with the Rule Book and the App User Guide (verbatim `content/library/` files) as a cached system
  prompt; `lib/askCitations.js` turns "[RB 5.17]"/"[Guide 3.2]" into Library anchors. **It reads no league data
  and writes nothing**; giving it league data is a new design, not a tweak. **The Technical Manual stays out**:
  adding it pushes the prompt past Haiku's 100K-token price step. **The box is drawn only when
  `ANTHROPIC_API_KEY` is set in Vercel** — removing the key is the off switch; the spending cap lives on the key's
  Console workspace, not here (the per-login hourly limit is per server instance and is not a budget).
  `next.config.js` traces `content/library/*.md` for `/settings/help`; remove it and the box answers "the
  manuals could not be read" after a green deploy.
- **"Open to trade talks" is gone from the card and the Edit form** (Lewis, December 13); the column and
  the save parameter remain and the saved value rides along unchanged.
- **`components/ComplianceAlert.js` reads a NEW shape from `my_compliance_alert()`**:
  `roster_fine` (the weekly $75/$25 fine, `upcoming` or `curable`), `items[]` each with its own
  `deadline_label`/`fine_text` and a `players[]` list (over-limit players with `kickoff_label`
  and `ineligible`, or IR players with `due_label`), plus `grace_label` and
  `next_checkpoint_label` for the Sunday and Monday night $25 checkpoints, `ineligible[]` and
  `assessed[]` (a checkpoint charge still inside its 24 hours says so in its label). **Every
  figure and deadline is composed in the database** (`team_compliance_alert`); the component
  prints text. Do not compute a deadline, a fine or "who is over the limit" in JavaScript —
  the engine (`compliance_v2_due`) charges from the same functions the alert reads.
- **Automatic IR moves are made by the database** (`edfl_auto_ir_due`, a two-minute job) and
  **never between a player's kickoff and the end of that week** (`edfl_auto_move_safe()`). The
  form says so; nothing in this repo moves a player automatically. The guard predates scoring at
  kickoff, which now fixes a player's spot for a week by itself (`edfl_roster_at()`); whether the
  guard is still needed is a database question for the project chat.
- **Notifications is a grid, not prose** (UI test batch 70, December 13, 2026; Lewis: "This has
  too much explanation ... let the owner decide which notifications are provided via each
  notification mode"). Where to reach you (Email, Discord, Phone: one line each), then one row
  per notice and one checkbox column per channel (App always ticked and disabled, Email,
  Discord, Phone). **No paragraph goes back on the page**: every explanation is an
  `ExplainButton`, each grid row is its host (the whole grid as host opened cards below it, off screen). Which notice kinds sit in which row, the defaults
  before an owner saves (today's email / Discord choices, phone off) and all validation are the
  database's (`notice_channel_on`, `save_my_notification_grid`); the form draws
  `my_notification_prefs().grid`. **Phone is standard Web Push**: the browser subscribes with
  `vapid_public_key` from `my_notification_prefs()` and `save_my_push_subscription` stores it;
  turning a device off deletes its row with the service-role client scoped to the owner's own id
  and the endpoint (no gated function covers that delete). iPhone only from the Home Screen icon,
  so a Safari tab shows a link to `/install`, never a dead button.
