'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentTeamOwner } from '../../lib/getCurrentTeamOwner';

// PLAYER AGENCY -- the owner's moves (UI test batch 46, December 5, 2026).
//
// EVERY RULE IS IN THE DATABASE. Each action calls one public.edfl_agency_* function, which finds
// the caller's team from auth.uid(), checks the owner-screens switch, calls the engine and RETURNS
// its refusal as a sentence ({ ok: false, message }). Nothing here decides an outcome, computes
// money or PPV, or rewords a refusal (database-boundary.md).
//
// THE SESSION CLIENT, NEVER adminClient(): the functions gate on auth.uid(), which is NULL through
// the service-role client.
//
// The login check below is the independent second layer (access.md); the database is the gate.

async function call(fn, args, paths) {
  const me = await getCurrentTeamOwner();
  if (!me || !me.team_id) return { ok: false, message: 'You must be signed in as a team owner.' };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, message: error.message || 'The database did not answer. Try again.' };
  if (!data || typeof data !== 'object') return { ok: false, message: 'The database did not answer. Try again.' };
  if (data.ok) for (const p of paths || []) revalidatePath(p);
  return data;
}

/** Total, PPV and guaranteed share of the terms being typed (public weights only). */
export async function previewTerms(terms) {
  const me = await getCurrentTeamOwner();
  if (!me || !me.team_id) return { ok: false, message: 'You must be signed in as a team owner.' };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('edfl_agency_terms_preview', { p_terms: terms });
  if (error || !data) return { ok: false, message: (error && error.message) || 'No preview.' };
  return { ok: true, ...data };
}

export async function answerRequest(requestId, answer) {
  return call('edfl_agency_answer_request', { p_request: requestId, p_answer: answer }, ['/agency']);
}

export async function openTalk(playerId) {
  return call('edfl_agency_open_talk', { p_player: playerId }, ['/agency']);
}

export async function makeOffer(talkId, terms) {
  return call('edfl_agency_make_offer', { p_talk: talkId, p_terms: terms }, ['/agency', '/agency/talk/' + talkId]);
}

/** One last offer after he walks (Lewis, Dec 6, 2026); the database decides whether it is open and whether it signs. */
export async function lastOffer(talkId, terms) {
  return call('edfl_agency_last_offer', { p_talk: talkId, p_terms: terms }, ['/agency', '/agency/talk/' + talkId]);
}

export async function endTalk(talkId, how) {
  return call('edfl_agency_end_talk', { p_talk: talkId, p_how: how }, ['/agency', '/agency/talk/' + talkId]);
}

export async function answerRevisit(talkId, revisit) {
  return call('edfl_agency_answer_revisit', { p_talk: talkId, p_revisit: Boolean(revisit) }, ['/agency/talk/' + talkId]);
}

export async function faBid(marketId, terms) {
  return call('edfl_agency_fa_bid', { p_market: marketId, p_terms: terms }, ['/agency', '/agency/fa/' + marketId]);
}

export async function faWithdraw(marketId, bidId) {
  return call('edfl_agency_fa_withdraw', { p_bid: bidId }, ['/agency', '/agency/fa/' + marketId]);
}
