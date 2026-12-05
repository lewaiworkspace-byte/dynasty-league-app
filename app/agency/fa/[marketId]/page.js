import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../../lib/agencyRead';
import { formatShortDateTime } from '../../../../lib/formatDate';
import { formatMoney } from '../../../../lib/formatMoney';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import PlayerLink from '../../../../components/PlayerLink';
import Notice from '../../../../components/ui/Notice';
import OfferBuilder from '../../../../components/agency/OfferBuilder';
import { WithdrawBid } from '../../../../components/agency/AgencyMoves';

export const revalidate = 0;
export const metadata = { title: 'Free agent' };

/**
 * ONE FREE-AGENCY MARKET, as the owner's team sees it (UI test batch 46, December 5, 2026).
 * The owner sees his own bids, the player's reaction to each in words and the interest level
 * (Low, Medium, High) -- never the ask and never another team's bid (agency_22). Withdrawal is
 * offered only where the database says it is allowed (first window, off-season; Lewis, Dec 3).
 */

const STATUS = {
  open: 'Open: the first bid that reaches his ask starts the window',
  window: 'Window open',
  second_window: 'Second window: only the closest bidders',
  signed: 'Signed',
  no_deal: 'No deal',
};

export default async function MarketPage({ params }) {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/fa/' + params.marketId);

  const r = await agencyRead('edfl_agency_market', { p_market: params.marketId });
  const crumbs = (label) => <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations', href: '/agency' }, { label }]} />;
  if (!r.ok) {
    return (<main className="page">{crumbs('Free agent')}<Notice tone="bad">This market could not be loaded. {r.message || ''}</Notice></main>);
  }
  const m = r.data;
  if (!m) {
    return (<main className="page">{crumbs('Free agent')}<p className="empty-note">No market here.</p></main>);
  }

  const blocked = m.status === 'second_window' && !m.in_second_window
    ? 'Only the owners in the second window may bid now.'
    : m.status === 'signed' ? (m.won ? 'He signed with you.' : 'He signed elsewhere.')
    : m.status === 'no_deal' ? 'This market closed with no deal.'
    : 'Bids are not open.';

  return (
    <main className="page ag-page">
      {crumbs(m.player_name)}
      <div className="ag-who">
        <div className="ag-who-main">
          <PlayerLink playerId={m.player_id} className="ag-who-name">{m.player_name}</PlayerLink>
          <span className="kit-chip ag-chip">{m.kind === 'in_season' ? 'In-season free agent' : 'Free agent'}</span>
        </div>
        <div className="ag-who-sub">
          {m.pos} · {STATUS[m.status] || m.status}
          {m.window_closes_at ? ' · closes ' + formatShortDateTime(m.window_closes_at) : ''} · interest {m.interest}
        </div>
      </div>

      {m.my_bid ? (
        <div className="ag-mybid">
          <div>
            <div className="ag-mybid-h">Your bid · {m.my_bid.reaction}</div>
            <div className="ag-mybid-sub">
              {m.my_bid.years} {m.my_bid.years === 1 ? 'year' : 'years'} · {formatMoney(m.my_bid.total)} · {m.my_bid.ppv} PPV
              {m.my_bid.entry_ppv ? ' · no lower than ' + m.my_bid.entry_ppv + ' PPV' : ''}
            </div>
          </div>
          {m.can_withdraw ? <WithdrawBid marketId={m.id} bidId={m.my_bid.id} /> : null}
        </div>
      ) : null}

      <OfferBuilder mode="fa" targetId={m.id} canSend={Boolean(m.can_bid)} blockedNote={blocked}
        startTerms={m.my_bid ? m.my_bid.terms : null} />

      {(m.history || []).length > 1 ? (
        <>
          <h2 className="section-heading">Your bids</h2>
          <ul className="ag-list">
            {m.history.map((b, i) => (
              <li key={i} className="ag-prow">
                <span className="ag-row-main">
                  {b.years} {b.years === 1 ? 'year' : 'years'} · {formatMoney(b.total)} · {b.ppv} PPV
                  <span className="ag-row-sub">{b.reaction}{b.withdrawn ? ' · pulled' : ''} · {formatShortDateTime(b.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </main>
  );
}
