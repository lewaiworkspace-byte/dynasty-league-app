'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import {
  getCurrentTeamOwner,
  getCurrentViewer,
  isCommissionerOrCo,
  COMMISSIONER_OR_CO_REFUSAL,
} from '../../lib/getCurrentTeamOwner';
import { poachActionFor, poachRuleFor } from '../../lib/poachAction';

// IN-SEASON FREE AGENCY AND POACHING -- the owner side and the commissioner's resolve.
//
// THIS FILE IS THE ONE OWNER OF THE OFFER PIPE. Phase 2D-3 (September 19 2026)
// moved poaching onto /poaching, and submitOffer did NOT move with it:
// app/poaching reads its own screen through app/poaching/actions.js, and every
// bid it takes comes back here. CLAUDE.md: "A poach bid is an ordinary
// submit_fa_offer call; the database routes it and opens a window with
// window_kind = 'poach'. Poach-ness is read from the window's kind, never from
// the offer -- offer_kind is 'active' on every poach bid. Do not add a poach
// flag to the offer or a second RPC." A second Server Action calling the same
// RPC is that second RPC one layer down, so there is not one.
//
// WHAT 2D-3 TOOK OUT OF loadFreeAgencyState. The poachable_players read and
// the poachingOpen flag are now app/poaching/actions.js's.
//
// WHAT OPTION C TOOK OUT (December 3, 2026). The offer form left both boards
// for the offer sheet, /players/offer/<player id>, which loadOfferSheet below
// reads. With it went the board's free agent pool (lib/freeAgentPool.js, a
// 70 KB file frozen in September), the name search and the contract index that
// both needed: a page-until-exhausted walk of every contract in the league on
// every load of /free-agency. The Players screen's Free agents view is where an
// owner finds a free agent now. The PPV weights went to the sheet.
//
// WHAT 2D-3 ADDED. A recently-resolved read, for the artboard's RESOLVED
// section. See the note on it below for why it is ordered on closes_at.
//
// NO WITHDRAWAL (rule 5.14(d)). withdraw_fa_offer refuses every call by design,
// so there is no withdraw action here any more. An owner may only resubmit a
// higher offer.
//
// A LEAGUE SURFACE. Every logged-in owner can open a window and offer into one.
// The only officer-gated calls are previewWindow and resolveWindow, matching FA-8.
//
// SEALED, AND THE DATABASE IS THE GATE. During a window nobody sees any offer's
// terms or who made them -- including the commissioner (FA-3, SR-31). That is
// enforced by RLS on free_agent_offers, not by anything here, so an owner
// reading the table directly through PostgREST sees exactly what this page
// shows them and nothing more.
//
// createSupabaseServerClient, never adminClient: every submit_fa_offer /
// resolve_fa_window call resolves the caller through auth.uid(), so a
// service-role client would be refused no matter who is signed in. Same
// reasoning as /waivers.
//
// Every function returns { ok, ... } and never throws.

function refusal() {
  return { ok: false, message: 'Sign in as a team owner to use free agency.' };
}

