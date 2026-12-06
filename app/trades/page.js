import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import { formatDateTime } from '../../lib/formatDate';
import { fetchAllRows } from '../../lib/fetchAllRows';
import DiscardDraftButton from './DiscardDraftButton';
import TradeBlockList from './TradeBlockList';
import TeamDisc from '../../components/TeamDisc';
import TradeIconButton from '../../components/TradeIconButton';
import {
  tradeStatusLabel,
  tradeStatusClass,
  tradeSection,
  SECTION_AWAITING_YOU,
  SECTION_YOUR_DRAFTS,
  SECTION_IN_FLIGHT,
  SECTION_COMPLETED,
} from '../../lib/tradeStatus';

export const revalidate = 0;

export const metadata = { title: 'Trades' };

// VISIBILITY IS DECIDED BY RLS, NOT HERE. Commissioner ruling of September 3,
// 2026: an offer is visible only to the teams party to it until every party
// has accepted; from acceptance onward (accepted / executed / vetoed /
// reversed) it is visible to any signed-in owner. Drafts stay proposer-only.
// Declined and cancelled offers stay between the owners who exchanged them.
// The commissioner and co-commissioner get NO special read on proposals --
// both are competing owners, and there is nothing to approve until every
// party has agreed. can_view_trade() in the database is the single judge, so
// this page needs no visibility filtering of its own -- do not add any.

// The list is a ledger a human scrolls, so it is BOUND-AND-WARN: an explicit
// range plus a visible notice at the cap. Parties and assets are different --
// they describe the rows already on screen, and a truncated asset list would
// silently mis-state what a trade contains. Those page until exhausted.
const TRADE_LIMIT = 200;

function describePick(pick) {
  if (!pick) return 'Draft pick';
  return String(pick.season_year) + ' round ' + String(pick.round);
}

// THE TRADE CARDS -- Trades rework (UI test, December 2026; Lewis's "Trades
// rework (Sleeper layout)" canvas, after Sleeper's trade block / active trades /
// history screen). Each trade is a card: the teams, what each one gets, its
// status. An offer awaiting this owner carries Review and Counter. The ledger
// table this replaced broke between team names on a phone (batch 3); a card
// has no table to widen, and each name still sits in its own nowrap span.
function assetLabel(a, players, picks) {
  if (a.asset_type === 'player') return players[a.player_id] || 'A player';
  const k = picks[a.draft_pick_id];
  return k ? describePick(k) + ' pick' : 'A draft pick';
}

function TradeCard({ trade, teamNames, teamAbbrevs, parties, assets, players, picks, myTeamId, kind, showDiscard }) {
  const teamIds = (parties || []).map(function (p) { return p.team_id; });
  const gets = {};
  teamIds.forEach(function (t) { gets[t] = []; });
  (assets || []).forEach(function (a) {
    if (!gets[a.to_team_id]) gets[a.to_team_id] = [];
    gets[a.to_team_id].push(assetLabel(a, players, picks));
  });
  const awaiting = (parties || []).filter(function (p) { return !p.accepted_at && !p.declined_at; }).length;
  const when = trade.executed_at || trade.effective_at || trade.proposed_at || trade.created_at;
  const others = teamIds.filter(function (t) { return t !== myTeamId; });
  const lead = kind === 'incoming' ? trade.proposing_team_id : others[0];
  const isMineParty = myTeamId && teamIds.indexOf(myTeamId) >= 0;
  const order = isMineParty ? [myTeamId].concat(others) : teamIds;

  return (
    <article className={'trh-card is-' + kind}>
      <header className="trh-card-h">
        {kind === 'incoming' ? (
          <span className="trh-dir">
            <TeamDisc className="tdk-disc" abbrev={teamAbbrevs[lead]} fallback="?" />
            <span>
              <b className="trade-team">Offer from {teamNames[lead] || 'another team'}</b>
              <span className="trh-sm">{others.length + 1}-way trade · sent {formatDateTime(when)}</span>
            </span>
          </span>
        ) : (
          <span className="trh-dir">
            <span className="trh-sm">{formatDateTime(when)} · {teamIds.length}-way</span>
          </span>
        )}
        <span className={tradeStatusClass(trade.status)}>
          {kind === 'incoming' ? 'Needs you' : tradeStatusLabel(trade.status)}
        </span>
      </header>
      <div className="trh-gets">
        {order.map(function (t) {
          return (
            <div className="trh-side" key={t}>
              <span className="trh-who">
                {t === myTeamId ? 'You get' : <><span className="trade-team">{teamNames[t] || 'Unknown team'}</span> gets</>}
              </span>
              <span className="trh-what">{(gets[t] || []).length ? gets[t].join(', ') : 'Nothing'}</span>
            </div>
          );
        })}
      </div>
      {trade.status === 'proposed' && awaiting > 0 && kind !== 'incoming' ? (
        <p className="trh-sm trh-pad">{awaiting} still to accept</p>
      ) : null}
      {(trade.status === 'vetoed' || trade.status === 'declined' || trade.status === 'cancelled') && trade.resolution_reason ? (
        <p className="trh-sm trh-pad">
          {trade.status === 'vetoed' ? 'Vetoed: ' : trade.status === 'declined' ? 'Declined: ' : ''}
          {trade.resolution_reason}
        </p>
      ) : null}
      <div className="trh-acts">
        {kind === 'incoming' ? (
          <>
            <a className="btn" href={'/trades/' + trade.id}>Review</a>
            <a className="btn btn-quiet" href={'/trades/new?counter=' + trade.id}>Counter</a>
          </>
        ) : (
          <a className="btn btn-quiet" href={'/trades/' + trade.id}>{kind === 'draft' ? 'Open draft' : 'Details'}</a>
        )}
        {showDiscard ? <DiscardDraftButton tradeId={trade.id} /> : null}
      </div>
    </article>
  );
}

