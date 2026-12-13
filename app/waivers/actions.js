'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentTeamOwner } from '../../lib/getCurrentTeamOwner';
import { nextScheduledWaiverRun, waiverPriorityArgs } from '../../lib/waiverPriority';

// THE WAIVER WIRE -- the owner side.
//
// A LEAGUE SURFACE. Every logged-in owner can claim off the wire, order their own claims
// and withdraw them. Nothing here is officer-gated; the run itself is scheduled work, not
// a button.
//
// SEALED, AND THE DATABASE IS THE GATE. Until a run is executed, an owner sees only their
// own claims on it -- nobody knows who else is in on a player. That is enforced by RLS on
// waiver_claims, not by anything here, so an owner reading the table directly through
// PostgREST sees exactly what this page shows them and nothing more. Once the run has
// executed, every claim on it is readable and the last-run panel below names every team.
//
// createSupabaseServerClient, never adminClient: every submit_waiver_claim /
// withdraw_waiver_claim / reorder_waiver_claims / withdraw_pending_cut call resolves the
// caller through auth.uid(), so a service-role client would be refused no matter who is
// signed in -- and the sealed read above depends on the same identity. Same reasoning as
// /free-agency.
//
// NOTHING HERE DECIDES A RULE. The page never computes cap room, never checks a roster
// count, never validates a claim. Each RPC raises a plain-English message on refusal and
// that message is what the owner reads, verbatim.
//
// Every function returns { ok, ... } and never throws for a database refusal. Next.js
// masks every error thrown out of a Server Action in a production build, replacing the
// real message with a generic "an error occurred in the Server Components render" string
// -- so a thrown refusal would reach the owner as noise. Returned VALUES are not masked.
// The caller checks .ok; .catch is reserved for genuine transport failures.

function refusal() {
  return { ok: false, message: 'Sign in as a team owner to use the waiver wire.' };
}

// Both surfaces that draw waiver state: the wire itself, and the designated-cuts block on
// the owner's own team page.
function revalidateWaivers() {
  revalidatePath('/waivers');
  revalidatePath('/team/[teamId]', 'page');
}

// Players by id, chunked at 100 so the request URL stays short. Bounded by construction:
// a week's wire is a handful of rows, never a thousand. Never a bare select on players --
// CLAUDE.md forbids reading that whole table on a user-facing surface.
async function fetchPlayersById(supabase, playerIds) {
  const byId = new Map();
  const size = 100;
  for (let i = 0; i < playerIds.length; i += size) {
    const chunk = playerIds.slice(i, i + size);
    const { data, error } = await supabase
      .from('players')
      .select('id, full_name, position, nfl_team, sleeper_player_id')
      .in('id', chunk);
    if (error) return { ok: false, message: error.message };
    (data || []).forEach(function (p) { byId.set(p.id, p); });
  }
  return { ok: true, byId: byId };
}

// Every team, keyed by id. Ten rows. Read here rather than embedded through a foreign
// key: waiver_placements carries two team columns (waived_by and awarded_to) and naming
// the right constraint for each embed is a schema guess this file does not need to make.
async function fetchTeams(supabase) {
  const { data, error } = await supabase.from('teams').select('id, name');
  if (error) return { ok: false, message: error.message };
  const byId = new Map();
  (data || []).forEach(function (t) { byId.set(t.id, t.name); });
  return { ok: true, byId: byId };
}

// The player behind a contract id, for a claim's conditional cut. The contracts ->
// players embed is the one the team page already relies on.
async function fetchContractPlayers(supabase, contractIds) {
  const byId = new Map();
  if (contractIds.length === 0) return { ok: true, byId: byId };
  const { data, error } = await supabase
    .from('contracts')
    .select('id, players(id, full_name, position)')
    .in('id', contractIds);
  if (error) return { ok: false, message: error.message };
  (data || []).forEach(function (c) { byId.set(c.id, c.players || null); });
  return { ok: true, byId: byId };
}

function unique(list) {
  const seen = new Set();
  const out = [];
  list.forEach(function (v) {
    if (v === null || v === undefined || seen.has(v)) return;
    seen.add(v);
    out.push(v);
  });
  return out;
}

