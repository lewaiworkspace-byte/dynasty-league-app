'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { answerRequest, openTalk, endTalk, answerRevisit, faWithdraw } from '../../app/agency/actions';

// THE OWNER'S OTHER MOVES on Player Agency screens (UI test batch 46, December 5, 2026):
// answering a request, starting a talk, walking away or agreeing to revisit, answering the revisit
// question after a talk ends on the limit, and pulling a first-window free-agency bid.
// Each calls one Server Action and shows the database's sentence verbatim when it refuses. Which
// answers are offered comes from the database (edfl_agency_home's "answers"), never decided here.

const ANSWER_LABEL = {
  open_talks: ['Open talks', 'Hear his number and make an offer'],
  promise: ['Promise an off-season deal', 'Talks reopen after the EDFL Bowl'],
  wait: ['Ask him to wait', 'He will be frustrated'],
  decline: ['Decline', 'He will be disgruntled'],
};

function useMove() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  function run(fn, after) {
    setMsg(null);
    start(async () => {
      const r = await fn();
      if (!r || !r.ok) { setMsg((r && r.message) || 'That did not go through.'); return; }
      if (after) after(r); else router.refresh();
    });
  }
  return { pending, msg, run, router };
}

function Refusal({ msg }) {
  return msg ? <div className="kit-notice kit-notice-bad" role="alert"><div>{msg}</div></div> : null;
}

export function RequestAnswers({ requestId, answers }) {
  const { pending, msg, run, router } = useMove();
  if (!answers || answers.length === 0) return null;
  return (
    <div className="ag-moves-wrap">
      <div className="ag-moves">
        {answers.map((a) => {
          const [label, note] = ANSWER_LABEL[a] || [a, ''];
          return (
            <button key={a} type="button" disabled={pending}
              className={'ag-move' + (a === 'open_talks' ? ' is-main' : '') + (a === 'decline' ? ' is-bad' : '')}
              onClick={() => run(() => answerRequest(requestId, a), (r) => {
                if (r.talk_id) router.push('/agency/talk/' + r.talk_id); else router.refresh();
              })}>
              <span className="ag-move-t">{label}</span>
              {note ? <span className="ag-move-n">{note}</span> : null}
            </button>
          );
        })}
      </div>
      <Refusal msg={msg} />
    </div>
  );
}

export function StartTalk({ playerId }) {
  const { pending, msg, run, router } = useMove();
  return (
    <>
      <button type="button" className="btn btn-secondary ag-start" disabled={pending}
        onClick={() => run(() => openTalk(playerId), (r) => router.push('/agency/talk/' + r.talk_id))}>
        {pending ? 'Opening…' : 'Open talks'}
      </button>
      <Refusal msg={msg} />
    </>
  );
}

export function TalkMoves({ talkId }) {
  const { pending, msg, run } = useMove();
  return (
    <div className="ag-moves-wrap">
      <div className="ag-moves-h">Your move</div>
      <div className="ag-moves">
        <button type="button" className="ag-move" disabled={pending} onClick={() => run(() => endTalk(talkId, 'revisit'))}>
          <span className="ag-move-t">Revisit later</span>
          <span className="ag-move-n">Ends this talk; talk again later, no promise</span>
        </button>
        <button type="button" className="ag-move is-bad" disabled={pending} onClick={() => run(() => endTalk(talkId, 'walk_away'))}>
          <span className="ag-move-t">Walk away</span>
          <span className="ag-move-n">Ends talks; it hurts your future talks with him</span>
        </button>
      </div>
      <Refusal msg={msg} />
    </div>
  );
}

export function RevisitAnswer({ talkId }) {
  const { pending, msg, run } = useMove();
  return (
    <div className="ag-moves-wrap">
      <div className="ag-moves-h">Talk again later?</div>
      <div className="ag-moves">
        <button type="button" className="ag-move is-main" disabled={pending} onClick={() => run(() => answerRevisit(talkId, true))}>
          <span className="ag-move-t">Agree to revisit</span>
        </button>
        <button type="button" className="ag-move" disabled={pending} onClick={() => run(() => answerRevisit(talkId, false))}>
          <span className="ag-move-t">No</span>
        </button>
      </div>
      <Refusal msg={msg} />
    </div>
  );
}

export function WithdrawBid({ marketId, bidId }) {
  const { pending, msg, run } = useMove();
  return (
    <>
      <button type="button" className="btn btn-quiet ag-withdraw" disabled={pending} onClick={() => run(() => faWithdraw(marketId, bidId))}>
        {pending ? 'Pulling…' : 'Pull my bid'}
      </button>
      <Refusal msg={msg} />
    </>
  );
}
