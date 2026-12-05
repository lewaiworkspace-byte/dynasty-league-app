// What a practice squad row can do, and which 5.17 figure a bid on him faces.
//
// WHY THIS FILE EXISTS (Option C, December 3, 2026). Until today only the
// poaching board asked these two questions, inside PoachingBoard.js. The offer
// sheet (/players/offer/<player id>) now asks them too, for one player, before
// it draws a bid form. Two copies of the exclusion order would drift, so both
// import this one.
//
// NEITHER IS A GATE. edfl_poach_eligible and edfl_poach_offer_valid decide on
// submit, in the database, and their refusal is what the owner reads.

// The exclusions in the database's order -- waivers, pending cut, exempt, grace,
// market closed, own player. A live window outranks the exemption and the grace
// (an exemption cannot close a window), which is why both tests carry
// !r.live_window_id. Keep the order in step with edfl_poach_eligible().
//
// r is a poachable_players row. opts: { poachingOpen, readOnly, myTeamId, now }.
// Returns { label, status }: a label means a bid may be offered.
export function poachActionFor(r, opts) {
  const now = opts.now;
  if (r.on_waivers) return { label: null, status: 'On waivers' };
  if (r.pending_cut) return { label: null, status: 'Being cut' };
  if (!r.live_window_id && r.poach_exempt) {
    return { label: null, status: 'Exempt from poaching (rule 5.17(l))' };
  }
  const grace = poachGraceUntil(r, now);
  if (!r.live_window_id && grace) return { label: null, status: 'Back from the active roster', graceUntil: grace };
  if (!opts.poachingOpen) return { label: null, status: null };
  if (opts.readOnly) return { label: null, status: null };
  const isMine = r.team_id === opts.myTeamId;
  if (isMine) {
    return r.live_window_id
      ? { label: 'Bid to keep him', status: null }
      : { label: null, status: 'Your player' };
  }
  return { label: r.live_window_id ? 'Bid' : 'Make a bid', status: null };
}

// Rule 5.17(m): the instant he becomes poachable again, or null once it has
// passed. The instant is the view's; only the comparison is here.
export function poachGraceUntil(r, now) {
  if (!r.poachable_from) return null;
  if (new Date(r.poachable_from).getTime() <= now) return null;
  return r.poachable_from;
}

// WHICH 5.17 FIGURE A BID ON THIS PLAYER FACES -- the database decides, this
// only picks the figure to print. A live window carries its own: the old bar
// (retain_bar_ppv) on a window opened before PO-19, otherwise the floor
// stamped when it opened. With no window, the floor a new one would stamp
// (poachable_players.bid_floor_ppv). A practice squad contract has neither.
// w is the player's live poach window from free_agent_window_board, or null.
export function poachRuleFor(r, w) {
  if (w && w.retain_bar_ppv !== null && w.retain_bar_ppv !== undefined) {
    return { kind: 'bar', value: Number(w.retain_bar_ppv) };
  }
  if (w && w.rookie_bid_floor_ppv !== null && w.rookie_bid_floor_ppv !== undefined) {
    return { kind: 'floor', value: Number(w.rookie_bid_floor_ppv) };
  }
  if (!w && r.bid_floor_ppv !== null && r.bid_floor_ppv !== undefined) {
    return { kind: 'floor', value: Number(r.bid_floor_ppv) };
  }
  return null;
}
