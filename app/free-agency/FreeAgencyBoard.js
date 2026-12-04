'use client';

import { useState, useEffect, useTransition } from 'react';
import { previewWindow, resolveWindow } from './actions';
import { formatCost, formatRoom } from '../../lib/formatMoney';
import { formatShortDateTime } from '../../lib/formatDate';
import PlayerLink from '../../components/PlayerLink';
import AppLink from '../../components/AppLink';

/**
 * IN-SEASON FREE AGENCY -- phase 2D-3, September 19 2026 (ET).
 *
 * WHAT CHANGED, AND WHAT DID NOT. This file was 1,251 lines and carried
 * poaching: a practice-squad table, pickPoach, the 5.17(c)/(d) mirrors, the
 * bar check, the roster- and option-bonus suppression. The approved artboards
 * move poaching to /poaching, and the offer form -- which both screens need --
 * moved to components/OfferForm.js rather than being copied. What is left here
 * is the free agency board and the officer's resolve.
 *
 * OPTION C (December 3, 2026). The offer form, the ranked pool and the name
 * search left this board. Every Offer, Raise and Bid button is now a plain
 * link to the offer sheet, /players/offer/<player id>, which SheetHost opens in
 * the pop-up sheet over this page; closing the sheet refreshes the board. An
 * owner finds a free agent on the Players screen's Free agents view, which
 * opens the same sheet. The pool was a 70 KB file frozen in September and the
 * search walked every contract in the league on each load; both are gone.
 *
 * THE SEAL IS UNCHANGED AND IS STILL THE DATABASE'S. During a window nobody
 * sees any offer's terms, who made them, or how many there are -- including
 * the commissioner (FA-3, FA-D). RLS on free_agent_offers enforces it. The
 * board shows a contested flag and never a count, because in a ten-team league
 * a count leaks who is in.
 *
 * WHO OPENED A WINDOW IS SEALED TOO, and the artboard is wrong about it. The
 * Free Agency artboard's window card reads "opened by Rise of Optimus". The
 * board view returns opened_by NULL while a window is open or
 * closed-unresolved and fills it once resolved; the column is sealed by grant.
 * So the live card prints "Sealed" and the resolved list prints the name. The
 * invariant wins over the mockup, and this comment is here so the next reader
 * does not "fix" the card to match the picture.
 *
 * R-1: THE OFFICER CONTROL STAYS ON THE BOARD, IN PORTAL DRESS. Preview and
 * Resolve are the one officer control left on an owner page, by ruling, and
 * 2D-3 is where "dressed as a portal control" became real: a brass-bordered
 * block headed COMMISSIONER inside the window card it settles, drawn only for
 * officers. Owners see nothing.
 *
 * AUTOMATIC RESOLUTION (Oct 4 2026). A pg_cron job, edfl_fa_auto_resolve_due(),
 * settles every closed window within a minute of its close, through the same
 * edfl_fa_award_window the Resolve button calls. AR-1: the signing week and a
 * poach's settlement key on the window's CLOSE, whoever settles it and however
 * late, so the button is now a fallback for a window the job could not settle
 * (or for when league_config.fa_auto_resolve is switched off). Do not remove it.
 *
 * NOTHING HERE READS THE CLOCK IN THE RENDER BODY. props.nowIso is the instant
 * the server rendered the page and seeds the clock state, so the server's HTML
 * and the first client paint are identical; a mount effect replaces it with
 * the browser's own and ticks it every thirty seconds. The 2D-2 pattern.
 */

// A free agency window is 24 hours, so hours and minutes is the readable unit
// -- unlike the waiver run, which can be six days out. Never seconds: the
// ticker runs every thirty.
function countdown(iso, nowMs) {
  const ms = new Date(iso).getTime() - nowMs;
  if (ms <= 0) return 'closed';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? h + 'h ' + m + 'm' : m + 'm';
}

