import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getCurrentTeamOwner } from '../../../lib/getCurrentTeamOwner';
import { fetchAllRows } from '../../../lib/fetchAllRows';
import TradeDesk from './TradeDesk';
import Breadcrumbs from '../../../components/Breadcrumbs';

export const revalidate = 0;

export const metadata = { title: 'Build a Trade' };

// THE TRADE DESK -- UI test batch 14, November 14, 2026 (test site only).
//
// Lewis's picks on the GM's Office canvas (artifact 5bmj6LvaPwvXGGow9zrvbE):
// Find a Trade (TrF-390 on a phone, TrF-1280 "Trade desk" on a laptop) and the
// Trade Builder (TrG-390). On a phone the search and the builder are two views
// of this one page; from 1024px they sit side by side. The builder still
// proposes, previews and sends through the same database functions as before
// (propose_trade / update_trade_draft / trade_impact / trade_legality /
// trade_savings / submit_trade), so nothing about how a trade is judged moved.
//
// EVERY ASSET IS STILL OFFERED. The rosters come from edfl_trade_targets()
// with every team named, which returns every active contract with its rank,
// cap hit and seasons signed; a contract missing from that list would be a
// trade an owner cannot propose, so it PAGES UNTIL EXHAUSTED, as the old
// contract read did. Picks are read as before.

// The pager is lib/fetchAllRows.js (October 30, 2026 audit): both reads page
// until exhausted rather than bound-and-warn.

// UI TEST BATCH 22, November 15, 2026: ?with=<contract id> opens the builder
// with that player already on his team's side (the Watchlist's Trade button).
// It is only a starting point: the page hands the id to TradeDesk, which adds
// him exactly as a "+" in the search would, and only if the id is one of the
// rows edfl_trade_targets() returned and not the owner's own; anything else is
// ignored. Everything about the trade is still judged by the same functions.
//
// TRADES REWORK (UI test, December 2026; Lewis's "Trades rework (Sleeper
// layout)" canvas): ?with= may name several contracts (comma separated, from
// the Pick partners screen, own players included), ?picks= draft picks and
// ?teams= partner teams; ?counter=<trade id> opens the builder with an offer
// awaiting the owner already in it, to change and send back as a counter
// (counter_trade() declines the offer and sends the counter together). All of
// it is a starting point: TradeDesk keeps only ids that are rows this page
// read, and the database judges the trade as it always has.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_START = 30;

function idList(v) {
  if (typeof v !== 'string' || !v) return [];
  return v.split(',').map(function (x) { return x.trim(); }).filter(function (x) { return UUID.test(x); }).slice(0, MAX_START);
}

