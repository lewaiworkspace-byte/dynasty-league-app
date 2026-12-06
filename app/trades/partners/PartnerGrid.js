'use client';

import { useState } from 'react';
import TeamDisc from '../../../components/TeamDisc';
import TradeIconButton from '../../../components/TradeIconButton';
import { formatCost } from '../../../lib/formatMoney';

// THE PARTNER GRID -- Trades rework (UI test, December 2026). See page.js.
//
// One column per team, the owner's own first, the rest in the order the page
// read them. A team's name is a toggle that puts it in the trade or takes it
// out (with whatever was picked on it). A tile is a toggle that puts that
// player or pick in the trade; only tiles on the owner's own team or a team in
// the trade can be picked, and a contract the database says cannot be traded
// (can_trade false) is greyed with its label. The trade icon on each tile is
// the same tap as everywhere else (components/TradeIconButton.js).
// Start trade proposal hands the picks to the builder as ?teams=, ?with= and
// ?picks=; the builder keeps only rows it read itself.

function contractWords(r) {
  if (r.contract_kind === 'final') return 'final year';
  if (r.is_rookie) return 'rookie deal';
  return r.last_real_season ? 'thru ' + r.last_real_season : '';
}

export default function PartnerGrid({ teams, rows, picks, myTeamId }) {
  const [partners, setPartners] = useState([]);
  const [chosen, setChosen] = useState([]); // 'p:<contract id>' or 'k:<pick id>'

  const order = (teams || []).filter(function (t) { return t.id === myTeamId; })
    .concat((teams || []).filter(function (t) { return t.id !== myTeamId; }));
  const byTeam = {};
  (rows || []).forEach(function (r) {
    if (!byTeam[r.team_id]) byTeam[r.team_id] = [];
    byTeam[r.team_id].push(r);
  });
  const picksByTeam = {};
  (picks || []).forEach(function (k) {
    if (!picksByTeam[k.teamId]) picksByTeam[k.teamId] = [];
    picksByTeam[k.teamId].push(k);
  });
  const teamOf = {};
  (rows || []).forEach(function (r) { teamOf['p:' + r.contract_id] = r.team_id; });
  (picks || []).forEach(function (k) { teamOf['k:' + k.id] = k.teamId; });

  function togglePartner(id) {
    if (id === myTeamId) return;
    if (partners.indexOf(id) >= 0) {
      setPartners(partners.filter(function (x) { return x !== id; }));
      setChosen(chosen.filter(function (key) { return teamOf[key] !== id; }));
    } else {
      setPartners(partners.concat([id]));
    }
  }

  function toggleChosen(key) {
    setChosen(chosen.indexOf(key) >= 0 ? chosen.filter(function (x) { return x !== key; }) : chosen.concat([key]));
  }

  const players = chosen.filter(function (k) { return k.indexOf('p:') === 0; }).map(function (k) { return k.slice(2); });
  const pickIds = chosen.filter(function (k) { return k.indexOf('k:') === 0; }).map(function (k) { return k.slice(2); });
  const qs = [];
  if (partners.length) qs.push('teams=' + partners.join(','));
  if (players.length) qs.push('with=' + players.join(','));
  if (pickIds.length) qs.push('picks=' + pickIds.join(','));
  const href = '/trades/new' + (qs.length ? '?' + qs.join('&') : '');
  const abbrevs = (teams || []).filter(function (t) { return partners.indexOf(t.id) >= 0; }).map(function (t) { return t.abbrev || t.name; });

  return (
    <div className="trp">
      <div className="trp-h">
        <h1>Pick trade partners</h1>
        <p className="trp-sm">Tap a team to add it. Tap players and picks on any team in the trade, then start the proposal.</p>
      </div>

      <div className="trp-cols">
        {order.map(function (t) {
          const mine = t.id === myTeamId;
          const inTrade = mine || partners.indexOf(t.id) >= 0;
          const list = byTeam[t.id] || [];
          const ks = picksByTeam[t.id] || [];
          return (
            <section className={'trp-col' + (inTrade ? ' is-in' : '')} key={t.id} aria-label={t.name}>
              <button
                type="button"
                className="trp-team"
                aria-pressed={inTrade ? 'true' : 'false'}
                disabled={mine}
                onClick={function () { togglePartner(t.id); }}
              >
                <TeamDisc className="tdk-disc" abbrev={t.abbrev} fallback="?" />
                <span className="trp-team-id">
                  <span className="trp-team-nm">{t.name}</span>
                  <span className="trp-sm">{mine ? 'You' : inTrade ? 'In the trade' : 'Tap to add'}</span>
                </span>
              </button>
              {list.map(function (r) {
                const key = 'p:' + r.contract_id;
                const on = chosen.indexOf(key) >= 0;
                const can = inTrade && r.can_trade;
                return (
                  <div className={'trp-tile' + (on ? ' is-on' : '') + (r.can_trade ? '' : ' is-off')} key={r.contract_id}>
                    <button
                      type="button"
                      className="trp-pick"
                      aria-pressed={on ? 'true' : 'false'}
                      disabled={!can}
                      onClick={function () { toggleChosen(key); }}
                    >
                      <span className="trp-sm">{r.player_position}{r.pos_rank ? ' · ' + r.player_position + r.pos_rank : ''}</span>
                      <span className="trp-nm">{r.full_name}</span>
                      <span className="trp-sm">
                        <b className="v-cap">{formatCost(r.cap_hit)}</b> {contractWords(r)}
                      </span>
                      {r.blocked_label ? <span className="trp-blocked">{r.blocked_label}</span> : null}
                      {on ? <span className="trp-check">✓ In the trade</span> : null}
                    </button>
                    <TradeIconButton
                      className="trp-tib"
                      size={20}
                      state={r.trade_icon}
                      mine={mine}
                      contractId={r.contract_id}
                      playerId={r.player_id}
                      teamId={r.team_id}
                      name={r.full_name}
                    />
                  </div>
                );
              })}
              {ks.map(function (k) {
                const key = 'k:' + k.id;
                const on = chosen.indexOf(key) >= 0;
                return (
                  <div className={'trp-tile is-pick' + (on ? ' is-on' : '')} key={k.id}>
                    <button
                      type="button"
                      className="trp-pick"
                      aria-pressed={on ? 'true' : 'false'}
                      disabled={!inTrade}
                      onClick={function () { toggleChosen(key); }}
                    >
                      <span className="trp-nm">{k.seasonYear} round {k.round} pick</span>
                      {k.originalTeam ? <span className="trp-sm">from {k.originalTeam}</span> : null}
                      {on ? <span className="trp-check">✓ In the trade</span> : null}
                    </button>
                  </div>
                );
              })}
              {list.length === 0 && ks.length === 0 ? <p className="trp-sm">No players or picks.</p> : null}
            </section>
          );
        })}
      </div>

      <div className="trp-dock">
        <span className="trp-sm">
          {partners.length === 0
            ? 'Pick at least one team'
            : 'With ' + abbrevs.join(', ') + ' · ' + chosen.length + (chosen.length === 1 ? ' player or pick' : ' players and picks') + ' picked'}
        </span>
        {partners.length === 0 ? (
          <button type="button" className="btn" disabled>Start trade proposal</button>
        ) : (
          <a className="btn" href={href}>Start trade proposal</a>
        )}
      </div>
    </div>
  );
}
