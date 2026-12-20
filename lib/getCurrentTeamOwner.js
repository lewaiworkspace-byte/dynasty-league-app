import { cache } from 'react'
import { createSupabaseServerClient } from './supabaseServerClient'
import { getAuthUser } from './authUser'

// ONE ANSWER PER REQUEST (November 22, 2026, UI test batch 40). Who is signed in comes from
// getAuthUser() (lib/authUser.js): middleware.js asked Supabase Auth once and passed the answer
// on, so nothing here makes an Auth call of its own. The team_owners row is read once per
// request through readOwnerRow() below and shared by getCurrentTeamOwner(), getCurrentViewer()
// and every other caller in the same render. The row is still read through the SESSION client,
// so RLS applies exactly as before; only the repeats are gone.
const memo = typeof cache === 'function' ? cache : (fn) => fn

const readOwnerRow = memo(async function readOwnerRow() {
  const user = await getAuthUser()
  if (!user) return { user: null, owner: null, error: null }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('team_owners')
    .select('id, team_id, email, is_commissioner, is_co_commissioner, is_treasurer')
    .eq('user_id', user.id)
    .maybeSingle()

  return { user, owner: data || null, error: error || null }
})

/**
 * Returns the currently logged-in team_owners row
 * ({ id, team_id, email, is_commissioner, is_co_commissioner, is_treasurer }), or null if
 * nobody's logged in or their login isn't linked to a team yet. Use this in
 * Server Components and Server Actions to find out who's asking.
 */
export async function getCurrentTeamOwner() {
  const { user, owner, error } = await readOwnerRow()

  if (!user) {
    return null
  }

  if (error) {
    console.error('Error loading team_owners row:', error)
    return null
  }

  return owner
}

/**
 * WHO IS LOOKING AT A PAGE: { user, owner, observer }.
 *
 * READ-ONLY OBSERVER LOGINS (October 6, 2026). A signed-in account that is not
 * an owner may be registered in the database's app_observers table and read by
 * edfl_is_observer(). It is the league's verification login: it loads pages
 * after a deploy so they can be checked, and it is never an owner, never an
 * officer and never holds a team. It is NOT a team_owners row -- every owner
 * list, notice, wire and count starts from team_owners, so it appears in none.
 *
 *   owner     the team_owners row, exactly as getCurrentTeamOwner() returns it
 *   observer  true only for a registered observer with no team_owners row
 *
 * USE THIS ONLY TO DECIDE WHETHER A PAGE, OR A LOADER THAT ONLY READS, MAY RUN.
 * Every Server Action that writes keeps calling getCurrentTeamOwner(), which
 * returns null for an observer, so the action refuses before it reaches the
 * database -- and the database refuses as well: every client-callable write
 * path requires the caller's team_owners row or an officer flag (tested October
 * 6, 2026, migration obs_01: all 74 writers refuse an observer). An observer
 * gets no officer page: isCommissionerOrCo(null) is false and every /admin page
 * still keys on the owner row.
 *
 * NEVER hand an observer to code that reads owner.team_id or owner.id. Pages
 * that widen their gate test `viewer.owner` for anything own-team and treat the
 * observer as an owner looking at somebody else's team.
 *
 * One extra round trip, and only for a signed-in non-owner. A failed read
 * answers "not an observer" (fails closed) and is logged. `user` is { id } only
 * since UI test batch 40 (lib/authUser.js); test it for truthiness, nothing more.
 */
export async function getCurrentViewer() {
  const { user, owner, error } = await readOwnerRow()

  if (!user) {
    return { user: null, owner: null, observer: false }
  }

  if (error) {
    console.error('Error loading team_owners row:', error)
    return { user, owner: null, observer: false }
  }
  if (owner) {
    return { user, owner, observer: false }
  }

  const supabase = await createSupabaseServerClient()
  const { data: isObserver, error: observerError } = await supabase.rpc('edfl_is_observer')
  if (observerError) {
    console.error('Error reading edfl_is_observer:', observerError)
    return { user, owner: null, observer: false }
  }
  return { user, owner: null, observer: isObserver === true }
}