function playerFields(p) {
  return {
    player_name: p ? p.full_name : 'Unknown Player',
    position: p ? p.position : null,
    nfl_team: p ? p.nfl_team : null,
    // The face on the player row (components/PlayerRow.js); null draws initials.
    sleeper_id: p ? p.sleeper_player_id : null,
  };
}

// Everything the page draws, in one read, for a signed-in owner OR a signed-out reader.
// A signed-out reader gets the wire and the last run; the claim-side reads are simply
// skipped for them rather than attempted and refused.
export async function loadWaiverState() {
  const me = await getCurrentTeamOwner();
  const supabase = await createSupabaseServerClient();

  // The database decides whether the wire exists yet. A failed call is an error, not a
  // closed wire -- "not open" must never be the rendering of a read that did not happen.
  const { data: live, error: liveErr } = await supabase.rpc('edfl_wire_live');
  if (liveErr) return { ok: false, message: liveErr.message };
  if (live !== true) {
    return { ok: true, data: { live: false, signedIn: Boolean(me) } };
  }

  // FOUR ROUNDS, NOT FOURTEEN (Option C, December 3, 2026). Every read below
  // used to wait for the one before it. They now run in rounds of what each
  // depends on, none holding more than five connections (data-fetching.md):
  //   1. the two runs, the owner's roster, its cut previews, the teams;
  //   2. what each run carries: the wire, the last run's placements, the
  //      owner's claims, the priority order, the last run's claims;
  //   3. the players and the conditional cuts those name.
  // The claim sheet calls this too, so the sheet got faster with the page.
  const none = Promise.resolve({ data: null, error: null });

  // ROUND 1.
  //
  // The next run: the earliest still-scheduled one. The last run: the most recent
  // executed one. Both maybeSingle -- a season with no run yet in either state is a
  // legitimate page, not an exception.
  //
  // The owner's own active roster, for the "cut this player if I win" select. A list of
  // OPTIONS only -- whether the chosen cut is legal, or needed, is submit_waiver_claim's
  // question and it answers it on submit. What each of those cuts would FREE comes from
  // team_cut_previews, computed in the database -- cap_relief_current_year is the
  // contract's current-season cap charge less the dead cap it leaves behind. It is not
  // floored: a contract whose dead cap exceeds its charge costs room to cut, and an owner
  // ranking a conditional cut needs to see that. A failed previews read is not fatal:
  // the relief is advisory, and submit_waiver_claim re-tests cap and cash on submit.
  //
  // Every team, keyed by id, for the placement and claim names.
  const [nextRes, lastRes, rosterRes, previewsRes, teamsRes] = await Promise.all([
    nextScheduledWaiverRun(supabase),
    supabase
      .from('waiver_runs')
      .select('id, season_year, week_number, runs_at, status, executed_at')
      .eq('status', 'executed')
      .order('runs_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    me
      ? supabase
          .from('contracts')
          .select('id, players(id, full_name, position)')
          .eq('team_id', me.team_id)
          .eq('status', 'active')
          .eq('roster_status', 'active')
      : none,
    me ? supabase.rpc('team_cut_previews', { p_team_id: me.team_id }) : none,
    fetchTeams(supabase),
  ]);
  if (nextRes.error) return { ok: false, message: nextRes.error.message };
  if (lastRes.error) return { ok: false, message: lastRes.error.message };
  if (rosterRes.error) return { ok: false, message: rosterRes.error.message };
  if (!teamsRes.ok) return teamsRes;
  const nextRun = nextRes.data;
  const lastRun = lastRes.data;
  const teams = teamsRes;

  // ROUND 2.
  //
  // THE WIRE: what is still pending on the next run, oldest waiver first. Filtered by
  // run, so the 1,000-row PostgREST ceiling cannot bite: ten teams cannot waive a
  // thousand players in one week.
  //
  // THE LAST RUN: every placement on it, whatever happened to it.
  //
  // MY CLAIMS on the next run. RLS shows an owner only their own rows while the run is
  // scheduled; the team filter here is the same fact stated on this side, not a second
  // gate. Ordered by team_rank because that order IS the claim priority the owner set.
  //
  // WHERE THE OWNER SITS IN THE ORDER -- for the chip beside "On the wire".
  // THE ARGUMENTS ARE THE RUN'S, NOT THE DEFAULTS, AND THAT IS THE WHOLE POINT.
  // waiver_priority_order() takes (p_season, p_through_week) and both default to null,
  // which means "this season, every week played so far". The run does NOT ask it that:
  // waiver_run_preview() -- the function waiver_run_apply() calls, and whose answer it
  // stores on the run as priority_snapshot -- asks for the run's season and the week
  // before it, so the week in progress does not count. The arguments are built by
  // lib/waiverPriority.js, which Team HQ's tile uses too (waivers.md). Granted to
  // authenticated only. ADVISORY AND CAPTURED, never fatal.
  //
  // EVERY TEAM'S CLAIMS on the last run -- readable once it has executed. Captured
  // rather than failing the page: a refused claims read renders as a named notice
  // under that panel instead of taking the whole page down with it.
  const [wireRes, lastRowsRes, myClaimsRes, orderRes, lastClaimsRes] = await Promise.all([
    // PLAYOFF DAILY RUNS (PW, December 2026): a playoff cut waits for the next day's
    // run, or next week's if his game has kicked off, so the wire also carries the
    // pending placements of every later scheduled playoff run, each labelled with its
    // own run. An unsigned player's placement is sealed by RLS: an owner sees one only
    // once he has claimed him.
    nextRun
      ? supabase
          .from('waiver_placements')
          .select(
            'id, contract_id, player_id, waived_by_team_id, waived_at, run_id, outcome, source,' +
              ' waiver_runs!inner(week_number, runs_at, status, priority_basis)'
          )
          .eq('outcome', 'pending')
          .eq('waiver_runs.status', 'scheduled')
          .order('waived_at', { ascending: true })
      : none,
    lastRun
      ? supabase
          .from('waiver_placements')
          .select(
            'id, contract_id, player_id, waived_by_team_id, waived_at, run_id, outcome,' +
              ' awarded_to_team_id, resolved_at, source'
          )
          .eq('run_id', lastRun.id)
          .order('waived_at', { ascending: true })
      : none,
    me && nextRun
      ? supabase
          .from('waiver_claims')
          .select('id, run_id, placement_id, team_id, team_rank, conditional_cut_contract_id, status, submitted_at')
          .eq('run_id', nextRun.id)
          .eq('team_id', me.team_id)
          .eq('status', 'pending')
          .order('team_rank', { ascending: true })
      : none,
    me && nextRun ? supabase.rpc('waiver_priority_order', waiverPriorityArgs(nextRun)) : none,
    lastRun
      ? supabase
          .from('waiver_claims')
          .select('id, run_id, placement_id, team_id, team_rank, conditional_cut_contract_id, status, submitted_at')
          .eq('run_id', lastRun.id)
          .order('submitted_at', { ascending: true })
      : none,
  ]);
  if (wireRes.error) return { ok: false, message: wireRes.error.message };
  if (lastRowsRes.error) return { ok: false, message: lastRowsRes.error.message };
  if (myClaimsRes.error) return { ok: false, message: myClaimsRes.error.message };
  const wireRows = (wireRes.data || []).filter(function (r) {
    return (
      r.run_id === nextRun.id || (r.waiver_runs && r.waiver_runs.priority_basis === 'playoff_fixed')
    );
  });
  const lastRows = lastRowsRes.data || [];
  const myClaims = myClaimsRes.data || [];

  let priority = null;
  if (me && nextRun) {
    const rows = orderRes.data || [];
    const seat = rows.find(function (r) { return r.team_id === me.team_id; });
    if (seat) priority = { rank: seat.priority, of: rows.length };
  }

  const lastClaimsError = lastClaimsRes.error ? lastClaimsRes.error.message : null;
  const lastClaims = lastClaimsRes.error ? [] : lastClaimsRes.data || [];

  let roster = [];
  if (me) {
    const reliefById = new Map();
    (previewsRes.data || []).forEach(function (p) {
      reliefById.set(p.contract_id, p.cap_relief_current_year);
    });
    roster = (rosterRes.data || [])
      .map(function (c) {
        return {
          id: c.id,
          name: c.players ? c.players.full_name : 'Unknown Player',
          position: c.players ? c.players.position : null,
          capRelief: reliefById.has(c.id) ? reliefById.get(c.id) : null,
        };
      })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  // ROUND 3. Players for every placement drawn, and the player behind every
  // conditional cut named on a claim.
  const playerIds = unique(
    wireRows.map(function (r) { return r.player_id; })
      .concat(lastRows.map(function (r) { return r.player_id; }))
  );
  const cutIds = unique(
    myClaims.map(function (c) { return c.conditional_cut_contract_id; })
      .concat(lastClaims.map(function (c) { return c.conditional_cut_contract_id; }))
  );
  const [players, cutPlayers] = await Promise.all([
    fetchPlayersById(supabase, playerIds),
    fetchContractPlayers(supabase, cutIds),
  ]);
  if (!players.ok) return players;
  if (!cutPlayers.ok) return cutPlayers;

  function teamName(id) {
    if (!id) return null;
    return teams.byId.has(id) ? teams.byId.get(id) : 'Unknown';
  }
  function cutName(contractId) {
    if (!contractId) return null;
    const p = cutPlayers.byId.get(contractId);
    return p ? p.full_name : 'Unknown Player';
  }

  // WHO MAY CLAIM ON EACH RUN WEEK (Lew, Dec 13 2026: a team not playing in Week 17 may not
  // claim). edfl_playoff_team_may_claim is the rule submit_waiver_claim itself applies; this
  // only hides the button. One call per distinct run week on the wire (at most three).
  const mayClaimByWeek = new Map();
  if (me && nextRun) {
    const weeks = unique(
      wireRows.map(function (r) { return r.waiver_runs ? r.waiver_runs.week_number : nextRun.week_number; })
        .concat([nextRun.week_number])
    );
    const answers = await Promise.all(
      weeks.map(function (wk) {
        return supabase.rpc('edfl_playoff_team_may_claim', {
          p_team: me.team_id,
          p_season: nextRun.season_year,
          p_week: wk,
        });
      })
    );
    weeks.forEach(function (wk, i) {
      // A failed read leaves the button showing; the database still refuses on submit.
      mayClaimByWeek.set(wk, answers[i].error ? true : answers[i].data !== false);
    });
  }
  function mayClaim(week) {
    return mayClaimByWeek.has(week) ? mayClaimByWeek.get(week) : true;
  }
  if (priority && nextRun && !mayClaim(nextRun.week_number)) priority = null;

  const wire = wireRows.map(function (r) {
    return Object.assign(
      {
        placement_id: r.id,
        player_id: r.player_id,
        waived_by: teamName(r.waived_by_team_id),
        waived_at: r.waived_at,
        // PW-1: an unsigned player is on the wire because someone claimed him, not
        // because a team waived him; he is labelled as such, never "waived by".
        unsigned: r.source === 'unsigned',
        run_id: r.run_id,
        run_week: r.waiver_runs ? r.waiver_runs.week_number : null,
        runs_at: r.waiver_runs ? r.waiver_runs.runs_at : null,
        later_run: r.run_id !== nextRun.id,
        can_claim: mayClaim(r.waiver_runs ? r.waiver_runs.week_number : nextRun.week_number),
      },
      playerFields(players.byId.get(r.player_id))
    );
  });

  const wireById = new Map();
  wire.forEach(function (w) { wireById.set(w.placement_id, w); });

  const mine = myClaims.map(function (c) {
    const w = wireById.get(c.placement_id);
    return {
      id: c.id,
      placement_id: c.placement_id,
      team_rank: c.team_rank,
      player_id: w ? w.player_id : null,
      player_name: w ? w.player_name : 'Unknown Player',
      position: w ? w.position : null,
      cut_contract_id: c.conditional_cut_contract_id,
      cut_player_name: cutName(c.conditional_cut_contract_id),
    };
  });

  const claimsByPlacement = new Map();
  lastClaims.forEach(function (c) {
    const list = claimsByPlacement.get(c.placement_id) || [];
    list.push({
      id: c.id,
      team_name: teamName(c.team_id),
      status: c.status,
      cut_player_name: cutName(c.conditional_cut_contract_id),
    });
    claimsByPlacement.set(c.placement_id, list);
  });

  const last = lastRun
    ? {
        id: lastRun.id,
        week_number: lastRun.week_number,
        runs_at: lastRun.runs_at,
        executed_at: lastRun.executed_at,
        claimsError: lastClaimsError,
        placements: lastRows.map(function (r) {
          return Object.assign(
            {
              placement_id: r.id,
              player_id: r.player_id,
              waived_by: teamName(r.waived_by_team_id),
              waived_at: r.waived_at,
              outcome: r.outcome,
              unsigned: r.source === 'unsigned',
              awarded_to: teamName(r.awarded_to_team_id),
              claims: claimsByPlacement.get(r.id) || [],
            },
            playerFields(players.byId.get(r.player_id))
          );
        }),
      }
    : null;

  return {
    ok: true,
    data: {
      live: true,
      signedIn: Boolean(me),
      teamId: me ? me.team_id : null,
      nextRun: nextRun
        ? {
            id: nextRun.id,
            week_number: nextRun.week_number,
            runs_at: nextRun.runs_at,
            playoff: nextRun.priority_basis === 'playoff_fixed',
            can_claim: mayClaim(nextRun.week_number),
          }
        : null,
      priority: priority,
      wire: wire,
      myClaims: mine,
      roster: roster,
      lastRun: last,
    },
  };
}

// Upserts: re-submitting the same player updates the rank and the conditional cut. Rank
// is always null from this form -- a new claim lands at the bottom and the owner orders
// it from the My Claims list.
export async function submitClaim(placementId, conditionalCutContractId) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('submit_waiver_claim', {
    p_placement_id: placementId,
    p_team_rank: null,
    p_conditional_cut_contract_id: conditionalCutContractId || null,
  });
  if (error) return { ok: false, message: error.message };

  revalidateWaivers();
  return { ok: true, data: data };
}

// PW-1 (December 2026): a claim on an unsigned NFL-rostered player during the playoff
// wire. submit_unsigned_claim() puts him on the right run (or refuses, in its own
// words) and files the claim through submit_waiver_claim(), so a claim on an unsigned
// player is ordered and withdrawn like any other.
export async function submitUnsignedClaim(playerId, conditionalCutContractId) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('submit_unsigned_claim', {
    p_player_id: playerId,
    p_team_rank: null,
    p_conditional_cut_contract_id: conditionalCutContractId || null,
  });
  if (error) return { ok: false, message: error.message };

  revalidateWaivers();
  revalidatePath('/players');
  return { ok: true, data: data };
}

export async function withdrawClaim(claimId) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('withdraw_waiver_claim', { p_claim_id: claimId });
  if (error) return { ok: false, message: error.message };

  revalidateWaivers();
  return { ok: true, data: data };
}

// The array order becomes team_rank 1..n. The client always sends the FULL ordered list of
// its pending claims on the run, never a partial one.
export async function reorderClaims(runId, claimIds) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('reorder_waiver_claims', {
    p_run_id: runId,
    p_claim_ids: claimIds || [],
  });
  if (error) return { ok: false, message: error.message };

  revalidateWaivers();
  return { ok: true, data: data };
}

// An end-of-week cut the owner designated and has not yet fired. Withdrawing it keeps the
// player; the database decides whether it is still withdrawable.
export async function withdrawPendingCut(pendingCutId) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('withdraw_pending_cut', {
    p_pending_cut_id: pendingCutId,
  });
  if (error) return { ok: false, message: error.message };

  revalidateWaivers();
  return { ok: true, data: data };
}
