'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDateTime } from '../lib/formatDate';
import { flagReview, requestExpeditedReview } from '../app/reviews/actions';

// ONE ITEM UNDER THE REVIEW PERIOD (Rule Book v3.0 7.10; December 20, 2026): a trade, an
// extension or a restructure, its clock, its flags, and the owner controls.
//
// DECIDES NOTHING. Who may flag, until when, and what a flag does are the database's
// (review_flag, review_request_expedited). The Flag button is drawn the same for every
// owner -- the transaction log renders identically for everyone (transaction-log.md) --
// and a party who presses it gets the database's refusal. `flaggable` was decided on the
// server so no client clock decides what is drawn. Expedited review is a party's control
// and is drawn only where the page already knows the viewer is a party (the trade page).
//
// Every action RETURNS its refusal; the .catch arms are for a dead network only.

const KIND_LABEL = { trade: 'Trade', extension: 'Extension', restructure: 'Restructure' };

const DECISION_LABEL = {
  window_ended: 'approved when its Review Period ended unflagged',
  expedited: 'approved early on expedited review',
  officer_approved: 'approved by an officer after a flag',
  no_ruling: 'approved because no officer ruled on the flag in time',
  officer_rejected: 'rejected by an officer after a flag',
  withdrawn: 'withdrawn',
};

function statusLine(item) {
  if (item.status === 'in_review') {
    return (
      'In review until ' + formatDateTime(item.reviewEndsAt) +
      '. It takes effect then unless an owner flags it.'
    );
  }
  if (item.status === 'flagged') {
    return (
      'Flagged. A commissioner or co-commissioner rules by ' + formatDateTime(item.rulingDueAt) +
      '. If nobody rules by then, it is approved.'
    );
  }
  if (item.status === 'failed') {
    return 'Approved, but it could not be applied: ' + (item.lastError || 'unknown error') +
      ' An officer has to look at it.';
  }
  const what = DECISION_LABEL[item.decision] || item.status;
  return what.charAt(0).toUpperCase() + what.slice(1) +
    (item.decidedAt ? ', ' + formatDateTime(item.decidedAt) : '') +
    (item.decisionReason ? '. ' + item.decisionReason : '.');
}

function chipClass(status) {
  if (status === 'approved') return 'status status-good';
  if (status === 'rejected' || status === 'failed') return 'status status-bad';
  if (status === 'cancelled') return 'status status-off';
  return 'status status-live';
}

const CHIP_LABEL = {
  in_review: 'In review',
  flagged: 'Flagged',
  approved: 'Approved',
  rejected: 'Rejected',
  failed: 'Needs an officer',
  cancelled: 'Withdrawn',
};

export default function ReviewBox(props) {
  const { item, canRequestExpedited, readOnly, link } = props;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function run(promise, ok) {
    setBusy(true);
    setError('');
    setNotice('');
    promise
      .then(function (result) {
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setNotice(ok);
        setOpen(false);
        setReason('');
        router.refresh();
      })
      .catch(function (err) {
        setError('Could not reach the server: ' + (err.message || 'unknown error'));
      })
      .finally(function () {
        setBusy(false);
      });
  }

  const isOpen = item.status === 'in_review' || item.status === 'flagged';

  return (
    <article className="rv-box">
      <header className="rv-head">
        <span className="rv-kind">{KIND_LABEL[item.kind] || item.kind}</span>
        <span className={chipClass(item.status)}>{CHIP_LABEL[item.status] || item.status}</span>
      </header>
      <p className="rv-title">
        {link ? <a href={link}>{item.title}</a> : item.title}
      </p>
      <p className="empty-note">{statusLine(item)}</p>
      {isOpen && item.expedited && (
        <p className="empty-note">
          {item.expeditedAuto
            ? 'Expedited review (Rookie Draft): an officer may approve it before the period ends.'
            : 'Expedited review requested: an officer may approve it before the period ends.'}
        </p>
      )}

      {item.flags.length > 0 && (
        <ul className="rv-flags">
          {item.flags.map(function (f) {
            return (
              <li key={f.id}>
                <strong>{f.team}</strong> flagged it {formatDateTime(f.createdAt)}: {f.reason}
              </li>
            );
          })}
        </ul>
      )}

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-notice">{notice}</div>}

      {!readOnly && isOpen && (
        <div className="action-bar">
          {item.flaggable && !open && (
            <button type="button" className="btn btn-quiet" onClick={function () { setOpen(true); setError(''); }} disabled={busy}>
              Flag for review
            </button>
          )}
          {canRequestExpedited && !item.expedited && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={function () { run(requestExpeditedReview(item.id), 'Expedited review requested.'); }}
              disabled={busy}
            >
              Request expedited review
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="trade-confirm">
          <label>
            Why should an officer look at this? Every owner will see your team and your reason.
            <textarea
              rows={3}
              value={reason}
              onChange={function (e) { setReason(e.target.value); }}
              disabled={busy}
            />
          </label>
          <div className="action-bar">
            <button
              type="button"
              className="btn"
              onClick={function () { run(flagReview(item.id, reason), 'Flagged. An officer now has to rule on it.'); }}
              disabled={busy || reason.trim().length < 10}
            >
              {busy ? 'Working…' : 'Flag it'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={function () { setOpen(false); setReason(''); }} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
