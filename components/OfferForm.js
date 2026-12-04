'use client';

import { useState, useTransition } from 'react';
import { submitOffer } from '../app/free-agency/actions';
import { formatCost } from '../lib/formatMoney';
import { formatDate, formatShortDateTime } from '../lib/formatDate';
import { leagueMinimumSalary } from '../lib/leagueMinimum';
import { buildWeightLookup, rowPpv } from '../lib/ppvMath';
import { generateContract, PHILOSOPHY_LABELS } from '../lib/contractAssistant';
import { applyOptionRecommendations } from '../lib/optionBonusApply';
import ExplainButton from './ExplainButton';
import DealBars, { DealLegend } from './DealBars';
import TaxiReturnNotice from './TaxiReturnNotice';

/**
 * THE OFFER FORM -- one form, for an in-season free agency offer and a poach
 * bid alike. Option C of the contract actions design (Lewis, December 3, 2026:
 * "I like where we are with Option C. Lets deploy this version of in season
 * free agency, waiver claim, and poaching").
 *
 * WHAT OPTION C IS. A deal card that always shows the whole contract -- its
 * PPV, and per season a stacked cash bar with the cash above it and the cap
 * charge below it -- over three tabs, in this order (Lewis's canvas comments):
 *   Length  how many seasons, and (an offer only) active roster or practice squad.
 *   Style   the three GM styles side by side at the deal's current value
 *           (Pay As You Go, Max Control, Aggressive), from lib/contractAssistant.js;
 *           tapping one fills the Money tab with its shape.
 *   Money   signing bonus and void seasons, then one grid of every season's
 *           guaranteed, non-guaranteed, roster and option figures, then the cap
 *           and cash each season costs. Money and bonuses on one tab because an
 *           owner adjusts both together.
 *
 * WHERE IT IS MOUNTED. Only in the offer sheet, /players/offer/<player id>
 * (app/players/offer/[playerId]), which SheetHost opens in the pop-up sheet from
 * the Players screen, the Watchlist, the player cards and both boards. Until
 * Option C, /free-agency and /poaching each mounted it inline.
 *
 * WHY THERE IS STILL ONE FORM. A poach bid is an ordinary submit_fa_offer call --
 * poach-ness is the WINDOW's kind, never the offer's, and there is no second RPC
 * (free-agency-and-poaching.md). The only difference between an offer and a bid
 * is the `poach` prop. submitOffer stays in app/free-agency/actions.js, the one
 * caller of the RPC.
 *
 * NOTHING HERE DECIDES A RULE. The league minimum, the Deion Rule, the 30% Rule,
 * FA-14's first-season bonus bar, the practice squad cap, PO-17 and the 5.17 bar
 * or rookie floor are all the database's, tested again on submit, and its
 * refusal is what the sheet draws, verbatim. The poach checks below are advisory
 * ("the database is right and the form is the defect"). The cap and cash figures
 * are a preview of the deal as typed, full-season, before the weeks-left
 * proration the database applies when it charges; the explain icon says so.
 *
 * R-12. Every figure drawn here is a CHARGE -- salary, a bonus, a cap hit, a
 * league minimum, a cash floor -- so every one is formatCost and rounds UP.
 *
 * LATENCY. The form reads nothing. Every figure is arithmetic on what the sheet
 * already read in one load, so a tab or a stepper costs no trip to the database.
 */

// The signing bonus is spread evenly across the contract's seasons, with the
// remainder on the last one so the parts always add back to the whole.
function prorate(total, years) {
  const t = Number(total) || 0;
  if (years < 1) return [];
  const each = Math.floor((t / years) * 100) / 100;
  const parts = [];
  for (let i = 0; i < years - 1; i += 1) parts.push(each);
  parts.push(Math.round((t - each * (years - 1)) * 100) / 100);
  return parts;
}

function ppvText(v) {
  if (v === null || v === undefined || v === '') return '—';
  return (Math.round(Number(v) * 100) / 100).toFixed(2);
}

// The rookie floor (PO-19) is a minimum a bid must reach, so it prints rounded
// UP to the cent, as the database prints it (R-12's direction).
function floorText(v) {
  if (v === null || v === undefined || v === '') return '—';
  return (Math.ceil(Number(v) * 100 - 1e-9) / 100).toFixed(2);
}

function num(v) {
  return Number(v) || 0;
}