// How much of the window has run, 0..1, for the artboard's progress bar. Both
// ends come from the row -- opened_at and closes_at -- so a window that was
// opened early or extended draws correctly without a constant anywhere.
function elapsedFraction(openedAt, closesAt, nowMs) {
  const start = new Date(openedAt).getTime();
  const end = new Date(closesAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 1;
  const f = (nowMs - start) / (end - start);
  return Math.max(0, Math.min(1, f));
}

function ppvText(v) {
  if (v === null || v === undefined || v === '') return '—';
  return (Math.round(Number(v) * 100) / 100).toFixed(2);
}

// The rookie floor on a poach window (PO-19): a minimum, printed rounded UP to
// the cent as the database prints it.
function floorText(v) {
  if (v === null || v === undefined || v === '') return '—';
  return (Math.ceil(Number(v) * 100 - 1e-9) / 100).toFixed(2);
}

// Rule 5.17 / 5.14 outcome vocabulary, from free_agent_windows.outcome. One
// map, used by the resolve notice and the resolved list. An unknown value
// falls through to the raw string rather than being guessed at.
const OUTCOME_NOTICES = {
  awarded: 'Resolved — contract created.',
  voided: 'Resolved — no legal offer. The player returns to the pool.',
  poached: 'Resolved — poached. The new contract is live on the winning team’s active roster, and the old contract is settled.',
  retained_by_bid: 'Resolved — the holding team kept him with a winning bid. His new contract replaces the old one.',
  // Only a poach window opened before PO-19 (October 9 2026) can end this way.
  retained_on_rookie_contract: 'Resolved — no bid beat his rookie contract, so he stays where he is on it.',
};

// The short form, for a row in the resolved list. Same vocabulary, same
// fall-through; a spelling the view cannot emit is not kept as a fallback.
const OUTCOME_CHIPS = {
  awarded: { label: 'SIGNED', cls: 'kit-chip kit-chip-good' },
  voided: { label: 'VOID', cls: 'kit-chip' },
  poached: { label: 'POACHED', cls: 'kit-chip kit-chip-good' },
  retained_by_bid: { label: 'RETAINED', cls: 'kit-chip kit-chip-good' },
  retained_on_rookie_contract: { label: 'RETAINED', cls: 'kit-chip' },
};

// The seal marker. An inline SVG rather than a padlock emoji, for the reason
// 2D-2 recorded: an emoji is a font question on every platform and this one
// sits inside a sentence. currentColor, so it takes the notice's ink.
function LockMark() {
  return (
    <svg
      className="mk-lock"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path
        d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export default function FreeAgencyBoard(props) {
  const board = props.board || [];
  const resolvedRows = props.resolved || [];
  const myOffers = props.myOffers || [];

  const [now, setNow] = useState(function () {
    return props.nowIso ? new Date(props.nowIso).getTime() : Date.now();
  });
  useEffect(function () {
    setNow(Date.now());
    const t = setInterval(function () { setNow(Date.now()); }, 30000);
    return function () { clearInterval(t); };
  }, []);

  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState(null);
  const [failure, setFailure] = useState(null);

  const [detail, setDetail] = useState(null);

  // One entry per window. myOffers arrives newest first, so a plain assignment
  // would let an older non-live offer overwrite the live one an owner submitted
  // afterwards. A live offer always wins; otherwise the newest is kept.
  // (Withdrawal is gone -- 5.14(d) -- but historical 'withdrawn' rows still
  // exist.) CLAUDE.md: do not simplify this reducer. It once read "withdrawn"
  // for an offer that was still standing, because a later re-submission was not
  // accounted for.
  const offerByWindow = {};
  myOffers.forEach(function (o) {
    const held = offerByWindow[o.window_id];
    if (!held || (held.status !== 'submitted' && o.status === 'submitted')) {
      offerByWindow[o.window_id] = o;
    }
  });

  function clearMessages() { setNotice(null); setFailure(null); }

  // The offer sheet on this player: an offer, a raise, or -- on a poach
  // window -- a bid, whichever his contract makes it. A plain anchor, so
  // SheetHost opens it in the pop-up sheet (ui-patterns.md).
  function offerHref(w) {
    return '/players/offer/' + w.player_id;
  }

  function onPreview(windowId) {
    clearMessages(); setDetail(null);
    startTransition(async function () {
      const res = await previewWindow(windowId);
      if (!res.ok) { setFailure(res.message); return; }
      setDetail(res.data);
    });
  }

  function onResolve(windowId) {
    clearMessages();
    startTransition(async function () {
      const res = await resolveWindow(windowId);
      if (!res.ok) { setFailure(res.message); return; }
      setDetail(null);
      const d = res.data || {};
      let text = OUTCOME_NOTICES[d.outcome] || ('Resolved — ' + (d.outcome || d.result) + '.');
      if (d.passed_over) text += ' ' + d.passed_over + ' offer(s) passed over.';
      if (d.fine_tx_id) text += ' The opening team’s $75 fine is posted to League Finances.';
      setNotice(text);
    });
  }

  return (
    <div>
      {failure && <div className="form-error">{failure}</div>}
      {notice && <p className="form-notice">{notice}</p>}

      {/* ---- OPEN NOW ----
          Every live window, of both kinds. A poach window is a free agency
          window and this is the one place the league sees them all at once. */}
      <div className="edfl-hq-block">
        <div className="mk-head mk-head-lead">
          <h2 className="section-heading">
            {'Open now · ' + board.length}
          </h2>
        </div>

        {board.length === 0 && (
          <p className="mk-empty">
            {props.readOnly
              ? 'No window is open.'
              : 'No window is open. An offer on any free agent starts one.'}
          </p>
        )}

        {/* THE SEAL, STATED ONCE. The artboard puts this sentence inside each
            window's card; with three windows open that is the same sentence
            three times down one screen, which is the call 2D-2 already made
            for the waiver wire and made the same way. The per-window half --
            whether anyone else is in -- stays per-window, as the CONTESTED
            chip on the row. A count never appears: in a ten-team league a
            count says who. */}
        {board.length > 0 && (
          <p className="kit-notice mk-notice-info mk-section-lead">
            <LockMark />
            <span>
              Offers are sealed. Nobody &mdash; including the commissioner &mdash; can see who has
              offered, or how much, until a window closes; and who opened it stays sealed until it
              resolves. A <strong>CONTESTED</strong> window has somebody else in it &mdash; how
              many is never shown, because in a league this small a count could say who.
            </span>
          </p>
        )}

        {board.map(function (w) {
          const mine = offerByWindow[w.window_id];
          // Before the ticker moves, the clock is the server's instant. A
          // window is treated as still open until it demonstrably is not;
          // nothing is decided here -- the database refuses a resolve before
          // closes_at anyway.
          const closed = new Date(w.closes_at).getTime() <= now;
          const isPoach = w.window_kind === 'poach';
          const holding = isPoach && w.incumbent_team_id === props.myTeamId;
          const live = mine && mine.status === 'submitted';
          const pct = Math.round(elapsedFraction(w.opened_at, w.closes_at, now) * 100);

          let bidLabel = null;
          if (!closed && w.status === 'open') {
            if (live) bidLabel = holding ? 'Raise your keep bid' : 'Raise your offer';
            else if (holding) bidLabel = 'Bid to keep him';
            else if (isPoach) bidLabel = 'Bid';
            else bidLabel = 'Make an offer';
            // A free agency offer needs the market open; the database decides
            // for real either way.
            if (!isPoach && !props.isOpen) bidLabel = null;
            // The observer offers on nothing (see the note above this component).
            if (props.readOnly) bidLabel = null;
          }

          return (
            <div className={'mk-item ' + (closed ? '' : 'mk-window-live')} key={w.window_id}>
              <div className="kit-row">
                <div className="kit-row-main">
                  <div className="kit-row-title">
                    <PlayerLink playerId={w.player_id}>{w.player_name}</PlayerLink>
                    {w.position && <span className="kit-chip">{w.position}</span>}
                    {isPoach && <span className="kit-chip">POACH</span>}
                    {w.is_contested && <span className="kit-chip">CONTESTED</span>}
                  </div>
                  <div className="kit-row-meta">
                    {isPoach
                      ? 'From ' + (w.incumbent_team_name || '—') +
                        (w.retain_bar_ppv === null || w.retain_bar_ppv === undefined
                          ? '' : ' · bar ' + ppvText(w.retain_bar_ppv) + ' PPV') +
                        (w.rookie_bid_floor_ppv === null || w.rookie_bid_floor_ppv === undefined
                          ? '' : ' · rival bids at least ' + floorText(w.rookie_bid_floor_ppv) + ' PPV') +
                        ' · opened by ' + (w.opened_by || 'Sealed')
                      : 'Free agency · opened by ' + (w.opened_by || 'Sealed')}
                  </div>
                </div>
                <div className="kit-row-right">
                  {live
                    ? 'Yours in · ' + mine.total_years + 'yr' +
                      (mine.total_ppv === null ? '' : ' · ' + ppvText(mine.total_ppv) + ' PPV')
                    : mine ? mine.status : '—'}
                </div>
              </div>

              {/* THE CLOCK. A bar and a figure, both from the row's own
                  opened_at and closes_at. Neon while it runs, because the
                  window is the thing on this card that is still moving. */}
              <div className="mk-clock">
                <div className="mk-bar">
                  <div
                    className="mk-bar-fill"
                    style={{ width: pct + '%' }}
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Window elapsed"
                  />
                </div>
                <span className="mk-count">
                  {closed ? 'closed' : countdown(w.closes_at, now)}
                </span>
              </div>

              {bidLabel && (
                <a
                  className={'btn mk-cta ' + (live ? 'btn-secondary' : 'kit-cta')}
                  href={offerHref(w)}
                >
                  {bidLabel}
                </a>
              )}

              {/* R-1: the one officer control left on an owner page, dressed as
                  a portal control. Drawn only for an officer, and only once the
                  window has closed -- preview_fa_window refuses both cases
                  itself, so this is presentation, not the gate. */}
              {props.canResolve && closed && (
                <div className="mk-officer">
                  <p className="mk-officer-label">COMMISSIONER</p>
                  <p className="mk-officer-note">
                    Windows settle automatically within a minute of closing; these are the
                    fallback for one that did not. Preview shows why. The database refuses both to
                    anyone else and before the window closes, and both run the same award code as
                    the automatic job, so none of the three can disagree.
                  </p>
                  <div className="mk-form-actions">
                    <button type="button" className="btn btn-secondary"
                      onClick={function () { onPreview(w.window_id); }} disabled={pending}>
                      Preview
                    </button>
                    <button type="button" className="btn"
                      onClick={function () { onResolve(w.window_id); }} disabled={pending}>
                      Resolve
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ---- THE PREVIEW ----
          Officer only, and the database is what makes it so. */}
      {detail && (
        <div className="edfl-hq-block">
          <p className="stat-label mk-preview-label">
            Preview &mdash; {detail.window_kind === 'poach' ? 'poach window' : 'free agency window'},
            signing week {detail.signing_week}, fraction {detail.signing_fraction}
            {detail.retain_bar_ppv !== null && detail.retain_bar_ppv !== undefined
              ? ', rookie bar ' + ppvText(detail.retain_bar_ppv) + ' PPV' : ''}
          </p>
          <div className="table-scroll">
            {/*
              A .ledger. The three money columns are numbers, but the Outcome
              column carries a whole sentence -- "passed over - Owner Cash:
              needs 600, has 347" -- and one sentence column is what decides it.
              col-num right-aligns the figures inside it, which is the part of
              .grid-table this table actually wanted.

              R-12: Season cash is a CHARGE and rounds up; Cash available is
              ROOM and rounds down. Both directions push the same way, so the
              arithmetic on screen can no longer clear a team the database would
              block. This is the last of the twelve sites the sweep was waiting
              on, and the only formatRoom among them.
            */}
            <table className="ledger">
              <thead>
                <tr>
                  <th>#</th><th>Team</th><th>Kind</th>
                  <th className="col-num">PPV</th>
                  <th className="col-num">Season cash</th>
                  <th className="col-num">Cash available</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {(detail.offers || []).map(function (o) {
                  return (
                    <tr key={o.offer_id}>
                      <td data-label="#">{o.rank}</td>
                      <td data-label="Team">{o.team}{o.is_incumbent ? ' (holding team)' : ''}</td>
                      <td data-label="Kind">{o.offer_kind}</td>
                      <td className="col-num" data-label="PPV">{o.total_ppv}</td>
                      <td className="col-num" data-label="Season cash">{formatCost(o.season_cash_charge)}</td>
                      <td className="col-num" data-label="Cash available">{formatRoom(o.cash_available)}</td>
                      <td data-label="Outcome">{o.blocked_by ? o.outcome + ' — ' + o.blocked_by : o.outcome}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="row-note mk-preview-note">
            {detail.result}{detail.outcome ? ' — outcome: ' + detail.outcome.replace(/_/g, ' ') : ''}
            {detail.outcome === 'retained_on_rookie_contract'
              ? '. Resolving posts the opening team’s $75 fine.' : ''}
          </p>
        </div>
      )}

      {/* ---- OPEN A WINDOW ----
          The pool and the name search left this page with Option C
          (December 3, 2026). The Players screen's Free agents view lists every
          free agent and its Offer button opens the offer sheet. */}
      {!props.readOnly && props.isOpen && (
        <AppLink className="btn mk-opener" href="/players?view=fa">
          Find a free agent to offer on
        </AppLink>
      )}

      {/* ---- RESOLVED ---- */}
      {resolvedRows.length > 0 && (
        <div className="edfl-hq-block">
          <div className="mk-head">
            <h2 className="section-heading">Recently resolved</h2>
          </div>
          <div className="kit-rows">
            {resolvedRows.map(function (r) {
              const chip = OUTCOME_CHIPS[r.outcome];
              return (
                <div className="kit-row" key={r.window_id}>
                  <div className="kit-row-main">
                    <div className="kit-row-title">
                      <PlayerLink playerId={r.player_id}>{r.player_name}</PlayerLink>
                      {r.position && <span className="kit-chip">{r.position}</span>}
                    </div>
                    <div className="kit-row-meta">
                      {(r.window_kind === 'poach'
                        ? 'Poach from ' + (r.incumbent_team_name || '—')
                        : 'Free agency') +
                        ' · opened by ' + (r.opened_by || '—') +
                        ' · window closed ' + formatShortDateTime(r.closes_at)}
                    </div>
                  </div>
                  <div className="kit-row-right">
                    {chip
                      ? <span className={chip.cls}>{chip.label}</span>
                      : <span className="kit-chip">{r.outcome || '—'}</span>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="row-note">
            Who opened a window is sealed while it runs and named once it resolves, which is why
            these rows carry a name and the live ones above do not. The time shown is when the
            window closed. A window settles automatically within a minute of closing, and the
            signing week is the week in which it closed.
          </p>
        </div>
      )}

      {/* ---- THE DOOR TO POACHING ----
          Teal, not neon: neon is the action colour and there is a neon action
          on this screen already. A bar and a link is what 2D-2's info notice
          settled on for the same job. */}
      <a className="mk-door" href="/poaching">
        <span className="mk-door-rule" aria-hidden="true" />
        <span className="mk-door-main">
          <span className="mk-door-title">Poaching</span>
          <span className="mk-door-meta">
            Rule 5.17 &middot; the league&apos;s practice squads, and who of yours is exposed
          </span>
        </span>
        <span className="mk-door-chev" aria-hidden="true">&rsaquo;</span>
      </a>
    </div>
  );
}
