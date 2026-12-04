'use server';

import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';

// POACHING (rule 5.17) -- the screen's read, and nothing else.
//
// THERE IS NO SUBMIT IN THIS FILE, DELIBERATELY. A poach bid is an ordinary
// submit_fa_offer call and that action lives in app/free-agency/actions.js,
// where the RPC's one caller belongs. CLAUDE.md: "Poaching is free agency on a
// practice squad player, not a separate system... Do not add a poach flag to
// the offer or a second RPC." A second Server Action wrapping the same RPC
// would be that second RPC one layer down, and the two would drift the first
// time the payload changed. components/OfferForm.js imports the real one, and
// the offer sheet (/players/offer/<player id>) is where it is mounted.
//
// THERE IS NO OFFICER CONTROL HERE EITHER. R-1 puts Preview and Resolve on the
// board that holds the offers, and a poach window is on /free-agency's board
// with every other live window. This screen answers a different question --
// who is exposed, and what would it take -- and draws no window card.
//
// WHETHER POACHING IS OPEN IS THE DATABASE'S, TWICE OVER. poachable_players
// carries its own poaching_open flag (the calendar test, evaluated in the
// view), and the 5.17 calendar row below carries is_past, evaluated at query
// time. Neither is a clock in JavaScript, and the screen fails closed: a
// missing row or a failed read reads as shut.
//
// WHAT THIS SCREEN SHOWS WHILE POACHING IS SHUT. The whole exposure list, with
// a closed-state card above it saying when it opens. That is the approved
// artboard, and it is not a widening: poachable_players is granted to
// authenticated and to nothing else, so every signed-in owner can already read
// every row of it through PostgREST whether or not a page draws it. What
// changes is that an owner can now see his own exposure BEFORE the window
// opens, which is the only moment the information is worth anything to him.
//
// Every function returns { ok, ... } and never throws.

function refusal() {
  return { ok: false, message: 'Sign in as a team owner to use poaching.' };
}

export async function loadPoachingState() {
  // A read-only observer (October 6, 2026) sees the exposure list as the league
  // does; he holds no squad and no offers, so the own-team read below is skipped.
  // There is no write in this file. See getCurrentViewer().
  const viewer = await getCurrentViewer();
  const me = viewer.owner;
  if (!me && !viewer.observer) return refusal();

  const supabase = await createSupabaseServerClient();

  // TWO ROUNDS, NOT SEVEN (Option C, December 3, 2026). These reads used to run
  // one after another, about a second of waiting on the database before the
  // page could draw. Only the season-filtered reads need the season, so the
  // rest go in the first round; neither round holds more than four connections
  // (data-fetching.md: the API layer has about ten for the whole league).
  //
  // RULE 5.17. Every practice squad contract in the league, from
  // poachable_players (authenticated only, never anon). One row per contract:
  // the rookie bar and the floor a new window would stamp (bid_floor_ppv,
  // PO-19), this season's cash (the PO-17 floor), whether a poach
  // window is already live on him, and the two exclusions -- on waivers, or
  // designated to be cut -- and, since September 21 2026, the two rule 5.17(l)-(m)
  // exclusions: poach_exempt (his team has exempted him; shown to the league by
  // ruling) and poachable_from (he was on the active roster inside the last 24
  // hours and is not poachable until that instant). None of them is a gate:
  // submit_fa_offer re-tests all of it through edfl_poach_eligible on every bid. At most ten squads of nine,
  // so the ceiling is not a concern; ordered for a stable render.
  //
  // RLS shows an owner only their own team's offers while a window is live.
  // Used for the IN marker on a row this owner has already bid on.
  const [configRes, squadRes, mineRes] = await Promise.all([
    supabase
      .from('league_config')
      .select('current_season_year, poach_rookie_bid_premium')
      .eq('id', true)
      .single(),
    supabase
      .from('poachable_players')
      .select(
        'contract_id, player_id, player_name, position, nfl_team, team_id, team_name,' +
          ' contract_type, bar_ppv, bid_floor_ppv, season_cash, live_window_id, on_waivers, pending_cut,' +
          ' poaching_open, poach_exempt, poachable_from'
      )
      .order('team_name', { ascending: true })
      .order('player_name', { ascending: true })
      .limit(500),
    me
      ? supabase
          .from('free_agent_offers')
          .select('id, window_id, player_id, offer_kind, total_years, status, submitted_at')
          .eq('team_id', me.team_id)
          .order('submitted_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const config = configRes.data;
  const season = config?.current_season_year || 2026;
  const { data: squads, error: squadErr } = squadRes;
  if (squadErr) return { ok: false, message: squadErr.message };
  if (mineRes.error) return { ok: false, message: mineRes.error.message };
  const mine = mineRes.data || [];

  // THE 5.17 WINDOW ITSELF, from the calendar view for its is_past -- a boolean
  // the database evaluates at query time. starts_at and ends_at are returned
  // for the wording and for the countdown; the decision of whether the market
  // is open is never taken from them in JavaScript.
  //
  // Dated rules are calendar rows, not constants (CLAUDE.md): moving poaching
  // is an UPDATE to this one row, and this screen follows it without a code
  // change.
  //
  // Live poach windows only. The board view returns opened_by null while a
  // window is open, which is the sealed-opener rule, and this screen never
  // asks for it another way -- it only needs to know THAT a window is live on
  // a player, which poachable_players.live_window_id already says. The board
  // read is here for closes_at, so the row can carry a countdown.
  const [{ data: ruleRow }, winRes] = await Promise.all([
    supabase
      .from('league_calendar')
      .select('starts_at, ends_at, is_past, title')
      .eq('season_year', season)
      .eq('rule_ref', '5.17')
      .order('starts_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('free_agent_window_board')
      .select('window_id, player_id, closes_at, status, is_contested, retain_bar_ppv, rookie_bid_floor_ppv')
      .eq('season_year', season)
      .eq('window_kind', 'poach')
      .in('status', ['open', 'closed'])
      .order('closes_at', { ascending: true }),
  ]);
  const { data: windows, error: winErr } = winRes;
  if (winErr) return { ok: false, message: winErr.message };

  // THE PPV WEIGHTS, THE WIRE FLAG AND THE TAXI READS LEFT THIS FILE on
  // December 3, 2026: they were the offer form's, and the form now lives in
  // the offer sheet, which reads them for one player (loadOfferSheet in
  // app/free-agency/actions.js).

  return {
    ok: true,
    data: {
      season: season,
      squads: squads || [],
      // The view's own flag, not the calendar comparison and not a clock. Both
      // are the database's; this is the one the bid is tested against.
      poachingOpen: (squads || []).some(function (r) { return r.poaching_open === true; }),
      opensAt: ruleRow?.starts_at || null,
      closesAt: ruleRow?.ends_at || null,
      // is_past on the 5.17 row means "the market has opened". The polarity
      // belongs at the call site and not in a helper (CLAUDE.md), which is why
      // it is named here rather than passed on as is_past.
      windowHasOpened: ruleRow?.is_past === true,
      windows: windows || [],
      // PO-19's percentage, for the one sentence that states the rule. The
      // floor figures themselves come from the database, never from this.
      rookiePremium: config?.poach_rookie_bid_premium ?? null,
      myOffers: mine,
      teamId: me ? me.team_id : null,
    },
  };
}
