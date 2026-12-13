import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { createSupabaseServerClient } from '../../../../lib/supabaseServerClient';
import { formatCost } from '../../../../lib/formatMoney';
import { loadWaiverState } from '../../../waivers/actions';
import { RosterFace } from '../../../team/[teamId]/RosterList';
import ClaimSheet from './ClaimSheet';
import DealBars, { DealLegend } from '../../../../components/DealBars';

export const revalidate = 0;

// THE CLAIM SHEET -- UI test batch 11, November 11, 2026.
//
// Lewis on the Players canvas (Waivers board, Nov 11 5:28 PM): "Replace this
// with 'Claim' then the player card should pop up with contract tab and a box
// verifying that the owner understands if they win the claim they inherit the
// contract." Approved as drawn (8:10 PM), with the box's wording read back
// against Rule Book 5.15(i) and agreed (8:26 PM): "If I win this claim, I take
// on his salary from the waive onward, including the full week I get him. His
// signing bonus stays with <waiving team>."
//
// It opens in the pop-up sheet from a row's Claim button (SheetHost knows
// /players/claim/<placement>). The player card has had no tabs since batch 6,
// so the sheet shows his header and the contract a claimant takes on.
//
// WHAT HE TAKES ON is edfl_waiver_claim_preview(): the receiver side of
// compute_trade_charges(), the same call waiver_settle_claim() makes at the
// run, so the figures are the engine's, never this page's. The cut options and
// the submit are the Waiver Wire page's own (loadWaiverState, submitClaim):
// one path into submit_waiver_claim(), which decides everything on submit.
// Any failed read shows its message and no form (L14).

