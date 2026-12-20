'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import ExplainButton from '../../../components/ExplainButton';
import PlayersBar, { FiltersTab, FiltersSheet } from '../../../components/PlayersBar';
import { headshotUrl, playerInitials } from '../../../lib/playerHeadshot';
import { formatKickoff } from '../../../lib/formatDate';

// THE ROSTER TAB, OPTION C -- UI test batch 10, November 11, 2026.
//
// Lewis's pick on the Claude Design canvas "EDFL Roster tab (test site) --
// today and layout options" (artifact SCBiKPV5YnKHL8Kbb8tTss), with every
// markup he made on it the same afternoon (roster-design addenda 1-28):
//   * the team banner and the Cap Room / Cash / Record / Waiver strip are gone
//     from this view (page.js draws neither on ?tab=roster);
//   * Season dropdown with the explain icon; the ordering sentence and the
//     colour key live in its card;
//   * the squad switch (Active / Practice squad / IR, one at a time) ABOVE the
//     position pills; seven equal pills across the full width;
//   * one Sleeper-style row per player: position badge, photo, name; "POS •
//     TEAM (bye) · QB5" with the rank coloured by band; "Start 78%" or
//     "Start: RB 67%, FLEX 22%"; this week's game; this week's points over the
//     projection. No money, no contract year, no status tags, no buttons on
//     the row: those are on the Mini Player Card;
//   * the white injury pill in the row's top-left corner, the badge slid down
//     below it, opening the injury report; red / yellow / grey row tints, a
//     bye winning over an injury tint.
//
// IT DECIDES NOTHING AND COMPUTES NOTHING. Every rank, band, percentage, bye,
// opponent, opponent rank, tint and short label is a column of
// edfl_team_roster_rows() (props.extra, keyed by contract id), and the order is
// page.js's projection order (never re-sorted here). A failed read of that
// function is shown in red above the list; the rows then show what the
// contracts read alone can say.
//
// A TAP ON A ROW opens the Mini Player Card: on a phone the row is a plain link
// to /player/<id>, which the pop-up sheet (components/SheetHost.js) opens as
// /player/<id>/mini; from 1024px the card is a panel beside the list (an
// iframe of the same page, named edfl-panel), and the row only selects it.
//
// UI TEST BATCH 33, November 21, 2026 -- ONE PLAYERS TAB (Lewis's canvas "EDFL
// compact top bar options", page "Round 3", Option 6). For the OWNER'S OWN roster
// (props.playersTab) the season dropdown, the squad switch and the seven position
// pills are replaced by components/PlayersBar.js: the filter line (QB RB WR TE
// Flex K, filtered on the device as before), the title line ("My roster" and the
// squad menu), search by name (new, on the device) and the Filters tab with its
// sheet (which list, squad, season). The "how this list is ordered" icon sits in
// the title line. Another team's roster keeps the header above unchanged. The
// rows, their order, the Mini Player Card and every rule below are unchanged.

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'];
const PILLS = [
  { key: 'all', label: 'All' },
  { key: 'QB', label: 'QB' },
  { key: 'RB', label: 'RB' },
  { key: 'WR', label: 'WR' },
  { key: 'TE', label: 'TE' },
  { key: 'flex', label: 'Flex' },
  { key: 'K', label: 'K' },
];
const FLEX = ['RB', 'WR', 'TE'];
const SQUADS = [
  { key: 'active', label: 'Active', used: 'active_count', limit: 'active_roster_size', over: 'active_over_by' },
  { key: 'taxi', label: 'Practice squad', used: 'ps_count', limit: 'taxi_squad_size', over: 'ps_over_by' },
  { key: 'ir', label: 'IR', used: 'ir_count', limit: 'ir_slots', over: 'ir_over_by' },
];
const WIDE = '(min-width: 1024px)';

function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  const s = ['th', 'st', 'nd', 'rd'];
  const m = v % 100;
  return v + (s[(m - 20) % 10] || s[m] || s[0]);
}

function pct(v) {
  return v === null || v === undefined ? '–' : v + '%';
}

function startLine(x) {
  if (!x || !x.weeks_active) return 'Start –';
  if (x.flex_eligible) {
    return 'Start: ' + x.rank_position_label + ' ' + pct(x.pos_pct) + ', FLEX ' + pct(x.flex_pct);
  }
  return 'Start ' + pct(x.start_pct);
}

