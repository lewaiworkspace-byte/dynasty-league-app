'use client';

import { useState, useTransition } from 'react';
import PlayerRow from '../../components/PlayerRow';
import { RosterFace } from '../team/[teamId]/RosterList';
import { easternDateKey, formatClockTime, formatWeekdayDate } from '../../lib/formatDate';
import { loadTransactionPage } from './actions';

// THE LEAGUE TRANSACTION LOG -- December 13, 2026 redesign.
//
// Lewis (screenshot of the old page: a loose grid of 19 category buttons with
// counts above a five-column table): "This is sloppy and unhelpful." He approved
// the Claude Design canvas "Transactions page redesign" the same night ("looks
// good, deploy"), after asking for buttons that are not cut off, a time-frame
// filter and "more organized looking" buttons. What the canvas settled:
//
//   - The moves come first, newest on top, under one header per Eastern day.
//   - The 19+ kinds are grouped into eight tiles in an even 4 x 2 grid (GROUPS
//     below), each with its count. One tile at a time; All clears it.
//   - Team is one select; the time frame is one segmented bar (Week, 30 days,
//     Season, All, Dates). Search sits behind the magnifier.
//   - Every control applies on tap. There is no Apply button and no sort control:
//     the log reads newest first, which is the only order with a paging contract.
//   - Each move is the Roster tab's row (PlayerRow; Lewis's Dec 5 rule): badge,
//     face, name, the database's title, the team, a tag word and the time.
//   - The rows of one trade (same instant, kind 'traded') are drawn as one card
//     with each team's side.
//
// FILTERS STILL LIVE IN THE DATABASE. A tile becomes the list of kinds it
// stands for, passed to league_transactions() as p_kinds; the time frame becomes
// p_from / p_to as bare Eastern dates. Nothing is filtered client-side: filtering
// a page of 100 in JavaScript would answer a different question from the one
// asked and look identical on screen.
//
// PAGING IS BY CURSOR (occurred_at, log_id), not offset: 130 rookie signings
// share one timestamp to the microsecond.

// THE GROUPS. Every kind in KIND_LABELS belongs to exactly one group. A kind the
// log starts emitting that is in no group still shows under All, labelled by its
// raw spelling -- never hidden. Keep this map and KIND_LABELS in step with the
// log's whitelist (transaction-log.md).
const GROUPS = [
  { key: 'all', label: 'All', kinds: null },
  {
    key: 'sign',
    label: 'Signings',
    kinds: ['signed_auction', 'signed_rookie', 'signed_free_agent', 'signed_practice_squad', 'signed_playoff', 'poached'],
  },
  { key: 'trades', label: 'Trades', kinds: ['traded'] },
  { key: 'cuts', label: 'Cuts', kinds: ['released', 'released_june1', 'cut_reversed'] },
  { key: 'waivers', label: 'Waivers', kinds: ['waived_unclaimed', 'waived_claimed', 'waiver_claim_reversed'] },
  { key: 'roster', label: 'IR & taxi', kinds: ['roster_ir', 'roster_taxi', 'roster_active'] },
  {
    key: 'contracts',
    label: 'Contracts',
    kinds: [
      'extended',
      'fifth_year_option_contract',
      'restructured',
      'restructure_reversed',
      'expired',
      'fifth_year_option_exercised',
      'fifth_year_option_declined',
      'fifth_year_option_reversed',
      'poach_retained',
    ],
  },
  { key: 'offers', label: 'Lost offers', kinds: ['fa_offer_lost', 'fa_offer_passed_over', 'fa_offer_withdrawn'] },
];

