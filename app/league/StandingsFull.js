'use client';

import { useState } from 'react';
import TeamDisc from '../../components/TeamDisc';

/**
 * THE STANDINGS BOX'S FULL VIEW -- December 7, 2026.
 *
 * Lewis: "For the standings have 4 toggles: record, PPG, Point Total, Full.
 * The Full should incorporate what is in the 'Full Standings' link at the
 * bottom. But match the style of the other three (font, color, etc) and make
 * each column sortable. Then remove the old link/page."
 *
 * Every column the old /standings page carried (W, L, T, PCT, PF, PA, DIFF,
 * PPG, STRK, DIV), drawn in the League box's own type and colours. The rows
 * and their default order are the view's (league_rank, through
 * edfl_league_page_reads); sorting is presentation only and changes nothing
 * the league ranks. This is the only client code in the Standings box: the
 * four-way switch itself stays radios and CSS.
 */

function n(v) {
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function pts(v) {
  const x = n(v);
  return x === null ? '—' : x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pct(v) {
  const x = n(v);
  if (x === null) return '—';
  return x >= 1 ? '1.000' : x.toFixed(3).replace(/^0/, '');
}
// "W3" sorts above "W1", which sorts above "L1", then "L3".
function streakValue(s) {
  const m = /^([WLT])(\d+)$/.exec(String(s || '').trim());
  if (!m) return 0;
  const k = Number(m[2]);
  return m[1] === 'W' ? k : m[1] === 'L' ? -k : 0;
}

// first: the direction of a column's first click (best first).
const COLS = [
  { key: 'rank', label: 'Team', first: 'asc', value: function (r) { return n(r.league_rank); } },
  { key: 'w', label: 'W', first: 'desc', value: function (r) { return n(r.wins); } },
  { key: 'l', label: 'L', first: 'asc', value: function (r) { return n(r.losses); } },
  { key: 't', label: 'T', first: 'desc', value: function (r) { return n(r.ties); } },
  { key: 'pct', label: 'PCT', first: 'desc', value: function (r) { return n(r.win_pct); } },
  { key: 'pf', label: 'PF', first: 'desc', value: function (r) { return n(r.points_for); } },
  { key: 'pa', label: 'PA', first: 'asc', value: function (r) { return n(r.points_against); } },
  { key: 'diff', label: 'DIFF', first: 'desc', value: function (r) { return n(r.point_differential); } },
  { key: 'ppg', label: 'PPG', first: 'desc', value: function (r) { return r.games > 0 ? n(r.points_per_game) : null; } },
  { key: 'strk', label: 'STRK', first: 'desc', value: function (r) { return streakValue(r.streak); } },
  { key: 'div', label: 'DIV', first: 'asc', value: function (r) { return n(r.division); } },
];

export default function StandingsFull(props) {
  const rows = props.rows || [];
  const abbrevById = props.abbrevById || {};
  const myTeamId = props.myTeamId || null;
  const [sort, setSort] = useState({ key: 'rank', dir: 'asc' });

  const col = COLS.find(function (c) { return c.key === sort.key; }) || COLS[0];
  const sorted = rows.slice().sort(function (a, b) {
    const va = col.value(a);
    const vb = col.value(b);
    // A blank always sorts last, whichever way.
    if (va === null && vb === null) return n(a.league_rank) - n(b.league_rank);
    if (va === null) return 1;
    if (vb === null) return -1;
    const d = sort.dir === 'asc' ? va - vb : vb - va;
    return d !== 0 ? d : n(a.league_rank) - n(b.league_rank);
  });

  function pick(c) {
    setSort(function (s) {
      if (s.key === c.key) return { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' };
      return { key: c.key, dir: c.first };
    });
  }

  return (
    <div className="lgx-fullw">
      <table className="lgx-ft">
        <thead>
          <tr>
            {COLS.map(function (c) {
              const on = sort.key === c.key;
              return (
                <th key={c.key} scope="col"
                  aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className={'lgx-fts' + (on ? ' is-on' : '')}
                    onClick={function () { pick(c); }}>
                    {c.label}
                    <span aria-hidden="true">{on ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map(function (r) {
            const mine = myTeamId !== null && r.team_id === myTeamId;
            const code = abbrevById[r.team_id] || '';
            return (
              <tr key={r.team_id} className={mine ? 'is-mine' : undefined}>
                <th scope="row">
                  <a href={'/team/' + r.team_id} aria-label={r.team_name || code || 'Team'}>
                    <span className="lgx-rk">{r.league_rank}</span>
                    <TeamDisc className={mine ? 'kit-disc kit-disc-own lgx-disc' : 'kit-disc lgx-disc'} abbrev={code} />
                    <span className="lgx-cd">{code}</span>
                  </a>
                </th>
                <td><b>{r.wins}</b></td>
                <td>{r.losses}</td>
                <td>{r.ties}</td>
                <td>{r.games > 0 ? pct(r.win_pct) : '—'}</td>
                <td>{pts(r.points_for)}</td>
                <td>{pts(r.points_against)}</td>
                <td>{pts(r.point_differential)}</td>
                <td>{r.games > 0 ? pts(r.points_per_game) : '—'}</td>
                <td>{r.streak || '—'}</td>
                <td>{r.division || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
