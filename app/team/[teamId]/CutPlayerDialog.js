'use client';

import { useEffect, useState } from 'react';
import { previewCut, executeCut } from './actions';
import { formatCost, formatMoney, formatRoom } from '../../../lib/formatMoney';

// ---------------------------------------------------------------------------
// ROUNDING DIRECTION -- R-12, applied here in phase 2E-2 (September 19 2026).
//
// This dialog has fourteen figures and the line between them was already drawn
// in this file, before R-12 existed. The comment above the forgiven rows says
// it: "a forgiven amount is a ROLL-UP and not a SETTLEMENT figure." That is
// exactly R-12's distinction, so the split follows the file rather than
// imposing a new one.
//
//   THE SETTLEMENT, and the seven rows that build it -- dead cap this season
//   and next, dead cash, the two prorations, the accelerated prorations, the
//   guaranteed salary and its acceleration, non-guaranteed salary already
//   earned, the roster bonus kept. Every one is money the league TAKES if the
//   owner clicks the button. formatCost, rounds up, cannot read low. These are
//   the numbers the decision is made on.
//
//   THE FOUR FORGIVEN ROWS -- non-guaranteed salary forgiven this season and
//   in future seasons, forgiven roster bonuses, option bonuses never
//   triggered. Nobody is charged these and nobody may spend them; they explain
//   where the rest of the contract went. They wear .row-note for that reason.
//   A ledger fact, so formatMoney, unchanged.
//
// The forgiven rows will not tie to the settlement rows to the dollar. They
// never did -- they are a different question -- and R-12 accepts the drift
// between independently rounded figures in any case.
//
// DEAD CAP ON THIS SCREEN AND ON THE PLAYER CARD NOW AGREE. 2E-1 moved the
// card's dead-cap cells to formatCost and both read team_cut_previews, so the
// figure an owner sees before clicking Cut is the figure the card shows them.
//
// DEAD VS. SAVED -- October 4, 2026.
//
// The settlement now reads as two small tables, Cap and Cash, one row per
// season plus a Total: what the cut charges (dead) and what it saves against
// keeping him (saved). Every figure is compute_cut_savings() verbatim, which
// takes its dead money from compute_cut_charges() and its "if kept" figures
// from contract_year_computed. Nothing is added up here; the totals arrive
// from the database already summed from unrounded season figures, so a
// column will not always tie to its total to the dollar (R-12 accepts that).
//
//   Dead  -- formatCost, rounds up. Money the league takes.
//   Saved -- formatRoom, rounds down on the SIGNED value. A saving never reads
//            higher than it is, and a negative saving (the cut costs MORE that
//            season, because later money is pulled forward) never reads
//            smaller than it is.
//
// Colour, by the commissioner's call: dead money is red (.v-dead), a saving
// is green (.kit-saved), a negative saving is red, and a zero is dimmed. This
// is a deliberate exception on this screen to "one colour per currency":
// here the colour says which way the money moves, not which currency it is,
// and the Cap / Cash headings carry the currency.
//
// If compute_cut_savings() fails, the dialog falls back to the original
// three-row settlement table from compute_cut_charges() and says the savings
// could not be calculated -- never a blank that reads as "saves nothing".
// ---------------------------------------------------------------------------

// Colour by the figure as it is DISPLAYED, so a $0.40 saving that prints $0
// is not painted green.
function deadClass(n) {
  const v = Math.ceil(Number(n) || 0);
  return v > 0 ? 'v-dead' : 'kit-cut-zero';
}

function savedClass(n) {
  const v = Math.floor(Number(n) || 0);
  if (v > 0) return 'kit-saved';
  if (v < 0) return 'v-dead';
  return 'kit-cut-zero';
}

function seasonLabel(y) {
  return String(y.season_year) + (y.is_void_year ? ' (void)' : '');
}

// One currency's table. kind is 'cap' or 'cash'; the field names are
// dead_<kind> and <kind>_saved on every season row and on the totals.
function MoneyTable(props) {
  const kind = props.kind;
  const title = props.title;
  const years = props.years || [];
  const totals = props.totals || {};
  const deadKey = 'dead_' + kind;
  const savedKey = kind + '_saved';

  // A season with nothing in this currency, dead or saved, is dropped from
  // this table only -- a void season can carry cap and no cash.
  const rows = years.filter(function (y) {
    return Number(y[deadKey]) !== 0 || Number(y[savedKey]) !== 0;
  });

  return (
    <table className="kit-cut-money">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">Season</th>
          <th scope="col">Dead</th>
          <th scope="col">Saved</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(function (y) {
          return (
            <tr key={y.season_year}>
              <th scope="row">{seasonLabel(y)}</th>
              <td className={deadClass(y[deadKey])}>{formatCost(y[deadKey])}</td>
              <td className={savedClass(y[savedKey])}>{formatRoom(y[savedKey])}</td>
            </tr>
          );
        })}
        <tr className="kit-cut-money-total">
          <th scope="row">Total</th>
          <td className={deadClass(totals[deadKey])}>{formatCost(totals[deadKey])}</td>
          <td className={savedClass(totals[savedKey])}>{formatRoom(totals[savedKey])}</td>
        </tr>
      </tbody>
    </table>
  );
}