function CardSection({ title, trades, kind, showDiscard, empty, ...rest }) {
  if (trades.length === 0 && !empty) return null;
  return (
    <section className="trh-sec">
      <h2 className="section-heading">
        {title}{trades.length ? ' (' + trades.length + ')' : ''}
      </h2>
      {trades.length === 0 ? <p className="empty-note">{empty}</p> : null}
      <div className="trh-cards">
        {trades.map(function (t) {
          return <TradeCard key={t.trade.id} trade={t.trade} kind={kind} showDiscard={showDiscard} {...t.extra} {...rest} />;
        })}
      </div>
    </section>
  );
}

export default async function TradesPage() {
  // READ-ONLY OBSERVER (October 6, 2026): a registered observer login may read this
  // page as well as an owner. getCurrentViewer() in lib/getCurrentTeamOwner.js says why
  // the gate, and only the gate, widens; every write on the page still refuses it.
  // An observer is a party to nothing, so myTeamId is null for him and every trade
  // sorts as it would for an owner not involved in it.
  const viewer = await getCurrentViewer();
  const me = viewer.owner;
  if (!me && !viewer.observer) redirect('/login?next=/trades');
  const myTeamId = me ? me.team_id : null;

  const supabase = await createSupabaseServerClient();

  // The trade block and the interest in your players (Trades rework, test
  // database): read beside the trades, not after them. Each is a panel's whole
  // content, so a failed read is shown in place of its panel (ui-patterns.md).
  const [
    { data: trades, error: tradesError },
    { data: blockRows, error: blockError },
    { data: myInterest, error: interestError },
    { data: config },
  ] = await Promise.all([
    supabase
      .from('trades')
      .select(
        'id, season_year, status, proposed_by, proposing_team_id, note, proposed_at, effective_at, executed_at, resolution_reason, trade_window, created_at'
      )
      .order('created_at', { ascending: false })
      .range(0, TRADE_LIMIT - 1),
    supabase.rpc('edfl_trade_block_rows'),
    me ? supabase.rpc('edfl_my_trade_interest') : Promise.resolve({ data: [], error: null }),
    supabase.from('league_config').select('current_season_year').eq('id', true).maybeSingle(),
  ]);

  if (tradesError) {
    return (
      <main className="page">
        <p className="page-actions"><a href="/">&larr; Home</a></p>
        <h1>Trades</h1>
        <p className="form-error">Couldn&apos;t load trades: {tradesError.message}</p>
      </main>
    );
  }

  const tradeList = trades || [];
  const ids = tradeList.map(function (t) {
    return t.id;
  });

  let parties = [];
  let assets = [];
  if (ids.length > 0) {
    const partiesResult = await fetchAllRows(function () {
      return supabase
        .from('trade_parties')
        .select('id, trade_id, team_id, accepted_at, declined_at')
        .in('trade_id', ids);
    }, 'id');
    const assetsResult = await fetchAllRows(function () {
      return supabase
        .from('trade_assets')
        .select('id, trade_id, asset_type, contract_id, player_id, draft_pick_id, from_team_id, to_team_id')
        .in('trade_id', ids);
    }, 'id');
    parties = partiesResult.rows;
    assets = assetsResult.rows;
  }

  const playerIds = Array.from(
    new Set(
      assets
        .map(function (a) {
          return a.player_id;
        })
        .filter(Boolean)
    )
  );
  const pickIds = Array.from(
    new Set(
      assets
        .map(function (a) {
          return a.draft_pick_id;
        })
        .filter(Boolean)
    )
  );

  const [{ data: teams }, { data: playerRows }, { data: pickRows }] = await Promise.all([
    supabase.from('teams').select('id, name, abbrev'),
    playerIds.length > 0
      ? supabase.from('players').select('id, full_name').in('id', playerIds)
      : Promise.resolve({ data: [] }),
    pickIds.length > 0
      ? supabase.from('draft_picks').select('id, season_year, round').in('id', pickIds)
      : Promise.resolve({ data: [] }),
  ]);

  const teamNames = {};
  const teamAbbrevs = {};
  (teams || []).forEach(function (t) {
    teamNames[t.id] = t.name;
    teamAbbrevs[t.id] = t.abbrev;
  });
  const players = {};
  (playerRows || []).forEach(function (p) {
    players[p.id] = p.full_name;
  });
  const picks = {};
  (pickRows || []).forEach(function (p) {
    picks[p.id] = p;
  });

  const partiesByTrade = {};
  parties.forEach(function (p) {
    if (!partiesByTrade[p.trade_id]) partiesByTrade[p.trade_id] = [];
    partiesByTrade[p.trade_id].push(p);
  });
  const assetsByTrade = {};
  assets.forEach(function (a) {
    if (!assetsByTrade[a.trade_id]) assetsByTrade[a.trade_id] = [];
    assetsByTrade[a.trade_id].push(a);
  });

  const buckets = {};
  buckets[SECTION_AWAITING_YOU] = [];
  buckets[SECTION_YOUR_DRAFTS] = [];
  buckets[SECTION_IN_FLIGHT] = [];
  buckets[SECTION_COMPLETED] = [];

  tradeList.forEach(function (trade) {
    const tradeParties = partiesByTrade[trade.id] || [];
    const myParty = tradeParties.find(function (p) {
      return p.team_id === myTeamId;
    });
    const section = tradeSection(trade, myParty);
    buckets[section].push({
      trade: trade,
      extra: {
        parties: tradeParties,
        assets: assetsByTrade[trade.id] || [],
      },
    });
  });

  const shared = { teamNames: teamNames, teamAbbrevs: teamAbbrevs, players: players, picks: picks, myTeamId: myTeamId };
  const nothing =
    buckets[SECTION_AWAITING_YOU].length === 0 &&
    buckets[SECTION_YOUR_DRAFTS].length === 0 &&
    buckets[SECTION_IN_FLIGHT].length === 0 &&
    buckets[SECTION_COMPLETED].length === 0;

  const seasonYear = config ? config.current_season_year : null;

  return (
    <main className="page trh-page">
      <div className="trh-top">
        <h1>Trades</h1>
        {/* An observer has no team to trade from (October 6, 2026). */}
        {me ? (
          <a href="/trades/partners" className="btn">
            Propose a trade
          </a>
        ) : null}
      </div>

      <section className="trh-sec">
        <h2 className="section-heading">Trade block</h2>
        {blockError ? (
          <p className="form-error">The trade block could not be read: {blockError.message}</p>
        ) : (
          <TradeBlockList rows={blockRows || []} canTap={Boolean(me)} seasonYear={seasonYear} />
        )}
      </section>

      {me ? (
        <section className="trh-sec">
          <h2 className="section-heading">Interest in your players</h2>
          {interestError ? (
            <p className="form-error">Interest in your players could not be read: {interestError.message}</p>
          ) : (myInterest || []).length === 0 ? (
            <p className="empty-note">No team has shown interest in your players yet.</p>
          ) : (
            <ul className="trh-int">
              {(myInterest || []).map(function (r) {
                return (
                  <li key={r.contract_id}>
                    <div className="trh-int-h">
                      <TradeIconButton
                        state={r.trade_icon}
                        mine
                        contractId={r.contract_id}
                        playerId={r.player_id}
                        teamId={myTeamId}
                        name={r.full_name}
                      />
                      <a href={'/player/' + r.player_id} className="trh-int-name">{r.full_name}</a>
                      <span className="trh-sm">{r.player_position} · {r.nfl_team || 'FA'}</span>
                    </div>
                    {(r.interest_teams || []).map(function (t) {
                      return (
                        <div className="trh-int-t" key={t.team_id}>
                          <TeamDisc className="tdk-disc" abbrev={t.abbrev} fallback="?" />
                          <span className="trade-team">{t.name}</span>
                          <a className="btn trh-mini" href={'/trades/new?teams=' + t.team_id + '&with=' + r.contract_id}>
                            Propose trade
                          </a>
                        </div>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {nothing ? (
        <section className="trh-sec">
          <h2 className="section-heading">Active trades</h2>
          <p className="empty-note">No trades yet. Anything you build stays a private draft until you send it.</p>
        </section>
      ) : null}

      <CardSection title="Waiting on you" trades={buckets[SECTION_AWAITING_YOU]} kind="incoming" {...shared} />
      <CardSection title="In progress" trades={buckets[SECTION_IN_FLIGHT]} kind="outgoing" {...shared} />
      <CardSection title="Your drafts" trades={buckets[SECTION_YOUR_DRAFTS]} kind="draft" showDiscard {...shared} />
      <CardSection title="Trade history" trades={buckets[SECTION_COMPLETED]} kind="history" {...shared} />

      {tradeList.length >= TRADE_LIMIT && (
        <p className="form-notice">
          Showing the {TRADE_LIMIT} most recent trades. Older ones are not listed.
        </p>
      )}
    </main>
  );
}