function gameLine(x) {
  if (!x) return null;
  if (x.no_team) return 'No NFL team';
  if (x.on_bye) return 'Bye week';
  if (!x.opponent) return null;
  const tail = [];
  if (x.is_neutral) tail.push('N');
  if (x.opp_rank) tail.push(ordinal(x.opp_rank));
  return (
    (x.kickoff_at ? formatKickoff(x.kickoff_at) + ' ' : '') +
    (x.is_away ? '@ ' : '') +
    x.opponent +
    (tail.length ? ' (' + tail.join(', ') + ')' : '')
  );
}

// THE TRADE BLOCK ICON (Lewis, Roster canvas, November 15, 2026: four states,
// approved "perfect"; display only -- putting a player on the block and seeing
// who is interested belong to the separate Trade Block page). The state word is
// a column of edfl_team_roster_trade_icons() (props.tradeIcons, keyed by
// contract id); this file only picks the picture. Lewis's Trade_Block_Icon.png
// in four versions, an "off" arrow recoloured grey; 'none' is drawn faint.
const TRADE_ICON = {
  none: { src: '/icons/trade-block/trade-block-none.png', label: 'Trade block: not on the trade block, no interest' },
  interest: { src: '/icons/trade-block/trade-block-interest.png', label: 'Trade block: not on the trade block, other owners interested' },
  block: { src: '/icons/trade-block/trade-block-block.png', label: 'Trade block: on the trade block, no interest yet' },
  both: { src: '/icons/trade-block/trade-block-both.png', label: 'Trade block: on the trade block, other owners interested' },
};

const TINT = { red: 'rc-warn-red', yellow: 'rc-warn-yel', bye: 'rc-warn-bye' };
const CT = { 'ct-rookie': 'rc-ct-rookie', 'ct-practice': 'rc-ct-practice' };

// THE FACE DISC (shared with the Mini Player Card and the injury report). The
// initials sit underneath; the headshot covers them when it loads. A headshot
// that fails before React hydrates never fires onError, so the effect checks
// the image once mounted (the old roster face's fix, kept).
export function RosterFace(props) {
  const [broken, setBroken] = useState(false);
  const imgRef = useRef(null);
  const url = props.sleeperId ? headshotUrl(props.sleeperId, 'thumb') : null;
  useEffect(
    function () {
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth === 0) setBroken(true);
    },
    [url]
  );
  return (
    <span className={'rc-face' + (props.big ? ' is-big' : '')} aria-hidden="true">
      {playerInitials(props.name)}
      {url && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={url}
          alt=""
          loading={props.big ? undefined : 'lazy'}
          onError={function () {
            setBroken(true);
          }}
        />
      ) : null}
    </span>
  );
}

function InjuryPillIcon() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
      <path d="M4.6 0.6h2.8v3.2h3.2v2.8H7.4v3.2H4.6V6.6H1.4V3.8h3.2z" fill="currentColor" />
    </svg>
  );
}

export function rosterSquadOf(show) {
  if (show === 'active' || show === 'ir' || show === 'taxi') return show;
  if (show === 'taxi-nonrookie') return 'taxi';
  return 'active';
}

export function rosterPillOf(show) {
  return PILLS.some(function (p) {
    return p.key === show;
  })
    ? show
    : 'all';
}

