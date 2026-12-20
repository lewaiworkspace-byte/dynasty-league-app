'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import {
  getCurrentTeamOwner,
  getCurrentViewer,
  isCommissionerOrCo,
  isReviewOfficer,
  NOT_A_TEAM_OWNER_REFUSAL,
  COMMISSIONER_OR_CO_REFUSAL,
} from '../../lib/getCurrentTeamOwner';

// THE REVIEW PERIOD AND OWNER FLAGS (Rule Book v3.0 6.5(d), 7.10; December 20, 2026).
//
// Every rule lives in the database: who may flag (any owner whose team is not a party),
// the 24 or 72 hour window, the ruling deadline, who may rule (edfl_officer_may_rule:
// commissioner, a co-commissioner, or the treasurer only when every other officer is
// conflicted), expedited review and what approval does. This file collects input, calls
// the function and returns its refusal verbatim. Every action RETURNS { ok, message };
// none throws (CLAUDE.md ground rule 9).
//
// THE SWITCH. league_config.review_period_on. While it is false nothing opens a review,
// every loader below answers { on: false } and every surface draws nothing new.

function revalidateReviewSurfaces() {
  revalidatePath('/transactions');
  revalidatePath('/trades');
  revalidatePath('/trades/[tradeId]', 'page');
  revalidatePath('/admin/reviews');
  revalidatePath('/values');
  revalidatePath('/actions');
}

async function signedIn() {
  const viewer = await getCurrentViewer();
  return Boolean(viewer.owner || viewer.observer);
}

// A SETTINGS read, so it fails closed to "off": a failed read must never draw flag buttons
// over a log that has nothing to flag.
async function reviewSwitch(supabase) {
  const { data, error } = await supabase
    .from('league_config')
    .select('review_period_on')
    .eq('id', true)
    .maybeSingle();
  if (error || !data) return false;
  return Boolean(data.review_period_on);
}

// team_owners is readable only to its own row and to officers, so a flagger is named by
// their TEAM, which every owner can read.
async function teamNames(supabase, teamIds) {
  const teamName = {};
  if (teamIds.length === 0) return teamName;
  const { data } = await supabase.from('teams').select('id, name').in('id', teamIds);
  (data || []).forEach(function (t) { teamName[t.id] = t.name; });
  return teamName;
}

/**
 * Items under review (and, optionally, ones decided in the last seven days), each with its
 * flags. Filters: tradeId, contractId. Readable by every signed-in member.
 *
 * @returns {Promise<{ok:true, data:{on:boolean, items:Array}}|{ok:false, message:string}>}
 */
