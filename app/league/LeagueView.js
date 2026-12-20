import ExplainButton from '../../components/ExplainButton';
import TeamDisc from '../../components/TeamDisc';
import StandingsFull from './StandingsFull';
import LiveRefresh from './LiveRefresh';
import { formatRoom } from '../../lib/formatMoney';
import { formatMonthDay } from '../../lib/formatDate';
import { designationFor, CHANGE_LABELS } from '../../lib/injuryReport';
import { daysBetween } from '../calendar/calendarModel';
import { RECENT_DAYS, shortDay, weekdayOf, standingsBar, signed, recordLine } from './leagueModel';

/**
 * THE LEAGUE PAGE'S MARKUP -- November 14, 2026 (UI test batch 15).
 *
 * A server component that reads nothing: page.js loads and shapes every box
 * and hands the results in, so this file can be rendered on its own (the
 * edfl-measure fixture does exactly that with invented rows). It decides no
 * order and no rule; see page.js for the reads and leagueModel.js for the
 * orderings, and league-page.md for why.
 */

const LOGO = '/brand/edfl-logo.webp';

function Arrow() {
  return (
    <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  );
}

// The box head: a small line (a link to the full page, or plain text), the
// title, and the league logo on the right.
function BoxHead(props) {
  return (
    <div className="lgx-head">
      <div className="lgx-head-t">
        {props.href ? (
          <a className="lgx-eylink" href={props.href} aria-label={props.label + ': open the full page'}>
            {props.label} <Arrow />
          </a>
        ) : (
          <span className="lgx-ey">{props.label}</span>
        )}
        <h2 className="lgx-title">{props.title}</h2>
      </div>
      <div className="lgx-head-r">
        <img className="lgx-logo" src={LOGO} alt="" width="30" height="30" />
        {props.right || null}
      </div>
    </div>
  );
}

function Disc(props) {
  return <TeamDisc className={props.mine ? 'kit-disc kit-disc-own lgx-disc' : 'kit-disc lgx-disc'} abbrev={props.abbr || ''} />;
}

function BoxError(props) {
  return <p className="form-error lgx-err">{props.children}</p>;
}

function fixed2(v) {
  if (v === null || v === undefined) return '—';
  return Number(v).toFixed(2);
}