// TWO GATES, AND THE DIFFERENCE IS DELIBERATE (August 25, 2026).
//
// is_commissioner means the commissioner and nobody else. It did not change
// meaning when the co-commissioner role arrived, and it must not: two admin
// pages and several capabilities still depend on the strict reading.
//
// STRICT (test me.is_commissioner directly, do NOT use the helper below):
//   /admin/calendar -- the Calendar Loader; every calendar_* function calls
//                      require_commissioner() as well
//   appointing a co-commissioner -- loadOwnerRoles() and setCoCommissioner()
//                                   in app/admin/owner-activity/actions.js.
//                                   NARROWER THAN THE PAGE THEY SIT ON: that
//                                   page is widened, this control is not.
//   publishing a Player Value Chart snapshot, mapping a chart name to a
//   player, and any view of unpublished snapshots or the chart name map
//   (all database-side; no app surface exists for them)
//
// WIDENED (use isCommissionerOrCo):
//   /admin/tier-results  /admin/cuts  /admin/new-tier
//   /admin/new-contract  /admin/fix-contracts  /admin/cash
//   /admin/sync-players  /admin/import-stats -- widened September 16, 2026,
//                        implementing the September 8 ruling that struck
//                        Technical Manual Appendix A.2(c). Both write through
//                        adminClient(), so their action checks are the whole gate.
//   /admin/injury-sync  /admin/trades  /admin/restructure
//   /admin/fifth-year-option
//   /admin/owner-activity -- the page and its activity report only
//   plus canCut on /team/[teamId], which is how a cut from another team's
//   roster is actually reached
//
// A page's gate does not automatically cover everything rendered on it.
// /admin/owner-activity is the standing example: widened page, strict control.
//
// The default is DENY. Anything new stays commissioner-only until somebody
// widens it on purpose, which is why this is a second helper rather than a
// change to the meaning of the first one. The database mirrors the same
// split: is_commissioner()/require_commissioner() are unchanged and strict;
// is_commissioner_or_co()/require_commissioner_or_co() are the widened pair.

/**
 * True when this team_owners row is the commissioner OR a co-commissioner.
 *
 * A pure predicate over a row that has already been fetched -- it does not
 * query, so a page and its Server Action can each call it on the row they
 * already hold without a second round trip. Null-safe: a signed-out caller
 * (null) is false, never a crash.
 *
 * Mirrors is_commissioner_or_co(uuid) in the database. The database is still
 * the real gate; this decides what gets drawn and produces a readable refusal.
 *
 * @param {{is_commissioner?: boolean, is_co_commissioner?: boolean}|null} teamOwner
 * @returns {boolean}
 */
export function isCommissionerOrCo(teamOwner) {
  if (!teamOwner) return false
  return Boolean(teamOwner.is_commissioner || teamOwner.is_co_commissioner)
}

/**
 * MAY THIS OWNER OPEN THE REVIEWS DESK? (Rule Book v3.0 7.10, 1.2(c); December 20, 2026.)
 * The commissioner, a co-commissioner, or the treasurer. The treasurer may only RULE where
 * the commissioner and every co-commissioner are conflicted; edfl_officer_may_rule() in the
 * database decides that per item, so this only decides whether the desk is drawn.
 * Never use this for any other officer page: isCommissionerOrCo() is the officer test.
 *
 * @param {{is_commissioner?: boolean, is_co_commissioner?: boolean, is_treasurer?: boolean}|null} teamOwner
 * @returns {boolean}
 */
export function isReviewOfficer(teamOwner) {
  if (!teamOwner) return false
  return Boolean(teamOwner.is_commissioner || teamOwner.is_co_commissioner || teamOwner.is_treasurer)
}

// The message the database raises from require_commissioner_or_co(). Shared
// so a client-side refusal and a database refusal read identically -- an
// owner should not be able to tell which layer stopped them.
export const COMMISSIONER_OR_CO_REFUSAL =
  'This action requires commissioner or co-commissioner access.'

// The refusal a write action returns when getCurrentTeamOwner() is null for a
// signed-in login: the read-only observer, or a login not yet linked to a team.
// Shared so every write path says the same sentence to the same login.
export const NOT_A_TEAM_OWNER_REFUSAL =
  'This login is read-only: it is not linked to a team, so it cannot make changes.'
