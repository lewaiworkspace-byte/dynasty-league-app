'use server';

import { revalidateTag } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { TEAM_LOGO_TAG } from '../../lib/teamLogoPaths';
import { getCurrentTeamOwner, NOT_A_TEAM_OWNER_REFUSAL } from '../../lib/getCurrentTeamOwner';

/**
 * OWNER SETTINGS -- Server Actions. October 4, 2026.
 *
 * One write, a thin call to one database function:
 *   save_my_roster_prefs   the signed-in owner's automatic IR choices
 *
 * The DATABASE is the gate: the function reads auth.uid() and writes the
 * caller's own row only, so there is no owner id to pass. Before it is asked,
 * getCurrentTeamOwner() refuses a login with no team_owners row (the read-only
 * observer, or a login not yet linked to a team), like every write action.
 * Refusals are RETURNED, not thrown (CLAUDE.md ground rule 9: a production
 * build masks a thrown message).
 *
 * The notification and contact-card writes keep their own actions
 * (app/notifications/actions.js, components/ownerInfoActions.js); this page
 * only gathers the three forms in one place.
 *
 * Rulings (Commissioner, October 4, 2026):
 *   AI-1  move IR players who lose IR/Out/Doubtful/PUP back to the Active
 *         Roster -- even when that puts the team over a limit.
 *   AI-2  move Active Roster players who carry IR/Out/Doubtful/PUP to IR --
 *         Active Roster only, never the practice squad.
 */
export async function saveRosterPrefs(input) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: 'Your session has ended. Sign in again.' };
    if (!(await getCurrentTeamOwner())) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };

    const { data, error } = await supabase.rpc('save_my_roster_prefs', {
      p_auto_ir_to_active: Boolean(input && input.toActive),
      p_auto_ir_to_ir: Boolean(input && input.toIr),
    });
    if (error) return { ok: false, message: error.message || 'Your choices could not be saved.' };
    return { ok: true, prefs: data };
  } catch (e) {
    return { ok: false, message: 'Your choices could not be saved. Check your connection and try again.' };
  }
}

/**
 * SETTINGS v2 -- UI test batch 74, December 13, 2026 (Lewis picked option B v2
 * of the Settings revamp). Four more thin calls, each to one database function
 * that reads auth.uid() and composes its own refusal:
 *   save_my_start_page(p_page)   where '/' sends this owner (league default)
 *   set_my_team_logo(p_path)     after the browser uploads to the team-logos
 *                                bucket, inside the team's own folder
 *   reset_my_team_logo()         back to the league's logo file
 *   submit_app_feedback(p_body)  Help and feedback; officers read it
 * Same two layers and the same return-don't-throw rule as saveRosterPrefs.
 */
async function ownerSession() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { refusal: 'Your session has ended. Sign in again.' };
  if (!(await getCurrentTeamOwner())) return { refusal: NOT_A_TEAM_OWNER_REFUSAL };
  return { supabase };
}

export async function saveStartPage(page) {
  try {
    const s = await ownerSession();
    if (s.refusal) return { ok: false, message: s.refusal };
    const { data, error } = await s.supabase.rpc('save_my_start_page', { p_page: String(page || '') });
    if (error) return { ok: false, message: error.message || 'Your start page could not be saved.' };
    return { ok: true, page: data };
  } catch (e) {
    return { ok: false, message: 'Your start page could not be saved. Check your connection and try again.' };
  }
}

export async function setTeamLogo(path) {
  try {
    const s = await ownerSession();
    if (s.refusal) return { ok: false, message: s.refusal };
    const { error } = await s.supabase.rpc('set_my_team_logo', { p_path: String(path || '') });
    if (error) return { ok: false, message: error.message || 'The logo could not be saved.' };
    revalidateTag(TEAM_LOGO_TAG);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: 'The logo could not be saved. Check your connection and try again.' };
  }
}

export async function resetTeamLogo() {
  try {
    const s = await ownerSession();
    if (s.refusal) return { ok: false, message: s.refusal };
    const { error } = await s.supabase.rpc('reset_my_team_logo');
    if (error) return { ok: false, message: error.message || 'The logo could not be reset.' };
    revalidateTag(TEAM_LOGO_TAG);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: 'The logo could not be reset. Check your connection and try again.' };
  }
}

export async function submitFeedback(body) {
  try {
    const s = await ownerSession();
    if (s.refusal) return { ok: false, message: s.refusal };
    const { error } = await s.supabase.rpc('submit_app_feedback', { p_body: String(body || '') });
    if (error) return { ok: false, message: error.message || 'Your feedback could not be sent.' };
    return { ok: true };
  } catch (e) {
    return { ok: false, message: 'Your feedback could not be sent. Check your connection and try again.' };
  }
}
