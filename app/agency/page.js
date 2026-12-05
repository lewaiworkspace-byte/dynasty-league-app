import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../lib/agencyRead';
import { formatShortDateTime, formatDate } from '../../lib/formatDate';
import Breadcrumbs from '../../components/Breadcrumbs';
import PlayerLink from '../../components/PlayerLink';
import Notice from '../../components/ui/Notice';
import { RequestAnswers, StartTalk } from '../../components/agency/AgencyMoves';

export const revalidate = 0;
export const metadata = { title: 'Contract Negotiations' };

/**
 * PLAYER TALKS -- the owner's Player Agency inbox (UI test batch 46, December 5, 2026).
 *
 * One read, edfl_agency_home(): his team's open requests (with the answers the database allows
 * in this phase), his open talks, the open free-agency markets with his own reaction and the
 * interest level, and his players with their stance in words and whether a talk can open.
 * Nothing sealed reaches this page: no ask, no draw, no reputation points.
 *
 * Gate: a login with a team. The observer and a login with no team see an explanation. Every
 * write is re-checked in the database (the switch, the team, the engine's own rules).
 */

const PHASE = { in_season: 'In season', review_period: 'Contract review period', off_season: 'Off-season' };
const KIND = { extension: 'Extension', raise: 'Raise', trade: 'Trade request' };

export default async function AgencyPage() {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency');
  const teamId = viewer.owner && viewer.owner.team_id ? viewer.owner.team_id : null;

  const crumbs = <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations' }]} />;
  if (!teamId) {
    return (
      <main className="page">
        {crumbs}
        <h1>Contract Negotiations</h1>
        <p className="empty-note">Contract negotiations belong to a team. Your login is not linked to one.</p>
      </main>
    );
  }

  const r = await agencyRead('edfl_agency_home');
  if (!r.ok || !r.data) {
    return (
      <main className="page">
        {crumbs}
        <h1>Contract Negotiations</h1>
        <Notice tone="bad">Contract negotiations could not be loaded. {r.message || ''}</Notice>
      </main>
    );
  }
  const h = r.data;
  const talkable = (h.players || []).filter((p) => !p.open_talk_id);

  return (
    <main className="page ag-page">
      {crumbs}
      <div className="ag-head">
        <h1>Contract Negotiations</h1>
        <a className="btn btn-secondary ag-head-b" href="/agency/conversations">Conversations</a>
      </div>
      <p className="subhead">
        {PHASE[h.phase] || h.phase}
        {h.clock_set ? ' · test clock ' + formatDate(h.at) : ''}
      </p>
      {!h.on ? <Notice>Contract negotiations are not switched on yet. You can look, but nothing can be sent.</Notice> : null}

      <h2 className="section-heading">Requests</h2>
      {(h.requests || []).length === 0 ? (
        <p className="ag-empty">No player is asking you for anything.</p>
      ) : (
        <ul className="ag-list">
          {h.requests.map((q) => (
            <li key={q.id} className="ag-card">
              <div className="ag-card-top">
                <PlayerLink playerId={q.player_id} className="ag-name">{q.player_name}</PlayerLink>
                <span className="ag-pos">{q.pos}</span>
                <span className="kit-chip ag-chip">{KIND[q.kind] || q.kind}</span>
              </div>
              <div className="ag-why">{q.why}</div>
              <div className="ag-meta">
                {q.stance} · asked {formatShortDateTime(q.arrived_at)}
                {q.answer_due_at ? ' · answer by ' + formatShortDateTime(q.answer_due_at) : ''}
              </div>
              {h.on ? <RequestAnswers requestId={q.id} answers={q.answers} /> : null}
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-heading">Open talks</h2>
      {(h.talks || []).length === 0 ? (
        <p className="ag-empty">No talks open.</p>
      ) : (
        <ul className="ag-list">
          {h.talks.map((t) => (
            <li key={t.id}>
              <a className="ag-row" href={'/agency/talk/' + t.id}>
                <span className="ag-row-main">
                  <span className="ag-name">{t.player_name}</span> <span className="ag-pos">{t.pos}</span>
                  <span className="ag-row-sub">
                    {KIND[t.kind] || t.kind} · {t.last_reaction ? 'last offer: ' + t.last_reaction : 'no offer yet'}
                    {t.next_offer_not_before ? ' · next offer from ' + formatShortDateTime(t.next_offer_not_before) : ''}
                  </span>
                </span>
                <span className="ag-row-go" aria-hidden="true">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-heading">Free agents</h2>
      {(h.markets || []).length === 0 ? (
        <p className="ag-empty">No free agent is on the market.</p>
      ) : (
        <ul className="ag-list">
          {h.markets.map((m) => (
            <li key={m.id}>
              <a className="ag-row" href={'/agency/fa/' + m.id}>
                <span className="ag-row-main">
                  <span className="ag-name">{m.player_name}</span> <span className="ag-pos">{m.pos}</span>
                  <span className="ag-row-sub">
                    Interest {m.interest}
                    {m.my_reaction ? ' · your bid: ' + m.my_reaction : ''}
                    {m.window_closes_at ? ' · closes ' + formatShortDateTime(m.window_closes_at) : ''}
                  </span>
                </span>
                <span className="ag-row-go" aria-hidden="true">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-heading">Your players</h2>
      <ul className="ag-list">
        {talkable.map((p) => (
          <li key={p.player_id} className="ag-prow">
            <span className="ag-row-main">
              <PlayerLink playerId={p.player_id} className="ag-name">{p.player_name}</PlayerLink>{' '}
              <span className="ag-pos">{p.pos}</span>
              <span className="ag-row-sub">{p.stance}{p.talk_block ? ' · ' + p.talk_block : ''}</span>
            </span>
            {h.on && !p.talk_block ? <StartTalk playerId={p.player_id} /> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
