import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getCurrentTeamOwner } from '../../../lib/getCurrentTeamOwner';
import { fetchAllRows } from '../../../lib/fetchAllRows';
import Breadcrumbs from '../../../components/Breadcrumbs';
import PartnerGrid from './PartnerGrid';

export const revalidate = 0;

export const metadata = { title: 'Pick Trade Partners' };

// PICK TRADE PARTNERS -- Trades rework (UI test, December 2026).
//
// Lewis's "Trades rework (Sleeper layout)" canvas, board "Pick a partner"
// (after Sleeper's Select Trade Partners): every team is a column of its
// players and picks, the owner's own first. Tap a team to put it in the trade,
// tap players and picks on any team in it, then Start trade proposal opens the
// builder (/trades/new) with them already in it.
//
// IT DECIDES NOTHING. The rows are edfl_trade_partner_rows() (test database):
// edfl_trade_targets()'s columns for every active contract, the trade icon,
// and whether the contract can be traded now (a contract whose last season is
// over reads "No longer under contract", Lewis, December 5, 2026). Picks are
// the unused draft picks, as on the builder. Both reads are the page's whole
// content, so a failure shows its message and offers nothing (L14). Both page
// until exhausted: a missing row would be a trade an owner cannot propose.

export default async function PartnersPage() {
  const me = await getCurrentTeamOwner();
  if (!me) redirect('/login?next=' + encodeURIComponent('/trades/partners'));

  const supabase = await createSupabaseServerClient();
  const [{ data: teams, error: teamsError }, rowsResult, picksResult] = await Promise.all([
    supabase.from('teams').select('id, name, abbrev').order('name'),
    fetchAllRows(function () {
      return supabase.rpc('edfl_trade_partner_rows').order('team_name').order('pos_rank', { ascending: true, nullsFirst: false });
    }, 'contract_id'),
    fetchAllRows(function () {
      return supabase
        .from('draft_picks')
        .select('id, season_year, round, current_team_id, original_team_id, used_by_contract_id')
        .is('used_by_contract_id', null);
    }, 'id'),
  ]);

  const loadError = teamsError || rowsResult.error || picksResult.error || null;
  if (loadError) {
    return (
      <main className="page">
        <Breadcrumbs trail={[{ label: 'Trades', href: '/trades' }, { label: 'Pick partners' }]} />
        <h1>Pick trade partners</h1>
        <p className="form-error">Couldn&apos;t load the rosters: {loadError.message}. Nothing was changed.</p>
      </main>
    );
  }

  const teamName = {};
  (teams || []).forEach(function (t) { teamName[t.id] = t.name; });
  const picks = picksResult.rows
    .map(function (p) {
      return {
        id: p.id,
        teamId: p.current_team_id,
        seasonYear: p.season_year,
        round: p.round,
        originalTeam: p.original_team_id === p.current_team_id ? null : teamName[p.original_team_id] || null,
      };
    })
    .sort(function (a, b) {
      return a.seasonYear - b.seasonYear || a.round - b.round;
    });

  return (
    <main className="page trp-page">
      <Breadcrumbs trail={[{ label: 'Trades', href: '/trades' }, { label: 'Pick partners' }]} />
      <PartnerGrid teams={teams || []} rows={rowsResult.rows} picks={picks} myTeamId={me.team_id} />
    </main>
  );
}