// One game of the playoff preview: two seeded teams, each a link to its team page.
function PoGame(props) {
  return (
    <ul className="lgx-pob">
      {props.rows.map(function (r) {
        return (
          <li key={r.team_id}>
            <a className={'lgx-por' + (r.mine ? ' is-mine' : '')} href={'/team/' + r.team_id}>
              <span className="lgx-pos">{r.seed}</span>
              <Disc abbr={r.code} mine={r.mine} />
              <span className="lgx-pon">{r.name}</span>
              <span className="lgx-porec">{r.record}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

// One game of the playoff bracket (Lewis, December 16, 2026). A paired game is
// one link to its matchup; a slot a later week fills is plain and dim. Each
// paired side shows its score (Lewis, December 20, 2026: "Show the scores for
// the playoff matchups"): live while the week is played, final once decided.
function BrGame(props) {
  const g = props.g;
  const body = (
    <>
      <span className="lgx-brl">
        {g.label}
        {g.awaitingToss ? ' · Coin toss' : g.tiebreak ? ' · Tie-break ' + g.tiebreak : ''}
      </span>
      <ul className="lgx-pob">
        {g.rows.map(function (r, i) {
          return (
            <li key={(r.team_id || 'tbd') + i}>
              <span className={'lgx-por' + (r.mine ? ' is-mine' : '') + (r.tbd ? ' is-tbd' : '') + (r.lost ? ' is-out' : '')}>
                <span className="lgx-pos">{r.seed || ''}</span>
                {r.tbd ? <span className="lgx-brtbd" aria-hidden="true" /> : <Disc abbr={r.code} mine={r.mine} />}
                <span className="lgx-pon">{r.name}</span>
                {r.won ? <span className="lgx-brw">W</span> : null}
                {r.points !== null ? <span className={'lgx-brpts' + (r.won || r.leading ? ' is-up' : '')}>{r.points}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
  return g.href ? (
    <a className="lgx-brg" href={g.href} aria-label={g.label + ': open the matchup'}>{body}</a>
  ) : (
    <div className="lgx-brg">{body}</div>
  );
}

function BrColumns(props) {
  return (
    <div className={'lgx-brc lgx-brc' + props.cols.length}>
      {props.cols.map(function (c) {
        return (
          <div className="lgx-poc" key={c.key}>
            <div className="lgx-poh"><b>{c.title}</b><span>Week {c.week}</span></div>
            {c.byes ? (
              <div className="lgx-brg">
                <span className="lgx-brl">Byes</span>
                <PoGame rows={c.byes} />
              </div>
            ) : null}
            {c.games.map(function (g) { return <BrGame g={g} key={g.key} />; })}
          </div>
        );
      })}
    </div>
  );
}

export default function LeagueView(props) {
  const {
    leagueName, season, myTeamId, abbrevById, projWeek, todayKey,
    standings, standingsError,
    injuries, injAny, injCounts, injTotal, injError, statsError,
    tx, txError, txCapped, txCap, projError,
    capRows, capError, capTitle, maxRoom,
    dates, calError,
    playoffs, playoffError,
    bracket,
  } = props;
  const TX_CAP = txCap;

  function teamOf(r) {
    return r.team_to_id || r.team_from_id || null;
  }
  function teamNameOf(r) {
    return r.team_to || r.team_from || '';
  }

  function TxRow(props) {
    const r = props.r;
    const tid = teamOf(r);
    const mine = myTeamId !== null && tid === myTeamId;
    const when = formatMonthDay(r.occurred_at);
    return (
      <li>
        <a className={'lgx-row' + (mine ? ' is-mine' : '')} href={'/player/' + r.player_id}>
          <Disc abbr={abbrevById[tid] || ''} mine={mine} />
          <span className="lgx-bd">
            <b>
              {r.player_name}{' '}
              {r.player_position ? <em>({r.player_position})</em> : null}
            </b>
            <span>{r.title} &middot; {teamNameOf(r)} &middot; {when}</span>
          </span>
          <span className="lgx-vl">
            {r.metric === null ? '—' : fixed2(r.metric)}
            <span>
              {r.metric === null
                ? r.metricKind === 'proj' ? 'no Wk ' + (projWeek || '') + ' proj' : 'no games'
                : r.metricKind === 'proj' ? 'Wk ' + projWeek + ' proj' : 'avg / game'}
            </span>
          </span>
        </a>
      </li>
    );
  }

  return (
    <main className="page lgx-page">
      <div className="lgx-ph edfl-explain-h edfl-explain-host">
        <h1>League</h1>
        <ExplainButton label="What the League page shows" title="What this page shows">
          <ul>
            <li>Six summaries; all but Standings and the Playoff Preview link to a full page.</li>
            <li>Playoff Preview: the seeds as they stand, from the league&rsquo;s own seeding
              (seeds 1 and 2 have byes; the wild card is 3 v 6 and 4 v 5). Seed 6 goes to the
              most points for among the teams left, so the race for it is in points.</li>
            <li>Standings: ranked on overall record, then points for. Record shows wins and
              losses, win percentage and games back from first. Full has every column, and each
              column sorts when you tap its heading. The points views draw a bar of
              points for against points against; the figure on it is the difference. Per game or season
              totals, whole numbers, cut toward zero.</li>
            <li>Key Injuries: rostered players with an injury designation, most {season} points
              first.</li>
            <li>Recent Transactions, the last {RECENT_DAYS} days: signings and practice-squad
              promotions ranked by next week&rsquo;s projection, every other move by points per
              game. A player shows once.</li>
            <li>Cap Space: each team&rsquo;s {season} room, rounded down.</li>
            <li>Key Dates: the next one-off dates on the League Calendar.</li>
          </ul>
        </ExplainButton>
      </div>

      <div className="lgx-grid">
        {/* ---- PLAYOFF BRACKET (Lewis, December 16, 2026): takes the preview's place once seeds are written ---- */}
        {bracket ? (
        <section className="lgx-box lgx-po" aria-label="Playoff bracket">
          <BoxHead label={leagueName + ' · ' + season} title="Playoff Bracket" />
          {bracket.champion ? (
            <p className="lgx-brch">
              <Disc abbr={bracket.champion.code} mine={bracket.champion.mine} />
              <span><b>{bracket.champion.name}</b> EDFL Bowl champion</span>
            </p>
          ) : null}
          <div className="lgx-brs">
            <h3 className="lgx-brh">Playoffs</h3>
            <BrColumns cols={bracket.playoffs.map(function (c, i) {
              return i === 0 ? Object.assign({}, c, { byes: bracket.byes }) : c;
            })} />
          </div>
          <div className="lgx-brs">
            <h3 className="lgx-brh">Toilet Bowl</h3>
            <BrColumns cols={bracket.toilet} />
          </div>
        </section>
        ) : (
        <section className="lgx-box lgx-po" aria-label="Playoff preview">
          <BoxHead label={leagueName + ' · ' + season} title="Playoff Preview" />
          {playoffError ? (
            <BoxError>The playoff preview could not be loaded: {playoffError.message}</BoxError>
          ) : !playoffs ? (
            <BoxError>The playoff preview could not be loaded: no seeds came back.</BoxError>
          ) : playoffs.empty ? (
            <p className="empty-note">Seeds appear once the first week is final.</p>
          ) : (
            <>
              {playoffs.liveWeek ? <LiveRefresh /> : null}
              <p className="lgx-posub">{playoffs.sub}</p>
              {playoffs.coinToss ? (
                <p className="lgx-pochip">Seeding needs a coin toss</p>
              ) : null}
              <div className="lgx-pog">
                <div className="lgx-poc">
                  <div className="lgx-poh"><b>Byes to the semifinals</b><span>Seeds 1 and 2</span></div>
                  <PoGame rows={playoffs.byes} />
                </div>
                <div className="lgx-poc">
                  <div className="lgx-poh"><b>Wild card</b>{playoffs.wcWeek ? <span>Week {playoffs.wcWeek}</span> : null}</div>
                  {playoffs.wc.map(function (g) { return <PoGame rows={g} key={g[0].seed} />; })}
                </div>
                <div className="lgx-poc">
                  <div className="lgx-poh"><b>Seed 6 goes on points</b><span>{playoffs.liveWeek ? 'Points for · live Wk ' + playoffs.liveWeek : 'Points for'}</span></div>
                  <ul className="lgx-pob">
                    {playoffs.race.map(function (r) {
                      return (
                        <li key={r.team_id}>
                          <a className={'lgx-por' + (r.mine ? ' is-mine' : '')} href={'/team/' + r.team_id}>
                            <Disc abbr={r.code} mine={r.mine} />
                            <span className="lgx-pon">{r.code}</span>
                            <span className="lgx-popf">{r.pf}</span>
                            <span className="lgx-pogap">{r.gap}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                {playoffs.tb.length > 0 ? (
                  <div className="lgx-poc">
                    <div className="lgx-poh"><b>Toilet Bowl</b>{playoffs.wcWeek ? <span>Week {playoffs.wcWeek}</span> : null}</div>
                    {playoffs.tb.map(function (g) { return <PoGame rows={g} key={g[0].seed} />; })}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </section>
        )}

        {/* ---- STANDINGS ---- */}
        <section className="lgx-box lgx-st" id="standings" aria-label="Standings">
          <input className="lgx-rv lgx-r-rec" type="radio" name="lgx-st-view" id="lgx-st-rec" defaultChecked />
          <input className="lgx-rv lgx-r-pg" type="radio" name="lgx-st-view" id="lgx-st-pg" />
          <input className="lgx-rv lgx-r-tot" type="radio" name="lgx-st-view" id="lgx-st-tot" />
          <input className="lgx-rv lgx-r-full" type="radio" name="lgx-st-view" id="lgx-st-full" />
          <BoxHead label={leagueName + ' · ' + season} title="Standings" />
          {/* Four views (Lewis, December 7, 2026), still radios and CSS. */}
          <div className="lgx-tgl lgx-tgl4" role="group" aria-label="Standings view">
            <label className="lgx-l-rec" htmlFor="lgx-st-rec">Record</label>
            <label className="lgx-l-pg" htmlFor="lgx-st-pg">PPG</label>
            <label className="lgx-l-tot" htmlFor="lgx-st-tot">Point Total</label>
            <label className="lgx-l-full" htmlFor="lgx-st-full">Full</label>
          </div>
          {standingsError ? (
            <BoxError>Standings could not be loaded: {standingsError.message}</BoxError>
          ) : standings.length === 0 ? (
            <p className="empty-note">No teams found for {season}.</p>
          ) : (
            <div className="lgx-panes">
              {/* Win/loss record (Lewis, December 7, 2026): the same rows in the same order. */}
              <div className="lgx-p-rec">
                <div className="lgx-rch" aria-hidden="true">
                  <span>Record</span><span>Pct</span><span>GB</span>
                </div>
                <ul className="lgx-stl">
                  {standings.map(function (r) {
                    const mine = myTeamId !== null && r.team_id === myTeamId;
                    const rec = recordLine(r, standings[0]);
                    return (
                      <li key={r.team_id}>
                        <a className={'lgx-sr lgx-rcr' + (mine ? ' is-mine' : '')} href={'/team/' + r.team_id}
                          aria-label={(r.team_name || 'Team') + ', ' + rec.record + ', ' + rec.pct +
                            (rec.gb === '—' ? '' : ', ' + rec.gb + ' games back')}>
                          <span className="lgx-rk">{r.league_rank}</span>
                          <span className="lgx-rcn">
                            <Disc abbr={abbrevById[r.team_id] || ''} mine={mine} />
                            <span className="lgx-cd">{abbrevById[r.team_id] || ''}</span>
                          </span>
                          <b>{rec.record}</b>
                          <span>{rec.pct}</span>
                          <span>{rec.gb}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {[true, false].map(function (perGame) {
                return (
                  <div className={perGame ? 'lgx-p-pg' : 'lgx-p-tot'} key={perGame ? 'pg' : 'tot'}>
                    <div className="lgx-sth" aria-hidden="true">
                      <span>{perGame ? 'Avg for' : 'Points for'}</span>
                      <span>{perGame ? 'Per game' : 'Difference'}</span>
                      <span>{perGame ? 'Avg against' : 'Points against'}</span>
                    </div>
                    <ul className="lgx-stl">
                      {standings.map(function (r) {
                        const mine = myTeamId !== null && r.team_id === myTeamId;
                        const bar = standingsBar(r, perGame);
                        const record = r.wins + '–' + r.losses + (r.ties ? '–' + r.ties : '');
                        return (
                          <li key={r.team_id}>
                            <a className={'lgx-sr' + (mine ? ' is-mine' : '')} href={'/team/' + r.team_id}
                              aria-label={(r.team_name || 'Team') + ', ' + record +
                                (bar ? ', ' + (perGame ? 'per game ' : '') + 'points for ' + bar.forText +
                                  ', against ' + bar.againstText + ', difference ' + signed(bar.diff) : '')}>
                              <span className="lgx-rk">{r.league_rank}</span>
                              <span className="lgx-cd">
                                {abbrevById[r.team_id] || ''}
                                <em>{r.games > 0 ? record : '—'}</em>
                              </span>
                              {bar ? (
                                <span className="lgx-tugw" aria-hidden="true">
                                  <span className="lgx-tugv">
                                    <b>{bar.forText}</b>
                                    <span>{bar.againstText}</span>
                                  </span>
                                  <span className="lgx-tug">
                                    <span className="lgx-pf" style={{ width: bar.share.toFixed(2) + '%' }} />
                                    <span className="lgx-pa" />
                                    <span className="lgx-mid" />
                                    <span className={'lgx-knob' + (bar.diff < 0 ? ' is-neg' : '')}
                                      style={{ left: bar.share.toFixed(2) + '%' }}>
                                      {signed(bar.diff)}
                                    </span>
                                  </span>
                                </span>
                              ) : (
                                <span className="lgx-nog">No games yet</span>
                              )}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {/* Full (Lewis, December 7, 2026): every column of the old Standings page, sortable. */}
              <div className="lgx-p-full">
                <StandingsFull rows={standings} abbrevById={abbrevById} myTeamId={myTeamId} />
              </div>
            </div>
          )}
        </section>

        {/* ---- KEY INJURIES ---- */}
        <section className="lgx-box lgx-inj" aria-label="Key injuries">
          <BoxHead label="Injury Report" href="/injury-report" title="Key Injuries" />
          {injError ? (
            <BoxError>The injury report could not be loaded: {injError.message}</BoxError>
          ) : injAny === false ? (
            <p className="empty-note">No rostered player carries an injury designation.</p>
          ) : (
            <>
              <div className="lgx-stack" role="img"
                aria-label={injTotal + ' rostered players with a designation: ' +
                  injCounts.map(function (c) { return c.label + ' ' + c.n; }).join(', ')}>
                {injCounts.map(function (c) {
                  return <i key={c.label} className={'lgx-s-' + c.shade}
                    style={{ flexGrow: c.n, flexBasis: 0 }} />;
                })}
              </div>
              <div className="lgx-slg">
                {injCounts.map(function (c) {
                  return (
                    <span key={c.label}><i className={'lgx-s-' + c.shade} />{c.label} {c.n}</span>
                  );
                })}
              </div>
              {statsError ? (
                <BoxError>Season points could not be loaded, so this list is not in points order:
                  {' '}{statsError.message}</BoxError>
              ) : null}
              <ul className="lgx-list">
                {injuries.map(function (r) {
                  const d = designationFor(r.injury_status);
                  const mine = myTeamId !== null && r.edfl_team_id === myTeamId;
                  const flag = r.change_flag ? CHANGE_LABELS[r.change_flag] || r.change_flag : '';
                  return (
                    <li key={r.player_id}>
                      <a className={'lgx-row' + (mine ? ' is-mine' : '')} href={'/player/' + r.player_id}>
                        <Disc abbr={abbrevById[r.edfl_team_id] || ''} mine={mine} />
                        <span className="lgx-bd">
                          <b>
                            {r.full_name}{' '}
                            <em>({[r.position, r.nfl_team].filter(Boolean).join(' · ')})</em>
                            {flag ? <span className="lgx-flag">{flag}</span> : null}
                          </b>
                          <span>
                            {d ? <span className={'lgx-ist is-' + d.tone}>{d.label}</span> : null}
                            {r.injury_body_part ? r.injury_body_part + ' · ' : ''}{r.edfl_team || ''}
                          </span>
                        </span>
                        <span className="lgx-vl">
                          {fixed2(r.points)}
                          <span>{season} pts</span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {/* ---- RECENT TRANSACTIONS ---- */}
        <section className="lgx-box lgx-tx" aria-label="Recent transactions">
          <BoxHead label="Transactions" href="/transactions" title="Recent Transactions" />
          {txError ? (
            <BoxError>Transactions could not be loaded: {txError.message}</BoxError>
          ) : (
            <>
              {txCapped ? (
                <p className="empty-note">Only the newest {TX_CAP} moves were read.</p>
              ) : null}
              {statsError || projError ? (
                <BoxError>Points could not be loaded, so these lists are not in points order:
                  {' '}{(statsError || projError).message}</BoxError>
              ) : null}
              <div className="lgx-grp">
                Signings and promotions
                {projWeek !== null ? <span> &middot; by Week {projWeek} projection</span> : null}
              </div>
              {tx.signings.length === 0 ? (
                <p className="empty-note">No signings or promotions in the last {RECENT_DAYS} days.</p>
              ) : (
                <ul className="lgx-list">
                  {tx.signings.map(function (r) { return <TxRow r={r} key={r.log_id} />; })}
                </ul>
              )}
              <div className="lgx-grp">Other Notable Moves</div>
              {tx.others.length === 0 ? (
                <p className="empty-note">No other moves in the last {RECENT_DAYS} days.</p>
              ) : (
                <ul className="lgx-list">
                  {tx.others.map(function (r) { return <TxRow r={r} key={r.log_id} />; })}
                </ul>
              )}
            </>
          )}
        </section>

        {/* ---- CAP SPACE ---- */}
        <section className="lgx-box lgx-cap" aria-label="Cap space">
          <BoxHead
            label="Salary Cap"
            href="/cap-sheet"
            title={
              <>
                Cap Space
                {capTitle ? <span className="lgx-title-s"> ({capTitle})</span> : null}
              </>
            }
          />
          {capError ? (
            <BoxError>Cap space could not be loaded: {capError.message}</BoxError>
          ) : capRows.length === 0 ? (
            <p className="empty-note">No cap figures for {season}.</p>
          ) : (
            <ul className="lgx-caps" aria-label={'Cap room for every team, ' + season}>
              {capRows.map(function (r) {
                const mine = myTeamId !== null && r.team_id === myTeamId;
                const v = Number(r.cap_space_remaining);
                const w = maxRoom > 0 && Number.isFinite(v) && v > 0 ? Math.max((v / maxRoom) * 100, 1) : 0;
                return (
                  <li key={r.team_id} className={mine ? 'is-mine' : ''}>
                    <span className="lgx-cc">{abbrevById[r.team_id] || ''}</span>
                    <span className="lgx-ctr" aria-hidden="true"><i style={{ width: w.toFixed(1) + '%' }} /></span>
                    <span className="lgx-cv">{formatRoom(r.cap_space_remaining)}</span>
                    <span className="lgx-vh">{r.team_name}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ---- KEY DATES ---- */}
        <section className="lgx-box lgx-dt" aria-label="Key dates">
          <BoxHead label="League Calendar" href="/calendar" title="Key Dates" />
          {calError ? (
            <BoxError>The calendar could not be loaded: {calError.message}</BoxError>
          ) : dates.length === 0 ? (
            <p className="empty-note">No dates ahead on the {season} calendar.</p>
          ) : (
            <ul className="lgx-list">
              {dates.map(function (e) {
                const days = todayKey && e.dateKey ? daysBetween(todayKey, e.dateKey) : null;
                const wd = weekdayOf(e.dayLabel);
                return (
                  <li key={e.id + (e.closes ? ':end' : '')}>
                    <div className="lgx-row">
                      <span className="lgx-dp">{shortDay(e.dayLabel)}</span>
                      <span className="lgx-bd">
                        <b>
                          {e.title}
                          {e.provisional ? <span className="lgx-prov">Provisional</span> : null}
                        </b>
                        <span>
                          {e.closes ? 'Closes ' : ''}{wd}{e.timeLabel ? ' · ' + e.timeLabel : ''}
                        </span>
                      </span>
                      <span className="lgx-dys">
                        {days === null ? '' : days === 0 ? <b>Today</b> : (
                          <><b>{days}</b> {days === 1 ? 'day' : 'days'}</>
                        )}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
