'use client';

import { useState, useTransition } from 'react';
import { submitClaim, submitUnsignedClaim } from '../../../waivers/actions';
import { reliefText } from '../../../waivers/WaiverBoard';
import { formatShortDateTime } from '../../../../lib/formatDate';

// The claim sheet's form: today's "Cut this player if I win" choice, the box
// the owner must tick (Lewis, Nov 11; wording read back against Rule Book
// 5.15(i) and agreed), and Submit. It submits through the Waiver Wire page's
// own Server Action (submitClaim -> submit_waiver_claim), which decides
// everything and returns its refusal verbatim. Submit stays off until the box
// is ticked: that is the presentation Lewis asked for, not a gate.

function inSheet() {
  try {
    return window.name === 'edfl-sheet' && window.parent !== window;
  } catch (e) {
    return false;
  }
}

function closeOrBack() {
  if (inSheet()) {
    window.parent.postMessage({ edflSheet: 'close' }, window.location.origin);
  } else {
    window.location.href = '/players?view=waivers';
  }
}

// 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th, 21st.
function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

export default function ClaimSheet(props) {
  const [cut, setCut] = useState(props.existingCut || '');
  const [ack, setAck] = useState(false);
  const [failure, setFailure] = useState(null);
  const [done, setDone] = useState(null);
  const [pending, startTransition] = useTransition();
  const roster = props.roster || [];

  function onSubmit() {
    setFailure(null);
    startTransition(async function () {
      const res = props.unsigned
        ? await submitUnsignedClaim(props.playerId, cut || null)
        : await submitClaim(props.placementId, cut || null);
      if (!res || !res.ok) {
        setFailure(res && res.message ? res.message : 'The claim could not be placed.');
        return;
      }
      setDone(
        (props.alreadyClaimed ? 'Your claim on ' : 'Claim on ') +
          props.playerName +
          (props.alreadyClaimed ? ' is updated.' : ' is in.') +
          ' Order or withdraw your claims on the Waiver Wire page until the run.'
      );
    });
  }

  if (done) {
    return (
      <div className="mpc-box">
        <p className="form-notice">{done}</p>
        <div className="mk-oc-foot">
          <a className="btn btn-secondary" href="/waivers" target="_top">
            Your claims
          </a>
          <button type="button" className="btn kit-cta" onClick={closeOrBack}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mpc-box">
      {props.alreadyClaimed ? (
        <p className="pl-sm">You already have a claim on him. Submitting again updates its cut choice.</p>
      ) : null}
      <label className="pl-fl" htmlFor="pl-cut">
        Cut this player if I win
      </label>
      <select
        id="pl-cut"
        className="pl-select"
        value={cut}
        disabled={pending}
        onChange={function (e) {
          setCut(e.target.value);
        }}
      >
        <option value="">Nobody</option>
        {roster.map(function (r) {
          return (
            <option key={r.id} value={r.id}>
              {r.name + (r.position ? ' (' + r.position + ')' : '') + reliefText(r.capRelief)}
            </option>
          );
        })}
      </select>

      <label className="pl-ack" htmlFor="pl-ack">
        <input
          id="pl-ack"
          type="checkbox"
          checked={ack}
          disabled={pending}
          onChange={function (e) {
            setAck(e.target.checked);
          }}
        />
        {props.unsigned || props.ackText ? (
          // PW-1: the database's own sentence (edfl_unsigned_claim_terms.ack, or
          // edfl_nothing_left_claim_terms.ack for a cut player with nothing left).
          <span>{props.ackText}</span>
        ) : (
          <span>
            If I win this claim, I take on his salary from the waive onward, including the full week I get him. His
            signing bonus stays with {props.waivedBy}.
          </span>
        )}
      </label>

      {failure ? <div className="form-error">{failure}</div> : null}

      {/* Option C (December 3, 2026): the priority note. The rank is the one the
          run will use (waiverPriorityArgs, waivers.md), read by loadWaiverState. */}
      <p className="pl-sm">
        {(props.priority ? 'Your priority is ' + ordinal(props.priority.rank) + '. ' : '') +
          'Claims are sealed until the run' +
          (props.runAt ? ', ' + formatShortDateTime(props.runAt) : '') +
          '. You can withdraw or reorder this claim until then.'}
      </p>
      <div className="mk-oc-foot">
        <button type="button" className="btn btn-secondary" onClick={closeOrBack} disabled={pending}>
          Cancel
        </button>
        <button type="button" className="btn kit-cta" onClick={onSubmit} disabled={!ack || pending}>
          {pending ? 'Submitting…' : 'Submit claim'}
        </button>
      </div>
    </div>
  );
}
