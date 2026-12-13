import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { createSupabaseServerClient } from '../../../../lib/supabaseServerClient';
import { formatExactMoney } from '../../../../lib/formatMoney';
import { RosterFace } from '../../../team/[teamId]/RosterList';
import DealBars, { DealLegend } from '../../../../components/DealBars';
import { optionView, tierLabel, TIER_WHY } from '../FifthYearOption';
import OptionSheet from './OptionSheet';

export const revalidate = 0;

// THE FIFTH YEAR OPTION SHEET -- December 13, 2026 (Lewis: the option does not
// need its own page; he picked the player card). Opened from the card's
// "5th Year Option" button and from Team HQ's option strip, in the pop-up sheet
// (SheetHost.js knows /player/<id>/option; closing it refreshes the page
// behind). It replaces the retired /fifth-year-option board.
//
// THE DEAL CARD (Option C, components/DealBars.js): one bar per season of his
// contract from this season on, each a row of contract_year_computed (its own
// guaranteed / non-guaranteed / roster / option columns, cash_value above and
// cap_charge below), then the option season as one fully guaranteed bar at the
// option price (once exercised, that season is a real row and is drawn as
// one, with its cap line). The added bar draws no cap line: exercising adds the season to THIS
// contract (edfl_add_real_year), and what the added season charges against the
// cap is the database's to work out at that moment, so it is not guessed here.
//
// EVERY RULE IS THE DATABASE'S. Tier, price, eligibility and whether this
// viewer may decide are fifth_year_option_status() (through optionView(), the
// card's own reading of it). Exercise and Decline call the same Server Actions
// the board did (app/fifth-year-option/actions.js), which return the
// database's refusal verbatim.

export default async function FifthYearOptionSheetPage({ params }) {
  const { playerId } = params;
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/player/' + playerId + '/option');

  const supabase = await createSupabaseServerClient();
  const [{ data: config }, { data: player }, { data: contract, error: contractErr }] = await Promise.all([
    supabase.from('league_config').select('current_season_year').eq('id', true).single(),
    supabase.from('players').select('id, full_name, position, nfl_team, sleeper_player_id').eq('id', playerId).maybeSingle(),
    supabase
      .from('contracts')
      .select('id, team_id, contract_type, teams(name)')
      .eq('player_id', playerId)
      .eq('status', 'active')
      .maybeSingle(),
  ]);
  const season = config ? config.current_season_year : null;

  const head = player ? (
    <div className="mpc-head">
      <RosterFace big sleeperId={player.sleeper_player_id} name={player.full_name} />
      <div>
        <div className="mk-oc-namerow">
          <h1 className="mpc-name">{player.full_name}</h1>
          <span className="mk-oc-tag">5th Year Option</span>
        </div>
        <div className="mpc-meta">
          {player.position || ''} &bull; {player.nfl_team || 'FA'}
          {contract && contract.teams ? ' · ' + contract.teams.name : ''}
        </div>
      </div>
    </div>
  ) : null;

  function shell(body) {
    return (
      <main className="page mpc-page mk-oc-page fyo-page">
        {head}
        {body}
      </main>
    );
  }

  if (!player) return shell(<h1 className="mpc-name">Player not found</h1>);
  if (contractErr) {
    return shell(<div className="form-error">His contract could not be read: {contractErr.message}</div>);
  }
  if (!contract || contract.contract_type !== 'rookie' || !season) {
    return shell(<p className="pl-sm">He has no rookie contract, so there is no Fifth Year Option to decide.</p>);
  }

  const [stRes, yearsRes] = await Promise.all([
    supabase.rpc('fifth_year_option_status', { p_contract_id: contract.id }),
    supabase
      .from('contract_year_computed')
      .select('league_season_year, guaranteed_salary, non_guaranteed_salary, roster_bonus, option_bonus, cap_charge, cash_value, is_void_year')
      .eq('contract_id', contract.id)
      .gte('league_season_year', season)
      .order('league_season_year', { ascending: true }),
  ]);
  if (stRes.error) {
    return shell(<div className="form-error">The option could not be read: {stRes.error.message}</div>);
  }
  const st = stRes.data || {};
  const option = optionView(st, season);
  if (!option) {
    return shell(
      <p className="pl-sm">
        {st.ineligible_reason || 'No Fifth Year Option decision is open on his contract this season.'}
      </p>
    );
  }

  // Real seasons only; a void season is not a season he plays. Once the option
  // is exercised the option season is already a real row of the contract, so
  // it is drawn from the database like the others and no bar is added.
  const exercised = option.outcome === 'exercised';
  const current = (yearsRes.data || [])
    .filter(function (y) {
      return !y.is_void_year && (exercised || Number(y.league_season_year) < option.optionSeason);
    })
    .map(function (y) {
      return {
        season: y.league_season_year,
        isVoid: false,
        seg: {
          g: Number(y.guaranteed_salary) || 0,
          ng: Number(y.non_guaranteed_salary) || 0,
          rb: Number(y.roster_bonus) || 0,
          ob: Number(y.option_bonus) || 0,
          sb: 0,
        },
        cash: Number(y.cash_value) || 0,
        cap: y.cap_charge === null || y.cap_charge === undefined ? null : Number(y.cap_charge),
      };
    });
  const value = Number(option.value) || 0;
  const optionBar = {
    season: option.optionSeason,
    isVoid: false,
    seg: { g: value, ng: 0, rb: 0, ob: 0, sb: 0 },
    cash: value,
    cap: null,
  };
  const bars = option.outcome ? current : current.concat([optionBar]);
  const why = TIER_WHY[option.tier];

  return shell(
    <>
      <div className="mk-oc-card">
        <div className="mk-oc-card-head">
          <div>
            <div className="mk-oc-ppv v-cap">{formatExactMoney(option.value)}</div>
            <div className="mk-oc-sub">
              {option.optionSeason + ' option price · ' + tierLabel(option.tier) + ' · fully guaranteed'}
            </div>
          </div>
        </div>
        {yearsRes.error ? (
          <div className="form-error">His contract years could not be read: {yearsRes.error.message}</div>
        ) : (
          <>
            <DealBars rows={bars} />
            <DealLegend rows={bars} />
          </>
        )}
        <p className="mk-oc-note">
          {option.outcome === 'declined'
            ? 'The option was declined, so his contract ends after ' + (option.optionSeason - 1) + '.'
            : exercised
            ? 'The option is exercised: ' + option.optionSeason + ' is a season of this same contract.'
            : 'The ' +
              option.optionSeason +
              ' bar is the option season, added to this same contract if you exercise.' +
              (why ? ' Priced at ' + tierLabel(option.tier) + ' because he has ' + why + '.' : '')}{' '}
          <a className="pl-link" href={'/player/' + playerId + '/contract'}>
            Full contract details
          </a>
        </p>
      </div>

      <OptionSheet
        playerId={playerId}
        contractId={option.contractId}
        playerName={option.playerName}
        optionSeason={option.optionSeason}
        valueText={formatExactMoney(option.value)}
        outcome={option.outcome}
        canDecide={option.canDecide}
      />
    </>
  );
}
