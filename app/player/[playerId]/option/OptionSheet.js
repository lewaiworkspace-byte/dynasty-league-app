'use client';

import { useState, useTransition } from 'react';
import { exerciseFifthYearOption, declineFifthYearOption } from '../../../fifth-year-option/actions';

// The option sheet's controls: Exercise or Decline, one confirm step, an
// optional note, and the result. Both buttons call the Server Actions the
// retired board used, which call exercise_fifth_year_option() /
// decline_fifth_year_option() and RETURN the database's refusal (ground rule
// 9); this file shows it verbatim and decides nothing. The buttons are drawn on
// can_decide alone, which is presentation: the functions refuse a foreign
// roster by name whatever is drawn.

function inSheet() {
  try {
    return window.name === 'edfl-sheet' && window.parent !== window;
  } catch (e) {
    return false;
  }
}

function closeOrBack(playerId) {
  if (inSheet()) {
    window.parent.postMessage({ edflSheet: 'close' }, window.location.origin);
  } else {
    window.location.href = '/player/' + playerId;
  }
}

export default function OptionSheet(props) {
  const [choice, setChoice] = useState(null); // 'exercise' | 'decline' | null
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState(null);
  const [done, setDone] = useState(null);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <div className="mpc-box">
        <p className="form-notice">{done}</p>
        <div className="mk-oc-foot">
          <button type="button" className="btn kit-cta" onClick={function () { closeOrBack(props.playerId); }}>
            Done
          </button>
        </div>
      </div>
    );
  }

  if (props.outcome) {
    return (
      <div className="mpc-box">
        <p className="pl-sm">
          {props.outcome === 'exercised'
            ? 'The option is exercised: ' + props.optionSeason + ' is part of his contract, fully guaranteed.'
            : 'The option is declined: his contract ends after ' + (props.optionSeason - 1) + '.'}{' '}
          The commissioner can reverse a decision within 96 hours of it.
        </p>
      </div>
    );
  }

  if (!props.canDecide) {
    return (
      <div className="mpc-box">
        <p className="pl-sm">Undecided. Only the team that holds him can exercise or decline the option.</p>
      </div>
    );
  }

  function confirm() {
    const action = choice;
    setFailure(null);
    startTransition(async function () {
      let res;
      try {
        res =
          action === 'exercise'
            ? await exerciseFifthYearOption(props.contractId, note)
            : await declineFifthYearOption(props.contractId, note);
      } catch (e) {
        setFailure('The request did not reach the server. Nothing was changed.');
        return;
      }
      if (!res || !res.ok) {
        setFailure((res && res.message) || 'Nothing was changed.');
        return;
      }
      setDone(
        action === 'exercise'
          ? props.playerName + ' is signed through ' + props.optionSeason + ', fully guaranteed.'
          : props.playerName + '’s option is declined. His contract ends after ' + (props.optionSeason - 1) +
              ' and can be restructured straight away.'
      );
    });
  }

  if (!choice) {
    return (
      <div className="mpc-box">
        <p className="pl-sm">
          Exercise adds {props.optionSeason} to his contract at {props.valueText}, fully guaranteed: if he is cut in{' '}
          {props.optionSeason} the whole figure stays on your cap. Decline ends his contract after{' '}
          {props.optionSeason - 1} and frees it for a restructure now.
        </p>
        <div className="mk-oc-foot">
          <button type="button" className="btn btn-secondary" onClick={function () { setChoice('decline'); }}>
            Decline
          </button>
          <button type="button" className="btn kit-cta" onClick={function () { setChoice('exercise'); }}>
            Exercise at {props.valueText}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mpc-box">
      <p className="pl-sm">
        {choice === 'exercise' ? (
          <>
            Exercise the option on <b>{props.playerName}</b>? {props.optionSeason} is added to his contract at{' '}
            <b className="v-cap">{props.valueText}</b>, fully guaranteed.
          </>
        ) : (
          <>
            Decline the option on <b>{props.playerName}</b>? His contract ends after {props.optionSeason - 1}, and the
            right to {props.optionSeason} at <b className="v-cap">{props.valueText}</b> is given up.
          </>
        )}
      </p>
      <label className="fyo-notefield">
        Note (optional, shown on his player card)
        <input
          type="text"
          value={note}
          maxLength={200}
          disabled={pending}
          onChange={function (e) {
            setNote(e.target.value);
          }}
        />
      </label>
      {failure ? <div className="form-error">{failure}</div> : null}
      <div className="mk-oc-foot">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending}
          onClick={function () {
            setChoice(null);
            setFailure(null);
          }}
        >
          Go back
        </button>
        <button
          type="button"
          className={'btn kit-cta' + (choice === 'decline' ? ' btn-danger' : '')}
          disabled={pending}
          onClick={confirm}
        >
          {pending ? 'Working…' : choice === 'exercise' ? 'Exercise at ' + props.valueText : 'Decline the option'}
        </button>
      </div>
    </div>
  );
}
