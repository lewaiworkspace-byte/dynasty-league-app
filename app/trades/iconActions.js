'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentTeamOwner } from '../../lib/getCurrentTeamOwner';

// THE TRADE ICON TAP -- Trades rework (UI test, December 2026).
//
// Lewis, December 5, 2026 (Trades rework canvas): tapping the trade icon
// toggles. On your own player it puts him on or takes him off the trade block;
// on another team's player it shows or withdraws your interest, which the whole
// league sees (the holder sees which teams; everyone else sees the arrow and a
// count). The same tap everywhere the icon is drawn (components/TradeIconButton.js).
//
// THE DATABASE DECIDES. trade_block_set() is the block write (holder only,
// active contract, not on waivers; source 'card'); edfl_trade_interest_toggle()
// sets the viewer's watchlist marker to league-visible or back to private.
// Withdrawing interest leaves the player on the private watchlist. After the
// write the icon is re-read from edfl_team_roster_trade_icons(holder), so the
// picture drawn is the database's, never a guess.
//
// Refusals are RETURNED, never thrown (CLAUDE.md ground rule 9).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {{mine:boolean, contractId:string, playerId:string, teamId:string, on?:boolean}} input
 *   mine: the viewer holds him (a block toggle) or not (an interest toggle).
 *   on: for a block toggle, true to put him on the block, false to take him off.
 * @returns {Promise<{ok:true, icon:(string|null), interested?:boolean}|{ok:false, message:string}>}
 */
export async function toggleTradeIcon(input) {
  const me = await getCurrentTeamOwner();
  if (!me) return { ok: false, message: 'Only a team owner can use the trade block.' };
  const i = input || {};
  if (!UUID.test(String(i.contractId || '')) || !UUID.test(String(i.playerId || '')) || !UUID.test(String(i.teamId || ''))) {
    return { ok: false, message: 'That player could not be found.' };
  }

  const supabase = await createSupabaseServerClient();
  let interested;
  if (i.mine) {
    const { error } = await supabase.rpc('trade_block_set', {
      p_contract_id: i.contractId,
      p_on: i.on === true,
      p_source: 'card',
    });
    if (error) return { ok: false, message: error.message || 'The trade block could not be changed.' };
  } else {
    const { data, error } = await supabase.rpc('edfl_trade_interest_toggle', { p_player_id: i.playerId });
    if (error) return { ok: false, message: error.message || 'Your interest could not be changed.' };
    if (!data || data.ok !== true) {
      return { ok: false, message: (data && data.message) || 'Your interest could not be changed.' };
    }
    interested = Boolean(data.interested);
  }

  const { data: icons, error: iconErr } = await supabase.rpc('edfl_team_roster_trade_icons', { p_team_id: i.teamId });
  const row = iconErr ? null : (icons || []).find(function (r) { return r.contract_id === i.contractId; });

  revalidatePath('/trades');
  revalidatePath('/team/[teamId]', 'page');
  revalidatePath('/watchlist');
  return { ok: true, icon: row ? row.trade_icon : null, interested: interested };
}