// Plain-English names for the kinds, reconciled by diff against the log's
// whitelist, never by eye (SR-36; transaction-log.md). Used for the tag word's
// accessible label and for any kind the tag map below does not shorten.
const KIND_LABELS = {
  signed_rookie: 'Rookie signings',
  signed_auction: 'Auction signings',
  signed_free_agent: 'Free agency signings',
  signed_practice_squad: 'Practice squad signings',
  // An unsigned player signed off the playoff waiver wire, Weeks 15-17 (pwire_12,
  // Lew Dec 19 2026). signed_playoff_from_waivers is deliberately NOT in the league
  // log's whitelist (the waived_claimed row carries the move), so it is not mapped here.
  signed_playoff: 'Playoff wire signings',
  extended: 'Extensions',
  fifth_year_option_contract: 'Option contracts',
  released: 'Releases',
  released_june1: 'Releases (June 1)',
  cut_reversed: 'Reversed cuts',
  traded: 'Trades',
  restructured: 'Restructures',
  restructure_reversed: 'Reversed restructures',
  expired: 'Expired contracts',
  roster_taxi: 'Taxi moves',
  roster_ir: 'IR moves',
  roster_active: 'Activations',
  fifth_year_option_exercised: 'Options exercised',
  fifth_year_option_declined: 'Options declined',
  fifth_year_option_reversed: 'Options reversed',
  fa_offer_lost: 'Offers that lost',
  fa_offer_passed_over: 'Offers passed over',
  fa_offer_withdrawn: 'Offers withdrawn',
  // signed_poach is deliberately NOT in the league log's whitelist (the poached
  // row carries the move), so it is not mapped here (transaction-log.md).
  waived_unclaimed: 'Waived, unclaimed',
  waived_claimed: 'Waiver claims',
  poached: 'Poached players',
  poach_retained: 'Kept after a poach bid',
  waiver_claim_reversed: 'Reversed waiver claims',
};

// The short word in the row's tag, and its tone (txn-tag is-*). Tone by group:
// an arrival teal, a departure red, a trade gold, everything else quiet.
const KIND_TAGS = {
  signed_rookie: ['Rookie', 'in'],
  signed_auction: ['Auction', 'in'],
  signed_free_agent: ['Signed', 'in'],
  signed_practice_squad: ['PS', 'in'],
  signed_playoff: ['Playoff', 'in'],
  poached: ['Poached', 'in'],
  waived_claimed: ['Claimed', 'in'],
  traded: ['Trade', 'trade'],
  released: ['Cut', 'out'],
  released_june1: ['Cut', 'out'],
  waived_unclaimed: ['Waived', 'out'],
  roster_ir: ['IR', 'quiet'],
  roster_taxi: ['Taxi', 'quiet'],
  roster_active: ['Active', 'quiet'],
  fa_offer_lost: ['Lost bid', 'quiet'],
  fa_offer_passed_over: ['Passed over', 'quiet'],
  fa_offer_withdrawn: ['Withdrawn', 'quiet'],
};

function kindLabel(kind) {
  return KIND_LABELS[kind] || kind.replace(/_/g, ' ');
}

function kindTag(kind) {
  const t = KIND_TAGS[kind];
  if (t) return { word: t[0], tone: t[1] };
  return { word: kindLabel(kind), tone: 'quiet' };
}

// Which team a row belongs to: a signing fills team_to, a release or a losing
// offer fills team_from, a move between teams fills both.
function teamCell(r) {
  if (r.team_from && r.team_to && r.team_from !== r.team_to) {
    return r.team_from + ' → ' + r.team_to;
  }
  return r.team_to || r.team_from || '—';
}