export async function loadReviews(filters) {
  if (!(await signedIn())) return { ok: false, message: 'Sign in to see items under review.' };
  const f = filters || {};
  const supabase = await createSupabaseServerClient();
  const on = await reviewSwitch(supabase);
  if (!on && !f.tradeId) return { ok: true, data: { on: false, items: [] } };

  let q = supabase
    .from('review_items')
    .select(
      'id, kind, trade_id, contract_id, team_ids, title, submitted_at, window_hours, review_ends_at, expedited_auto, expedited_requested_at, status, ruling_due_at, decision, decided_at, decision_reason, last_error'
    )
    .order('submitted_at', { ascending: false })
    .limit(50);
  if (f.tradeId) q = q.eq('trade_id', f.tradeId);
  if (f.contractId) q = q.eq('contract_id', f.contractId);
  if (f.openOnly) {
    q = q.in('status', ['in_review', 'flagged', 'failed']);
  } else if (!f.tradeId && !f.contractId) {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    q = q.or('status.in.(in_review,flagged,failed),decided_at.gte.' + since);
  }
  const { data: items, error } = await q;
  if (error) return { ok: false, message: error.message };
  const list = items || [];
  if (list.length === 0) return { ok: true, data: { on: on, items: [] } };

  const { data: flags, error: flagError } = await supabase
    .from('review_flags')
    .select('id, review_id, team_id, reason, created_at')
    .in('review_id', list.map(function (i) { return i.id; }))
    .order('created_at');
  if (flagError) return { ok: false, message: flagError.message };

  const teamIds = new Set();
  list.forEach(function (i) { (i.team_ids || []).forEach(function (t) { teamIds.add(t); }); });
  (flags || []).forEach(function (fl) { teamIds.add(fl.team_id); });
  const teamName = await teamNames(supabase, Array.from(teamIds));

  const byReview = {};
  (flags || []).forEach(function (fl) {
    (byReview[fl.review_id] = byReview[fl.review_id] || []).push({
      id: fl.id,
      team: teamName[fl.team_id] || 'A team',
      reason: fl.reason,
      createdAt: fl.created_at,
    });
  });

  return {
    ok: true,
    data: {
      on: on,
      items: list.map(function (i) {
        return {
          id: i.id,
          kind: i.kind,
          tradeId: i.trade_id,
          contractId: i.contract_id,
          teamIds: i.team_ids || [],
          teams: (i.team_ids || []).map(function (t) { return teamName[t] || 'A team'; }),
          title: i.title,
          submittedAt: i.submitted_at,
          windowHours: i.window_hours,
          reviewEndsAt: i.review_ends_at,
          expedited: Boolean(i.expedited_auto || i.expedited_requested_at),
          expeditedAuto: Boolean(i.expedited_auto),
          status: i.status,
          rulingDueAt: i.ruling_due_at,
          decision: i.decision,
          decidedAt: i.decided_at,
          decisionReason: i.decision_reason,
          lastError: i.last_error,
          // Decided here, on the server, so no client clock decides what is drawn. The
          // database refuses a late flag on its own.
          flaggable:
            (i.status === 'in_review' || i.status === 'flagged') &&
            new Date(i.review_ends_at).getTime() > Date.now(),
          flags: byReview[i.id] || [],
        };
      }),
    },
  };
}

