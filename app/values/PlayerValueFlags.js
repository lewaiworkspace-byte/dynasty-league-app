'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDateTime, formatDate } from '../../lib/formatDate';
import { flagPlayerValue } from '../reviews/actions';

// OWNER FLAGS ON THE PLAYER VALUE CHART (Rule Book v3.0 6.5(d); Lewis, December 20, 2026).
//
// An owner flags a player's value with a written concern; the commissioner or a
// co-commissioner answers within 72 hours by correcting the value or dismissing the flag
// with a reply the owner sees. A correction is applied to the next weekly chart only and
// reprices nothing already signed.
//
// DECIDES NOTHING. pvc_flag picks the chart flagged (the latest posted edition), refuses a
// duplicate and a short comment; pvc_flag_answer and edfl_pvc_build do the rest. The form is
// drawn only on the latest chart, since that is the one a flag is filed against. PPV is not
// money: bare numbers, no dollar sign. The action RETURNS its refusal; .catch is for a dead
// network only.

const STATUS_LABEL = { open: 'Awaiting an answer', corrected: 'Corrected', dismissed: 'Dismissed' };

function ppv(v) {
  if (v === null || v === undefined || v === '') return '—';
  return Number(v).toLocaleString('en-US');
}

export default function PlayerValueFlags({ players, flags, canFlag, onLatest, loadError }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [playerId, setPlayerId] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [done, setDone] = useState(null);

  function submit(e) {
    e.preventDefault();
    if (busy) return;
    setMessage(null);
    if (!playerId) {
      setMessage('Pick the player whose value you are flagging.');
      return;
    }
    if (comment.trim().length < 10) {
      setMessage('Write your concern about this value (at least 10 characters).');
      return;
    }
    setBusy(true);
    flagPlayerValue(playerId, comment)
      .then(function (res) {
        setBusy(false);
        if (!res || !res.ok) {
          setMessage((res && res.message) || 'The flag was refused.');
          return;
        }
        const p = players.find(function (x) { return x.id === playerId; });
        setDone(p ? p.name : 'The player');
        setComment('');
        setPlayerId('');
        setOpen(false);
        router.refresh();
      })
      .catch(function () {
        setBusy(false);
        setMessage('The app could not reach the server. Check your connection and try again.');
      });
  }

  return (
    <section className="rv-section pvf">
      <div className="rv-head">
        <h2 className="section-heading">Value flags</h2>
        {canFlag && onLatest && !open ? (
          <button type="button" className="btn btn-quiet" onClick={function () { setOpen(true); setDone(null); }}>
            Flag a value
          </button>
        ) : null}
      </div>
      <p className="empty-note">
        Any owner may flag a value on the latest chart with a written concern. An officer answers within 72
        hours, and a correction appears in the next weekly chart. Nothing already signed is repriced.
      </p>

      {done ? <p className="form-notice">{done}&apos;s value is flagged. An officer will answer within 72 hours.</p> : null}

      {open ? (
        <form className="rv-box trade-confirm pvf-form" onSubmit={submit}>
          <label>
            Player
            <select value={playerId} onChange={function (e) { setPlayerId(e.target.value); }} disabled={busy}>
              <option value="">Choose a player</option>
              {players.map(function (p) {
                return (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.position ? ' · ' + p.position : ''} — {ppv(p.perYear)} a year
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            Your concern. Every owner will see your team and your comment.
            <textarea
              rows={3}
              value={comment}
              onChange={function (e) { setComment(e.target.value); }}
              placeholder="What is wrong with this value, and why"
              disabled={busy}
            />
          </label>
          {message ? <p className="form-error">{message}</p> : null}
          <div className="action-bar">
            <button type="submit" className="btn" disabled={busy || comment.trim().length < 10 || !playerId}>
              {busy ? 'Flagging…' : 'Flag this value'}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={busy}
              onClick={function () { setOpen(false); setMessage(null); }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {loadError ? (
        <p className="form-error">Couldn&apos;t load the value flags: {loadError}</p>
      ) : flags.length === 0 ? (
        <p className="empty-note">No value has been flagged in the last 30 days.</p>
      ) : (
        <ul className="rv-flags pvf-list">
          {flags.map(function (f) {
            return (
              <li key={f.id} className="rv-box">
                <div className="rv-head">
                  <span className="rv-kind">{STATUS_LABEL[f.status] || f.status}</span>
                  <b>
                    {f.player}
                    {f.position ? ' · ' + f.position : ''}
                  </b>
                </div>
                <p>
                  Flagged by {f.team} on {formatDateTime(f.createdAt)} at {ppv(f.flaggedPerYear)} a year
                  ({ppv(f.flaggedTotal)} total).
                </p>
                <p className="pvf-comment">&ldquo;{f.comment}&rdquo;</p>
                {f.status === 'open' ? (
                  <p className="empty-note">Answer due by {formatDateTime(f.answerDueAt)}.</p>
                ) : (
                  <p>
                    {f.status === 'corrected'
                      ? 'Corrected to ' +
                        ppv(f.correctedPerYear) +
                        ' a year' +
                        (f.appliedChartDate ? ' in the chart of ' + formatDate(f.appliedChartDate) : ', from the next weekly chart') +
                        '.'
                      : 'Dismissed.'}
                    {f.reply ? ' Officer reply: “' + f.reply + '”' : ''}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
