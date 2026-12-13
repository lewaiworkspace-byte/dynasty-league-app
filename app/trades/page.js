import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import { formatDateTime, formatMonthDay } from '../../lib/formatDate';
import PlayerRow from '../../components/PlayerRow';
import TeamDisc from '../../components/TeamDisc';
import { fetchAllRows } from '../../lib/fetchAllRows';
import DiscardDraftButton from './DiscardDraftButton';
import {
  tradeStatusLabel,
  tradeStatusShortLabel,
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

function countWords(list) {
  const players = list.filter(function (a) {
    return a.asset_type === 'player';
  }).length;
  const picks = list.length - players;
  const out = [];
  if (players > 0) out.push(players + (players === 1 ? ' player' : ' players'));
  if (picks > 0) out.push(picks + (picks === 1 ? ' pick' : ' picks'));
  return out.length > 0 ? out.join(', ') : 'nothing';
}

// One asset in the open row: a player is the Roster tab's row (PlayerRow, the
// December 5 ruling), a pick wears the same rc-* classes with a "Pick" badge,
// because a pick has no face and no NFL team to put on PlayerRow's lines.
function AssetRow({ asset, players, picks, teams }) {
  if (asset.asset_type === 'player') {
    const p = players[asset.player_id] || {};
    return (
      <PlayerRow
        playerId={asset.player_id}
        name={p.full_name || 'A player'}
        position={p.position || ''}
        nflTeam={p.nfl_team || null}
        sleeperId={p.sleeper_player_id || null}
      />
    );
  }
  const pick = picks[asset.draft_pick_id] || null;
  const original = pick ? teams[pick.original_team_id] : null;
  return (
    <li className="rc-row edfl-pr">
      <div className="rc-rowlink">
        <span className="rc-pos edfl-tr-pickpos" aria-hidden="true">Pick</span>
        <span className="rc-face" aria-hidden="true">
          {pick ? 'R' + String(pick.round) : '–'}
        </span>
        <span className="rc-id">
          <span className="rc-name" style={{ display: 'block' }}>
            {describePick(pick)}
          </span>
          <span className="rc-line" style={{ display: 'block' }}>
            {original ? original.name + '’s pick' : 'Draft pick'}
          </span>
        </span>
      </div>
    </li>
  );
}

// THE LEDGER ROW -- December 13, 2026. Lewis, on the old table-card layout
// ("This looks sloppy, we can do much better"), picked "A. Ledger rows" on
// the Trades page redesign canvas: one row per trade (the other team's disc,
// who, a one-line count of what moves, the status chip and the date), and a
// tap opens the whole swap as Roster-style rows. <details> does the opening,
// so the page stays a server component with no client state. Actions stay on
// /trades/<id> (the sheet): the open row links there, it does not act.
function TradeRow({ trade, teams, parties, assets, players, picks, myTeamId, showDiscard }) {
  const partyIds = (parties || []).map(function (p) {
    return p.team_id;
  });
  const mineToo = myTeamId && partyIds.indexOf(myTeamId) >= 0;
  const others = partyIds
    .filter(function (id) {
      return id !== myTeamId || !mineToo;
    })
    .map(function (id) {
      return { id: id, team: teams[id] || { name: 'Unknown team', abbrev: null } };
    })
    .sort(function (a, b) {
      return a.team.name.localeCompare(b.team.name);
    });
  const disc = others[0] ? others[0].team : { name: '', abbrev: null };

  const list = assets || [];
  const twoWay = mineToo && partyIds.length === 2;

  // Two teams with me in it: "You send" and "You get". Anything else (a
  // three-team trade, or a trade I am not in): one group per receiving team.
  let sides;
  let summary;
  if (twoWay) {
    const out = list.filter(function (a) {
      return a.from_team_id === myTeamId;
    });
    const inn = list.filter(function (a) {
      return a.to_team_id === myTeamId;
    });
    sides = [
      { key: 'send', label: 'You send', items: out },
      { key: 'get', label: 'You get', items: inn },
    ];
    summary = 'Send ' + countWords(out) + ' · Get ' + countWords(inn);
  } else {
    const order = partyIds.slice().sort(function (a, b) {
      if (a === myTeamId) return -1;
      if (b === myTeamId) return 1;
      return (teams[a] ? teams[a].name : '').localeCompare(teams[b] ? teams[b].name : '');
    });
    sides = order.map(function (id) {
      return {
        key: id,
        label: id === myTeamId ? 'You get' : (teams[id] ? teams[id].name : 'Unknown team') + ' gets',
        items: list.filter(function (a) {
          return a.to_team_id === id;
        }),
      };
    });
    summary = countWords(list);
  }

  const awaiting = (parties || []).filter(function (p) {
    return !p.accepted_at && !p.declined_at;
  }).length;

  const when = trade.executed_at || trade.effective_at || trade.proposed_at || trade.created_at;
  const fullLabel = tradeStatusLabel(trade.status);
  const shortLabel = tradeStatusShortLabel(trade.status);
  const needsMe =
    trade.status === 'proposed' &&
    mineToo &&
    (parties || []).some(function (p) {
      return p.team_id === myTeamId && !p.accepted_at && !p.declined_at;
    });

  return (
    <li className="edfl-tr">
      <details>
        <summary className="edfl-tr-sum">
          <TeamDisc className="kit-disc edfl-tr-disc" abbrev={disc.abbrev} fallback={(disc.name || '?').slice(0, 1)} />
          <span className="edfl-tr-id">
            {/* UI test batch 3: each name is its own nowrap span, so a long
                pairing breaks BETWEEN teams, never inside a name. */}
            <span className="edfl-tr-who">
              {others.map(function (o, i) {
                return (
                  <span key={o.id}>
                    {i > 0 ? ' ↔ ' : null}
                    <span className="trade-team">{o.team.name}</span>
                  </span>
                );
              })}
            </span>
            <span className="edfl-tr-what">{summary}</span>
          </span>
          <span className="edfl-tr-end">
            <span className={tradeStatusClass(trade.status) + ' edfl-tr-chip'}>{shortLabel}</span>
            <span className="edfl-tr-date">{formatMonthDay(when)}</span>
          </span>
          <svg className="edfl-tr-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </summary>
        <div className="edfl-tr-body">
          {sides.map(function (s) {
            return (
              <div key={s.key} className="edfl-tr-side">
                <div className="edfl-tr-sidehead">
                  <span>{s.label}</span>
                  <span>{s.items.length > 0 ? countWords(s.items) : 'Nothing'}</span>
                </div>
                {s.items.length > 0 ? (
                  <ul className="rc-list edfl-tr-assets">
                    {s.items.map(function (a) {
                      return <AssetRow key={a.id} asset={a} players={players} picks={picks} teams={teams} />;
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}

          {/* Declined and cancelled offers are visible only to the teams that
              exchanged them (RLS, can_view_trade()), so a decline reason on
              this page has only ever reached a party to the trade. */}
          {trade.status === 'declined' && trade.resolution_reason && (
            <div className="edfl-tr-reason">
              <span className="edfl-tr-reason-h">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
                Why it was declined · only the teams in this trade see this
              </span>
              <span>{trade.resolution_reason}</span>
            </div>
          )}
          {trade.status === 'vetoed' && trade.resolution_reason && (
            <p className="edfl-tr-note">Vetoed: {trade.resolution_reason}</p>
          )}
          {/*
            'cancelled' is set by accept_trade() when a DIFFERENT trade naming one
            of the same players or picks was accepted by every party (ruling of
            September 3, 2026). The reason names the asset and the moment.
          */}
          {trade.status === 'cancelled' && trade.resolution_reason && (
            <p className="edfl-tr-note">{trade.resolution_reason}</p>
          )}
          {trade.status === 'proposed' && awaiting > 0 && (
            <p className="edfl-tr-note">{awaiting} still to accept</p>
          )}

          <p className="edfl-tr-when">
            {fullLabel !== shortLabel ? fullLabel + ' · ' : ''}
            {formatDateTime(when)}
          </p>

          <div className="edfl-tr-acts">
            <a href={'/trades/' + trade.id} className="btn">
              {needsMe ? 'Answer this offer' : trade.status === 'draft' ? 'Open draft' : 'Open trade'}
            </a>
            {/*
              Only on rows under "Your drafts". RLS already guarantees a draft is
              visible to nobody but its proposer, but discard_trade_draft()
              re-checks ownership anyway and is the real gate.
            */}
            {showDiscard && <DiscardDraftButton tradeId={trade.id} />}
          </div>
        </div>
      </details>
    </li>
  );
}

function Section({ title, note, trades, ...rest }) {
  if (trades.length === 0) return null;
  return (
    <section className="edfl-tr-sec">
      <h2 className="section-heading">
        {title} ({trades.length})
      </h2>
      {note && <p className="empty-note">{note}</p>}
      <ul className="edfl-tr-list">
        {trades.map(function (t) {
          return <TradeRow key={t.trade.id} trade={t.trade} {...t.extra} {...rest} />;
        })}
      </ul>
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

  const { data: trades, error: tradesError } = await supabase
    .from('trades')
    .select(
      'id, season_year, status, proposed_by, proposing_team_id, note, proposed_at, effective_at, executed_at, resolution_reason, trade_window, created_at'
    )
    .order('created_at', { ascending: false })
    .range(0, TRADE_LIMIT - 1);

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
      ? supabase.from('players').select('id, full_name, position, nfl_team, sleeper_player_id').in('id', playerIds)
      : Promise.resolve({ data: [] }),
    pickIds.length > 0
      ? supabase.from('draft_picks').select('id, season_year, round, original_team_id').in('id', pickIds)
      : Promise.resolve({ data: [] }),
  ]);

  const teamsById = {};
  (teams || []).forEach(function (t) {
    teamsById[t.id] = t;
  });
  const players = {};
  (playerRows || []).forEach(function (p) {
    players[p.id] = p;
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

  const shared = { teams: teamsById, players: players, picks: picks, myTeamId: myTeamId };
  const nothing =
    buckets[SECTION_AWAITING_YOU].length === 0 &&
    buckets[SECTION_YOUR_DRAFTS].length === 0 &&
    buckets[SECTION_IN_FLIGHT].length === 0 &&
    buckets[SECTION_COMPLETED].length === 0;

  return (
    <main className="page">
      <p className="page-actions"><a href="/">&larr; Home</a></p>
      <p className="eyebrow">EDFL</p>
      <div className="edfl-tr-head">
        <h1>Trades</h1>
        {/* An observer has no team to trade from (October 6, 2026). */}
        {me && (
          <a href="/trades/new" className="btn">
            + Propose a trade
          </a>
        )}
      </div>

      {nothing && (
        <p className="empty-note">
          No trades yet. Anything you build stays a private draft until you send it.
        </p>
      )}

      <Section
        title="Needs you"
        note="These need an answer from you before they can go anywhere."
        trades={buckets[SECTION_AWAITING_YOU]}
        {...shared}
      />
      <Section
        title="Your drafts"
        note="Visible only to you. A draft reserves nothing — the players and picks in it can still be traded by someone else until you send it. Discarding one deletes it permanently."
        trades={buckets[SECTION_YOUR_DRAFTS]}
        showDiscard
        {...shared}
      />
      <Section
        title="In progress"
        note="Sent or accepted, and not yet finished."
        trades={buckets[SECTION_IN_FLIGHT]}
        {...shared}
      />
      <Section
        title="History"
        trades={buckets[SECTION_COMPLETED]}
        {...shared}
      />

      {tradeList.length >= TRADE_LIMIT && (
        <p className="form-notice">
          Showing the {TRADE_LIMIT} most recent trades. Older ones are not listed.
        </p>
      )}
    </main>
  );
}