export default async function ClaimPage({ params }) {
  const { placementId } = params;
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/players/claim/' + placementId);

  if (!viewer.owner) {
    return (
      <main className="page mpc-page">
        <h1 className="mpc-name">Place a claim</h1>
        <p className="pl-sm">Only a team owner can place a waiver claim.</p>
      </main>
    );
  }

  // PW-1 (December 2026): /players/claim/player-<playerId> is the unsigned mode,
  // for an unsigned NFL-rostered player during the playoff wire. Same sheet, same
  // cut choice and priority; the terms and the acknowledgement are the database's
  // (edfl_unsigned_claim_terms), and the submit is submit_unsigned_claim.
  if (placementId.indexOf('player-') === 0) {
    return <UnsignedClaim playerId={placementId.slice('player-'.length)} />;
  }

  const state = await loadWaiverState();
  if (!state.ok) {
    return (
      <main className="page mpc-page">
        <h1 className="mpc-name">Place a claim</h1>
        <div className="form-error">The waiver wire could not be read: {state.message}</div>
      </main>
    );
  }
  const wireRow = state.data.live
    ? (state.data.wire || []).find(function (w) {
        return w.placement_id === placementId;
      })
    : null;
  if (!wireRow) {
    return (
      <main className="page mpc-page">
        <h1 className="mpc-name">Place a claim</h1>
        <p className="pl-sm">This player is not on the wire for the next run.</p>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: player }, previewRes, leftRes] = await Promise.all([
    supabase
      .from('players')
      .select('id, full_name, position, nfl_team, sleeper_player_id')
      .eq('id', wireRow.player_id)
      .maybeSingle(),
    supabase.rpc('edfl_waiver_claim_preview', { p_placement_id: placementId }),
    // Lew, Dec 13 2026: a playoff-wire player with nothing left on his contract signs a
    // playoff contract if claimed. The database says whether, what it costs and the sentence.
    supabase.rpc('edfl_nothing_left_claim_terms', { p_placement_id: placementId }),
  ]);
  const leftTerms = leftRes && !leftRes.error && leftRes.data && leftRes.data.nothing_left ? leftRes.data : null;

  const years = previewRes.error ? [] : previewRes.data || [];
  const first = years[0] || null;
  const waivedBy = (first && first.waived_by_team_name) || wireRow.waived_by || 'the team that waived him';
  const runWeek = first ? first.run_week : state.data.nextRun ? state.data.nextRun.week_number : null;
  const runAt = first ? first.run_at : state.data.nextRun ? state.data.nextRun.runs_at : null;
  const existing = (state.data.myClaims || []).find(function (c) {
    return c.placement_id === placementId;
  });
  // OPTION C (December 3, 2026): the deal card. One bar per season of what the
  // claimer takes on, every figure the database's (SR-23): the segments are the
  // preview's own columns and the cash above each bar is its season_total. The
  // cap line is drawn only for a season with no option bonus, where the cap
  // charge is that same salary; an option bonus prorates, and the preview does
  // not say how, so that season's cap is not guessed at.
  const bars = years.map(function (y) {
    const ob = Number(y.option_bonus) || 0;
    return {
      season: y.season,
      isVoid: false,
      seg: {
        g: Number(y.guaranteed_salary) || 0,
        ng: Number(y.non_guaranteed_salary) || 0,
        rb: Number(y.roster_bonus) || 0,
        ob: ob,
        sb: 0,
      },
      cash: Number(y.season_total) || 0,
      cap: ob === 0 ? Number(y.season_total) || 0 : null,
    };
  });
  const total = bars.reduce(function (t, r) { return t + r.cash; }, 0);
  const span = years.length
    ? years[0].season + (years.length > 1 ? '–' + String(years[years.length - 1].season).slice(2) : '')
    : null;
  const priority = state.data.priority;
  const name = player ? player.full_name : wireRow.player_name;

  return (
    <main className="page mpc-page pl-claim mk-oc-page">
      <div className="mpc-head">
        <RosterFace big sleeperId={player ? player.sleeper_player_id : null} name={name} />
        <div>
          <div className="mk-oc-namerow">
            <h1 className="mpc-name">{name}</h1>
            <span className="mk-oc-tag">{'Waiver claim' + (runWeek ? ' · Week ' + runWeek : '')}</span>
          </div>
          <div className="mpc-meta">
            {(player ? player.position : wireRow.position) || ''} &bull; {(player ? player.nfl_team : wireRow.nfl_team) || 'FA'}
            {' · waived by '}
            {waivedBy}
          </div>
        </div>
      </div>

      {previewRes.error ? (
        <div className="mpc-box">
          <div className="form-error">His contract could not be read: {previewRes.error.message}</div>
        </div>
      ) : years.length === 0 && leftTerms ? (
        <div className="mk-oc-card">
          <div className="mk-oc-card-head">
            <div>
              <div className="mk-oc-ppv">{formatCost(leftTerms.weekly_cash) + ' for Week ' + leftTerms.run_week}</div>
              <div className="mk-oc-sub">
                {'Owner Cash · ' +
                  (leftTerms.cash_by_week || [])
                    .map(function (c) { return 'Week ' + c.week + ' ' + formatCost(c.cash); })
                    .join(', ') +
                  ' · no cap charge'}
              </div>
            </div>
          </div>
          <p className="mk-oc-note">
            Nothing is left on his contract, so if you win him he signs a playoff contract with you, like an
            unsigned player. It ends after Week 17.
          </p>
        </div>
      ) : years.length === 0 ? (
        <div className="mpc-box">
          <p className="pl-sm">No salary remains on his contract.</p>
        </div>
      ) : (
        <div className="mk-oc-card">
          <div className="mk-oc-card-head">
            <div>
              <div className="mk-oc-ppv">{formatCost(total)}</div>
              <div className="mk-oc-sub">{'Salary you take on, ' + span}</div>
            </div>
          </div>
          <DealBars rows={bars} />
          <DealLegend rows={bars} />
          <p className="mk-oc-note">
            His salary from the waive onward, as the run would settle it. His signing bonus stays with {waivedBy}.{' '}
            <a className="pl-link" href={'/player/' + wireRow.player_id + '/contract'}>
              Full contract details
            </a>
          </p>
        </div>
      )}

      {previewRes.error ? null : (
        <ClaimSheet
          placementId={placementId}
          playerName={name}
          waivedBy={waivedBy}
          ackText={leftTerms ? leftTerms.ack : null}
          roster={state.data.roster || []}
          existingCut={existing ? existing.cut_contract_id || '' : ''}
          alreadyClaimed={Boolean(existing)}
          priority={priority}
          runAt={runAt}
        />
      )}
    </main>
  );
}

