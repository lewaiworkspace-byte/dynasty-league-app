import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { formatShortDateTime } from '../../../../lib/formatDate';
import { loadOfferSheet } from '../../../free-agency/actions';
import { RosterFace } from '../../../team/[teamId]/RosterList';
import OfferSheet from './OfferSheet';

// A window closes on a wall clock and an offer is sealed per viewer -- never cache.
export const revalidate = 0;
export const metadata = { title: 'Make an offer' };

// THE OFFER SHEET (Option C, December 3, 2026). One page for an in-season free
// agency offer and a poach bid. The Players screen, the Watchlist, both player
// cards and both boards link here with a plain anchor, and SheetHost opens it
// in the pop-up sheet (ui-patterns.md); opened on its own it is an ordinary
// page. It replaced /free-agency?offer=<id> and /poaching?bid=<id>, which
// loaded the whole board to show one form; both now redirect here.
//
// TWO LAYERS, LIKE EVERY OWNER PAGE: this gate and submitOffer's own
// getCurrentTeamOwner() check, and behind both the database. The observer
// sees the player and no form.
//
// ONE LOADER, loadOfferSheet in app/free-agency/actions.js, reads everything
// in at most three short rounds. Nothing here decides a rule: which form to
// draw is the same reading the boards made, and submit_fa_offer decides again.
export default async function OfferPage({ params }) {
  const { playerId } = params;
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/players/offer/' + playerId);

  const state = await loadOfferSheet(playerId);
  if (!state.ok) {
    return (
      <main className="page mpc-page">
        <h1 className="mpc-name">Make an offer</h1>
        <div className="form-error">{state.message}</div>
      </main>
    );
  }

  const d = state.data;
  const p = d.player;
  const poach = d.poach;
  const tag = poach ? (poach.isMine ? 'Keep bid' : 'Poach bid') : 'Free agent offer';
  const meta =
    (p.position || '—') +
    ' · ' +
    (p.nfl_team || 'FA') +
    ' · ' +
    (poach
      ? (poach.isMine ? 'your practice squad' : poach.teamName + '’s practice squad') +
        (poach.contractType === 'rookie' ? ' · rookie deal' : '')
      : d.mode === 'none'
      ? 'under contract'
      : 'free agent');

  // What stands in the way of a form, in the board's words.
  let why = null;
  if (d.mode === 'none') {
    why = p.full_name + ' holds a contract, so there is nothing to offer on. A trade is the way to him.';
  } else if (d.readOnly) {
    why = 'Only a team owner can make an offer.';
  } else if (d.blocked) {
    const b = d.blocked;
    if (b.status === 'grace') {
      why = 'He is just back from the active roster and cannot be poached until ' + formatShortDateTime(b.until) + ' (rule 5.17(m)).';
    } else if (b.status === 'closed' || b.status === null) {
      why = 'Poaching is not open, so he cannot be bid on right now. The Poaching page says when it opens.';
    } else if (b.status === 'Your player') {
      why = 'He is on your practice squad. You can bid to keep him once another team opens a window on him.';
    } else {
      why = b.status + '. He cannot be bid on right now.';
    }
  }

  const exemptLive = d.firstOfferExemptionActive && d.firstOfferUntil && new Date(d.firstOfferUntil).getTime() > Date.now();

  return (
    <main className="page mpc-page mk-oc-page">
      <div className="mpc-head">
        <RosterFace big sleeperId={p.sleeper_player_id} name={p.full_name} />
        <div>
          <div className="mk-oc-namerow">
            <h1 className="mpc-name">{p.full_name}</h1>
            <span className="mk-oc-tag">{tag}</span>
          </div>
          <div className="mpc-meta">{meta}</div>
        </div>
      </div>

      {why ? (
        <div className="mpc-box">
          <p className="pl-sm">{why}</p>
        </div>
      ) : (
        <OfferSheet
          season={d.season}
          player={p}
          poach={poach}
          weightRows={d.weightRows}
          wireLive={d.wireLive}
          signsInstantly={Boolean(!poach && exemptLive && !p.hasPriorContract)}
          firstOfferUntil={d.firstOfferUntil}
          taxiReturning={d.taxiReturning}
          taxiRoom={d.taxiRoom}
          standing={d.standing}
          window={d.window}
        />
      )}
    </main>
  );
}
