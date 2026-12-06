import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../../lib/agencyRead';
import { formatShortDateTime } from '../../../../lib/formatDate';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import PlayerLink from '../../../../components/PlayerLink';
import Notice from '../../../../components/ui/Notice';
import { formatMoney } from '../../../../lib/formatMoney';
import AgencyChat, { LineText } from '../../../../components/agency/AgencyChat';
import OfferBuilder from '../../../../components/agency/OfferBuilder';
import { TalkMoves, RevisitAnswer } from '../../../../components/agency/AgencyMoves';

export const revalidate = 0;
export const metadata = { title: 'Negotiation' };

/**
 * ONE TALK -- the contract sheet for an extension or raise talk (UI test batches 46 and 47, Dec 5, 2026).
 * Option C of the contract actions canvas, with Lewis's Dec 5 ruling: Negotiation is the first tab.
 * edfl_agency_talk() returns the talk only to the team it belongs to (another team gets null,
 * shown here as not found, worded so it does not say whether the talk exists). The agent's lines
 * are the database's words; no sealed figure reaches the page.
 */

const KIND = { extension: 'Extension', raise: 'Raise' };
const ENDING = {
  deal: 'He signed.', offer_limit: 'Talks ended: offer limit reached.', offensively_low: 'Talks ended: offensively low offer.',
  owner_ended: 'You walked away.', agreed_to_revisit: 'You agreed to revisit later.', lapsed: 'Talks lapsed.',
  owner_withdrew: 'You withdrew your offer.',
};

/**
 * The contract the deal wrote (agency_24, Lewis's Dec 5 ruling: written automatically through the
 * league's normal checks). Every figure is the database's own: contract_year_computed's cap and PPV.
 * Money as ledger facts (formatMoney); PPV a bare number.
 */
function SignedContract({ c }) {
  const years = c.years || [];
  return (
    <section className="ag-deal ag-signed" aria-label="His new contract">
      <div className="ag-signed-h">His new contract</div>
      <div className="ag-deal-sub">
        {c.total_years} {c.total_years === 1 ? 'year' : 'years'} from {c.start_year}
        {Number(c.signing_bonus) > 0 ? ' · signing bonus ' + formatMoney(c.signing_bonus) : ''}
      </div>
      <div className="ag-signed-scroll">
        <table className="ledger ag-signed-t">
          <thead>
            <tr><th scope="col">Season</th><th scope="col">Guaranteed</th><th scope="col">Not guaranteed</th><th scope="col">Bonus</th><th scope="col">Cap</th><th scope="col">PPV</th></tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.season}>
                <th scope="row">{y.season}</th>
                <td>{formatMoney(y.guaranteed)}</td>
                <td>{formatMoney(y.non_guaranteed)}</td>
                <td>{formatMoney(y.bonus)}</td>
                <td>{formatMoney(y.cap)}</td>
                <td>{Math.round(Number(y.ppv))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PlayerLink playerId={c.player_id} className="ag-signed-link">Open his player card</PlayerLink>
    </section>
  );
}

/**
 * WHERE IT STANDS (Lewis, Dec 5 11:50 PM ET: "the player's current ask or the owner's last offer
 * needs to be on the page"). Drawn on the Length and Money tabs. His ask is the agent's latest stated
 * position, verbatim (edfl_agency_talk 'standing.ask', a demand or a comparable line); the last offer
 * is the owner's own terms with the database's total, PPV and share. No sealed figure.
 */
/**
 * COUNTER OFFERS LEFT (Lewis, Dec 6, 6:49 PM ET, replacing the patience bar and its mockups): an owner gets a first
 * offer and up to three counters. One chip per counter left; a used counter's chip disappears (no hollow or grey
 * chip). Low offers are not tracked here: the agent warns in the conversation. Figures are
 * edfl_agency_talk().counters, the engine's own count.
 */
