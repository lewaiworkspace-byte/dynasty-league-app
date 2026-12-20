'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ReviewBox from '../../../components/ReviewBox';
import { formatDateTime } from '../../../lib/formatDate';
import { ruleOnReview, answerPlayerValueFlag } from '../../reviews/actions';

// The officer controls for the Reviews desk. DECIDES NOTHING: whether this officer may
// rule on this item, and whether an unflagged item may be approved early, are
// review_rule()'s; its refusal is shown verbatim. Every action RETURNS its refusal; the
// .catch arms are for a dead network only.

function RuleControls(props) {
  const { item } = props;
  const router = useRouter();
  const [mode, setMode] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flagged = item.status === 'flagged' || item.status === 'failed';
  const expeditable = item.status === 'in_review' && item.expedited;
  if (!flagged && !expeditable) {
    return (
      <p className="empty-note">
        Not flagged and no expedited review requested: it is approved automatically at{' '}
        {formatDateTime(item.reviewEndsAt)}.
      </p>
    );
  }

  function submit(approve) {
    setBusy(true);
    setError('');
    setNotice('');
    ruleOnReview(item.id, approve, reason)
      .then(function (result) {
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setNotice(approve ? 'Approved and applied.' : 'Rejected.');
        setMode('');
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

  return (
    <div className="trade-confirm">
      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-notice">{notice}</div>}
      {mode === '' && (
        <div className="action-bar">
          <button type="button" className="btn" onClick={function () { setMode('approve'); }} disabled={busy}>
            Approve
          </button>
          {flagged && (
            <button type="button" className="btn btn-quiet" onClick={function () { setMode('reject'); }} disabled={busy}>
              Reject
            </button>
          )}
        </div>
      )}
      {mode !== '' && (
        <>
          <label>
            {mode === 'approve'
              ? 'Note for the record (optional; it appears in the Action Log)'
              : 'Reason for rejecting (at least 10 characters; every owner sees it)'}
            <textarea rows={3} value={reason} onChange={function (e) { setReason(e.target.value); }} disabled={busy} />
          </label>
          <div className="action-bar">
            <button
              type="button"
              className={mode === 'approve' ? 'btn' : 'btn btn-danger'}
              onClick={function () { submit(mode === 'approve'); }}
              disabled={busy || (mode === 'reject' && reason.trim().length < 10)}
            >
              {busy ? 'Working…' : mode === 'approve' ? 'Approve and apply now' : 'Reject'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={function () { setMode(''); setReason(''); }} disabled={busy}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function PvcControls(props) {
  const { flag } = props;
  const router = useRouter();
  const [mode, setMode] = useState('');
  const [value, setValue] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function submit(correct) {
    setBusy(true);
    setError('');
    answerPlayerValueFlag(flag.id, correct, correct ? Number(value) : null, reply)
      .then(function (result) {
        if (!result.ok) {
          setError(result.message);
          return;
        }
        router.refresh();
      })
      .catch(function (err) {
        setError('Could not reach the server: ' + (err.message || 'unknown error'));
      })
      .finally(function () {
        setBusy(false);
      });
  }

  return (
    <div className="trade-confirm">
      {error && <div className="form-error">{error}</div>}
      {mode === '' && (
        <div className="action-bar">
          <button type="button" className="btn" onClick={function () { setMode('correct'); }} disabled={busy}>Correct the value</button>
          <button type="button" className="btn btn-quiet" onClick={function () { setMode('dismiss'); }} disabled={busy}>Dismiss</button>
        </div>
      )}
      {mode === 'correct' && (
        <label>
          New per-year value (PPV), used in the next weekly chart
          <input type="number" min="1" step="1" value={value} onChange={function (e) { setValue(e.target.value); }} disabled={busy} />
        </label>
      )}
      {mode !== '' && (
        <>
          <label>
            Reply the owner will see (at least 10 characters)
            <textarea rows={3} value={reply} onChange={function (e) { setReply(e.target.value); }} disabled={busy} />
          </label>
          <div className="action-bar">
            <button
              type="button"
              className="btn"
              onClick={function () { submit(mode === 'correct'); }}
              disabled={busy || reply.trim().length < 10 || (mode === 'correct' && !(Number(value) > 0))}
            >
              {busy ? 'Working…' : mode === 'correct' ? 'Correct and reply' : 'Dismiss and reply'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={function () { setMode(''); }} disabled={busy}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}

export default function ReviewDesk(props) {
  const { items, pvcFlags, canAnswerPvc } = props;
  return (
    <>
      <h2 className="section-heading">Trades, extensions and restructures ({items.length})</h2>
      {items.length === 0 ? (
        <p className="empty-note">Nothing is in its Review Period.</p>
      ) : (
        items.map(function (item) {
          return (
            <section key={item.id} className="rv-section">
              <ReviewBox item={item} readOnly link={item.tradeId ? '/trades/' + item.tradeId : null} />
              <RuleControls item={item} />
            </section>
          );
        })
      )}

      <h2 className="section-heading">Player Value Chart flags ({pvcFlags.length})</h2>
      {pvcFlags.length === 0 ? (
        <p className="empty-note">No open flags.</p>
      ) : (
        pvcFlags.map(function (f) {
          return (
            <section key={f.id} className="rv-box">
              <p className="rv-title">
                <a href={'/player/' + f.playerId}>{f.player}</a>
                {f.position ? ' · ' + f.position : ''} — <span className="v-ppv">{f.flaggedPerYear}</span> per year,{' '}
                <span className="v-ppv">{f.flaggedTotal}</span> total
              </p>
              <p className="empty-note">
                <strong>{f.team}</strong>, {formatDateTime(f.createdAt)}: {f.comment}
              </p>
              <p className="empty-note">Answer due {formatDateTime(f.answerDueAt)}.</p>
              {canAnswerPvc ? (
                <PvcControls flag={f} />
              ) : (
                <p className="empty-note">The commissioner or a co-commissioner answers Player Value flags.</p>
              )}
            </section>
          );
        })
      )}
    </>
  );
}