// Five, matching the auction's BidForm: real years plus void years may not
// exceed five (rule 5.7(a)), confirmed by ruling for free agency too.
const MAX_SLOTS = 5;

// The GM styles, in the order the canvas draws them.
const STYLES = [
  { key: 'pay_as_you_go', name: 'Pay As You Go', who: 'Thompson · Packers' },
  { key: 'front_loaded', name: 'Max Control', who: 'Belichick · Patriots' },
  { key: 'back_loaded', name: 'Aggressive', who: 'Roseman · Eagles' },
];

const STYLE_ABOUT = {
  pay_as_you_go:
    'Even guaranteed salary every season with a modest signing bonus. Simple to carry, and what is left of the guaranteed salary becomes dead money if you cut him.',
  front_loaded:
    'A bigger first season, then roster bonuses from the second season on. A roster bonus is only paid if he is on your roster when it falls due, so you keep the exit open each year.',
  back_loaded:
    'A small first-season cap charge, rising every season, with option bonuses filling the room the 30% Rule leaves. Cheapest now, dearest later.',
};

function range(from, to) {
  const out = [];
  for (let n = from; n <= to; n += 1) out.push(n);
  return out;
}

// The per-season picture of a deal as typed: cash paid and the cap charged,
// season by season, real and void. Cash: the season's salary and roster bonus,
// the whole signing bonus in the first season, an option bonus in the season it
// is exercised. Cap: salary, roster bonus, the signing bonus's proration, and
// one fifth of each option bonus from its exercise season on (5.10). An option's
// proration can run past the last season shown; the league adds those seasons
// itself (database-boundary.md: client code never creates or counts them), so
// what runs past is reported as one figure, never as seasons.
function seasonRows(p) {
  const slots = p.years + p.voids;
  const psb = prorate(p.bonus, slots);
  const rows = [];
  for (let i = 0; i < slots; i += 1) {
    const isVoid = i >= p.years;
    const s = isVoid ? { g: 0, ng: 0, rb: 0, ob: 0 } : p.salaries[i] || { g: 0, ng: 0, rb: 0, ob: 0 };
    const seg = {
      g: num(s.g),
      ng: num(s.ng),
      rb: num(s.rb),
      ob: num(s.ob),
      sb: i === 0 ? num(p.bonus) : 0,
    };
    const cash = isVoid ? 0 : seg.g + seg.ng + seg.rb + seg.ob + seg.sb;
    let cap = (psb[i] || 0) + (isVoid ? 0 : seg.g + seg.ng + seg.rb);
    for (let j = 1; j < p.years; j += 1) {
      const ob = num(p.salaries[j] && p.salaries[j].ob);
      if (ob > 0 && i >= j && i <= j + 4) cap += ob / 5;
    }
    rows.push({ season: p.season + i, isVoid: isVoid, seg: seg, cash: cash, cap: cap });
  }
  let beyond = 0;
  for (let j = 1; j < p.years; j += 1) {
    const ob = num(p.salaries[j] && p.salaries[j].ob);
    if (ob > 0) {
      const last = j + 4;
      if (last >= slots) beyond += (ob / 5) * (last - slots + 1);
    }
  }
  return { rows: rows, beyond: beyond };
}

function dealPpv(p, weights) {
  let total = 0;
  for (let i = 0; i < p.years; i += 1) {
    const row = p.salaries[i] || {};
    total += rowPpv({
      yearNumber: i + 1,
      isVoid: false,
      signingBonusTotal: p.bonus,
      guaranteedSalary: row.g,
      nonGuaranteedSalary: row.ng,
      rosterBonus: row.rb,
      optionBonus: row.ob,
      weights: weights,
    });
  }
  return total;
}

function Stepper(props) {
  return (
    <div className={'mk-oc-step' + (props.disabled ? ' is-off' : '')}>
      <div className="mk-oc-step-label">{props.label}</div>
      <div className="mk-oc-step-row">
        <button
          type="button"
          className="mk-oc-step-btn"
          aria-label={'Less ' + props.label.toLowerCase()}
          disabled={props.disabled || props.value <= props.min}
          onClick={function () { props.onChange(props.value - (props.step || 1)); }}
        >
          &minus;
        </button>
        {props.input ? (
          <input
            className="mk-oc-step-input"
            type="number"
            inputMode="numeric"
            min={props.min}
            value={props.raw}
            disabled={props.disabled}
            aria-label={props.label}
            onChange={function (e) { props.onType(e.target.value); }}
          />
        ) : (
          <span className="mk-oc-step-val">{props.display || props.value}</span>
        )}
        <button
          type="button"
          className="mk-oc-step-btn"
          aria-label={'More ' + props.label.toLowerCase()}
          disabled={props.disabled || (props.max !== undefined && props.value >= props.max)}
          onClick={function () { props.onChange(props.value + (props.step || 1)); }}
        >
          +
        </button>
      </div>
      {props.note ? <div className="mk-oc-step-note">{props.note}</div> : null}
    </div>
  );
}