function Counters({ c }) {
  if (!c || !(Number(c.total) > 0)) return null;
  const left = Math.max(0, Number(c.left) || 0);
  return (
    <section className="ag-ctr" aria-label={'Counter offers left: ' + left}>
      <div className="ag-stand-h">{c.first_made ? 'Counter offers left' : 'After your first offer, counter offers'}</div>
      <div className="ag-ctr-row">
        {Array.from({ length: left }, (_, i) => <span key={i} className="ag-ctr-chip" aria-hidden="true" />)}
        <span className="ag-ctr-n">{left}</span>
      </div>
    </section>
  );
}

/** After he walks: one last offer (Lewis, Dec 6, 6:53 PM ET: it signs only at 125% of his ask or more). */
function LastOfferNote({ lo }) {
  if (!lo || !lo.can) return null;
  return (
    <div className="kit-notice ag-last">
      <div>He walked. You get one last offer. To bring him back it must be worth at least {lo.premium_pct}% of his ask; if it falls short, talks are over.</div>
    </div>
  );
}

function Standing({ s, patience }) {
  const ask = s && s.ask;
  const last = s && s.last_offer;
  if (!ask && !last && !patience) return null;
  return (
    <section className="ag-stand" aria-label="Where it stands">
      {patience}
      {ask ? (
        <div className="ag-stand-r">
          <div className="ag-stand-h">His ask</div>
          <div className="ag-stand-t"><LineText line={ask} /></div>
        </div>
      ) : null}
      {last ? (
        <div className="ag-stand-r">
          <div className="ag-stand-h">Your last offer{last.reaction ? ' · ' + last.reaction : ''}{last.withdrawn ? ' · withdrawn' : ''}</div>
          <div className="ag-stand-t">
            {last.years} {last.years === 1 ? 'year' : 'years'} · {formatMoney(last.total)} · {last.ppv} PPV · {last.guaranteed_share}% guaranteed
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default async function TalkPage({ params }) {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/talk/' + params.talkId);

  const r = await agencyRead('edfl_agency_talk', { p_talk: params.talkId });
  const crumbs = (label) => <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations', href: '/agency' }, { label }]} />;
  if (!r.ok) {
    return (<main className="page">{crumbs('Negotiation')}<Notice tone="bad">This talk could not be loaded. {r.message || ''}</Notice></main>);
  }
  const t = r.data;
  if (!t) {
    return (<main className="page">{crumbs('Negotiation')}<p className="empty-note">No talk of yours here.</p></main>);
  }

  const open = !t.closed_at;
  const chat = (
    <>
      <AgencyChat lines={t.lines} />
      {open ? <Counters c={t.counters} /> : <LastOfferNote lo={t.last_offer} />}
      {open ? <TalkMoves talkId={t.id} /> : null}
      {!open && t.can_answer_revisit ? <RevisitAnswer talkId={t.id} /> : null}
    </>
  );
  const blocked = !open
    ? ENDING[t.ending] || 'Talks ended.'
    : t.next_offer_not_before
      ? 'Next offer no sooner than ' + formatShortDateTime(t.next_offer_not_before) + '.'
      : 'Offers are not open.';

  return (
    <main className="page ag-page">
      {crumbs(t.player_name)}
      <div className="ag-who">
        <div className="ag-who-main">
          <PlayerLink playerId={t.player_id} className="ag-who-name">{t.player_name}</PlayerLink>
          <span className="kit-chip ag-chip">{KIND[t.kind] || t.kind}</span>
        </div>
        <div className="ag-who-sub">{t.pos} · {t.stance} · opened {formatShortDateTime(t.opened_at)}</div>
      </div>
      {t.contract ? <SignedContract c={{ ...t.contract, player_id: t.player_id }} /> : null}
      <OfferBuilder mode="talk" targetId={t.id} lastOffer={Boolean(!open && t.last_offer && t.last_offer.can)}
        canSend={Boolean(t.can_offer || (!open && t.last_offer && t.last_offer.can))} blockedNote={blocked} negotiation={chat}
        standing={<Standing s={t.standing} patience={open ? <Counters c={t.counters} /> : <LastOfferNote lo={t.last_offer} />} />}
        startTerms={t.standing && t.standing.last_offer ? t.standing.last_offer.terms : null} />
    </main>
  );
}
