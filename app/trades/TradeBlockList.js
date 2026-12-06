'use client';

import { useState } from 'react';
import PlayerRow from '../../components/PlayerRow';
import TradeIconButton from '../../components/TradeIconButton';
import { formatCost } from '../../lib/formatMoney';

// THE LEAGUE TRADE BLOCK -- Trades rework (UI test, December 2026).
//
// Lewis's "Trades rework (Sleeper layout)" canvas, phone board "Trades home":
// every player on the block, drawn as the app's player rows (PlayerRow, the
// Roster tab's row) with the trade icon at the top-right corner, a position
// filter (pick any) and a sort (cap hit either way, this season's rank, name)
// (his comment: "This needs to be sortable/filterable by position and cap charge").
//
// It decides nothing. The rows are edfl_trade_block_rows() (test database):
// who is on the block, each one's cap hit and rank (edfl_trade_targets()'s
// columns), the icon, the count of teams interested, and, only on the viewer's
// own players, which teams. The filter and the sort only choose and order the
// rows the function returned.

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'];
const SORTS = [
  { key: 'cap_desc', label: 'Cap hit, high to low' },
  { key: 'cap_asc', label: 'Cap hit, low to high' },
  { key: 'rank', label: 'Rank this season' },
  { key: 'name', label: 'Name' },
];

function contractLine(r) {
  const parts = [];
  if (r.contract_kind === 'final') parts.push('Final year');
  else if (r.last_real_season) parts.push('Through ' + r.last_real_season);
  if (r.is_rookie) parts.push('rookie deal');
  return parts.join(' · ');
}

export default function TradeBlockList({ rows, canTap, seasonYear }) {
  const [picked, setPicked] = useState([]);
  const [sort, setSort] = useState('cap_desc');

  const shown = (rows || []).filter(function (r) {
    return picked.length === 0 || picked.indexOf(r.player_position) >= 0;
  });
  shown.sort(function (a, b) {
    if (sort === 'cap_asc') return (Number(a.cap_hit) || 0) - (Number(b.cap_hit) || 0);
    if (sort === 'rank') {
      const ra = a.pos_rank === null || a.pos_rank === undefined ? 9999 : Number(a.pos_rank);
      const rb = b.pos_rank === null || b.pos_rank === undefined ? 9999 : Number(b.pos_rank);
      return ra - rb || String(a.full_name).localeCompare(String(b.full_name));
    }
    if (sort === 'name') return String(a.full_name).localeCompare(String(b.full_name));
    return (Number(b.cap_hit) || 0) - (Number(a.cap_hit) || 0);
  });

  function toggle(pos) {
    setPicked(function (p) {
      return p.indexOf(pos) >= 0 ? p.filter(function (x) { return x !== pos; }) : p.concat([pos]);
    });
  }

  return (
    <div className="trh-block">
      <div className="trh-filters">
        <div className="trh-chips" role="group" aria-label="Positions">
          <button
            type="button"
            className={picked.length === 0 ? 'is-on' : ''}
            aria-pressed={picked.length === 0 ? 'true' : 'false'}
            onClick={function () { setPicked([]); }}
          >
            All
          </button>
          {POSITIONS.map(function (p) {
            const on = picked.indexOf(p) >= 0;
            return (
              <button key={p} type="button" className={on ? 'is-on' : ''} aria-pressed={on ? 'true' : 'false'} onClick={function () { toggle(p); }}>
                {p}
              </button>
            );
          })}
        </div>
        <label className="trh-sort">
          <span className="rsb-vh">Sort by</span>
          <select value={sort} onChange={function (e) { setSort(e.target.value); }}>
            {SORTS.map(function (s) {
              return <option key={s.key} value={s.key}>{s.label}</option>;
            })}
          </select>
        </label>
      </div>

      <div className="rc-colhead">
        {shown.length} {shown.length === 1 ? 'player' : 'players'} · CAP HIT {seasonYear || ''}
      </div>
      {shown.length === 0 ? (
        <p className="empty-note">
          {(rows || []).length === 0 ? 'Nobody is on the trade block.' : 'Nobody at that position is on the trade block.'}
        </p>
      ) : (
        <ul className="rc-list">
          {shown.map(function (r) {
            const teams = Array.isArray(r.interest_teams) ? r.interest_teams : [];
            const count = Number(r.interest_count) || 0;
            const note = r.is_mine
              ? (teams.length ? 'Interested: ' + teams.map(function (t) { return t.name; }).join(', ') : null)
              : (count > 0 ? count + (count === 1 ? ' team' : ' teams') + ' interested' + (r.me_interested ? ', you included' : '') : null);
            return (
              <PlayerRow
                key={r.contract_id}
                playerId={r.player_id}
                name={r.full_name}
                position={r.player_position}
                sleeperId={r.sleeper_player_id}
                nflTeam={r.nfl_team}
                line={
                  (r.player_position || '') + ' • ' + (r.nfl_team || 'FA') +
                  (r.pos_rank ? ' · ' + r.player_position + r.pos_rank : '') +
                  ' · ' + (r.is_mine ? 'Your team' : r.team_name)
                }
                lines={[contractLine(r)]}
                notes={note ? [<span key="n" className={r.is_mine ? 'trh-interest' : ''}>{note}</span>] : null}
                right={{ top: formatCost(r.cap_hit), topClass: 'v-cap' }}
                corner={
                  <TradeIconButton
                    className="rc-tb"
                    state={r.trade_icon}
                    mine={Boolean(r.is_mine)}
                    contractId={r.contract_id}
                    playerId={r.player_id}
                    teamId={r.team_id}
                    name={r.full_name}
                    canTap={canTap}
                  />
                }
                action={
                  !r.is_mine && canTap ? (
                    <a className="btn btn-quiet trh-mini" href={'/trades/new?with=' + r.contract_id}>
                      Propose a trade
                    </a>
                  ) : null
                }
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