// Bare-date arithmetic on a YYYY-MM-DD key (no zone involved: the key is
// already an Eastern calendar date, and the database reads it as one).
function minusDays(key, n) {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

const RANGES = [
  { key: 'week', label: 'Week' },
  { key: '30', label: '30 days' },
  { key: 'season', label: 'Season' },
  { key: 'all', label: 'All' },
  { key: 'dates', label: 'Dates' },
];

// The rows as the page draws them: one entry per day, each holding rows, where
// the rows of one trade (same instant, kind 'traded') are folded into one card.
function shapeDays(rows) {
  const days = [];
  let day = null;
  rows.forEach(function (r) {
    const key = easternDateKey(r.occurred_at);
    if (!day || day.key !== key) {
      day = { key: key, label: formatWeekdayDate(r.occurred_at), items: [] };
      days.push(day);
    }
    const last = day.items.length ? day.items[day.items.length - 1] : null;
    if (r.kind === 'traded') {
      if (last && last.trade && last.at === r.occurred_at) {
        last.rows.push(r);
        return;
      }
      day.items.push({ trade: true, at: r.occurred_at, id: r.log_id, rows: [r] });
      return;
    }
    day.items.push({ trade: false, id: r.log_id, row: r });
  });
  return days;
}

function TradeCard(props) {
  const rows = props.rows;
  const sides = [];
  rows.forEach(function (r) {
    const team = r.team_to || '—';
    let side = sides.find(function (s) {
      return s.team === team;
    });
    if (!side) {
      side = { team: team, rows: [] };
      sides.push(side);
    }
    side.rows.push(r);
  });
  const teams = [];
  rows.forEach(function (r) {
    [r.team_from, r.team_to].forEach(function (t) {
      if (t && teams.indexOf(t) === -1) teams.push(t);
    });
  });
  return (
    <li className="rc-row txn-trade">
      <div className="txn-trade-head">
        <b>{teams.join(' ⇄ ')}</b>
        <span className="txn-tag is-trade">Trade</span>
      </div>
      {sides.map(function (s) {
        return (
          <div key={s.team} className="txn-trade-side">
            <div className="txn-trade-gets">{s.team} get</div>
            {s.rows.map(function (r) {
              const pos = r.player_position || '';
              return (
                <a key={r.log_id} className="txn-trade-player" href={'/player/' + r.player_id}>
                  <span
                    className={'rc-pos' + (['QB', 'RB', 'WR', 'TE', 'K'].indexOf(pos) >= 0 ? ' is-' + pos : '')}
                    aria-hidden="true"
                  >
                    {pos || '–'}
                  </span>
                  <RosterFace sleeperId={r.sleeper_id || null} name={r.player_name || ''} />
                  <span className="rc-name">{r.player_name || '—'}</span>
                </a>
              );
            })}
          </div>
        );
      })}
      <div className="txn-trade-time">{formatClockTime(props.at)}</div>
    </li>
  );
}

export default function TransactionLog(props) {
  const pageSize = props.pageSize;
  const [rows, setRows] = useState(props.initialRows || []);
  const [cursorAt, setCursorAt] = useState(props.initialCursorAt);
  const [cursorId, setCursorId] = useState(props.initialCursorId);
  const [exhausted, setExhausted] = useState((props.initialRows || []).length < pageSize);
  const [error, setError] = useState('');

  const [group, setGroup] = useState('all');
  const [teamId, setTeamId] = useState('');
  const [range, setRange] = useState(props.initialRange || 'season');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [working, startTransition] = useTransition();

  // Counts per tile: the sum of the database's per-kind counts. They count the
  // whole log, not the current filter, and the tile says so by sitting still.
  const kindRows = {};
  (props.kinds || []).forEach(function (k) {
    kindRows[k.kind] = Number(k.rows) || 0;
  });
  function groupCount(g) {
    if (!g.kinds) {
      return Object.keys(kindRows).reduce(function (n, k) {
        return n + kindRows[k];
      }, 0);
    }
    return g.kinds.reduce(function (n, k) {
      return n + (kindRows[k] || 0);
    }, 0);
  }

  function dateWindow(r, f, t) {
    const today = easternDateKey(Date.now());
    if (r === 'week') return { from: minusDays(today, 6), to: null };
    if (r === '30') return { from: minusDays(today, 29), to: null };
    if (r === 'season') return { from: props.seasonFrom || null, to: null };
    if (r === 'dates') return { from: f || null, to: t || null };
    return { from: null, to: null };
  }

  function filtersFor(next) {
    const g = GROUPS.find(function (x) {
      return x.key === next.group;
    });
    const w = dateWindow(next.range, next.from, next.to);
    return {
      kinds: g && g.kinds ? g.kinds : [],
      teamId: next.teamId || null,
      search: next.search || '',
      from: w.from,
      to: w.to,
      sort: 'newest',
      limit: pageSize,
    };
  }

  function current() {
    return { group: group, teamId: teamId, range: range, from: from, to: to, search: search };
  }

  function run(next) {
    const f = filtersFor(next);
    setError('');
    startTransition(async function () {
      let res;
      try {
        res = await loadTransactionPage(f);
      } catch (e) {
        setError('The request did not reach the server.');
        return;
      }
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setRows(res.data.rows);
      setCursorAt(res.data.cursorAt);
      setCursorId(res.data.cursorId);
      setExhausted(res.data.rows.length < f.limit);
    });
  }

  function change(patch) {
    const next = Object.assign(current(), patch);
    if (patch.group !== undefined) setGroup(patch.group);
    if (patch.teamId !== undefined) setTeamId(patch.teamId);
    if (patch.range !== undefined) setRange(patch.range);
    if (patch.from !== undefined) setFrom(patch.from);
    if (patch.to !== undefined) setTo(patch.to);
    if (patch.search !== undefined) setSearch(patch.search);
    run(next);
  }

  function loadMore() {
    const f = filtersFor(current());
    f.cursorAt = cursorAt;
    f.cursorId = cursorId;
    setError('');
    startTransition(async function () {
      let res;
      try {
        res = await loadTransactionPage(f);
      } catch (e) {
        setError('The request did not reach the server.');
        return;
      }
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setRows(rows.concat(res.data.rows));
      setCursorAt(res.data.cursorAt);
      setCursorId(res.data.cursorId);
      setExhausted(res.data.rows.length < f.limit);
    });
  }

  const days = shapeDays(rows);

  return (
    <div className={'txn' + (working ? ' is-working' : '')}>
      {/* The heading row lives here, not on the page, so the magnifier can sit
          beside the title (the approved canvas). */}
      <div className="txn-head">
        <h1>Transactions</h1>
        <button
          type="button"
          className="txn-search-toggle"
          aria-label={searchOpen ? 'Close search' : 'Search players or teams'}
          aria-expanded={searchOpen}
          onClick={function () {
            if (searchOpen && search) change({ search: '' });
            setSearchOpen(!searchOpen);
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {searchOpen ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <>
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </>
            )}
          </svg>
        </button>
      </div>
      <p className="subhead">Every roster move in the league, newest first.</p>

      <div className="txn-controls">
        <div className="txn-groups" role="group" aria-label="Kind of move">
          {GROUPS.map(function (g) {
            const on = group === g.key;
            return (
              <button
                key={g.key}
                type="button"
                className={'txn-group' + (on ? ' is-on' : '')}
                aria-pressed={on}
                onClick={function () {
                  change({ group: on && g.key !== 'all' ? 'all' : g.key });
                }}
              >
                <span className="txn-group-name">{g.label}</span>
                <span className="txn-group-count">{groupCount(g)}</span>
              </button>
            );
          })}
        </div>

        <label className="txn-field">
          <span className="txn-field-label">Team</span>
          <select
            value={teamId}
            onChange={function (e) {
              change({ teamId: e.target.value });
            }}
          >
            <option value="">All teams</option>
            {(props.teams || []).map(function (t) {
              return (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              );
            })}
          </select>
        </label>

        <div className="txn-field">
          <span className="txn-field-label">When</span>
          <div className="txn-ranges" role="group" aria-label="Time frame">
            {RANGES.map(function (w) {
              const on = range === w.key;
              return (
                <button
                  key={w.key}
                  type="button"
                  className={'txn-range' + (on ? ' is-on' : '')}
                  aria-pressed={on}
                  onClick={function () {
                    if (w.key === 'dates') {
                      // Dates waits for a date to be picked before it reads.
                      setRange('dates');
                      return;
                    }
                    change({ range: w.key });
                  }}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
        </div>
        {range === 'dates' ? (
          <div className="txn-dates">
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={function (e) {
                  change({ from: e.target.value });
                }}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={to}
                onChange={function (e) {
                  change({ to: e.target.value });
                }}
              />
            </label>
          </div>
        ) : null}

        {searchOpen ? (
          <form
            className="txn-search"
            onSubmit={function (e) {
              e.preventDefault();
              change({ search: search });
            }}
          >
            <label htmlFor="txn-search" className="txn-field-label">
              Search
            </label>
            <input
              id="txn-search"
              type="search"
              value={search}
              placeholder="Player or team"
              autoFocus
              onChange={function (e) {
                setSearch(e.target.value);
              }}
            />
            <button type="submit" className="btn btn-secondary" disabled={working}>
              Go
            </button>
          </form>
        ) : null}
      </div>

      {error ? <div className="form-error">{error}</div> : null}

      {rows.length === 0 && !error ? (
        <p className="empty-note">No moves match. Try another team or a wider time frame.</p>
      ) : null}

      {days.map(function (d) {
        return (
          <section key={d.key} className="txn-day">
            <h2 className="txn-day-h">{d.label}</h2>
            <ul className="rc-list">
              {d.items.map(function (it) {
                if (it.trade) return <TradeCard key={it.id} rows={it.rows} at={it.at} />;
                const r = it.row;
                const tag = kindTag(r.kind);
                return (
                  <PlayerRow
                    key={it.id}
                    playerId={r.player_id}
                    name={r.player_name || '—'}
                    position={r.player_position}
                    sleeperId={r.sleeper_id || null}
                    line={r.title}
                    lines={[teamCell(r)]}
                    right={{
                      top: tag.word,
                      topClass: 'txn-tag is-' + tag.tone,
                      bottom: formatClockTime(r.occurred_at),
                      bottomClass: 'txn-time',
                    }}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}

      <div className="txn-foot">
        {!exhausted && rows.length > 0 ? (
          <button type="button" className="btn btn-secondary" disabled={working} onClick={loadMore}>
            {working ? 'Loading…' : 'Show older moves'}
          </button>
        ) : null}
        {working && exhausted ? <span className="row-note">Loading…</span> : null}
      </div>

    </div>
  );
}
