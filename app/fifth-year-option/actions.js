'use server';

import { revalidatePath } from 'next/cache';
import { withFaces } from '../../lib/playerFaces';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentTeamOwner, getCurrentViewer } from '../../lib/getCurrentTeamOwner';

// FIFTH YEAR OPTION -- server actions.
//
// Rule 5.9. A Round 1 rookie's fourth season carries an option on a fifth,
// priced by tier from EDFL Pro Bowl selections in his first three seasons.
// Exercising adds the option season to the SAME rookie contract, one real,
// fully guaranteed season (edfl_add_real_year); it never writes a second
// contract (Rule Book 5.9(e)).
//
// CALLERS (December 13, 2026): the option sheet on the player card
// (app/player/[playerId]/option/OptionSheet.js) for exercise and decline, the
// officers' panel (app/admin/fifth-year-option) for reverse, and that panel's
// page for loadFifthYearOptionBoard. The /fifth-year-option board is retired;
// its route only redirects.
//
// THERE IS DELIBERATELY NO COMMISSIONER CHECK AND NO OWNERSHIP CHECK HERE.
// The same reasoning as app/restructure/actions.js: the database is the gate,
// and exercise_fifth_year_option() / decline_fifth_year_option() distinguish
// "that player is not on your roster" from "a decision is already recorded"
// from "he is not option-eligible" with different sentences. An app-layer
// check would collapse all three into one generic refusal and tell the owner
// nothing they could act on. The can_decide flag decides which buttons
// are DRAWN; it is presentation, and it is not what stops anyone.
//
// THE SESSION CLIENT, NEVER adminClient(). These functions gate themselves on
// auth.uid(). Through the service-role client auth.uid() is NULL and every
// call would fail with "No owner record is linked to this login" -- the same
// trap the restructure actions carry a note about.
//
// ALL FOUR RETURN THEIR REFUSALS (ground rule 9). Next.js masks anything
// thrown out of a Server Action in a production build, replacing a carefully
// worded database refusal with "an error occurred in the Server Components
// render". .catch here means the network died, never that the database said
// no.

/** Shape a caught exception or a PostgREST error into the house refusal. */
function refusal(error, fallback) {
  const message = (error && error.message) || fallback;
  return { ok: false, message };
}

/**
 * The whole page in one call. fifth_year_option_board() returns the grid, the
 * rows, and per-row eligible / can_decide flags resolved against the caller.
 *
 * p_season is passed as null on purpose -- the function derives the current
 * season itself from league_config rather than the app hardcoding 2026, which
 * is the trap /cash and /admin/cash are still carrying.
 */
export async function loadFifthYearOptionBoard() {
  // A READ: a read-only observer (October 6, 2026) sees the board as the league
  // does. can_decide is false on every row for him, so no button is drawn, and
  // exercise/decline/reverse below stay on getCurrentTeamOwner() and refuse him.
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) {
    return { ok: false, message: 'You must be signed in as a team owner to view option decisions.' };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('fifth_year_option_board', { p_season: null });

  if (error) {
    return refusal(error, 'The option board could not be loaded.');
  }
  // The player row's headshots (lib/playerFaces.js; fails open).
  if (data && Array.isArray(data.rows)) {
    return { ok: true, data: Object.assign({}, data, { rows: await withFaces(supabase, data.rows, 'player_id') }) };
  }
  return { ok: true, data };
}

export async function exerciseFifthYearOption(contractId, note) {
  if (!contractId) {
    return { ok: false, message: 'Pick a player before exercising an option.' };
  }

  const me = await getCurrentTeamOwner();
  if (!me) {
    return { ok: false, message: 'You must be signed in as a team owner to exercise an option.' };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('exercise_fifth_year_option', {
    p_contract_id: contractId,
    p_note: note || null,
  });

  if (error) {
    return refusal(error, 'The option was refused and nothing was changed.');
  }

  revalidatePath('/admin/fifth-year-option');
  revalidatePath('/player/[playerId]', 'layout');
  // The exercise adds a season to the contract, so the surfaces that read
  // contracts move too. /restructure because a recorded decision is what unlocks the rookie
  // deal for restructure; the team route as a PATTERN, not the acting owner's
  // team, per the 9135fc1 fix.
  revalidatePath('/restructure');
  revalidatePath('/cap-sheet');
  revalidatePath('/team/[teamId]', 'page');

  return { ok: true, data };
}

export async function declineFifthYearOption(contractId, note) {
  if (!contractId) {
    return { ok: false, message: 'Pick a player before declining an option.' };
  }

  const me = await getCurrentTeamOwner();
  if (!me) {
    return { ok: false, message: 'You must be signed in as a team owner to decline an option.' };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('decline_fifth_year_option', {
    p_contract_id: contractId,
    p_note: note || null,
  });

  if (error) {
    return refusal(error, 'The decline was refused and nothing was changed.');
  }

  revalidatePath('/admin/fifth-year-option');
  revalidatePath('/player/[playerId]', 'layout');
  revalidatePath('/restructure');
  revalidatePath('/cap-sheet');
  revalidatePath('/team/[teamId]', 'page');

  return { ok: true, data };
}

/**
 * Commissioner / co-commissioner reversal, 96 hours. reverse_fifth_year_option()
 * holds the window and the officer check itself.
 *
 * ITS ONE CALLER IS app/admin/fifth-year-option/AdminFifthYearOptionPanel.js,
 * and it is deliberately NOT on the player card or the option sheet, which
 * treat the commissioner as an ordinary owner; the elevated ability lives in
 * the Admin section.
 *
 * This shipped for one turn with no caller at all, which is the exact shape of
 * the August 27 trade-draft defect -- discard_trade_draft() sitting unreachable
 * behind a missing button. If a future change removes the admin panel, remove
 * this wrapper with it rather than leaving it dangling again.
 *
 * The officer check and the 96-hour window are enforced INSIDE
 * reverse_fifth_year_option(). Nothing here or in the panel mirrors either.
 */
export async function reverseFifthYearOption(eventId, reason) {
  if (!eventId) {
    return { ok: false, message: 'Nothing was selected to reverse.' };
  }
  if (!reason || !String(reason).trim()) {
    return { ok: false, message: 'A reason is required to reverse an option decision.' };
  }

  const me = await getCurrentTeamOwner();
  if (!me) {
    return { ok: false, message: 'You must be signed in to reverse an option decision.' };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('reverse_fifth_year_option', {
    p_event_id: eventId,
    p_reason: reason,
  });

  if (error) {
    return refusal(error, 'The reversal was refused and nothing was changed.');
  }

  revalidatePath('/admin/fifth-year-option');
  revalidatePath('/player/[playerId]', 'layout');
  revalidatePath('/restructure');
  revalidatePath('/cap-sheet');
  revalidatePath('/team/[teamId]', 'page');

  return { ok: true, data };
}
