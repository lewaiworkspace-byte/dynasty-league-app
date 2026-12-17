'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import ExplainButton from '../../components/ExplainButton';
import TeamDisc from '../../components/TeamDisc';
import { formatCents, formatCentsDelta } from '../../lib/formatMoney';
import { formatKickoff } from '../../lib/formatDate';
import { placeFuture, quoteFinish } from './actions';
import { maxStakeFor, priceText, refusalText, smallest, toWin } from './bookFormat';
import { IconCheck, IconWarn } from './bookIcons';

/**
 * PLAYOFF FUTURES (Lew, December 17, 2026) -- the Board's third tab.
 *
 * Three bets: the champion (EDFL Bowl winner), the Toilet Bowl winner (the team that
 * LOSES the Toilet Bowl final, RB 9.3(a)(iii)), and the final place of all ten teams.
 * Everything is the database's: book_futures_board() returns the price book, the
 * window and the owner's futures; book_futures_finish_quote(order) prices a finish;
 * book_place_future() judges and places every bet. The database posts a new price
 * book after each early game day and takes bets only until the next kickoff and
 * never after 1:00 PM ET Sunday.
 *
 * The finish picker mirrors the bracket of RB 9.2/9.3 (edfl_playoff_bracket_advance)
 * only to turn eleven taps into a ten-team order. The quote is the judge: when the
 * two disagree the database is right.
 */

const QUICK = [1, 5, 10];

// Bracket games by seed, as edfl_playoff_bracket_advance pairs them (display mirror).
const GAMES = [
  { week: 0, label: 'Wild card' },
  { week: 0, label: 'Wild card' },
  { week: 0, label: 'Toilet Bowl, round 1', toilet: true },
  { week: 0, label: 'Toilet Bowl, round 1', toilet: true },
  { week: 1, label: 'Semifinal' },
  { week: 1, label: 'Semifinal' },
  { week: 1, label: 'Fifth-place game' },
  { week: 1, label: 'Toilet Bowl final', toilet: true, final: true },
  { week: 1, label: 'Seventh-place game' },
  { week: 2, label: 'EDFL Bowl' },
  { week: 2, label: 'Consolation game' },
];

function pairings(picks) {
  // picks[i] = 'h' | 'a'; returns [[homeSeed, awaySeed], ...] and winners/losers by seed
  const wn = [];
  const ls = [];
  const out = [];
  for (let i = 0; i < 11; i += 1) {
    let h;
    let a;
    if (i === 0) { h = 3; a = 6; }
    else if (i === 1) { h = 4; a = 5; }
    else if (i === 2) { h = 7; a = 10; }
    else if (i === 3) { h = 8; a = 9; }
    else if (i === 4) { h = 1; a = Math.max(wn[0], wn[1]); }
    else if (i === 5) { h = 2; a = Math.min(wn[0], wn[1]); }
    else if (i === 6) { h = Math.min(ls[0], ls[1]); a = Math.max(ls[0], ls[1]); }
    else if (i === 7) { h = Math.min(ls[2], ls[3]); a = Math.max(ls[2], ls[3]); }
    else if (i === 8) { h = Math.min(wn[2], wn[3]); a = Math.max(wn[2], wn[3]); }
    else if (i === 9) { h = Math.min(wn[4], wn[5]); a = Math.max(wn[4], wn[5]); }
    else { h = Math.min(ls[4], ls[5]); a = Math.max(ls[4], ls[5]); }
    const away = picks[i] === 'a';
    wn.push(away ? a : h);
    ls.push(away ? h : a);
    out.push([h, a]);
  }
  // places 1-10 by seed: Bowl, consolation, 5th, 7th, toilet final (winner 9th)
  const order = [wn[9], ls[9], wn[10], ls[10], wn[6], ls[6], wn[8], ls[8], wn[7], ls[7]];
  return { games: out, order: order };
}

function picksFromOrder(orderSeeds) {
  const placeOf = {};
  orderSeeds.forEach(function (s, i) {
    placeOf[s] = i + 1;
  });
  const picks = [];
  for (let i = 0; i < 11; i += 1) {
    const g = pairings(picks.concat(Array(11 - i).fill('h'))).games[i];
    picks.push(placeOf[g[1]] < placeOf[g[0]] ? 'a' : 'h');
  }
  return picks;
}

