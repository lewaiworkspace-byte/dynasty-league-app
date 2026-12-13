import { formatExactMoney } from '../../../lib/formatMoney';

// THE FIFTH YEAR OPTION ON THE PLAYER CARD (December 13, 2026). Lewis: "I
// don't think it needs its own page", and he picked the card: the option is a
// decision about one player's contract, so it is made beside that contract.
// The /fifth-year-option board is retired (its route redirects to Team HQ).
//
// THREE PIECES, ONE READ. loadActions.js calls fifth_year_option_status() for
// the card's contract (rookie contracts only; every other type is ineligible
// in the database anyway, so the call would only say so) and hands the result
// to optionView() below. Then:
//   OptionNote    one line in the Contract box, for every viewer: open,
//                 undecided, exercised or declined, with the tier and price;
//   OptionDecide  on the owner's own player only, a full-width button above
//                 the Actions grid that opens the option sheet
//                 (/player/<id>/option, a pop-up sheet kind in SheetHost.js);
//   the sheet     the deal card with the option season added, Exercise and
//                 Decline (option/page.js, option/OptionSheet.js).
//
// NOTHING HERE DECIDES OR PRICES. Tier, price, eligibility and can_decide are
// the function's columns. The one test made here is WHICH SEASON'S decision is
// shown: the same window fifth_year_option_board() lists (the option season is
// next season), so the card offers exactly what the board offered, plus any
// decision already on record. exercise_fifth_year_option() and
// decline_fifth_year_option() still refuse whatever they refuse.

export const TIER_LABEL = {
  4: 'Tier 4 · Franchise',
  3: 'Tier 3 · Transition',
  2: 'Tier 2 · Playing time',
  1: 'Tier 1 · Base',
};

export const TIER_WHY = {
  4: 'two or more EDFL Pro Bowls in his first three seasons',
  3: 'exactly one EDFL Pro Bowl in his first three seasons',
  2: 'no Pro Bowl, but a starter-level finish in two of three seasons',
  1: 'no Pro Bowl and no qualifying playing-time seasons',
};

export function tierLabel(t) {
  if (t === null || t === undefined) return '—';
  return TIER_LABEL[t] || 'Tier ' + t;
}

/**
 * The card's view of fifth_year_option_status(), or null when the card shows
 * nothing about an option.
 *
 * @param {object|null} st      the function's jsonb
 * @param {number} season       league_config.current_season_year
 */
export function optionView(st, season) {
  if (!st || st.found === false || !st.eligible) return null;
  const outcome = st.decision && st.decision.outcome ? st.decision.outcome : null;
  const optionSeason = Number(st.option_season);
  if (!outcome && optionSeason !== Number(season) + 1) return null;
  return {
    contractId: st.contract_id,
    playerId: st.player_id,
    playerName: st.player_name,
    teamName: st.team_name,
    position: st.position,
    tier: st.tier,
    proBowls: st.pro_bowls,
    value: st.option_value,
    optionSeason: optionSeason,
    outcome: outcome,
    canDecide: Boolean(st.can_decide),
  };
}

/** One line for the Contract box. */
export function OptionNote({ option, error, mini }) {
  if (error) {
    return <p className={'fyo-note is-error' + (mini ? ' is-mini' : '')}>The 5th Year Option could not be checked: {error}</p>;
  }
  if (!option) return null;
  const price = <b className="v-cap">{formatExactMoney(option.value)}</b>;
  let text;
  if (option.outcome === 'exercised') {
    text = <>Exercised: {option.optionSeason} added to this contract at {price}, fully guaranteed.</>;
  } else if (option.outcome === 'declined') {
    text = <>Declined: this contract ends after {option.optionSeason - 1}.</>;
  } else {
    text = (
      <>
        {option.canDecide ? 'Your decision: ' : 'Undecided: '}
        {option.optionSeason} at {price}, fully guaranteed ({tierLabel(option.tier)}).
      </>
    );
  }
  return (
    <p className={'fyo-note' + (mini ? ' is-mini' : '') + (option.outcome ? '' : ' is-open')}>
      <span className="fyo-note-h">5th Year Option</span> {text}
    </p>
  );
}

/** The owner's button, above the Actions grid. Drawn only when he can decide. */
export function OptionDecide({ option, playerId }) {
  if (!option || option.outcome || !option.canDecide) return null;
  return (
    <a className="ca-btn is-primary fyo-decide" href={'/player/' + playerId + '/option'}>
      <span>5th Year Option: decide for {option.optionSeason}</span>
      <small>{tierLabel(option.tier) + ' · ' + formatExactMoney(option.value)}</small>
    </a>
  );
}
