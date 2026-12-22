// THE CARD'S ACTION READS -- UI test batch 32, November 21, 2026.
//
// Lewis's canvas "EDFL Player Cards (test site): Mini and Full": an Actions box
// on the Mini card, and on both cards a four-button Actions box (Watch, Trade,
// Poach, Claim) when the player belongs to another owner. This file reads what
// the buttons need, and DECIDES NOTHING: whether Poach or Claim is open is the
// Players screen's own column (`action`, `placement_id`, `poach_floor_ppv` of
// edfl_players_rows_v3, the one body behind the Players and Watchlist tabs,
// SR-70); whether he is on the viewer's watchlist is edfl_watchlist_ids();
// his trade-block icon is a column of edfl_team_roster_trade_icons(team).
//
// A failed read is returned as an `error` string and the card draws the button
// greyed with the error in its explanation: never a button that looks fine
// (L14). All three reads run on the session client (they find the viewer's team
// through auth.uid()).
//
// THE FIFTH YEAR OPTION (December 13, 2026): a fourth read,
// fifth_year_option_status(contract), made only for a rookie contract (no other
// type carries an option, and the function would only say so). Its answer goes
// through optionView() (FifthYearOption.js), which keeps the same window the
// retired board listed. A failed read comes back as optionError, shown in the
// Contract box; it does not grey the other buttons.

import { optionView } from './FifthYearOption';

export async function loadCardActions(supabase, opts) {
  const playerId = opts.playerId;
  const season = opts.season;
  const holderTeamId = opts.holderTeamId || null;
  const isMine = Boolean(opts.isMine);
  const needRow = !isMine && Boolean(opts.hasTeam);
  // The full card has already read these in one call (loadCard.js, `reads`):
  // the same rows, cut down to this player. A part it did not read is read here.
  const reads = opts.reads || {};
  const wantOption = Boolean(opts.contractId) && opts.contractType === 'rookie';

  const [rowRes, watchRes, iconRes, optRes] = await Promise.all([
    reads.row
      ? reads.row
      : needRow
      ? supabase.rpc('edfl_players_rows_v3', {
          p_season: season,
          p_view: 'all',
          p_ids: [playerId],
          p_limit: 1,
          p_offset: 0,
        })
      : Promise.resolve({ data: [], error: null }),
    reads.watch
      ? reads.watch
      : needRow ? supabase.rpc('edfl_watchlist_ids') : Promise.resolve({ data: [], error: null }),
    reads.icon
      ? reads.icon
      : holderTeamId
      ? supabase.rpc('edfl_team_roster_trade_icons', { p_team_id: holderTeamId })
      : Promise.resolve({ data: [], error: null }),
    reads.option
      ? reads.option
      : wantOption
      ? supabase.rpc('fifth_year_option_status', { p_contract_id: opts.contractId })
      : Promise.resolve({ data: null, error: null }),
  ]);

  const row = rowRes.data && rowRes.data[0] ? rowRes.data[0] : null;
  const watched = (watchRes.data || []).map(function (x) {
    return typeof x === 'string' ? x : x && (x.edfl_watchlist_ids || x.player_id);
  });
  const icon = (iconRes.data || []).find(function (r) {
    return r.player_id === playerId;
  });

  return {
    row: row,
    watching: watched.indexOf(playerId) >= 0,
    tradeIcon: icon ? icon.trade_icon : null,
    tradeContractId: icon ? icon.contract_id : row ? row.contract_id : null,
    option: optRes.error ? null : optionView(optRes.data, season),
    optionError: optRes.error ? optRes.error.message : null,
    error: rowRes.error
      ? rowRes.error.message
      : watchRes.error
      ? watchRes.error.message
      : iconRes.error
      ? iconRes.error.message
      : null,
  };
}