function pct(p) {
  const n = Number(p) * 100;
  if (!isFinite(n)) return '—';
  if (n < 0.1) return '<0.1%';
  if (n < 10) return n.toFixed(1) + '%';
  return Math.round(n) + '%';
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ---------------------------------------------------------------- the slip

function FutureSlip(props) {
  const data = props.data;
  const acct = data.account;
  const balance = acct ? Number(acct.balance) : 0;
  const odds = props.odds;
  const cap = Number((data.max_win || {})[props.market]);
  const house = data.house || {};
  const room = props.market === 'finish' ? Number(house.reserve_room) : Number(house.room);
  const capStake = maxStakeFor(cap, odds);
  const roomStake = room > 0 ? maxStakeFor(room, odds) : 0;
  const maxAllowed = smallest([capStake, balance, roomStake]) || 0;
  const router = useRouter();

  const [stake, setStake] = useState('');
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();

  const n = Number(stake);
  const valid = stake !== '' && isFinite(n) && n > 0 && Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
  const win = valid ? toWin(n, odds) : 0;

  let msg = null;
  if (props.watchOnly) msg = { tone: 'info', head: 'Watching only', text: 'Your login is not linked to a team, so it can watch the Book but not bet.' };
  else if (props.blockedWhy) msg = { tone: 'info', head: 'Not on offer', text: props.blockedWhy };
  else if (valid && n > balance) msg = { tone: 'bad', head: 'More than your balance', text: 'You have ' + formatCents(balance) + ' free to bet.' };
  else if (valid && win > cap) msg = { tone: 'warn', head: 'Over the max win', text: 'This bet can win at most ' + formatCents(cap) + '. The most you can stake on it is ' + formatCents(capStake) + '.' };
  else if (valid && win > room)
    msg = {
      tone: 'warn',
      head: (props.market === 'finish' ? 'The Longshot Reserve' : 'The House') + ' can’t cover this bet',
      text: 'The most it can take on this bet is ' + formatCents(roomStake) + '.',
    };
  if (error) msg = { tone: 'bad', head: 'Not placed', text: error };

  const canPlace = !props.watchOnly && !props.blockedWhy && valid && n <= balance && win <= cap && win <= room && !pending;

  function place() {
    if (!canPlace) return;
    setError(null);
    startTransition(async function () {
      const r = await placeFuture(props.market, props.teamId || null, props.order || null, n);
      if (r && r.ok) {
        toast.success('Bet placed · ' + formatCents(n) + ' to win ' + formatCents(r.to_win));
        setStake('');
        router.refresh();
      } else {
        setError(r && r.reason === 'error' ? r.message : refusalText(r, formatCents));
        if (r && (r.reason === 'futures_closed' || r.reason === 'no_price')) router.refresh();
      }
    });
  }

  return (
    <div className="bk-slip bk-fu-slip">
      {msg ? (
        <div className={'bk-msg ' + msg.tone} role={msg.tone === 'bad' ? 'alert' : 'status'}>
          {msg.tone === 'good' ? <IconCheck /> : <IconWarn />}
          <span>
            <b>{msg.head}</b>
            {msg.text}
          </span>
        </div>
      ) : null}
      <div className="bk-stk">
        <div className="bk-fld">
          <label htmlFor={'bk-fu-stake-' + props.market}>Stake</label>
          <div className="bk-box">
            <span className="bk-cur">$</span>
            <input
              id={'bk-fu-stake-' + props.market}
              inputMode="decimal"
              autoComplete="off"
              value={stake}
              disabled={props.watchOnly || Boolean(props.blockedWhy)}
              placeholder="0.00"
              onChange={function (e) {
                setError(null);
                setStake(String(e.target.value).replace(/[^0-9.]/g, ''));
              }}
            />
          </div>
        </div>
        <div className="bk-fld">
          <span className="bk-lab">To win</span>
          <div className="bk-box ro" aria-live="polite">
            {formatCents(win)}
          </div>
        </div>
      </div>
      <div className="bk-qk">
        {QUICK.map(function (q) {
          return (
            <button
              key={q}
              type="button"
              disabled={props.watchOnly || Boolean(props.blockedWhy)}
              className={valid && n === q ? 'on' : ''}
              onClick={function () {
                setError(null);
                setStake(String(q));
              }}
            >
              ${q}
            </button>
          );
        })}
        <button
          type="button"
          disabled={props.watchOnly || Boolean(props.blockedWhy) || maxAllowed <= 0}
          className={valid && n === maxAllowed ? 'on' : ''}
          onClick={function () {
            setError(null);
            setStake(maxAllowed.toFixed(2));
          }}
        >
          Max
        </button>
      </div>
      <div className="bk-facts">
        <div>
          <span>Price</span>
          <b>{priceText(odds)}</b>
        </div>
        <div>
          <span>Max win</span>
          <b>
            {formatCents(cap)} <em>{props.market === 'finish' ? 'from the Longshot Reserve' : 'from the House'}</em>
          </b>
        </div>
        <div>
          <span>Balance after</span>
          <b>{formatCents(valid ? (Math.round(balance * 100) - Math.round(n * 100)) / 100 : balance)}</b>
        </div>
      </div>
      <button type="button" className={'bk-go' + (canPlace ? '' : ' no')} disabled={!canPlace} onClick={place}>
        {pending ? 'Placing…' : valid ? 'Bet ' + formatCents(n) + ' to win ' + formatCents(win) : 'Enter a stake'}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- champion / toilet bowl

function TeamMarket(props) {
  const data = props.data;
  const market = props.market;
  const rows = (data.teams || []).filter(function (t) {
    return t[market];
  });
  const [pick, setPick] = useState(null);
  const chosen = rows.find(function (t) {
    return t.team_id === pick;
  });
  if (!rows.length) return <p className="empty-note">{market === 'champion' ? 'The champion is decided.' : 'The Toilet Bowl is decided.'}</p>;
  return (
    <>
      <div className="bk-fu-list" role="listbox" aria-label={market === 'champion' ? 'Champion' : 'Toilet Bowl winner'}>
        {rows.map(function (t) {
          const p = t[market];
          const off = p.odds === null || p.odds === undefined;
          const own = market === 'toilet_bowl' && t.is_own;
          const on = pick === t.team_id;
          return (
            <button
              key={t.team_id}
              type="button"
              role="option"
              aria-selected={on ? 'true' : 'false'}
              className={'bk-fu-row' + (on ? ' on' : '') + (off || own ? ' off' : '')}
              onClick={function () {
                setPick(on ? null : t.team_id);
              }}
            >
              <TeamDisc abbrev={t.abbrev} className="bk-disc" />
              <span className="bk-fu-nm">
                <b>{t.name}</b>
                <em>
                  Seed {t.seed}
                  {t.is_own ? ' · your team' : ''} · {pct(p.fair_prob)} chance
                </em>
              </span>
              <span className="bk-fu-pr">{off ? 'Off' : own ? 'Yours' : priceText(p.odds)}</span>
            </button>
          );
        })}
      </div>
      {chosen && props.open ? (
        <FutureSlip
          key={market + ':' + chosen.team_id + ':' + data.version}
          data={data}
          market={market}
          teamId={chosen.team_id}
          odds={chosen[market].odds}
          watchOnly={props.watchOnly}
          blockedWhy={
            chosen[market].odds === null || chosen[market].odds === undefined
              ? 'This team is off the board.'
              : market === 'toilet_bowl' && chosen.is_own
                ? 'You can’t back your own team to win the Toilet Bowl.'
                : null
          }
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- the ten-team finish

function FinishMarket(props) {
  const data = props.data;
  const teams = data.teams || [];
  const bySeed = useMemo(
    function () {
      const m = {};
      teams.forEach(function (t) {
        m[t.seed] = t;
      });
      return m;
    },
    [teams]
  );
  const seedOf = useMemo(
    function () {
      const m = {};
      teams.forEach(function (t) {
        m[t.team_id] = t.seed;
      });
      return m;
    },
    [teams]
  );
  // decided games lock their winner
  const decided = useMemo(
    function () {
      const m = {};
      (data.games || []).forEach(function (g) {
        if (g.status === 'decided' && g.winner_team_id) {
          const a = seedOf[g.home_team_id];
          const b = seedOf[g.away_team_id];
          m[Math.min(a, b) + ':' + Math.max(a, b)] = seedOf[g.winner_team_id];
        }
      });
      return m;
    },
    [data.games, seedOf]
  );
  const likelySeeds = ((data.likely && data.likely.order) || []).map(function (id) {
    return seedOf[id];
  });
  const [picks, setPicks] = useState(function () {
    return likelySeeds.length === 10 ? picksFromOrder(likelySeeds) : Array(11).fill('h');
  });
  const built = pairings(picks);
  // force decided winners
  const forced = picks.slice();
  let changed = false;
  built.games.forEach(function (g, i) {
    const w = decided[g[0] + ':' + g[1]];
    if (w) {
      const want = w === g[1] ? 'a' : 'h';
      if (forced[i] !== want) {
        forced[i] = want;
        changed = true;
      }
    }
  });
  useEffect(
    function () {
      if (changed) setPicks(forced);
    },
    [changed, forced.join('')]
  );
  const order = built.order.map(function (s) {
    return bySeed[s] ? bySeed[s].team_id : null;
  });
  const key = order.join(',');
  const [quote, setQuote] = useState(null);
  const [, startQuote] = useTransition();
  useEffect(
    function () {
      if (order.some(function (x) { return !x; })) return;
      let live = true;
      setQuote(null);
      startQuote(async function () {
        const q = await quoteFinish(order);
        if (live) setQuote(q);
      });
      return function () {
        live = false;
      };
    },
    [key, data.version]
  );

  function tap(i, side) {
    const g = built.games[i];
    if (decided[g[0] + ':' + g[1]]) return;
    const next = picks.slice();
    next[i] = side;
    setPicks(next);
  }

  const weeks = ['Week 15', 'Week 16', 'Week 17'];
  return (
    <>
      <p className="bk-mut bk-small">
        Pick the winner of every game. The picks set where all ten teams finish; the bet wins only if all ten are right.
      </p>
      {[0, 1, 2].map(function (wk) {
        return (
          <div key={wk} className="bk-fu-wk">
            <p className="bk-grp">{weeks[wk]}</p>
            {built.games.map(function (g, i) {
              if (GAMES[i].week !== wk) return null;
              const lock = Boolean(decided[g[0] + ':' + g[1]]);
              return (
                <div key={i} className="bk-fu-g">
                  <span className="bk-fu-gl">
                    {GAMES[i].label}
                    {GAMES[i].final ? <em> · the loser wins the Toilet Bowl</em> : GAMES[i].toilet && i < 4 ? <em> · the loser advances</em> : null}
                    {lock ? <em> · played</em> : null}
                  </span>
                  <span className="bk-fu-gb">
                    {[0, 1].map(function (k) {
                      const s = g[k];
                      const t = bySeed[s];
                      const side = k === 0 ? 'h' : 'a';
                      const on = picks[i] === side;
                      return (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={on ? 'true' : 'false'}
                          disabled={lock && !on}
                          className={'bk-fu-tm' + (on ? ' on' : '') + (lock ? ' lock' : '')}
                          onClick={function () {
                            tap(i, side);
                          }}
                        >
                          <TeamDisc abbrev={t ? t.abbrev : '?'} className="bk-disc" />
                          <span>
                            <b>{t ? t.abbrev : '—'}</b>
                            <em>{s}</em>
                          </span>
                        </button>
                      );
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
      <p className="bk-grp">Your finish</p>
      <ol className="bk-fu-ord">
        {built.order.map(function (s, i) {
          const t = bySeed[s];
          return (
            <li key={i}>
              <span className="bk-fu-pl">{ordinal(i + 1)}</span>
              <TeamDisc abbrev={t ? t.abbrev : '?'} className="bk-disc" />
              <span>{t ? t.name : '—'}</span>
              {i === 0 ? <em>Champion</em> : i === 9 ? <em>Toilet Bowl winner</em> : null}
            </li>
          );
        })}
      </ol>
      {!quote ? (
        <p className="bk-mut bk-small">Pricing your finish…</p>
      ) : quote.ok ? (
        <>
          <div className="bk-fu-q">
            <span>
              <b>{priceText(quote.odds)}</b>
              <em>{pct(quote.fair_prob)} chance</em>
            </span>
            <span className="bk-mut">$1 wins {formatCents(toWin(1, quote.odds))}</span>
          </div>
          {props.open ? (
            <FutureSlip key={'finish:' + key + ':' + data.version} data={data} market="finish" order={order} odds={quote.odds} watchOnly={props.watchOnly} />
          ) : null}
        </>
      ) : (
        <div className="bk-msg bad" role="alert">
          <IconWarn />
          <span>
            <b>Can’t price this finish</b>
            {refusalText(quote, formatCents)}
          </span>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- a futures ticket (My bets)

const MARKET_NAME = { champion: 'Champion', toilet_bowl: 'Toilet Bowl winner', finish: 'Final standings' };

export function FutureTicket(props) {
  const t = props.t;
  const f = t.future || {};
  const picks = f.picks || [];
  let what;
  if (f.market === 'finish') {
    what = 'All ten places';
  } else {
    what = picks[0] ? picks[0].name : '—';
  }
  let amt;
  let sub;
  if (t.status === 'won') {
    amt = <b className="pos">{formatCentsDelta(t.paid !== null && t.paid !== undefined ? t.paid : t.to_win)}</b>;
    sub = 'stake ' + formatCents(t.stake);
  } else if (t.status === 'lost') {
    amt = <b className="neg">{'-' + formatCents(t.stake)}</b>;
    sub = 'to the House';
  } else {
    amt = <b>{formatCents(t.stake)}</b>;
    sub = 'to win ' + formatCents(t.to_win);
  }
  const right = picks.filter(function (p) {
    return p.result === 'won';
  }).length;
  return (
    <div className="bk-bt">
      <span>
        <span className="bk-bt-w">
          {what} <em>{MARKET_NAME[f.market] || 'Future'}</em>
        </span>
        <span className="bk-bt-d">
          Futures · priced Week {f.book_week} · took {priceText(t.odds)}
          {t.status === 'open' && f.market === 'finish' && right ? ' · ' + right + ' of 10 places right so far' : ''}
          {t.settle_note && t.status !== 'open' ? ' · ' + t.settle_note : ''}
        </span>
        {f.market === 'finish' ? (
          <span className="bk-bt-d bk-fu-mini">
            {picks
              .map(function (p) {
                return (p.result === 'won' ? '✓' : p.result === 'lost' ? '✗' : '') + p.place + '. ' + p.abbrev;
              })
              .join('  ')}
          </span>
        ) : null}
      </span>
      <span className="bk-bt-r">
        {amt}
        <span>{sub}</span>
        {t.status === 'won' ? <span className="bk-chip w">Won</span> : t.status === 'lost' ? <span className="bk-chip l">Lost</span> : <span className="bk-chip open">Open</span>}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- the tab

const MARKETS = [
  { key: 'champion', label: 'Champion' },
  { key: 'toilet_bowl', label: 'Toilet Bowl' },
  { key: 'finish', label: 'All 10 places' },
];

export default function BookFutures(props) {
  const data = props.data;
  const [market, setMarket] = useState('champion');
  if (props.error) return <p className="empty-note">Couldn&apos;t load futures: {props.error}</p>;
  if (!data) return <p className="empty-note">Futures are not available.</p>;

  const open = Boolean(data.open);
  let status;
  if (!data.version) {
    status = { tone: 'info', head: 'Futures are closed', text: 'They open when the next playoff week’s games are set.' };
  } else if (open) {
    status = {
      tone: 'good',
      head: 'Open until ' + formatKickoff(data.valid_until),
      text:
        new Date(data.valid_until).getTime() < new Date(data.closes_at).getTime()
          ? 'Prices are set to the next kickoff. New prices post after that day’s games; futures close for the week at ' + formatKickoff(data.closes_at) + '.'
          : 'Futures close for the week then.',
    };
  } else {
    status = {
      tone: 'info',
      head: 'Futures are closed right now',
      text:
        new Date(data.closes_at).getTime() > Date.now()
          ? 'Games are being played. New prices post a few hours after the day’s last game; this week’s futures close ' + formatKickoff(data.closes_at) + '.'
          : 'They reopen when the next playoff week’s games are set.',
    };
  }

  return (
    <div className="bk-fu">
      <div className={'bk-msg ' + status.tone} role="status">
        {status.tone === 'good' ? <IconCheck /> : <IconWarn />}
        <span className="edfl-explain-host">
          <b>
            {status.head}
            <ExplainButton label="How futures work">
              <ul>
                <li>Prices come from every way the bracket can still go, game by game, from the projections and the games already played.</li>
                <li>New prices post after each early game day (Thursday, and Saturday or Christmas in the playoffs). Bets close at each kickoff until the new prices are up, and for the week at 1:00 PM ET Sunday.</li>
                <li>Champion and Toilet Bowl bets win at most {formatCents((data.max_win || {}).champion)} from the House; the all-ten-places bet wins at most {formatCents((data.max_win || {}).finish)} from the Longshot Reserve.</li>
                <li>A bet keeps the price you took. It settles when the places it names are final. Winnings are taxed at the season-end cash-out like any win.</li>
                <li>The Toilet Bowl winner is the team that loses the Toilet Bowl final. You can’t back your own team to win it.</li>
              </ul>
            </ExplainButton>
          </b>
          {status.text}
        </span>
      </div>
      <div className="bk-kinds bk-fu-mk" role="tablist" aria-label="Futures">
        {MARKETS.map(function (m) {
          const on = market === m.key;
          return (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={on ? 'true' : 'false'}
              className={on ? 'on' : ''}
              onClick={function () {
                setMarket(m.key);
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>
      {data.version ? (
        market === 'finish' ? (
          <FinishMarket data={data} open={open} watchOnly={props.watchOnly} />
        ) : (
          <TeamMarket key={market} data={data} market={market} open={open} watchOnly={props.watchOnly} />
        )
      ) : null}
      {(data.my_tickets || []).length ? (
        <>
          <p className="bk-grp">Your futures</p>
          <div className="bk-btl">
            {data.my_tickets.map(function (t) {
              return <FutureTicket key={t.ticket_id} t={t} />;
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}
