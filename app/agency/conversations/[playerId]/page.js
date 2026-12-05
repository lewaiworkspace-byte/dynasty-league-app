import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../../lib/agencyRead';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import PlayerLink from '../../../../components/PlayerLink';
import Notice from '../../../../components/ui/Notice';
import AgencyChat from '../../../../components/agency/AgencyChat';

export const revalidate = 0;
export const metadata = { title: 'Conversation' };

/**
 * ONE CONVERSATION -- this team's whole history with one player: every talk, offer and answer,
 * and the parting and welcome exchanges (agency_15, 15b, 15c). Read for the caller's team only.
 * UI test batch 46, December 5, 2026.
 */
export default async function ConversationPage({ params }) {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/conversations/' + params.playerId);
  const trail = (label) => <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations', href: '/agency' }, { label: 'Conversations', href: '/agency/conversations' }, { label }]} />;
  const r = await agencyRead('edfl_agency_conversation', { p_player: params.playerId });
  if (!r.ok) {
    return (<main className="page">{trail('Conversation')}<Notice tone="bad">This conversation could not be loaded. {r.message || ''}</Notice></main>);
  }
  const c = r.data;
  if (!c) {
    return (<main className="page">{trail('Conversation')}<p className="empty-note">No conversation here.</p></main>);
  }
  return (
    <main className="page ag-page">
      {trail(c.player_name)}
      <div className="ag-who">
        <div className="ag-who-main">
          <PlayerLink playerId={c.player_id} className="ag-who-name">{c.player_name}</PlayerLink>
        </div>
        <div className="ag-who-sub">{c.pos} · {c.stance}</div>
      </div>
      <div className="ag-pane">
        <AgencyChat lines={c.lines} empty="You have not talked with him yet." />
      </div>
    </main>
  );
}
