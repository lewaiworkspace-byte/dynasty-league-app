import { createSupabaseServerClient } from '../lib/supabaseServerClient';
import { formatExactMoney } from '../lib/formatMoney';

/**
 * FIFTH YEAR OPTION ALERT -- "a 5th Year Option decision is waiting for you".
 * December 13, 2026.
 *
 * Lewis retired the /fifth-year-option board ("I don't think it needs its own
 * page") and picked the player card as the option's home. The card is where
 * the decision is made; this strip is how an owner finds out there is one.
 * Rendered by app/team/[teamId]/page.js on the owner's OWN Team HQ only, beside
 * the poach alert, one strip per player whose option he can decide. Its button
 * opens /player/<id>/option in the pop-up sheet.
 *
 * WHAT THIS COMPONENT DOES NOT DO: decide anything. The rows are
 * fifth_year_option_board()'s (the same window the board listed), kept where
 * is_my_team and can_decide are both true; every figure is its column.
 *
 * NO DECISION, NO STRIP. A failed read says so in a quiet line, because "no
 * decision is waiting" and "we could not check" are different facts.
 */
export default async function OptionAlert() {
  let rows = [];
  let failed = false;
  try {
    const server = await createSupabaseServerClient();
    const { data, error } = await server.rpc('fifth_year_option_board', { p_season: null });
    if (error) {
      console.error('fifth_year_option_board failed:', error);
      failed = true;
    } else {
      rows = ((data && data.rows) || []).filter(function (r) {
        return r.is_my_team && r.can_decide;
      });
    }
  } catch (e) {
    console.error('fifth_year_option_board threw:', e);
    failed = true;
  }

  if (failed) {
    return (
      <div className="ntf-strip ntf-strip-unknown fyo-alert" role="status">
        Could not check whether a 5th Year Option decision is waiting for you. Your Round 1 rookies&rsquo; player
        cards show it.
      </div>
    );
  }
  if (rows.length === 0) return null;

  return (
    <div className="poach-alerts">
      {rows.map(function (r) {
        return (
          <div className="ntf-strip fyo-alert" role="status" key={r.contract_id}>
            <div className="ntf-strip-row">
              <span className="ntf-strip-icon" aria-hidden="true">
                5
              </span>
              <div className="ntf-strip-main">
                <div className="ntf-strip-title">
                  5th Year Option on {r.player_name}: exercise or decline for {r.option_season}.
                </div>
                <div className="ntf-strip-sub">
                  {'Tier ' + r.tier + ' · '}
                  <strong className="v-cap">{formatExactMoney(r.option_value)}</strong>
                  {', fully guaranteed if exercised'}
                </div>
              </div>
              <a className="btn ntf-strip-fix" href={'/player/' + r.player_id + '/option'}>
                Decide
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
