import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../lib/agencyRead';
import { formatShortDateTime } from '../../../lib/formatDate';
import Breadcrumbs from '../../../components/Breadcrumbs';
import Notice from '../../../components/ui/Notice';

export const revalidate = 0;
export const metadata = { title: 'Conversations' };

/**
 * CONVERSATIONS -- a phone-contacts list of every player this team has talked with or moved
 * (Lewis, Dec 5: every negotiation stays saved for the owner's team for good, even after the
 * player leaves; no other team sees it). edfl_agency_contacts() reads the caller's team only.
 * UI test batch 46, December 5, 2026.
 */
export default async function ConversationsPage() {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/conversations');
  const crumbs = <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations', href: '/agency' }, { label: 'Conversations' }]} />;
  if (!viewer.owner || !viewer.owner.team_id) {
    return (<main className="page">{crumbs}<h1>Conversations</h1><p className="empty-note">Conversations belong to a team. Your login is not linked to one.</p></main>);
  }
  const r = await agencyRead('edfl_agency_contacts');
  if (!r.ok) {
    return (<main className="page">{crumbs}<h1>Conversations</h1><Notice tone="bad">Conversations could not be loaded. {r.message || ''}</Notice></main>);
  }
  const list = r.data || [];
  return (
    <main className="page ag-page">
      {crumbs}
      <h1>Conversations</h1>
      {list.length === 0 ? (
        <p className="ag-empty">No conversations yet.</p>
      ) : (
        <ul className="ag-list ag-contacts">
          {list.map((c) => (
            <li key={c.player_id}>
              <a className="ag-row" href={'/agency/conversations/' + c.player_id}>
                <span className="ag-av" aria-hidden="true">{initials(c.player_name)}</span>
                <span className="ag-row-main">
                  <span className="ag-name">{c.player_name}</span> <span className="ag-pos">{c.pos}</span>
                  <span className="ag-row-sub">
                    {c.talk_open ? 'Talk open · ' : ''}{c.on_this_team ? 'On your team' : 'Not on your team'} · {formatShortDateTime(c.last_at)}
                  </span>
                </span>
                <span className="ag-row-go" aria-hidden="true">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