async function UnsignedClaim({ playerId }) {
  const supabase = await createSupabaseServerClient();
  const [state, termsRes, playerRes] = await Promise.all([
    loadWaiverState(),
    supabase.rpc('edfl_unsigned_claim_terms', { p_player_id: playerId }),
    supabase
      .from('players')
      .select('id, full_name, position, nfl_team, sleeper_player_id')
      .eq('id', playerId)
      .maybeSingle(),
  ]);
  const failed = !state.ok ? state.message : termsRes.error ? termsRes.error.message : null;
  if (failed) {
    return (
      <main className="page mpc-page">
        <h1 className="mpc-name">Place a claim</h1>
        <div className="form-error">The claim could not be read: {failed}</div>
      </main>
    );
  }
  const terms = termsRes.data || {};
  const player = playerRes.data;
  const name = player ? player.full_name : terms.full_name;
  // His placement, once this owner has claimed him (RLS shows it to a claimant only).
  const wireRow = (state.data.wire || []).find(function (w) {
    return w.unsigned && w.player_id === playerId;
  });
  const existing = wireRow
    ? (state.data.myClaims || []).find(function (c) {
        return c.placement_id === wireRow.placement_id;
      })
    : null;

  return (
    <main className="page mpc-page pl-claim mk-oc-page">
      <div className="mpc-head">
        <RosterFace big sleeperId={player ? player.sleeper_player_id : null} name={name} />
        <div>
          <div className="mk-oc-namerow">
            <h1 className="mpc-name">{name}</h1>
            <span className="mk-oc-tag">{'Waiver claim' + (terms.run_week ? ' · Week ' + terms.run_week : '')}</span>
          </div>
          <div className="mpc-meta">
            {(player ? player.position : terms.position) || ''} &bull; {(player ? player.nfl_team : terms.nfl_team) || 'FA'}
            {' · Unsigned · playoff contract'}
          </div>
        </div>
      </div>

      {!terms.eligible ? (
        <div className="mpc-box">
          <p className="pl-sm">{terms.reason || 'He cannot be claimed now.'}</p>
        </div>
      ) : (
        <>
          <div className="mk-oc-card">
            <div className="mk-oc-card-head">
              <div>
                <div className="mk-oc-ppv">{formatCost(terms.weekly_cash) + ' for Week ' + terms.run_week}</div>
                <div className="mk-oc-sub">
                  {'Owner Cash · ' +
                    (terms.cash_by_week || [])
                      .map(function (c) { return 'Week ' + c.week + ' ' + formatCost(c.cash); })
                      .join(', ') +
                    ' · no cap charge'}
                </div>
              </div>
            </div>
            <p className="mk-oc-note">
              {'Up to ' +
                formatCost(terms.total_if_kept) +
                ' if he stays through Week 17: ' +
                formatCost(terms.weekly_cash) +
                ' at the run for the week you get him, then each later week\'s amount on its Tuesday. Paid to the player, no refunds. His contract ends ' +
                terms.expires_on +
                '.'}
            </p>
          </div>
          <ClaimSheet
            unsigned
            playerId={playerId}
            placementId={wireRow ? wireRow.placement_id : null}
            playerName={name}
            ackText={terms.ack}
            roster={state.data.roster || []}
            existingCut={existing ? existing.cut_contract_id || '' : ''}
            alreadyClaimed={Boolean(terms.my_claim_id)}
            priority={state.data.priority}
            runAt={terms.runs_at}
          />
        </>
      )}
    </main>
  );
}