export default function CutPlayerDialog(props) {
  const player = props.player;
  const onClose = props.onClose;
  const onDone = props.onDone;

  const [useJune1, setUseJune1] = useState(false);
  // When the cut takes effect. 'immediate' or 'end_of_week', passed to
  // cut_player() as p_timing. The dialog only carries the choice; every
  // consequence of it -- roster spot, waivers, when the charge lands -- is
  // decided in the database. The charge preview does not depend on it.
  const [timing, setTiming] = useState('immediate');
  const [preview, setPreview] = useState(null);
  // compute_cut_savings(): per-season dead vs. saved. Null with savingsError
  // set when that read failed; the settlement preview still stands.
  const [savings, setSavings] = useState(null);
  const [savingsError, setSavingsError] = useState('');
  // Rule 5.23(d): the sentence edfl_cut_timing_forced() returned, or null when
  // the owner may choose. When set, "Cut now" is not offered -- cut_player()
  // would turn it into an end-of-week designation anyway.
  const [forcedTiming, setForcedTiming] = useState(null);
  // Weeks 15 to 17: the sentence edfl_cut_playoff_note() returned. When set, a
  // cut always takes effect now, so the timing choice is not drawn at all.
  const [playoffNote, setPlayoffNote] = useState(null);
  const [playoffNoteError, setPlayoffNoteError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  // Reload the settlement whenever the designation choice changes. The
  // database is the only thing that computes these numbers -- nothing here
  // recalculates them client-side, so the dialog can never disagree with
  // what the cut will actually do.
  //
  // Both actions return a result object rather than throwing. Next.js
  // masks thrown Server Action errors in production builds, replacing the
  // real message with a generic "an error occurred in the Server
  // Components render" string -- which is what an owner saw on the first
  // real cut ever attempted, in place of a perfectly clear explanation
  // that an open auction tier blocks cuts. See ./actions.js.
  //
  // .catch is still wired for genuine transport failures (offline, a
  // crashed action). Those are the only errors that can arrive as throws
  // now, and they are the ones where a generic message is honest.
  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError('');

      previewCut(player.id, useJune1)
        .then(function (result) {
          if (cancelled) return;
          if (result && result.ok) {
            setPreview(result.data);
            setSavings(result.savings || null);
            setSavingsError(result.savings ? '' : result.savingsError || 'unknown error');
            setForcedTiming(result.forcedTiming || null);
            setPlayoffNote(result.playoffNote || null);
            setPlayoffNoteError(result.playoffNoteError || '');
            if (result.playoffNote) {
              setTiming('immediate');
            } else if (result.forcedTiming) {
              setTiming('end_of_week');
            }
            setError('');
          } else {
            setPreview(null);
            setSavings(null);
            setSavingsError('');
            setForcedTiming(null);
            setPlayoffNote(null);
            setPlayoffNoteError('');
            setError((result && result.message) || 'The settlement could not be calculated.');
          }
          setLoading(false);
        })
        .catch(function (err) {
          if (cancelled) return;
          setError(
            'Could not reach the server to calculate the settlement. ' +
              'Check your connection and try again. (' +
              (err && err.message ? err.message : String(err)) +
              ')'
          );
          setPreview(null);
          setSavings(null);
          setSavingsError('');
          setLoading(false);
        });

      return function () {
        cancelled = true;
      };
    },
    [player.id, useJune1]
  );

  useEffect(
    function () {
      function onKey(e) {
        if (e.key === 'Escape' && !working) onClose();
      }
      window.addEventListener('keydown', onKey);
      return function () {
        window.removeEventListener('keydown', onKey);
      };
    },
    [onClose, working]
  );

  function handleCut() {
    setWorking(true);
    setError('');
    executeCut(player.id, useJune1, note, timing)
      .then(function (result) {
        if (result && result.ok) {
          setWorking(false);
          onDone();
          return;
        }
        // A refusal, not a crash. The contract is untouched -- cut_player()
        // is one transaction, so a refusal writes nothing. Drop out of the
        // confirm state so the owner has to deliberately re-arm after
        // reading why.
        setError((result && result.message) || 'The cut was refused and nothing was changed.');
        setWorking(false);
        setConfirming(false);
      })
      .catch(function (err) {
        setError(
          'Could not reach the server. The cut may not have been applied — ' +
            'reload this page and check before trying again. (' +
            (err && err.message ? err.message : String(err)) +
            ')'
        );
        setWorking(false);
        setConfirming(false);
      });
  }

  const windowOpen = preview && preview.june1_election_window_open;
  const remaining = preview ? preview.june1_designations_remaining : null;
  // compute_cut_charges() always returns detail, but guarding here means a
  // shape change upstream degrades the breakdown rather than blanking the
  // whole dialog and hiding the settlement figures with it.
  const d = preview && preview.detail ? preview.detail : null;

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={'Cut ' + player.name}
      >
        <h2 className="modal-title">Cut {player.name}</h2>
        <p className="empty-note">
          {player.position} &middot; {player.typeLabel} &middot; {player.span}
        </p>

        {loading && <p className="empty-note">Calculating settlement&hellip;</p>}

        {error && !loading && <p className="form-error">{error}</p>}

        {preview && !loading && (
          <div>
            {windowOpen && (
              <div className="modal-section">
                <label className="modal-check">
                  <input
                    type="checkbox"
                    checked={useJune1}
                    disabled={working || remaining <= 0}
                    onChange={function (e) {
                      setUseJune1(e.target.checked);
                      setConfirming(false);
                    }}
                  />
                  <span>Apply a June 1st designation to this cut</span>
                </label>
                <p className="empty-note">
                  {remaining > 0
                    ? 'You have ' +
                      remaining +
                      ' designation' +
                      (remaining === 1 ? '' : 's') +
                      ' remaining this league year. A designation splits the bonus'
                      + ' proration across two seasons. Guaranteed salary always'
                      + ' accelerates in full and can never be split.'
                    : 'You have no June 1st designations remaining this league year.'}
                </p>
              </div>
            )}

            {!windowOpen && preview.june1_split && (
              <p className="form-notice">
                Cuts made on or after June 1 are split across two seasons
                automatically. This does not use one of your designations.
              </p>
            )}

            {savings ? (
              <div className="modal-section">
                <div className="kit-cut-money-grid">
                  <MoneyTable
                    kind="cap"
                    title="Cap"
                    years={savings.years}
                    totals={savings.totals}
                  />
                  <MoneyTable
                    kind="cash"
                    title="Cash"
                    years={savings.years}
                    totals={savings.totals}
                  />
                </div>
                <p className="empty-note kit-cut-money-note">
                  Saved is what he would cost if kept, minus the dead money.
                  {(savings.years || []).some(function (y) {
                    return (
                      Math.floor(Number(y.cap_saved) || 0) < 0 ||
                      Math.floor(Number(y.cash_saved) || 0) < 0
                    );
                  })
                    ? ' A negative saving means the cut costs more that season than keeping him, because money from later seasons is pulled forward.'
                    : ''}
                  {' '}Future roster bonuses count as cash but are not on the
                  cap until they convert, so cap and cash savings can differ.
                </p>
              </div>
            ) : (
              <div className="modal-section">
                {savingsError && (
                  <p className="form-notice">
                    {'The savings could not be calculated (' +
                      savingsError +
                      '). The dead money below is still exact.'}
                  </p>
                )}
                <table className="ledger">
                  <tbody>
                    <tr>
                      <td data-label="Charge">Dead cap, {preview.season_year}</td>
                      <td className="num v-dead col-num" data-label="Amount">
                        {formatCost(preview.dead_cap_current_year)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Charge">
                        Dead cap, {preview.season_year + 1}
                      </td>
                      <td className="num v-dead col-num" data-label="Amount">
                        {formatCost(preview.dead_cap_next_year)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Charge">Dead cash, {preview.season_year}</td>
                      <td className="num v-dead col-num" data-label="Amount">
                        {formatCost(preview.dead_cash_current_year)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {d && (
              <details className="modal-section">
                <summary className="modal-summary">
                  How this was calculated ({preview.weeks_charged} of 14 weeks
                  charged)
                </summary>
                <table className="ledger">
                  <tbody>
                    <tr>
                      <td data-label="Item">Signing bonus proration, this season</td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.current_season_proration_sb)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">Option bonus proration, this season</td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.current_season_proration_ob)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">
                        Future prorations
                        {preview.june1_split
                          ? ' (charged to ' + (preview.season_year + 1) + ')'
                          : ' (accelerated)'}
                      </td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.accelerated_future_prorations)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">Guaranteed salary, this season</td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.guaranteed_salary_current_season)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">
                        Future guaranteed salary (accelerated)
                      </td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.accelerated_future_guaranteed)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">Non-guaranteed salary already earned</td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.earned_non_guaranteed)}
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Item">Roster bonus kept</td>
                      <td className="num col-num" data-label="Amount">
                        {formatCost(d.roster_bonus_kept)}
                      </td>
                    </tr>
                    {/* Two rows rather than one summed in JS. This was the
                        dialog's only piece of client-side arithmetic --
                        harmless, since a forgiven amount is a roll-up and
                        not a settlement figure, but it was the single
                        exception to the rule that every number here comes
                        straight off the engine payload. Splitting it keeps
                        the rule absolute and tells the owner more: money
                        forgiven this season reads differently from money
                        forgiven in seasons he will never reach. */}
                    <tr className="row-note">
                      <td data-label="Item">
                        Forgiven non-guaranteed salary, {preview.season_year}
                      </td>
                      <td className="num col-num" data-label="Amount">
                        {formatMoney(d.forgiven_non_guaranteed_current)}
                      </td>
                    </tr>
                    <tr className="row-note">
                      <td data-label="Item">
                        Forgiven non-guaranteed salary, future seasons
                      </td>
                      <td className="num col-num" data-label="Amount">
                        {formatMoney(d.forgiven_non_guaranteed_future)}
                      </td>
                    </tr>
                    <tr className="row-note">
                      <td data-label="Item">Forgiven roster bonuses</td>
                      <td className="num col-num" data-label="Amount">
                        {formatMoney(d.forgiven_roster_bonus)}
                      </td>
                    </tr>
                    <tr className="row-note">
                      <td data-label="Item">Option bonuses never triggered</td>
                      <td className="num col-num" data-label="Amount">
                        {formatMoney(d.vaporized_option_bonuses)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </details>
            )}

            {playoffNoteError && (
              <p className="form-error">
                Could not check the playoff waiver runs: {playoffNoteError}. In Weeks 15 to 17 a cut
                takes effect now, whichever option you pick.
              </p>
            )}

            {playoffNote ? (
            <div className="modal-section">
              <p className="form-notice">{playoffNote}</p>
            </div>
            ) : (
            <div className="modal-section">
              {forcedTiming && (
                <p className="form-notice">{forcedTiming}</p>
              )}
              <label className="modal-check">
                <input
                  type="radio"
                  name="cut-timing"
                  value="immediate"
                  checked={timing === 'immediate'}
                  disabled={working || Boolean(forcedTiming)}
                  onChange={function () {
                    setTiming('immediate');
                    setConfirming(false);
                  }}
                />
                <span>
                  <strong>Cut now</strong>
                  <span className="empty-note" style={{ display: 'block' }}>
                    He is off your roster now and goes to the waiver wire. The
                    roster spot opens immediately; nothing settles until the
                    waiver run.
                  </span>
                </span>
              </label>
              <label className="modal-check">
                <input
                  type="radio"
                  name="cut-timing"
                  value="end_of_week"
                  checked={timing === 'end_of_week'}
                  disabled={working}
                  onChange={function () {
                    setTiming('end_of_week');
                    setConfirming(false);
                  }}
                />
                <span>
                  <strong>Cut after this week&apos;s games</strong>
                  <span className="empty-note" style={{ display: 'block' }}>
                    He stays on your roster and scores for you this week. The cut
                    fires after the week&apos;s last game, and then he is gone.
                  </span>
                </span>
              </label>
            </div>
            )}

            <div className="modal-section">
              <label htmlFor="cutnote">Note (optional, kept in the record)</label>
              <input
                id="cutnote"
                type="text"
                value={note}
                disabled={working}
                onChange={function (e) {
                  setNote(e.target.value);
                }}
              />
            </div>

            {confirming && (
              <p className="form-error">
                {'This cannot be undone. ' +
                  player.name +
                  (timing === 'end_of_week'
                    ? ' plays for you this week, loses his contract after the last game,'
                    : ' loses his contract immediately,') +
                  ' and the dead money above is charged to your team.' +
                  ' Press Confirm Cut again to proceed.'}
              </p>
            )}
          </div>
        )}

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={working}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={loading || working || !preview}
            onClick={function () {
              if (!confirming) {
                // Clear any refusal from a previous attempt as the owner
                // re-arms, so a stale message can never sit alongside a
                // fresh confirmation prompt and be read as applying to it.
                setError('');
                setConfirming(true);
                return;
              }
              handleCut();
            }}
          >
            {working
              ? 'Cutting\u2026'
              : confirming
              ? 'Confirm Cut'
              : 'Cut Player'}
          </button>
        </div>
      </div>
    </div>
  );
}