export default function OfferForm(props) {
  const season = props.season;
  const player = props.player;
  const poach = props.poach || null;
  const weights = buildWeightLookup(props.weightRows);

  // The league minimum for the Nth season of a deal starting this year, from
  // the module the repo keeps in step with league_minimum_salary(). The
  // database re-tests it on submit; this only seeds a later season with a
  // figure that season has not outgrown.
  function minFor(i) {
    return leagueMinimumSalary(season + i);
  }

  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState('length');
  const [style, setStyle] = useState(null);
  const [failure, setFailure] = useState(null);

  const [kind, setKind] = useState('active');
  const [years, setYears] = useState(1);
  const [voidYears, setVoidYears] = useState(0);
  // POACH DEFAULTS -- the smallest bid the database would accept. A $2 signing
  // bonus (5.17(c)) and a first-year salary that brings his cash up to both the
  // league minimum and his current season cash (PO-17), less the $2 the bonus
  // already contributes to year one.
  const [bonus, setBonus] = useState(poach ? 2 : 0);
  const [salaries, setSalaries] = useState(function () {
    if (!poach) return [{ g: leagueMinimumSalary(season), ng: 0, rb: 0, ob: 0 }];
    const seasonCash = num(poach.seasonCash);
    const firstYear = Math.max(leagueMinimumSalary(season), Math.ceil(seasonCash)) - 2;
    return [{ g: firstYear, ng: 0, rb: 0, ob: 0 }];
  });

  const ps = kind === 'practice_squad';
  const voids = ps ? 0 : voidYears;
  // What the deal is, with every field the database would refuse forced to
  // zero: no bonus on a practice squad deal; no roster or option bonus in the
  // first season (FA-14) or in any season of a poach bid (5.17(d)).
  const clean = salaries.slice(0, years).map(function (s, i) {
    const noBonus = i === 0 || Boolean(poach) || ps;
    return { g: num(s.g), ng: num(s.ng), rb: noBonus ? 0 : num(s.rb), ob: noBonus ? 0 : num(s.ob) };
  });
  const deal = { season: season, years: years, voids: voids, bonus: ps ? 0 : num(bonus), salaries: clean };
  const picture = seasonRows(deal);
  const runningPpv = dealPpv(deal, weights);
  const totalCash = picture.rows.reduce(function (t, r) { return t + r.cash; }, 0);
  const totalCap = picture.rows.reduce(function (t, r) { return t + r.cap; }, 0) + picture.beyond;

  function edited() {
    setStyle(null);
    setFailure(null);
  }

  function setYearCount(n) {
    const count = Math.max(1, Math.min(MAX_SLOTS, Number(n) || 1));
    setYears(count);
    if (count + voidYears > MAX_SLOTS) setVoidYears(MAX_SLOTS - count);
    const next = [];
    for (let i = 0; i < count; i += 1) {
      next.push(salaries[i] || { g: minFor(i), ng: 0, rb: 0, ob: 0 });
    }
    setSalaries(next);
    if (ps && count !== 1) setKind('active');
    edited();
  }

  function setVoidCount(n) {
    setVoidYears(Math.max(0, Math.min(MAX_SLOTS - years, Number(n) || 0)));
    edited();
  }

  function setSalary(i, field, value) {
    const next = salaries.slice();
    next[i] = Object.assign({}, next[i]);
    next[i][field] = value === '' ? '' : Math.max(0, Number(value));
    setSalaries(next);
    edited();
  }

  function setKindTo(k) {
    setKind(k);
    if (k === 'practice_squad') {
      setYears(1);
      setVoidYears(0);
      setBonus(0);
      setSalaries([Object.assign({}, salaries[0] || { g: minFor(0), ng: 0, rb: 0, ob: 0 }, { rb: 0, ob: 0 })]);
    }
    edited();
  }

  // THE STYLE TAB. Each style built at the deal's current value (at least its
  // floor, on a rival poach bid), by the same assistant the auction and the
  // contract forms use. A guide: the shape it hands back is an ordinary set of
  // figures the owner can change on the Money tab, and the database judges it.
  const rule = poach ? poach.rule : null;
  const floor = rule && rule.kind === 'floor' && !(poach && poach.isMine) ? Number(rule.value) : 0;
  const bar = rule && rule.kind === 'bar' ? Number(rule.value) + 0.01 : 0;
  const target = Math.max(Math.ceil(runningPpv * 100) / 100, floor, bar, 1);
  const builds = {};
  if (tab === 'style' && !ps) {
    STYLES.forEach(function (st) {
      // A poach bid can carry no roster or option bonus (5.17(d)), and both
      // other styles are built from them.
      if (poach && st.key !== 'pay_as_you_go') return;
      try {
        const g = generateContract(target, years, st.key, MAX_SLOTS - years, season, weights);
        const applied = applyOptionRecommendations(
          g.years.map(function (y) {
            return {
              g: y.guaranteedSalary,
              ng: y.nonGuaranteedSalary,
              rb: y.rosterBonus,
              optionBonus: 0,
            };
          }),
          g.optionBonusRecommendations,
          years,
          season
        );
        const sal = applied.years.map(function (y, i) {
          return { g: y.g, ng: y.ng, rb: i === 0 ? 0 : y.rb, ob: i === 0 ? 0 : num(y.optionBonus) };
        });
        // A poach bid needs at least a $2 signing bonus (5.17(c)).
        const sb = poach ? Math.max(2, g.signingBonusTotal) : g.signingBonusTotal;
        const d = { season: season, years: years, voids: g.voidYears, bonus: sb, salaries: sal };
        const pic = seasonRows(d);
        builds[st.key] = {
          deal: d,
          rows: pic.rows,
          ppv: dealPpv(d, weights),
          cash: pic.rows.reduce(function (t, r) { return t + r.cash; }, 0),
          firstCap: pic.rows[0] ? pic.rows[0].cap : 0,
        };
      } catch (e) {
        builds[st.key] = null;
      }
    });
  }

  function pickStyle(key) {
    const b = builds[key];
    if (!b) return;
    setBonus(b.deal.bonus);
    setVoidYears(b.deal.voids);
    setSalaries(b.deal.salaries.map(function (s) { return Object.assign({}, s); }));
    setStyle(key);
    setFailure(null);
  }

  // The poach checks, in the order edfl_poach_offer_valid applies them.
  // Advisory: the database re-tests every one on submit and its wording is the
  // one that counts. Every figure is formatCost (R-12).
  const poachProblems = [];
  if (poach) {
    const b = num(bonus);
    if (b < 2) poachProblems.push('Signing bonus must be at least $2 (Rule 5.17(c)).');
    const y1 = clean[0].g + clean[0].ng + b;
    if (y1 < minFor(0)) {
      poachProblems.push(
        season + ' cash is ' + formatCost(y1) + '; the league minimum is ' + formatCost(minFor(0)) + ' (Rule 5.17(c)).'
      );
    }
    if (y1 < poach.seasonCash) {
      poachProblems.push(
        season + ' cash is ' + formatCost(y1) + '; he already earns ' + formatCost(poach.seasonCash) +
          ' this season, and a bid may not pay him less.'
      );
    }
    for (let i = 1; i < years; i += 1) {
      const c = clean[i].g + clean[i].ng;
      if (c < minFor(i)) {
        poachProblems.push(
          (season + i) + ' salary is ' + formatCost(c) + '; the minimum is ' + formatCost(minFor(i)) +
            ' (Rule 5.6 — the signing bonus counts in the first year only).'
        );
      }
    }
    if (rule && rule.kind === 'bar' && runningPpv <= rule.value) {
      poachProblems.push(
        'Total PPV ' + ppvText(runningPpv) + ' does not beat the bar of ' + ppvText(rule.value) + '. It would lose.'
      );
    }
    if (rule && rule.kind === 'floor' && !poach.isMine && runningPpv < rule.value) {
      poachProblems.push(
        'Total PPV ' + ppvText(runningPpv) + ' is under the rookie floor of ' + floorText(rule.value) +
          ' PPV (Rule 5.17). A bid below it cannot be submitted.'
      );
    }
  }

  // 5.14(d): a raise must be strictly higher than the offer already standing.
  // Advisory; the database refuses anything else in its own words.
  const standing = props.standing || null;
  const belowStanding = Boolean(standing && standing.total_ppv !== null && runningPpv <= standing.total_ppv);

  function onSubmit() {
    if (!player) { setFailure('Pick a player first.'); return; }
    setFailure(null);

    const slots = years + voids;
    // The signing bonus spreads across every slot, real and void alike --
    // absorbing proration past the last real season is the only thing a void
    // year is for here.
    const psb = prorate(deal.bonus, slots);

    const payload = [];
    for (let i = 0; i < years; i += 1) {
      payload.push({
        contract_year_number: i + 1,
        league_season_year: season + i,
        prorated_signing_bonus: psb[i],
        guaranteed_salary: clean[i].g,
        non_guaranteed_salary: clean[i].ng,
        // FA-14 bans a roster bonus in the SIGNING season only, so year 1 is
        // zero and every later year carries what the owner entered; a poach
        // bid carries none in any year (5.17(d)). The database tests the same
        // rules on the way in; this is the form agreeing with it.
        roster_bonus: clean[i].rb,
        is_void_year: false,
      });
    }
    // Void years trail the real ones and carry proration only.
    // edfl_delegation_years_valid refuses any other shape, and void_reason is
    // derived in the database rather than sent from here.
    for (let v = 0; v < voids; v += 1) {
      payload.push({
        contract_year_number: years + v + 1,
        league_season_year: season + years + v,
        prorated_signing_bonus: psb[years + v],
        guaranteed_salary: 0,
        non_guaranteed_salary: 0,
        roster_bonus: 0,
        is_void_year: true,
      });
    }

    // Option bonuses are their own array, never a key inside a contract year --
    // the shape bid_option_bonuses uses; the years payload is validated against
    // an exact seven-key contract shared with the auction. Zero entries are
    // dropped; year 1 never gets one (FA-14), nor does a poach bid (5.17(d)).
    const optionBonuses = [];
    for (let i = 1; i < years; i += 1) {
      if (clean[i].ob > 0) optionBonuses.push({ exercise_season_year: season + i, bonus_amount: clean[i].ob });
    }

    startTransition(async function () {
      const res = await submitOffer({
        playerId: player.id,
        offerKind: kind,
        totalYears: years,
        voidYears: voids,
        signingBonusTotal: deal.bonus,
        years: payload,
        optionBonuses: optionBonuses,
      });
      if (!res.ok) { setFailure(res.message); return; }

      const d = res.data || {};
      if (d.instant) {
        // Settled in the same transaction. 'void' means the offer was legal
        // enough to submit but failed a gate the award applies -- owner cash,
        // or a practice squad slot -- so he is still free and the reason
        // comes back with it.
        if (d.result === 'awarded') {
          props.onDone(
            'Signed ' + player.full_name + ' — the contract is live now. He had never held an ' +
              'EDFL contract, so under the first-offer exemption the first valid offer won him ' +
              'outright. Total PPV ' + d.total_ppv + '.'
          );
          return;
        }
        const why = (d.blocked_reasons || []).map(function (b) { return b.reason; }).join('; ');
        setFailure(
          'The offer on ' + player.full_name + ' could not be honoured, so he is still a free ' +
            'agent and open to the next offer.' + (why ? ' ' + why + '.' : '')
        );
        return;
      }

      // The window's kind is the only source of poach-ness, so the wording is
      // read off what came back rather than off the prop that sent it.
      const what = d.window_kind === 'poach'
        ? (poach && poach.isMine ? 'Bid to keep ' : 'Poach bid on ')
        : 'Offer on ';
      props.onDone(
        what + player.full_name + (d.revision ? ' raised' : ' submitted') + ' — total PPV ' +
          ppvText(d.total_ppv) + '. The window closes ' + formatShortDateTime(d.closes_at) +
          '. It cannot be withdrawn or lowered; you may replace it with a higher offer until then.'
      );
    });
  }

  const submitWord = poach ? (poach.isMine ? 'Submit keep bid' : 'Submit bid') : standing ? 'Raise offer' : 'Submit offer';
  const blocked = (poach && poachProblems.length > 0) || belowStanding;

  return (
    <div className="mk-oc" id="offer-form">
      {/* ---- THE DEAL CARD ---- */}
      <div className="mk-oc-card edfl-explain-host">
        <div className="mk-oc-card-head edfl-explain-h">
          <div>
            <div className="mk-oc-ppv v-ppv">{ppvText(runningPpv) + ' PPV'}</div>
            <div className="mk-oc-sub">
              {years + (years === 1 ? ' season' : ' seasons') +
                (voids ? ' + ' + voids + ' void' : '') +
                ' · ' + formatCost(totalCash) + ' cash · first season cap ' +
                formatCost(picture.rows[0] ? picture.rows[0].cap : 0)}
            </div>
          </div>
          <ExplainButton label="How this deal is calculated">
            <ul>
              <li>PPV is the league&apos;s weights applied to every season. The database&apos;s figure is the one that ranks; this is a guide.</li>
              <li>Cash above each bar: salary, roster bonus, the whole signing bonus in the first season, and an option bonus in the season it is exercised.</li>
              <li>Cap below each bar: salary, roster bonus, the signing bonus spread over every season including void ones, and a fifth of each option bonus from its season on.</li>
              <li>Figures are full-season. Salary is pro-rated for the weeks left when it is charged.</li>
            </ul>
          </ExplainButton>
        </div>
        <DealBars rows={picture.rows} />
        <DealLegend rows={picture.rows} />
        {standing && standing.total_ppv !== null && (
          <div className="mk-oc-standing">
            {'Your offer in: ' + ppvText(standing.total_ppv) + ' PPV · ' + standing.total_years +
              (standing.total_years === 1 ? ' season' : ' seasons') + '. A raise must be worth more.'}
          </div>
        )}
      </div>

      {/* ---- THE TABS ---- */}
      <div className="mk-oc-tabs" role="tablist" aria-label="Build the offer">
        {[
          ['length', 'Length'],
          ['style', 'Style'],
          ['money', 'Money'],
        ].map(function (t) {
          return (
            <button
              key={t[0]}
              type="button"
              role="tab"
              aria-selected={tab === t[0]}
              className={'mk-oc-tab' + (tab === t[0] ? ' is-on' : '')}
              onClick={function () { setTab(t[0]); }}
            >
              {t[1]}
            </button>
          );
        })}
      </div>

      {tab === 'length' && (
        <div className="mk-oc-pane" role="tabpanel">
          {!poach && (
            <div className="mk-oc-seg-ctl" role="group" aria-label="Roster spot">
              <button
                type="button"
                className={'mk-oc-seg-btn' + (!ps ? ' is-on' : '')}
                aria-pressed={!ps}
                onClick={function () { setKindTo('active'); }}
              >
                Active roster
              </button>
              <button
                type="button"
                className={'mk-oc-seg-btn' + (ps ? ' is-on' : '')}
                aria-pressed={ps}
                onClick={function () { setKindTo('practice_squad'); }}
              >
                Practice squad · 1 year
              </button>
            </div>
          )}
          <div className="mk-oc-steps">
            <Stepper
              label="Seasons"
              value={years}
              min={1}
              max={ps ? 1 : MAX_SLOTS}
              disabled={ps}
              onChange={setYearCount}
            />
            <Stepper
              label="Ends after"
              value={season + years - 1}
              display={String(season + years - 1)}
              min={season}
              max={ps ? season : season + MAX_SLOTS - 1}
              disabled={ps}
              onChange={function (y) { setYearCount(y - season + 1); }}
            />
          </div>
          <div className="mk-oc-tiles">
            {poach && (
              <div className="mk-oc-tile">
                <div className="mk-oc-tile-label">
                  {rule && rule.kind === 'bar' ? 'Bar to beat' : poach.isMine ? 'Rival bids at least' : 'Rookie floor'}
                </div>
                <div className="mk-oc-tile-val v-ppv">
                  {rule ? (rule.kind === 'bar' ? ppvText(rule.value) : floorText(rule.value)) + ' PPV' : 'None'}
                </div>
              </div>
            )}
            {poach && (
              <div className="mk-oc-tile">
                <div className="mk-oc-tile-label">{season + ' cash now'}</div>
                <div className="mk-oc-tile-val">{formatCost(poach.seasonCash)}</div>
              </div>
            )}
            {props.window && props.window.closes_at && (
              <div className="mk-oc-tile">
                <div className="mk-oc-tile-label">Window closes</div>
                <div className="mk-oc-tile-val">{formatShortDateTime(props.window.closes_at)}</div>
              </div>
            )}
            <div className="mk-oc-tile">
              <div className="mk-oc-tile-label">League minimum</div>
              <div className="mk-oc-tile-val">{formatCost(minFor(0)) + ' in ' + season}</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'style' && (
        <div className="mk-oc-pane" role="tabpanel">
          {ps ? (
            <p className="mk-oc-note">
              A practice squad deal is one season of salary with no bonus, so there is no style to choose.
            </p>
          ) : (
            <>
              <div className="mk-oc-styles">
                {STYLES.map(function (st) {
                  const b = builds[st.key];
                  const off = !b;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      className={'mk-oc-style' + (style === st.key ? ' is-on' : '') + (off ? ' is-off' : '')}
                      disabled={off}
                      aria-pressed={style === st.key}
                      onClick={function () { pickStyle(st.key); }}
                    >
                      <span className="mk-oc-style-name">{st.name}</span>
                      <span className="mk-oc-style-who">{st.who}</span>
                      {b ? (
                        <>
                          <DealBars rows={b.rows} mini height={44} />
                          <span className="mk-oc-style-ppv v-ppv">{ppvText(b.ppv) + ' PPV'}</span>
                          <span className="mk-oc-style-fig">{formatCost(b.cash) + ' cash'}</span>
                          <span className="mk-oc-style-fig mk-oc-cap">{season + ' cap ' + formatCost(b.firstCap)}</span>
                        </>
                      ) : (
                        <span className="mk-oc-style-off">
                          {poach ? 'Needs roster or option bonuses, which a poach bid cannot carry.' : 'Not available.'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mk-oc-about">
                <div className="mk-oc-about-h">
                  {style ? PHILOSOPHY_LABELS[style] : 'Tap a style to fill in the Money tab'}
                </div>
                <p>
                  {style
                    ? STYLE_ABOUT[style]
                    : 'Each style is built at ' + ppvText(target) + ' PPV over ' + years +
                      (years === 1 ? ' season' : ' seasons') +
                      '. Pick one, then change any figure on the Money tab.'}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'money' && (
        <div className="mk-oc-pane" role="tabpanel">
          <div className="mk-oc-steps">
            <Stepper
              label="Signing bonus"
              value={num(bonus)}
              raw={bonus}
              input
              min={poach ? 2 : 0}
              disabled={ps}
              onChange={function (v) { setBonus(Math.max(0, v)); edited(); }}
              onType={function (v) { setBonus(v === '' ? '' : Math.max(0, Number(v))); edited(); }}
              note={ps ? 'None on a practice squad deal' : poach ? 'At least $2 on a poach bid' : null}
            />
            <Stepper
              label="Void seasons"
              value={voids}
              min={0}
              max={MAX_SLOTS - years}
              disabled={ps}
              display={voids === 0 ? 'None' : String(voids)}
              onChange={setVoidCount}
              note={voids > 0 ? 'Signing bonus proration only' : null}
            />
          </div>

          <div className="mk-oc-grid-wrap">
            <table className="mk-oc-grid">
              <thead>
                <tr>
                  <th scope="col">Season</th>
                  <th scope="col"><span className="mk-oc-swatch mk-oc-seg-gtd" />Gtd</th>
                  <th scope="col"><span className="mk-oc-swatch mk-oc-seg-non" />Non-gtd</th>
                  <th scope="col"><span className="mk-oc-swatch mk-oc-seg-rost" />Roster</th>
                  <th scope="col"><span className="mk-oc-swatch mk-oc-seg-opt" />Option</th>
                </tr>
              </thead>
              <tbody>
                {salaries.slice(0, years).map(function (s, i) {
                  const lockBonus = i === 0 || Boolean(poach) || ps;
                  const why = ps
                    ? 'No bonus on a practice squad deal'
                    : poach
                    ? 'A poach bid carries no roster or option bonus (5.17(d))'
                    : 'No roster or option bonus in the signing season (FA-14)';
                  return (
                    <tr key={i}>
                      <th scope="row">
                        {season + i}
                        <span className="mk-oc-min">{'min ' + formatCost(minFor(i))}</span>
                      </th>
                      {['g', 'ng', 'rb', 'ob'].map(function (f) {
                        const locked = (f === 'rb' || f === 'ob') && lockBonus;
                        return (
                          <td key={f}>
                            <input
                              className="mk-oc-cell"
                              type="number"
                              inputMode="numeric"
                              min="0"
                              aria-label={(season + i) + ' ' + { g: 'guaranteed', ng: 'non-guaranteed', rb: 'roster bonus', ob: 'option bonus' }[f]}
                              title={locked ? why : undefined}
                              value={locked ? 0 : s[f]}
                              disabled={locked}
                              onChange={function (e) { setSalary(i, f, e.target.value); }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <table className="mk-oc-impact">
            <thead>
              <tr>
                <th scope="col">Season</th>
                <th scope="col" className="mk-oc-cap">Cap hit</th>
                <th scope="col">Cash</th>
              </tr>
            </thead>
            <tbody>
              {picture.rows.map(function (r) {
                return (
                  <tr key={r.season} className={r.isVoid ? 'is-void' : ''}>
                    <th scope="row">{r.season + (r.isVoid ? ' · void' : '')}</th>
                    <td className="mk-oc-cap">{formatCost(r.cap)}</td>
                    <td>{r.isVoid ? '—' : formatCost(r.cash)}</td>
                  </tr>
                );
              })}
              {picture.beyond > 0 && (
                <tr className="is-void">
                  <th scope="row">{'After ' + (season + years + voids - 1)}</th>
                  <td className="mk-oc-cap">{formatCost(picture.beyond)}</td>
                  <td>—</td>
                </tr>
              )}
              <tr className="mk-oc-total">
                <th scope="row">Total</th>
                <td className="mk-oc-cap">{formatCost(totalCap)}</td>
                <td>{formatCost(totalCash)}</td>
              </tr>
            </tbody>
          </table>
          {picture.beyond > 0 && (
            <p className="mk-oc-note">
              An option bonus is charged a fifth a season for five seasons from the season it is exercised. The league
              adds the seasons past the contract on its own.
            </p>
          )}
        </div>
      )}

      {/* ---- WHAT THE OWNER MUST KNOW BEFORE SUBMITTING ---- */}
      {props.signsInstantly && (
        <p className="kit-notice mk-notice-warn">
          <span>
            {player.full_name} has never held an EDFL contract, so until midnight ET on{' '}
            {formatDate(props.firstOfferUntil)} the first valid offer signs him immediately. Nobody gets a chance to
            bid against you, and you get no chance to change your mind.
          </span>
        </p>
      )}

      {/* Rules 5.15(g) and 5.16(a), for every offer kind. */}
      {props.wireLive && (
        <p className="kit-notice mk-notice-warn">
          <span>
            <strong>The waiver wire is open.</strong> A player you cut to make room goes to the wire, not straight to
            free agency. His roster place opens at once, but his cash and cap stay pending until the run, and another
            team can claim him before then.
          </span>
        </p>
      )}

      {/* Rule 3.3(d)/(e). Informs the decision; does not gate it. */}
      <TaxiReturnNotice
        returning={props.taxiReturning}
        psCount={props.taxiRoom ? props.taxiRoom.ps_count : null}
        taxiMax={props.taxiRoom ? props.taxiRoom.taxi_squad_size : null}
        addingPracticeSquad={ps}
      />

      {poach && poachProblems.length > 0 && (
        <div className="form-error">
          {poachProblems.map(function (m) { return <div key={m}>{m}</div>; })}
        </div>
      )}
      {belowStanding && (
        <div className="form-error">
          {'Your offer in is worth ' + ppvText(standing.total_ppv) +
            ' PPV. A replacement must be worth more (Rule 5.14(d)).'}
        </div>
      )}
      {failure && <div className="form-error">{failure}</div>}

      <p className="mk-oc-final">
        Submitting is final: it cannot be withdrawn or lowered. You may replace it with a higher one before the window
        closes.
      </p>

      <div className="mk-oc-foot">
        <button type="button" className="btn btn-secondary" onClick={props.onCancel} disabled={pending}>
          Cancel
        </button>
        <button type="button" className="btn kit-cta" onClick={onSubmit} disabled={pending || !player || blocked}>
          {pending ? 'Working…' : submitWord + ' · ' + ppvText(runningPpv) + ' PPV'}
        </button>
      </div>
    </div>
  );
}
