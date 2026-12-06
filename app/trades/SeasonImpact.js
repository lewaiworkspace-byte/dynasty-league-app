'use client';

import { useState } from 'react';
import ExplainButton from '../../components/ExplainButton';
import { formatCost, formatRoom } from '../../lib/formatMoney';

// ONE TEAM'S TRADE MONEY, SEASON BY SEASON -- Trades rework (UI test, December 2026).
//
// Lewis, December 5, 2026 (Trades rework canvas): "Needs to show impacts beyond
// the current year ... for all applicable years", on the builder, the review and
// the counter. Every applicable season is a column; a Cap / Owner Cash switch
// flips the whole table. Drawn inside TradeImpactCards, so the builder, the trade
// page and the officer's page keep reading one renderer (trades.md).
//
// EVERY FIGURE IS trade_savings() VERBATIM, totals included; nothing is added,
// netted or derived here. Rows:
//   Takes on   <kind>_added    what the players this team receives cost it. formatCost.
//   Sheds      <kind>_if_kept  what the players it sends would have cost it. formatCost.
//   Dead money dead_<kind>     dead money it keeps for the players it sends. formatCost.
//   Net        <kind>_net      the function's own net (better off is positive). formatRoom.
// Colour by sign, as the Dead / Saved tables always have (ruling of October 4,
// 2026, markup-and-css.md): dead money and added money red, a positive net green,
// a negative net red, a zero dimmed. A season with nothing in the chosen currency
// is left out of that table only.

function costClass(n) {
  const v = Math.ceil(Number(n) || 0);
  return v > 0 ? 'v-dead' : 'kit-cut-zero';
}

function plainClass(n) {
  const v = Math.ceil(Number(n) || 0);
  return v > 0 ? '' : 'kit-cut-zero';
}

function signedClass(n) {
  const v = Math.floor(Number(n) || 0);
  if (v > 0) return 'kit-saved';
  if (v < 0) return 'v-dead';
  return 'kit-cut-zero';
}

export default function SeasonImpact({ years, totals, teamName }) {
  const [kind, setKind] = useState('cap');
  const deadKey = 'dead_' + kind;
  const keptKey = kind + '_if_kept';
  const addedKey = kind + '_added';
  const netKey = kind + '_net';
  const t = totals || {};

  const cols = (years || []).filter(function (y) {
    return (
      Number(y[deadKey]) !== 0 ||
      Number(y[keptKey]) !== 0 ||
      Number(y[addedKey]) !== 0 ||
      Number(y[netKey]) !== 0
    );
  });

  const rows = [
    { label: 'Takes on', key: addedKey, fmt: formatCost, cls: costClass },
    { label: 'Sheds', key: keptKey, fmt: formatCost, cls: plainClass },
    { label: 'Dead money', key: deadKey, fmt: formatCost, cls: costClass },
    { label: 'Net', key: netKey, fmt: formatRoom, cls: signedClass, net: true },
  ];

  return (
    <div className="sim">
      <div className="sim-head edfl-explain-host">
        <div className="sim-seg" role="group" aria-label={'Show ' + (teamName || 'this team') + '’s cap or Owner Cash'}>
          {[['cap', 'Cap'], ['cash', 'Owner Cash']].map(function (k) {
            const on = kind === k[0];
            return (
              <button
                key={k[0]}
                type="button"
                className={on ? 'is-on' : ''}
                aria-pressed={on ? 'true' : 'false'}
                onClick={function () { setKind(k[0]); }}
              >
                {k[1]}
              </button>
            );
          })}
        </div>
        <ExplainButton label="How the seasons are worked out" title="How the seasons are worked out">
          <ul>
            <li>Every season the trade touches has a column, from the league&rsquo;s own trade calculation.</li>
            <li>Takes on: what the players this team receives will cost it. Sheds: what the players it sends would have cost it. Dead money: what it keeps paying for the players it sends.</li>
            <li>Net: Sheds, less dead money, less what it takes on. Green means the team is better off that season, red worse off.</li>
            <li>Future roster bonuses count as Owner Cash but are not on the cap until they convert, so the two can differ.</li>
          </ul>
        </ExplainButton>
      </div>
      {cols.length === 0 ? (
        <p className="empty-note">No {kind === 'cap' ? 'cap' : 'Owner Cash'} moves for this team.</p>
      ) : (
        <div className="kit-trade-money-wrap">
          <table className="kit-trade-money sim-table">
            <caption className="rsb-vh">{(kind === 'cap' ? 'Cap' : 'Owner Cash') + ' by season'}</caption>
            <thead>
              <tr>
                <th scope="col">Season</th>
                {cols.map(function (y) {
                  return <th scope="col" key={y.season_year}>{y.season_year}</th>;
                })}
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(function (r) {
                return (
                  <tr key={r.label} className={r.net ? 'kit-trade-money-total' : undefined}>
                    <th scope="row">{r.label}</th>
                    {cols.map(function (y) {
                      return <td key={y.season_year} className={r.cls(y[r.key])}>{r.fmt(y[r.key])}</td>;
                    })}
                    <td className={r.cls(t[r.key])}>{r.fmt(t[r.key])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