export async function loadFreeAgencyState() {
  // THE ONE READ ON THIS FILE THAT A READ-ONLY OBSERVER MAY MAKE (October 6, 2026).
  // An observer sees the board exactly as the league does and has no offers of his
  // own, so the two own-team reads below are skipped for him rather than attempted
  // with a null team. submitOffer, previewWindow and resolveWindow stay on
  // getCurrentTeamOwner() and refuse him; the database refuses him as well.
  const viewer = await getCurrentViewer();
  const me = viewer.owner;
  if (!me && !viewer.observer) return refusal();

  const supabase = await createSupabaseServerClient();

  // TWO ROUNDS (Option C, December 3, 2026). These reads used to run one after
  // another -- a dozen and more trips, the contract index alone several -- and
  // the page waited on every one. The season-free reads go first; the rest need
  // the season and go together. No round holds more than five connections
  // (data-fetching.md).
  //
  // RLS shows an owner only their own team's offers while a window is live.
  // An observer has no team and so no offers: skipped, not attempted.
  //
  // The owner's own standing PPV per offer, so a revision can be pitched above
  // it (5.14(d) refuses anything that is not strictly higher).
  // free_agent_offer_ppv is a security invoker view as of poach_07b, so RLS
  // returns this team's rows and resolved windows only -- the team filter here
  // is for clarity, not the seal.
  const none = Promise.resolve({ data: [], error: null });
  const [configRes, mineRes, ppvRes, wireRes] = await Promise.all([
    supabase.from('league_config').select('current_season_year').eq('id', true).single(),
    me
      ? supabase
          .from('free_agent_offers')
          .select('id, window_id, player_id, offer_kind, total_years, signing_bonus_total, status, submitted_at')
          .eq('team_id', me.team_id)
          .order('submitted_at', { ascending: false })
          .limit(200)
      : none,
    me
      ? supabase
          .from('free_agent_offer_ppv')
          .select('offer_id, total_ppv')
          .eq('team_id', me.team_id)
          .limit(200)
      : none,
    // 5.15/5.16(a): once the wire is live a cut no longer settles on the
    // spot. The database owns the switch (edfl_wire_live). Fails closed.
    supabase.rpc('edfl_wire_live'),
  ]);
  if (mineRes.error) return { ok: false, message: mineRes.error.message };
  if (ppvRes.error) return { ok: false, message: ppvRes.error.message };
  const season = configRes.data?.current_season_year || 2026;

  // THE LIVE BOARD -- every window still running or waiting on a resolve, of
  // BOTH kinds. A poach window is a free agency window, and this is the one
  // place the league sees every live window at once; /poaching answers a
  // different question (who is exposed) and draws no window card of its own.
  //
  // RECENTLY RESOLVED -- the artboard's third block. ORDERED ON closes_at, NOT
  // ON WHEN IT RESOLVED, and the page's wording says "closed" for that reason:
  // free_agent_window_board does not expose resolved_at. opened_by is readable
  // in the resolved read and only there: the board view returns it null while a
  // window is open or closed-unresolved, which is the whole of the
  // sealed-opener rule (CLAUDE.md). Nothing reaches for it another way.
  //
  // 5.14(b), the first-offer exemption, through the league_calendar VIEW for
  // is_past: decided server-side, never by a clock in JavaScript. FAILS
  // CLOSED -- a missing row or a failed read gives false.
  const [boardRes, resolvedRes, { data: exemptRow }] = await Promise.all([
    supabase
      .from('free_agent_window_board')
      .select(
        'window_id, player_id, player_name, position, season_year, opened_at,' +
          ' closes_at, status, opened_by, is_contested, window_kind, incumbent_team_id,' +
          ' incumbent_team_name, retain_bar_ppv, outcome, rookie_bid_floor_ppv'
      )
      .eq('season_year', season)
      .in('status', ['open', 'closed'])
      .order('closes_at', { ascending: true }),
    supabase
      .from('free_agent_window_board')
      .select(
        'window_id, player_id, player_name, position, closes_at, opened_by,' +
          ' window_kind, incumbent_team_name, outcome'
      )
      .eq('season_year', season)
      .eq('status', 'resolved')
      .order('closes_at', { ascending: false })
      .limit(12),
    supabase
      .from('league_calendar')
      .select('starts_at, is_past')
      .eq('season_year', season)
      .eq('rule_ref', '5.14(b)')
      .order('starts_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (boardRes.error) return { ok: false, message: boardRes.error.message };
  if (resolvedRes.error) return { ok: false, message: resolvedRes.error.message };

  const ppvById = new Map((ppvRes.data || []).map(function (r) { return [r.offer_id, r.total_ppv]; }));
  const myOffers = (mineRes.data || []).map(function (o) {
    return Object.assign({}, o, {
      total_ppv: ppvById.has(o.id) ? Number(ppvById.get(o.id)) : null,
    });
  });

  return {
    ok: true,
    data: {
      season: season,
      board: boardRes.data || [],
      resolved: resolvedRes.data || [],
      myOffers: myOffers,
      firstOfferUntil: exemptRow?.starts_at || null,
      firstOfferExemptionActive: exemptRow?.is_past === false,
      wireLive: wireRes.data === true,
      teamId: me ? me.team_id : null,
      canResolve: isCommissionerOrCo(me),
    },
  };
}

// THE OFFER SHEET'S READ (Option C, December 3, 2026).
//
// /players/offer/<player id> is the one place an owner makes an in-season
// offer or a poach bid: the Players screen, the Watchlist, the player card and
// both boards all link to it, and SheetHost opens it in the pop-up sheet. This
// reads everything the sheet draws for ONE player, in at most three rounds of
// at most six reads each, where the boards it replaces read the whole league
// (the free agency board walked every contract row on every load).
//
// WHICH FORM IT IS, AND WHY THIS DOES NOT DECIDE IT. A player on a practice
// squad contract (a poachable_players row) gets a poach bid; a player with no
// active contract gets a free agency offer; anyone else gets no form. That is
// the same reading the two boards made, and it is only what to draw:
// submit_fa_offer routes the offer and opens the window kind itself, and
// edfl_free_agent_eligible / edfl_poach_eligible re-test everything on submit.
//
// A read-only observer gets the player and no form. Never throws.
export async function loadOfferSheet(playerId) {
  const viewer = await getCurrentViewer();
  const me = viewer.owner;
  if (!me && !viewer.observer) return refusal();
  if (typeof playerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(playerId)) {
    return { ok: false, message: 'That is not a player.' };
  }

  const supabase = await createSupabaseServerClient();
  const none = Promise.resolve({ data: [], error: null });

  // ROUND ONE: the player, his contracts, his practice squad row if he has one,
  // and this owner's own offers on him (RLS: own team only while sealed).
  const [configRes, playerRes, contractRes, poachRes, mineRes] = await Promise.all([
    supabase.from('league_config').select('current_season_year').eq('id', true).single(),
    // sleeper_player_id non-null, as the old search required: the stats
    // loader's suffixed duplicate rows carry none and cannot be signed.
    supabase
      .from('players')
      .select('id, full_name, position, nfl_team, sleeper_player_id')
      .eq('id', playerId)
      .not('sleeper_player_id', 'is', null)
      .maybeSingle(),
    supabase.from('contracts').select('id, status').eq('player_id', playerId),
    supabase
      .from('poachable_players')
      .select(
        'contract_id, player_id, player_name, position, nfl_team, team_id, team_name,' +
          ' contract_type, bar_ppv, bid_floor_ppv, season_cash, live_window_id, on_waivers, pending_cut,' +
          ' poaching_open, poach_exempt, poachable_from'
      )
      .eq('player_id', playerId)
      .limit(1),
    me
      ? supabase
          .from('free_agent_offers')
          .select('id, window_id, total_years, status, submitted_at')
          .eq('team_id', me.team_id)
          .eq('player_id', playerId)
          .order('submitted_at', { ascending: false })
          .limit(20)
      : none,
  ]);
  if (playerRes.error) return { ok: false, message: playerRes.error.message };
  if (contractRes.error) return { ok: false, message: contractRes.error.message };
  if (poachRes.error) return { ok: false, message: poachRes.error.message };
  if (mineRes.error) return { ok: false, message: mineRes.error.message };
  const season = configRes.data?.current_season_year || 2026;
  const p = playerRes.data;
  if (!p) return { ok: false, message: 'That player could not be found.' };

  const contracts = contractRes.data || [];
  const poachRow = (poachRes.data || [])[0] || null;
  const taken = contracts.some(function (c) { return c.status === 'active'; });
  const mode = poachRow ? 'poach' : taken ? 'none' : 'offer';

  // ROUND TWO: his live window (either kind), the PPV weights, the wire flag,
  // the first-offer exemption (an offer only) and this team's taxi state for
  // the 3.3(d)/(e) notice. ps_count / taxi_squad_size are the view the
  // compliance banner prints, so the two cannot disagree.
  const [winRes, weightRes, wireRes, exemptRes, taxiRes, roomRes] = await Promise.all([
    mode === 'none'
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('free_agent_window_board')
          .select('window_id, closes_at, status, window_kind, retain_bar_ppv, rookie_bid_floor_ppv')
          .eq('season_year', season)
          .eq('player_id', playerId)
          .in('status', ['open', 'closed'])
          .order('closes_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
    supabase
      .from('ppv_weight_table')
      .select('contract_year_number, guaranteed_weight, non_guaranteed_weight, roster_bonus_weight, option_bonus_weight')
      .order('contract_year_number', { ascending: true }),
    supabase.rpc('edfl_wire_live'),
    mode === 'offer'
      ? supabase
          .from('league_calendar')
          .select('starts_at, is_past')
          .eq('season_year', season)
          .eq('rule_ref', '5.14(b)')
          .order('starts_at', { ascending: true })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    me && mode !== 'none'
      ? supabase.rpc('edfl_taxi_origin_actives', { p_team_id: me.team_id })
      : none,
    me && mode !== 'none'
      ? supabase
          .from('team_inseason_compliance')
          .select('ps_count, taxi_squad_size')
          .eq('team_id', me.team_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (winRes.error) return { ok: false, message: winRes.error.message };
  const win = winRes.data || null;

  // ROUND THREE, only when this owner already has an offer standing in his
  // live window: its PPV, so a raise can be pitched above it (5.14(d) refuses
  // anything not strictly higher). The same reducer as the boards: a live
  // offer always wins over an older one.
  let standing = null;
  if (win) {
    (mineRes.data || []).forEach(function (o) {
      if (o.window_id !== win.window_id) return;
      if (!standing || (standing.status !== 'submitted' && o.status === 'submitted')) standing = o;
    });
    if (standing && standing.status !== 'submitted') standing = null;
  }
  if (standing) {
    const { data: ppvRow } = await supabase
      .from('free_agent_offer_ppv')
      .select('offer_id, total_ppv')
      .eq('offer_id', standing.id)
      .maybeSingle();
    standing = {
      total_years: standing.total_years,
      total_ppv: ppvRow && ppvRow.total_ppv !== null ? Number(ppvRow.total_ppv) : null,
    };
  }

  // A poach bid's context, exactly as the poaching board built it. Whether a
  // bid may be offered at all is lib/poachAction.js, the board's own order.
  let poach = null;
  let blocked = null;
  if (mode === 'poach') {
    const act = poachActionFor(poachRow, {
      poachingOpen: poachRow.poaching_open === true,
      readOnly: !me,
      myTeamId: me ? me.team_id : null,
      now: Date.now(),
    });
    if (!act.label) {
      blocked = act.graceUntil
        ? { status: 'grace', until: act.graceUntil }
        : { status: act.status || (poachRow.poaching_open ? null : 'closed') };
    }
    poach = {
      teamId: poachRow.team_id,
      teamName: poachRow.team_name,
      isMine: Boolean(me) && poachRow.team_id === me.team_id,
      rule: poachRuleFor(poachRow, win && win.window_kind === 'poach' ? win : null),
      seasonCash: Number(poachRow.season_cash) || 0,
      windowOpen: Boolean(poachRow.live_window_id),
      contractType: poachRow.contract_type,
    };
  }

  const exemptRow = exemptRes.data || null;
  return {
    ok: true,
    data: {
      season: season,
      mode: mode,
      readOnly: !me,
      blocked: blocked,
      player: {
        id: p.id,
        full_name: p.full_name,
        position: p.position,
        nfl_team: p.nfl_team,
        sleeper_player_id: p.sleeper_player_id,
        hasPriorContract: contracts.length > 0,
      },
      poach: poach,
      window: win ? { closes_at: win.closes_at, status: win.status, kind: win.window_kind } : null,
      standing: standing,
      weightRows: weightRes.data || [],
      wireLive: wireRes.data === true,
      // 5.14(b): the database's is_past turns it on; the sheet only says so.
      firstOfferUntil: exemptRow?.starts_at || null,
      firstOfferExemptionActive: exemptRow?.is_past === false,
      taxiReturning: taxiRes.data || [],
      taxiRoom: roomRes.data || null,
    },
  };
}

// THE ONE OFFER CALL IN THE APP. The offer sheet (/players/offer/<player id>)
// reaches it through components/OfferForm.js, for an offer and a poach bid alike. Nothing here decides whether a call is a
// poach: the database sees the player holds a practice squad contract and opens
// a window with window_kind 'poach'.
export async function submitOffer(input) {
  const me = await getCurrentTeamOwner();
  if (!me) return refusal();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('submit_fa_offer', {
    p_player_id: input.playerId,
    p_offer_kind: input.offerKind,
    p_total_years: input.totalYears,
    p_void_years: input.voidYears || 0,
    p_signing_bonus_total: input.signingBonusTotal,
    p_years: input.years,
    // Its own array, not a key inside a contract year. The database defaults it
    // to [] so an older client that omits it still works.
    p_option_bonuses: input.optionBonuses || [],
  });

  if (error) return { ok: false, message: error.message };

  revalidatePath('/free-agency');
  // The exposure list on /poaching shows a WINDOW OPEN marker the moment one exists.
  revalidatePath('/poaching');
  return { ok: true, data: data };
}

// FA-8. Read-only: shows the full ranking and the reason each offer fails, and
// creates nothing. The database gates it for real -- officers only, and only
// once the window has closed (migration fa_m0) -- because the ranking is the
// sealed offers themselves.
export async function previewWindow(windowId) {
  const me = await getCurrentTeamOwner();
  if (!isCommissionerOrCo(me)) return { ok: false, message: COMMISSIONER_OR_CO_REFUSAL };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('preview_fa_window', { p_window_id: windowId });
  if (error) return { ok: false, message: error.message };
  return { ok: true, data: data };
}

export async function resolveWindow(windowId) {
  const me = await getCurrentTeamOwner();
  if (!isCommissionerOrCo(me)) return { ok: false, message: COMMISSIONER_OR_CO_REFUSAL };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('resolve_fa_window', { p_window_id: windowId });
  if (error) return { ok: false, message: error.message };

  revalidatePath('/free-agency');
  revalidatePath('/poaching');
  revalidatePath('/transactions');
  revalidatePath('/cap-sheet');
  // A poach retained on the rookie contract posts the opening team's fine --
  // only on a window opened before PO-19 (October 9 2026), which removed both.
  // Kept so such a window still refreshes the page when it resolves.
  revalidatePath('/league-finances');
  return { ok: true, data: data };
}