export default function RosterList(props) {
  const router = useRouter();
  const rows = props.rows || [];
  const extra = props.extra || {};
  const tradeIcons = props.tradeIcons || {};
  const isCurrent = Boolean(props.isCurrent);
  const compliance = props.complianceRow || null;
  const [squad, setSquad] = useState(rosterSquadOf(props.initialShow));
  const [pill, setPill] = useState(rosterPillOf(props.initialPos || props.initialShow));
  const [nonRookieOnly, setNonRookieOnly] = useState(props.initialShow === 'taxi-nonrookie');
  const [wide, setWide] = useState(false);
  const [selected, setSelected] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [term, setTerm] = useState('');
  const panelRef = useRef(null);

  // The laptop layout is chosen after mount (a server render has no width).
  useEffect(function () {
    let mq;
    try {
      mq = window.matchMedia(WIDE);
    } catch (e) {
      return undefined;
    }
    const f = function () {
      setWide(mq.matches);
    };
    f();
    if (mq.addEventListener) mq.addEventListener('change', f);
    else if (mq.addListener) mq.addListener(f);
    return function () {
      if (mq.removeEventListener) mq.removeEventListener('change', f);
      else if (mq.removeListener) mq.removeListener(f);
    };
  }, []);

  // THE FILTER LIVES IN THE ADDRESS (December 20, 2026). Cody: closing a
  // player card "I don't get back to this screen", then "re-filter everything
  // like for wide receivers only". The squad and the position pill were
  // screen state only, so any way back that reloaded the page (or landed one
  // entry early) showed every position again. Each change rewrites ?show= and
  // ?pos= in place (replaceState: no new history entry, so back still leaves
  // the page in one step), spread from history.state so Next's own marker
  // survives (the same reason as SheetHost.js). page.js reads both back.
  useEffect(
    function () {
      let u;
      try {
        u = new URL(window.location.href);
      } catch (e) {
        return;
      }
      const show = isCurrent ? (squad === 'taxi' && nonRookieOnly ? 'taxi-nonrookie' : squad === 'active' ? '' : squad) : '';
      if (isCurrent) {
        if (show) u.searchParams.set('show', show);
        else u.searchParams.delete('show');
      }
      if (pill !== 'all') u.searchParams.set('pos', pill);
      else u.searchParams.delete('pos');
      // An old ?show=<position> link has done its job once the pill is set.
      if (u.searchParams.has('show') && rosterPillOf(u.searchParams.get('show')) !== 'all') u.searchParams.delete('show');
      const next = u.pathname + u.search + u.hash;
      if (next === window.location.pathname + window.location.search + window.location.hash) return;
      try {
        window.history.replaceState(Object.assign({}, window.history.state), '', next);
      } catch (e) {
        /* a browser that refuses is no worse off than before */
      }
    },
    [squad, pill, nonRookieOnly, isCurrent]
  );

  // A move made in the panel's Mini Player Card refreshes this page.
  useEffect(
    function () {
      function onMessage(e) {
        if (e.origin !== window.location.origin) return;
        const frame = panelRef.current;
        if (!frame || e.source !== frame.contentWindow) return;
        if (e.data && e.data.edflPanel === 'changed') router.refresh();
      }
      window.addEventListener('message', onMessage);
      return function () {
        window.removeEventListener('message', onMessage);
      };
    },
    [router]
  );

  const visible = rows.filter(function (r) {
    if (r.onWaivers) return false;
    if (isCurrent) {
      if (r.rosterStatus !== squad) return false;
      if (squad === 'taxi' && nonRookieOnly) {
        const t = props.taxiByContract ? props.taxiByContract[r.id] : null;
        const subject = t && t.ps_rule_subject === true;
        if (r.contractType === 'rookie' && subject) return false;
      }
    }
    if (props.playersTab && term.trim() && String(r.name || '').toLowerCase().indexOf(term.trim().toLowerCase()) < 0) return false;
    if (pill === 'all') return true;
    if (pill === 'flex') return FLEX.indexOf(r.position) >= 0;
    return r.position === pill;
  });

  // On a laptop the panel always shows someone: the selected player while he
  // is in the list, else the first row.
  const selectedRow =
    visible.find(function (r) {
      return r.playerId && r.playerId === selected;
    }) ||
    visible.find(function (r) {
      return r.playerId;
    }) ||
    null;
  const panelPlayer = wide && selectedRow ? selectedRow.playerId : null;

  const explain = (
    <ExplainButton label="How this list is ordered and marked" title="How this list works">
          <ul>
            <li>
              {props.projWeek
                ? 'In order of projected points for Week ' + props.projWeek + ', highest first. A player with no projection is listed last, by cap hit.'
                : 'In order of projected points for the coming week, highest first.'}
            </li>
            <li>
              The figure after the team is his rank at his position in total EDFL points this season,
              among every NFL player: green, blue, orange or red by band (QB and K 1–5, 6–10, 11–15,
              16+; RB and TE 1–10, 11–20, 21–35, 36+; WR 1–15, 16–30, 31–45, 46+).
            </li>
            <li>
              Start is the share of his weeks on an active roster in which his points counted in the
              best-ball lineup; for an RB, WR or TE, split into his position and FLEX.
            </li>
            <li>
              The game line gives the opponent, @ for away, N for a neutral site, and the opponent&rsquo;s
              rank against his position (1st = fewest points allowed).
            </li>
            <li>
              Rows are red for IR, Out, Doubtful or PUP, yellow for a lesser designation, grey on a bye
              week. Tap the white pill for the injury report.
            </li>
            <li>
              The line down a row&rsquo;s left edge marks the contract: solid teal for a rookie deal,
              solid orange for a practice squad deal, and half teal, half orange for a rookie deal that
              is still practice squad eligible this season. A veteran deal has no line.
            </li>
            <li>
              The trade block icon in each row&rsquo;s top-right corner: faint when he is not on the trade
              block and nobody has shown interest; the red arrow when other owners are interested; the
              green arrow when he is on the trade block; both arrows for both. Interest counts only
              other teams&rsquo; watchlist marks that are not private and that you are allowed to see.
            </li>
          </ul>
        </ExplainButton>
  );

  // THE PLAYERS TAB'S CONTROLS (batch 33), the owner's own roster only.
  const squadNote = function (sq) {
    const used = compliance ? compliance[sq.used] : null;
    const limit = compliance ? compliance[sq.limit] : null;
    return used !== null && used !== undefined && limit ? used + ' of ' + limit : null;
  };
  const squadDef = SQUADS.find(function (x) {
    return x.key === squad;
  });
  const searchOpen = finding || Boolean(term.trim());
  const playersTabHead = props.playersTab ? (
    <div className="edfl-explain-host pb-host">
      <PlayersBar
        source="roster"
        roster={{
          onClick: function () {
            setPill('all');
            setTerm('');
            setFinding(false);
          },
        }}
        fa={{ href: '/players?view=fa' }}
        watch={{ href: '/watchlist' }}
        positions={PILLS.filter(function (p) {
          return p.key !== 'all';
        }).map(function (p) {
          const on = pill === p.key;
          return {
            key: p.key,
            label: p.label,
            on: on,
            aria: p.label,
            onClick: function () {
              setPill(on ? 'all' : p.key);
            },
          };
        })}
        title={{
          label: 'My roster',
          count: isCurrent ? squadDef.label + (squadNote(squadDef) ? ' · ' + squadNote(squadDef) : '') : String(props.season),
          menu: isCurrent
            ? SQUADS.map(function (sq) {
                return {
                  key: sq.key,
                  label: sq.label,
                  note: squadNote(sq),
                  on: squad === sq.key,
                  onClick: function () {
                    setSquad(sq.key);
                    setNonRookieOnly(false);
                  },
                };
              })
            : null,
        }}
        search={{
          on: searchOpen,
          onClick: function () {
            if (searchOpen) {
              setTerm('');
              setFinding(false);
            } else {
              setFinding(true);
            }
          },
        }}
        info={explain}
      />
      {searchOpen ? (
        <div className="pb-find">
          <label className="pl-vh" htmlFor="rc-find">
            Search your roster
          </label>
          <input
            id="rc-find"
            type="search"
            autoComplete="off"
            placeholder="Search your roster"
            value={term}
            maxLength={60}
            onChange={function (e) {
              setTerm(e.target.value);
            }}
          />
        </div>
      ) : null}
    </div>
  ) : null;
  const playersTabSheet = props.playersTab ? (
    sheetOpen ? (
      <FiltersSheet
        onClose={function () {
          setSheetOpen(false);
        }}
        groups={[
          {
            title: 'Show',
            cols: 1,
            items: [
              { key: 'roster', label: 'My roster', on: true, onClick: function () { setSheetOpen(false); } },
              { key: 'watch', label: 'Watchlist', href: '/watchlist' },
              { key: 'all', label: 'All players', href: '/players' },
              { key: 'fa', label: 'Free agents', href: '/players?view=fa' },
              { key: 'waivers', label: 'Waivers', href: '/players?view=waivers' },
              { key: 'poach', label: 'Poachable', href: '/players?view=poach' },
            ],
          },
        ]
          .concat(
            isCurrent
              ? [
                  {
                    title: 'Squad',
                    cols: 3,
                    items: SQUADS.map(function (sq) {
                      return {
                        key: sq.key,
                        label: sq.label,
                        note: squadNote(sq),
                        on: squad === sq.key,
                        onClick: function () {
                          setSquad(sq.key);
                          setNonRookieOnly(false);
                        },
                      };
                    }),
                  },
                ]
              : []
          )
          .concat([
            {
              title: 'Season',
              cols: 3,
              items: props.seasons.map(function (yr) {
                return { key: String(yr), label: String(yr), on: yr === props.season, onClick: function () { props.onSeason(Number(yr)); } };
              }),
            },
          ])}
        doneLabel={'Show ' + visible.length + (visible.length === 1 ? ' player' : ' players')}
      />
    ) : (
      <FiltersTab
        onClick={function () {
          setSheetOpen(true);
        }}
      />
    )
  ) : null;

  return (
    <div className={props.playersTab ? 'pb-roster' : undefined}>
      {props.playersTab ? (
        playersTabHead
      ) : (
      <div className="rc-head edfl-explain-host">
        <div className="control-row">
          <label htmlFor="rseason">Season</label>
          <select
            id="rseason"
            value={props.season}
            onChange={function (e) {
              props.onSeason(Number(e.target.value));
            }}
          >
            {props.seasons.map(function (yr) {
              return (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              );
            })}
          </select>
        </div>
        {explain}
      </div>
      )}

      {props.playersTab ? null : (
        <>
      {isCurrent ? (
        <div className="rc-seg" role="group" aria-label="Squad">
          {SQUADS.map(function (s) {
            const on = squad === s.key;
            const used = compliance ? compliance[s.used] : null;
            const limit = compliance ? compliance[s.limit] : null;
            const over = compliance ? Number(compliance[s.over]) > 0 : false;
            return (
              <button
                key={s.key}
                type="button"
                className={(on ? 'is-on' : '') + (over ? ' is-over' : '')}
                aria-pressed={on}
                onClick={function () {
                  setSquad(s.key);
                  setNonRookieOnly(false);
                }}
              >
                {s.label}
                {used !== null && used !== undefined && limit ? (
                  <span>
                    {used} of {limit}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="rc-pills" role="group" aria-label="Position">
        {PILLS.map(function (p) {
          const on = pill === p.key;
          return (
            <button
              key={p.key}
              type="button"
              className={'edfl-rr-pill' + (on ? ' is-on' : '')}
              aria-pressed={on}
              onClick={function () {
                setPill(p.key);
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>
        </>
      )}

      {nonRookieOnly && squad === 'taxi' ? (
        <p className="empty-note edfl-rr-filternote">
          Showing the practice squad players who are not on a rookie deal.{' '}
          <button
            type="button"
            className="edfl-rr-linkbtn"
            onClick={function () {
              setNonRookieOnly(false);
            }}
          >
            Show the whole practice squad
          </button>
        </p>
      ) : null}

      {props.extraError ? (
        <div className="form-error">
          Ranks, start rates and this week&rsquo;s games could not be read: {props.extraError}. The rows
          below show names only for those figures.
        </div>
      ) : null}
      {props.tradeIconsError ? (
        <div className="form-error">
          The trade block icons could not be read: {props.tradeIconsError}. The rows below show no
          icon.
        </div>
      ) : null}
      {props.projError ? (
        <div className="form-error">
          This week&rsquo;s projections could not be loaded: {props.projError}. The roster is in cap-hit
          order instead.
        </div>
      ) : null}

      {isCurrent && props.projWeek ? (
        <div className="rc-colhead">WEEK {props.projWeek} · PTS / PROJ</div>
      ) : null}

      <div className={'rc-split' + (wide ? ' has-panel' : '')}>
        <div>
          <ul className="rc-list" aria-label={'Roster, ' + props.season}>
            {visible.map(function (r) {
              const x = isCurrent ? extra[r.id] || null : null;
              const tint = x && x.row_tint ? TINT[x.row_tint] || '' : '';
              const hasInj = Boolean(x && x.injury_flagged && r.playerId);
              const tradeState = isCurrent ? tradeIcons[r.id] : null;
              const tb = tradeState ? TRADE_ICON[tradeState] || null : null;
              // A rookie deal still practice-squad eligible this season (TM
              // 3.3(b)(i) per the view, and not under the 3.3(i) lock) draws a
              // half-teal, half-orange edge (Lewis, Dec 5 2026). The view holds
              // this season only, so the current season alone carries it.
              const tx = isCurrent && props.taxiByContract ? props.taxiByContract[r.id] : null;
              const rookiePs =
                r.contractType === 'rookie' && tx && tx.ps_rule_subject === true && !tx.locked;
              const cls =
                'rc-row' +
                (CT[r.markerClass] ? ' ' + CT[r.markerClass] : '') +
                (rookiePs ? ' rc-ct-rookie-ps' : '') +
                (tint ? ' ' + tint : '') +
                (hasInj ? ' has-inj' : '') +
                (tb ? ' has-tb' : '') +
                (panelPlayer && r.playerId === panelPlayer ? ' is-sel' : '');
              const team = r.nflTeam || 'FA';
              const bye = x && x.bye_week ? ' (' + x.bye_week + ')' : '';
              const game = gameLine(x);
              const posKey = POSITIONS.indexOf(r.position) >= 0 ? r.position : '';
              const xs = x ? Object.assign({ rank_position_label: r.position }, x) : null;
              return (
                <li key={r.id} className={cls}>
                  <a
                    className="rc-rowlink"
                    href={r.playerId ? '/player/' + r.playerId : undefined}
                    aria-label={r.name}
                    onClick={function (e) {
                      if (!r.playerId) return;
                      if (wide) {
                        e.preventDefault();
                        setSelected(r.playerId);
                      }
                    }}
                  >
                    <span className={'rc-pos' + (posKey ? ' is-' + posKey : '')} aria-hidden="true">
                      {r.position}
                    </span>
                    <RosterFace sleeperId={r.sleeperId} name={r.name} />
                    <span className="rc-id">
                      <span className="rc-name" style={{ display: 'block' }}>
                        {r.name}
                      </span>
                      <span className="rc-line" style={{ display: 'block' }}>
                        {r.position} &bull; {team}
                        {bye}
                        {isCurrent ? (
                          x && x.pos_rank ? (
                            <>
                              {' · '}
                              <span className={'rc-rank is-' + (x.rank_band || 'r')}>
                                {x.rank_position}
                                {x.pos_rank}
                              </span>
                            </>
                          ) : x ? (
                            ' · no ' + props.season + ' pts'
                          ) : null
                        ) : null}
                      </span>
                      {xs ? (
                        <span className="rc-line" style={{ display: 'block' }}>
                          <span className="rc-start">{startLine(xs)}</span>
                        </span>
                      ) : null}
                      {game ? (
                        <span className="rc-line" style={{ display: 'block' }}>
                          {game}
                        </span>
                      ) : null}
                    </span>
                    {isCurrent ? (
                      <span className="rc-pts">
                        <b>{x && x.week_points !== null && x.week_points !== undefined ? String(x.week_points) : '–'}</b>
                        <span>{r.projLabel ? r.projLabel : '–'}</span>
                      </span>
                    ) : null}
                  </a>
                  {hasInj ? (
                    <a
                      className={'rc-injpill' + (x.injury_qualifies ? ' is-severe' : '')}
                      href={'/player/' + r.playerId + '/injury'}
                      aria-label={'Injury report: ' + r.name + ', ' + (x.injury_status || x.injury_short)}
                    >
                      <InjuryPillIcon />
                      <span>{x.injury_short}</span>
                    </a>
                  ) : null}
                  {tb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className={'rc-tb is-' + tradeState}
                      src={tb.src}
                      width="22"
                      height="22"
                      alt={tb.label}
                      title={tb.label}
                    />
                  ) : null}
                </li>
              );
            })}
            {visible.length === 0 ? <li className="rc-empty">No players in this section.</li> : null}
          </ul>
        </div>
        {wide ? (
          <aside className="rc-panel" aria-label="Mini Player Card">
            {panelPlayer ? (
              <iframe
                key={panelPlayer}
                ref={panelRef}
                name="edfl-panel"
                title="Mini Player Card"
                src={'/player/' + panelPlayer + '/mini'}
              />
            ) : (
              <p className="rc-panel-empty">No player in this section.</p>
            )}
          </aside>
        ) : null}
      </div>
      {playersTabSheet}
    </div>
  );
}