/** Flag an item for review (7.10(c)). Any owner whose team is not a party. */
export async function flagReview(reviewId, reason) {
  const me = await getCurrentTeamOwner();
  if (!me) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
  if (!reason || reason.trim().length < 10) {
    return { ok: false, message: 'Say why you are flagging it (at least 10 characters).' };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('review_flag', {
    p_review_id: reviewId,
    p_reason: reason.trim(),
  });
  if (error) return { ok: false, message: error.message || 'The flag was refused.' };
  if (!data || !data.ok) return { ok: false, message: (data && data.message) || 'The flag was refused.' };
  revalidateReviewSurfaces();
  return { ok: true, data: data };
}

/** A party asks for an expedited review (7.10(d)). */
export async function requestExpeditedReview(reviewId) {
  const me = await getCurrentTeamOwner();
  if (!me) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('review_request_expedited', { p_review_id: reviewId });
  if (error) return { ok: false, message: error.message || 'The request was refused.' };
  if (!data || !data.ok) return { ok: false, message: (data && data.message) || 'The request was refused.' };
  revalidateReviewSurfaces();
  return { ok: true, data: data };
}

/**
 * An officer rules: approve (a flagged item, or an expedited one early) or reject a flagged
 * one with a reason. The database decides whether THIS officer may rule on THIS item.
 * Approval applies the action at once; an apply failure (a trade no longer legal, a
 * contract no longer active) comes back as the refusal and changes nothing.
 */
export async function ruleOnReview(reviewId, approve, reason) {
  const me = await getCurrentTeamOwner();
  if (!isReviewOfficer(me)) return { ok: false, message: COMMISSIONER_OR_CO_REFUSAL };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('review_rule', {
    p_review_id: reviewId,
    p_approve: Boolean(approve),
    p_reason: reason && reason.trim() ? reason.trim() : null,
  });
  if (error) return { ok: false, message: error.message || 'The ruling was refused and nothing changed.' };
  if (!data || !data.ok) return { ok: false, message: (data && data.message) || 'The ruling was refused.' };
  revalidateReviewSurfaces();
  revalidatePath('/team/[teamId]', 'page');
  revalidatePath('/cap-sheet');
  revalidatePath('/cash');
  return { ok: true, data: data };
}

// ---------------------------------------------------------------- Player Value Chart flags

/**
 * Flags on the Player Value Chart: every open flag plus answers from the last 30 days, with
 * the officer's reply. Readable by every signed-in member (6.5(d): the owner sees the reply).
 */
export async function loadPlayerValueFlags() {
  if (!(await signedIn())) return { ok: false, message: 'Sign in to see Player Value flags.' };
  const supabase = await createSupabaseServerClient();
  const on = await reviewSwitch(supabase);
  if (!on) return { ok: true, data: { on: false, flags: [] } };
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase
    .from('pvc_flags')
    .select(
      'id, player_id, team_id, comment, created_at, answer_due_at, status, answered_at, reply, flagged_per_year_value, flagged_total_ppv, corrected_per_year_value, applied_chart_date'
    )
    .or('status.eq.open,answered_at.gte.' + since)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return { ok: false, message: error.message };
  const rows = data || [];
  const playerIds = Array.from(new Set(rows.map(function (r) { return r.player_id; })));
  const teamIds = Array.from(new Set(rows.map(function (r) { return r.team_id; })));
  const [players, teams] = await Promise.all([
    playerIds.length > 0
      ? supabase.from('players').select('id, full_name, position').in('id', playerIds)
      : Promise.resolve({ data: [] }),
    teamIds.length > 0
      ? supabase.from('teams').select('id, name').in('id', teamIds)
      : Promise.resolve({ data: [] }),
  ]);
  const pn = {};
  (players.data || []).forEach(function (p) { pn[p.id] = p; });
  const tn = {};
  (teams.data || []).forEach(function (t) { tn[t.id] = t.name; });
  return {
    ok: true,
    data: {
      on: true,
      flags: rows.map(function (r) {
        return {
          id: r.id,
          playerId: r.player_id,
          player: pn[r.player_id] ? pn[r.player_id].full_name : 'A player',
          position: pn[r.player_id] ? pn[r.player_id].position : null,
          team: tn[r.team_id] || 'A team',
          comment: r.comment,
          createdAt: r.created_at,
          answerDueAt: r.answer_due_at,
          status: r.status,
          answeredAt: r.answered_at,
          reply: r.reply,
          flaggedPerYear: r.flagged_per_year_value,
          flaggedTotal: r.flagged_total_ppv,
          correctedPerYear: r.corrected_per_year_value,
          appliedChartDate: r.applied_chart_date,
        };
      }),
    },
  };
}

/** Flag a Player Value Chart entry, with a written concern (6.5(d)). */
export async function flagPlayerValue(playerId, comment) {
  const me = await getCurrentTeamOwner();
  if (!me) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
  if (!comment || comment.trim().length < 10) {
    return { ok: false, message: 'Write your concern about this value (at least 10 characters).' };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('pvc_flag', {
    p_player_id: playerId,
    p_comment: comment.trim(),
  });
  if (error) return { ok: false, message: error.message || 'The flag was refused.' };
  if (!data || !data.ok) return { ok: false, message: (data && data.message) || 'The flag was refused.' };
  revalidateReviewSurfaces();
  return { ok: true, data: data };
}

/** An officer answers a Player Value flag: correct the per-year value, or dismiss. */
export async function answerPlayerValueFlag(flagId, correct, perYearValue, reply) {
  const me = await getCurrentTeamOwner();
  if (!isCommissionerOrCo(me)) return { ok: false, message: COMMISSIONER_OR_CO_REFUSAL };
  const value = correct ? Number(perYearValue) : null;
  if (correct && (!Number.isInteger(value) || value <= 0)) {
    return { ok: false, message: 'A correction needs a per-year value above zero, in whole PPV.' };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('pvc_flag_answer', {
    p_flag_id: flagId,
    p_correct: Boolean(correct),
    p_per_year_value: value,
    p_reply: reply ? reply.trim() : null,
  });
  if (error) return { ok: false, message: error.message || 'The answer was refused.' };
  if (!data || !data.ok) return { ok: false, message: (data && data.message) || 'The answer was refused.' };
  revalidateReviewSurfaces();
  return { ok: true, data: data };
}
