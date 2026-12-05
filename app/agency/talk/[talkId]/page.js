import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../../lib/agencyRead';
import { formatShortDateTime } from '../../../../lib/formatDate';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import PlayerLink from '../../../../components/PlayerLink';
import Notice from '../../../../components/ui/Notice';
import AgencyChat from '../../../../components/agency/AgencyChat';
import OfferBuilder from '../../../../components/agency/OfferBuilder';
import { TalkMoves, RevisitAnswer } from '../../../../components/agency/AgencyMoves';

export const revalidate = 0;
export const metadata = { title: 'Negotiation' };

/**
 * ONE TALK -- the contract sheet for an extension or raise talk (UI test batch 46, Dec 5, 2026).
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

export default async function TalkPage({ params }) {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/talk/' + params.talkId);

  const r = await agencyRead('edfl_agency_talk', { p_talk: params.talkId });
  const crumbs = (label) => <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Player talks', href: '/agency' }, { label }]} />;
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
      <OfferBuilder mode="talk" targetId={t.id} canSend={Boolean(t.can_offer)} blockedNote={blocked} negotiation={chat} />
    </main>
  );
}