export default async function NewTradePage({ searchParams }) {
  const me = await getCurrentTeamOwner();
  const sp = searchParams || {};
  const withIds = idList(sp.with);
  const pickIds = idList(sp.picks);
  const teamParam = idList(sp.teams);
  const counterId = idList(sp.counter)[0] || null;
  if (!me) {
    const qs = [];
    if (withIds.length) qs.push('with=' + withIds.join(','));
    if (pickIds.length) qs.push('picks=' + pickIds.join(','));
    if (teamParam.length) qs.push('teams=' + teamParam.join(','));
    if (counterId) qs.push('counter=' + counterId);
    redirect('/login?next=' + encodeURIComponent('/trades/new' + (qs.length ? '?' + qs.join('&') : '')));
  }

  const supabase = await createSupabaseServerClient();

  const [{ data: teams, error: teamsError }, { data: config }] = await Promise.all([
    supabase.from('teams').select('id, name, abbrev').order('name'),
    supabase.from('league_config').select('current_season_year').eq('id', true).single(),
  ]);
  const teamIds = (teams || []).map(function (t) { return t.id; });
  const seasonYear = config ? Number(config.current_season_year) : null;

  const [playersResult, picksResult, needsResult, capResult] = await Promise.all([
    teamIds.length > 0
      ? fetchAllRows(function () {
          // The function's own display order (rank, then name), restated so the
          // pager's unique tiebreaker can follow it. fetchAllRows always calls
          // .order(orderColumn): a null here became ORDER BY "null" and the
          // whole desk failed to load ("column record null does not exist").
          return supabase
            .rpc('edfl_trade_targets', { p_team_ids: teamIds })
            .order('pos_rank', { ascending: true, nullsFirst: false })
            .order('full_name');
        }, 'contract_id')
      : Promise.resolve({ rows: [], error: null }),
    fetchAllRows(function () {
      return supabase
        .from('draft_picks')
        .select('id, season_year, round, current_team_id, original_team_id, used_by_contract_id')
        .is('used_by_contract_id', null);
    }, 'id'),
    supabase.rpc('edfl_team_needs', { p_moves: null }),
    seasonYear
      ? supabase
          .from('team_cap_summary')
          .select('team_id, cap_space_remaining')
          .eq('league_season_year', seasonYear)
      : Promise.resolve({ data: [], error: null }),
  ]);

  // The rosters and picks ARE the builder: if either fails the page says so and
  // offers nothing (L14). Needs and cap room only inform, so they fail open with
  // their own message in place.
  const loadError = teamsError || playersResult.error || picksResult.error || null;
  if (loadError) {
    return (
      <main className="page">
        <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Trade' }]} />
        <h1>Find a trade</h1>
        <p className="form-error">
          Couldn&apos;t load the rosters: {loadError.message}. Nothing was changed.
        </p>
      </main>
    );
  }

  const teamName = {};
  (teams || []).forEach(function (t) { teamName[t.id] = t.name; });

  const picks = picksResult.rows.map(function (p) {
    return {
      id: p.id,
      teamId: p.current_team_id,
      seasonYear: p.season_year,
      round: p.round,
      originalTeam: p.original_team_id === p.current_team_id ? null : teamName[p.original_team_id] || null,
    };
  });
  picks.sort(function (a, b) {
    if (a.seasonYear !== b.seasonYear) return a.seasonYear - b.seasonYear;
    return a.round - b.round;
  });

  // ?counter=: the offer's own rows, read through RLS (a party may read it).
  // Used only while it is still open and the owner's team has not answered.
  let counter = null;
  if (counterId) {
    const [{ data: ct }, { data: cParties }, { data: cAssets }] = await Promise.all([
      supabase.from('trades').select('id, status').eq('id', counterId).maybeSingle(),
      supabase.from('trade_parties').select('team_id, accepted_at, declined_at').eq('trade_id', counterId),
      supabase
        .from('trade_assets')
        .select('asset_type, contract_id, player_id, draft_pick_id, from_team_id, to_team_id')
        .eq('trade_id', counterId),
    ]);
    const mine = (cParties || []).find(function (p) { return p.team_id === me.team_id; });
    if (ct && ct.status === 'proposed' && mine && !mine.accepted_at && !mine.declined_at) {
      counter = {
        tradeId: counterId,
        partners: (cParties || []).map(function (p) { return p.team_id; }).filter(function (t) { return t !== me.team_id; }),
        assets: (cAssets || []).map(function (a) {
          return a.asset_type === 'player'
            ? { assetType: 'player', contractId: a.contract_id, playerId: a.player_id, fromTeamId: a.from_team_id, toTeamId: a.to_team_id }
            : { assetType: 'pick', draftPickId: a.draft_pick_id, fromTeamId: a.from_team_id, toTeamId: a.to_team_id };
        }),
      };
    }
  }

  const capRoom = {};
  (capResult.data || []).forEach(function (r) { capRoom[r.team_id] = r.cap_space_remaining; });

  return (
    <main className="page tdk-page">
      <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Trade' }]} />
      <TradeDesk
        teams={teams || []}
        players={playersResult.rows}
        picks={picks}
        needs={needsResult.error ? null : needsResult.data || []}
        needsError={needsResult.error ? needsResult.error.message || 'unknown error' : null}
        capRoom={capRoom}
        capError={capResult.error ? capResult.error.message || 'unknown error' : null}
        myTeamId={me.team_id}
        seasonYear={seasonYear}
        startWith={withIds}
        startPicks={pickIds}
        startTeams={teamParam}
        counter={counter}
      />
    </main>
  );
}
