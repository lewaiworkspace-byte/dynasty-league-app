'use client'

// /stats -- the stats board, option D (UI test batch 75, December 13, 2026).
// Lewis picked it from the canvas "Stats page options": a leaders list, one
// row per player with a strip of up to five stats he chooses (each a total or
// per game), a time frame menu, a "Ranked by" menu, and a tap that opens points
// by source, more stats, the game log and the player card. No matchup line.
// The numbers and their reads are in lib/statsBoard.js.

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { RosterFace } from '../team/[teamId]/RosterList'
import ExplainButton from '../../components/ExplainButton'
import {
  POSITIONS,
  STATS,
  POSITION_STATS,
  DEFAULT_PICKS,
  MAX_PICKED,
  fantasyRankKeys,
  statRankKeys,
  pickValue,
  isRate,
  rateVolume,
  pickLabel,
  formatPick,
  samePick,
  fetchCalendar,
  fetchBoard,
  fetchOwners,
  fetchDetails,
  fetchGameLog,
  cleanPicks,
  loadPicks,
  savePicks,
} from '../../lib/statsBoard'
import { exportRowsToExcel } from '../../lib/statsHelpers'

const PAGE = 50
const WEEKS = Array.from({ length: 18 }, (_, i) => i + 1)
const FPTS = { key: 'fantasy_points', per: 'total' }
const FPPG = { key: 'fantasy_points', per: 'game' }

function frameRange(frame, cal) {
  if (frame.kind === 'range') return frame
  if (frame.kind === 'all') return { fromSeason: cal.first, fromWeek: 1, toSeason: cal.current, toWeek: 22 }
  return { fromSeason: frame.season, fromWeek: 1, toSeason: frame.season, toWeek: 22 }
}

function frameLabel(frame, cal) {
  if (!cal) return 'Time frame'
  if (frame.kind === 'all') return 'All time (since ' + cal.first + ')'
  if (frame.kind === 'range') {
    return frame.fromSeason + ' wk ' + frame.fromWeek + ' to ' + frame.toSeason + ' wk ' + frame.toWeek
  }
  if (frame.season === cal.current) return 'This season (' + cal.current + ')'
  if (frame.season === cal.current - 1) return 'Last season (' + frame.season + ')'
  return frame.season + ' season'
}

export default function StatsPage() {
  const [cal, setCal] = useState(null)
  const [calError, setCalError] = useState(null)
  const [pos, setPos] = useState('ALL')
  const [frame, setFrame] = useState(null)
  const [rank, setRank] = useState(FPTS)
  const [desc, setDesc] = useState(true)
  const [menu, setMenu] = useState(null) // 'time' | 'rank' | null
  const [sheet, setSheet] = useState(false)
  const [allPicks, setAllPicks] = useState({})
  const [savedTo, setSavedTo] = useState('browser')
  const [board, setBoard] = useState({ loading: true, rows: [], error: null })
  const [owners, setOwners] = useState(null)
  const [details, setDetails] = useState({})
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState(null)

  useEffect(() => {
    let off = false
    fetchCalendar()
      .then((c) => {
        if (off) return
        setCal(c)
        setFrame({ kind: 'season', season: c.current })
      })
      .catch((e) => !off && setCalError(e.message || 'The seasons could not be read.'))
    fetchOwners()
      .then((m) => !off && setOwners(m))
      .catch(() => !off && setOwners(new Map()))
    loadPicks().then((r) => {
      if (off) return
      setAllPicks(r.picks || {})
      setSavedTo(r.saved)
    })
    return () => {
      off = true
    }
  }, [])

  const frameKey = frame ? JSON.stringify(frame) : ''
  useEffect(() => {
    if (!frame) return
    let off = false
    setBoard((b) => ({ loading: true, rows: b.rows, error: null }))
    fetchBoard(pos, frame)
      .then((rows) => !off && setBoard({ loading: false, rows: rows, error: null }))
      .catch((e) => !off && setBoard({ loading: false, rows: [], error: e.message || 'The stats could not be read.' }))
    setShown(PAGE)
    setOpen(null)
    return () => {
      off = true
    }
  }, [pos, frameKey])

  // A rank key the new position does not offer falls back to fantasy points.
  useEffect(() => {
    const keys = fantasyRankKeys(pos).concat(statRankKeys(pos))
    if (!keys.some((k) => samePick(k, rank))) setRank(FPTS)
  }, [pos])

  const picks = useMemo(() => {
    const saved = cleanPicks(allPicks[pos], pos)
    return saved.length ? saved : DEFAULT_PICKS[pos]
  }, [allPicks, pos])

  const ranked = useMemo(() => {
    let rows = board.rows.filter((r) => Number(r.games || 0) > 0)
    if (rank.per === 'game') {
      const most = rows.reduce((m, r) => Math.max(m, Number(r.games || 0)), 0)
      const floor = Math.max(1, Math.ceil(most / 4))
      rows = rows.filter((r) => Number(r.games) >= floor)
    }
    if (isRate(rank.key)) {
      const most = rows.reduce((m, r) => Math.max(m, rateVolume(r, rank.key) || 0), 0)
      const floor = Math.max(1, Math.ceil(most / 4))
      rows = rows.filter((r) => (rateVolume(r, rank.key) || 0) >= floor)
    }
    const sign = desc ? -1 : 1
    return rows
      .map((r) => ({ row: r, v: pickValue(r, rank) }))
      .filter((x) => x.v !== null)
      .sort((a, b) => sign * (a.v - b.v) || String(a.row.full_name).localeCompare(String(b.row.full_name)))
      .map((x) => x.row)
  }, [board.rows, rank, desc])

  const visible = ranked.slice(0, shown)
  const visibleKey = visible.map((r) => r.player_id).join(',')
  useEffect(() => {
    if (!visible.length) return
    let off = false
    fetchDetails(visible.map((r) => r.player_id)).then((d) => !off && setDetails((old) => Object.assign({}, old, d)))
    return () => {
      off = true
    }
  }, [visibleKey])

  const headline = rank.key === 'fantasy_points' && rank.per === 'game' ? FPPG : FPTS
  const multiSeason = frame && frame.kind !== 'season'

  // Lewis, Dec 13: tapping one of the strip's stats ranks the list by it;
  // tapping the stat it is already ranked by flips highest/lowest first.
  function sortBy(p) {
    if (samePick(p, rank)) setDesc(!desc)
    else {
      setRank(p)
      setDesc(true)
    }
    setMenu(null)
    setShown(PAGE)
    const top = document.querySelector('.sb-tools')
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function choosePicks(next) {
    setAllPicks((old) => Object.assign({}, old, { [pos]: next }))
    return savePicks(pos, next).then((r) => {
      if (r.ok) setSavedTo(r.saved)
      return r
    })
  }

  function exportExcel() {
    const cols = [
      { key: 'player', label: 'Player' },
      { key: 'position', label: 'Pos', fmt: 'text' },
      { key: 'games', label: 'G' },
      { key: 'fantasy_points', label: 'FPTS' },
    ]
      .concat(
        ['passing_points', 'rushing_points', 'receiving_points', 'other_points']
          .concat((POSITION_STATS[pos] || []).filter((k) => !/_points$/.test(k) && k !== 'games'))
          .map((k) => ({ key: k, label: STATS[k].label }))
      )
    const name = 'EDFL_stats_' + pos + '_' + frameLabel(frame, cal).replace(/[^A-Za-z0-9]+/g, '_') + '.xlsx'
    const out = ranked.map((r) => {
      const o = Object.assign({}, r)
      for (const c of cols) if (o[c.key] === undefined && STATS[c.key]) o[c.key] = pickValue(r, { key: c.key, per: 'total' })
      return o
    })
    exportRowsToExcel(name, cols, out)
  }

  if (calError) {
    return (
      <main className="sb-page">
        <h1 className="sb-title">Stats</h1>
        <p className="sb-error" role="alert">{calError}</p>
      </main>
    )
  }

  return (
    <main className="sb-page">
      <div className="sb-head">
        <h1 className="sb-title">Stats</h1>
        <div className="sb-menu-wrap">
          <button type="button" className="sb-drop" aria-expanded={menu === 'time'} onClick={() => setMenu(menu === 'time' ? null : 'time')}>
            <span>{frame ? frameLabel(frame, cal) : 'Loading…'}</span>
            <span className="sb-caret" aria-hidden="true">▾</span>
          </button>
          {menu === 'time' && cal ? (
            <TimeMenu cal={cal} frame={frame} onPick={(f) => { setFrame(f); setMenu(null) }} />
          ) : null}
        </div>
      </div>

      <div className="sb-pills" role="tablist" aria-label="Position">
        {POSITIONS.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pos === p} className={'sb-pill' + (pos === p ? ' is-on' : '')} onClick={() => setPos(p)}>
            {p}
          </button>
        ))}
      </div>

      <div className="sb-tools">
        <div className="sb-menu-wrap">
          <button type="button" className="sb-drop is-small" aria-expanded={menu === 'rank'} onClick={() => setMenu(menu === 'rank' ? null : 'rank')}>
            <span className="sb-dim">Ranked by</span>
            <span>{pickLabel(rank, true)}</span>
            <span className="sb-caret" aria-hidden="true">▾</span>
          </button>
          {menu === 'rank' ? (
            <RankMenu
              pos={pos}
              rank={rank}
              desc={desc}
              onPick={(r) => { setRank(r); setMenu(null) }}
              onDir={(d) => { setDesc(d); setMenu(null) }}
            />
          ) : null}
        </div>
        <button type="button" className="sb-drop is-small" onClick={() => { setMenu(null); setSheet(true) }}>
          <span>Stats shown</span>
          <span className="sb-count">{picks.length}</span>
        </button>
      </div>

      <div className="sb-note edfl-explain-h edfl-explain-host">
        <span>
          Regular season
          {frame && frame.kind === 'season' && cal && frame.season === cal.current && cal.lastWeek
            ? ', through week ' + cal.lastWeek
            : ''}
        </span>
        <ExplainButton label="How these stats are counted">
          Every NFL player since {cal ? cal.first : 1999}, rostered or not, scored under the EDFL
          scoring settings from nflverse stat lines, which refresh every morning. The official
          weekly matchup scores can differ slightly after stat corrections. A stat the source did
          not record for a season shows as a dash. Per game ranks need at least a quarter of the
          games the leader played, and completion % at least a quarter of the leader's attempts.
        </ExplainButton>
      </div>

      {board.error ? (
        <p className="sb-error" role="alert">{board.error}</p>
      ) : board.loading && !board.rows.length ? (
        <div className="sb-list" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="sb-skel" />)}
        </div>
      ) : !ranked.length ? (
        <p className="sb-empty">No {pos === 'ALL' ? '' : pos + ' '}stats for this time frame.</p>
      ) : (
        <ol className={'sb-list' + (board.loading ? ' is-stale' : '')}>
          {visible.map((r, i) => (
            <BoardRow
              key={r.player_id}
              row={r}
              place={i + 1}
              picks={picks}
              headline={headline}
              rank={rank}
              desc={desc}
              onSort={sortBy}
              owner={owners ? owners.get(r.player_id) || null : undefined}
              detail={details[r.player_id]}
              multiSeason={multiSeason}
              current={cal ? cal.current : null}
              open={open === r.player_id}
              onToggle={() => setOpen(open === r.player_id ? null : r.player_id)}
              pos={pos}
              range={frameRange(frame, cal)}
            />
          ))}
        </ol>
      )}

      <div className="sb-foot">
        {ranked.length > shown ? (
          <button type="button" className="sb-more" onClick={() => setShown(shown + PAGE)}>
            Show more ({ranked.length - shown} left)
          </button>
        ) : null}
        {ranked.length ? (
          <button type="button" className="sb-link" onClick={exportExcel}>Download as Excel</button>
        ) : null}
      </div>

      {menu ? <button type="button" className="sb-scrim is-clear" aria-label="Close menu" onClick={() => setMenu(null)} /> : null}
      {sheet ? (
        <PickSheet pos={pos} picks={picks} savedTo={savedTo} onSave={choosePicks} onClose={() => setSheet(false)} />
      ) : null}
    </main>
  )
}

function TimeMenu(props) {
  const { cal, frame } = props
  const seasons = []
  for (let y = cal.current; y >= cal.first; y--) seasons.push(y)
  const [pickYear, setPickYear] = useState(frame.kind === 'season' ? frame.season : cal.current - 2)
  const startRange = frame.kind === 'range' ? frame : { fromSeason: cal.current - 1, fromWeek: 1, toSeason: cal.current, toWeek: cal.lastWeek || 18 }
  const [rng, setRng] = useState(startRange)
  const [mode, setMode] = useState(frame.kind === 'range' ? 'range' : frame.kind === 'season' && frame.season < cal.current - 1 ? 'pick' : null)
  const bad = rng.fromSeason * 100 + rng.fromWeek > rng.toSeason * 100 + rng.toWeek

  function item(label, sub, on, click) {
    return (
      <button type="button" className={'sb-item' + (on ? ' is-on' : '')} onClick={click}>
        <span>{label}</span>
        {sub ? <span className="sb-dim">{sub}</span> : null}
      </button>
    )
  }
  const sel = (v, set, list, label) => (
    <select className="sb-select" aria-label={label} value={v} onChange={(e) => set(Number(e.target.value))}>
      {list.map((x) => <option key={x} value={x}>{x}</option>)}
    </select>
  )
  return (
    <div className="sb-pop" role="menu">
      {item('This season', cal.current + (cal.lastWeek ? ', through week ' + cal.lastWeek : ''), frame.kind === 'season' && frame.season === cal.current, () => props.onPick({ kind: 'season', season: cal.current }))}
      {item('Last season', String(cal.current - 1), frame.kind === 'season' && frame.season === cal.current - 1, () => props.onPick({ kind: 'season', season: cal.current - 1 }))}
      {item('Pick a season', null, mode === 'pick', () => setMode('pick'))}
      {mode === 'pick' ? (
        <div className="sb-inline">
          {sel(pickYear, setPickYear, seasons, 'Season')}
          <button type="button" className="sb-apply" onClick={() => props.onPick({ kind: 'season', season: pickYear })}>Show</button>
        </div>
      ) : null}
      {item('All time', 'Since ' + cal.first, frame.kind === 'all', () => props.onPick({ kind: 'all' }))}
      {item('Custom range', 'Season and week', mode === 'range', () => setMode('range'))}
      {mode === 'range' ? (
        <div className="sb-range">
          <span className="sb-dim">From</span>
          {sel(rng.fromSeason, (v) => setRng(Object.assign({}, rng, { fromSeason: v })), seasons, 'From season')}
          {sel(rng.fromWeek, (v) => setRng(Object.assign({}, rng, { fromWeek: v })), WEEKS, 'From week')}
          <span className="sb-dim">To</span>
          {sel(rng.toSeason, (v) => setRng(Object.assign({}, rng, { toSeason: v })), seasons, 'To season')}
          {sel(rng.toWeek, (v) => setRng(Object.assign({}, rng, { toWeek: v })), WEEKS, 'To week')}
          {bad ? <span className="sb-warn">The start is after the end.</span> : null}
          <button type="button" className="sb-apply" disabled={bad} onClick={() => props.onPick(Object.assign({ kind: 'range' }, rng))}>Show</button>
        </div>
      ) : null}
    </div>
  )
}

function RankMenu(props) {
  const opt = (p) => (
    <button key={p.key + p.per} type="button" className={'sb-item' + (samePick(p, props.rank) ? ' is-on' : '')} onClick={() => props.onPick(p)}>
      <span>{pickLabel(p, true)}</span>
    </button>
  )
  return (
    <div className="sb-pop is-tall" role="menu">
      <div className="sb-group">Fantasy points</div>
      {fantasyRankKeys(props.pos).map(opt)}
      <div className="sb-group">Stats</div>
      {statRankKeys(props.pos).map(opt)}
      <div className="sb-group">Order</div>
      <button type="button" className={'sb-item' + (props.desc ? ' is-on' : '')} onClick={() => props.onDir(true)}>Highest first</button>
      <button type="button" className={'sb-item' + (!props.desc ? ' is-on' : '')} onClick={() => props.onDir(false)}>Lowest first</button>
    </div>
  )
}

function BoardRow(props) {
  const r = props.row
  const d = props.detail
  const owner = props.owner
  // No active contract: Free agent if he is on an NFL roster, Retired if he
  // is a historical player or has no stats in the last two seasons.
  const retired = r.is_historical || (props.multiSeason && props.current && r.last_season < props.current - 1)
  const team = owner ? owner : owner === undefined ? '' : d && d.nfl ? 'Free agent' : retired ? 'Retired' : ''
  const years = props.multiSeason && r.first_season
    ? (r.first_season === r.last_season ? String(r.first_season) : r.first_season + '–' + r.last_season)
    : null
  const bits = [r.position, d && d.nfl ? d.nfl : null, years, r.games ? r.games + ' G' : null].filter(Boolean)
  const head = pickValue(r, props.headline)
  return (
    <li className={'sb-row' + (props.open ? ' is-open' : '')}>
      <button type="button" className="sb-main" aria-expanded={props.open} onClick={props.onToggle}>
        <span className="sb-rank">{props.place}</span>
        <RosterFace name={r.full_name} sleeperId={d ? d.sleeper : null} />
        <span className="sb-id">
          <span className="sb-name">{r.full_name}</span>
          <span className="sb-sub">
            {bits.join(' · ')}
            {team ? <span className={'sb-owner' + (owner ? ' is-team' : '')}>{owner ? '→ ' + owner : team}</span> : null}
          </span>
        </span>
        <span className="sb-fpts">
          <span className="sb-fpts-n">{formatPick(head, props.headline)}</span>
          <span className="sb-fpts-l">{props.headline.per === 'game' ? 'FPTS/G' : 'FPTS'}</span>
        </span>
      </button>
      <div className="sb-strip">
        {props.picks.map((p) => {
          const on = samePick(p, props.rank)
          return (
            <button
              key={p.key}
              type="button"
              className={'sb-cell' + (on ? ' is-on' : '')}
              aria-pressed={on}
              aria-label={'Rank by ' + pickLabel(p, true)}
              onClick={() => props.onSort(p)}
            >
              <span className="sb-cell-n">{formatPick(pickValue(r, p), p)}</span>
              <span className="sb-cell-l">
                {pickLabel(p, false)}
                {on ? <span aria-hidden="true">{props.desc ? ' ▼' : ' ▲'}</span> : null}
              </span>
            </button>
          )
        })}
      </div>
      {props.open ? <RowPanel row={r} picks={props.picks} pos={props.pos} range={props.range} /> : null}
    </li>
  )
}

const SOURCES = [
  { key: 'passing_points', label: 'Passing', cls: 'is-pass' },
  { key: 'rushing_points', label: 'Rushing', cls: 'is-rush' },
  { key: 'receiving_points', label: 'Receiving', cls: 'is-rec' },
  { key: 'other_points', label: 'Other', cls: 'is-oth' },
]

function RowPanel(props) {
  const r = props.row
  const total = Number(r.fantasy_points || 0)
  const parts = SOURCES.map((s) => ({ ...s, v: Number(r[s.key] || 0) })).filter((s) => s.v !== 0)
  const posStats = POSITION_STATS[r.position] || POSITION_STATS[props.pos] || []
  const more = posStats
    .filter((k) => !/_points$/.test(k) && k !== 'games' && !props.picks.some((p) => p.key === k))
    .slice(0, 8)
  const [log, setLog] = useState(null) // null | 'loading' | rows | {error}
  const [allGames, setAllGames] = useState(false)

  function loadLog() {
    setLog('loading')
    fetchGameLog(r.player_id, props.range)
      .then((rows) => setLog(rows))
      .catch((e) => setLog({ error: e.message || 'The game log could not be read.' }))
  }

  return (
    <div className="sb-panel">
      <div className="sb-panel-h">Points by source</div>
      {total > 0 && parts.length ? (
        <>
          <div className="sb-bar" aria-hidden="true">
            {parts.filter((s) => s.v > 0).map((s) => (
              <span key={s.key} className={'sb-bar-seg ' + s.cls} style={{ width: Math.max(0, (s.v / total) * 100) + '%' }} />
            ))}
          </div>
          <ul className="sb-legend">
            {parts.map((s) => (
              <li key={s.key}>
                <span className={'sb-dot ' + s.cls} aria-hidden="true" />
                {s.label} <b>{formatPick(s.v, { key: s.key, per: 'total' })}</b>
                <span className="sb-dim"> {Math.round((s.v / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="sb-dim">No points in this time frame.</p>
      )}
      {more.length ? (
        <div className="sb-more-grid">
          {more.map((k) => {
            const p = { key: k, per: 'total' }
            return (
              <span key={k} className="sb-box">
                <span className="sb-cell-n">{formatPick(pickValue(r, p), p)}</span>
                <span className="sb-cell-l">{STATS[k].label}</span>
              </span>
            )
          })}
        </div>
      ) : null}
      {r.targets === null && /WR|TE|RB/.test(r.position) ? (
        <p className="sb-foot-note">Targets were not recorded for some older seasons, so they show as a dash.</p>
      ) : null}
      <div className="sb-actions">
        <button type="button" className="sb-btn" onClick={log ? () => setLog(null) : loadLog}>
          {log ? 'Hide game log' : 'Game log'}
        </button>
        <Link className="sb-btn is-ghost" href={'/player/' + r.player_id}>Player card</Link>
      </div>
      {log === 'loading' ? <p className="sb-dim">Loading games…</p> : null}
      {log && log.error ? <p className="sb-error" role="alert">{log.error}</p> : null}
      {Array.isArray(log) ? (
        log.length ? (
          <>
            <ol className="sb-log">
              {(allGames ? log : log.slice(0, 10)).map((g) => (
                <li key={g.season_year + '-' + g.week}>
                  <span className="sb-log-wk">{g.season_year} wk {g.week}</span>
                  <span className="sb-log-opp">{g.home ? 'vs ' : '@ '}{g.opponent || '—'}</span>
                  <span className="sb-log-line">{gameLine(g, r.position)}</span>
                  <b className="sb-log-pts">{g.fantasy_points === null ? '—' : Number(g.fantasy_points).toFixed(1)}</b>
                </li>
              ))}
            </ol>
            {log.length > 10 && !allGames ? (
              <button type="button" className="sb-link" onClick={() => setAllGames(true)}>Show all {log.length} games</button>
            ) : null}
          </>
        ) : (
          <p className="sb-dim">No games in this time frame.</p>
        )
      ) : null}
    </div>
  )
}

function gameLine(g, pos) {
  const n = (v) => (v === null || v === undefined ? '—' : v)
  const out = []
  if (pos === 'QB' || Number(g.attempts) > 0) out.push(n(g.completions) + '/' + n(g.attempts) + ', ' + n(g.passing_yards) + ' yd, ' + n(g.passing_tds) + ' TD' + (Number(g.interceptions) ? ', ' + g.interceptions + ' INT' : ''))
  if (Number(g.carries) > 0) out.push(g.carries + ' car, ' + n(g.rushing_yards) + ' yd' + (Number(g.rushing_tds) ? ', ' + g.rushing_tds + ' TD' : ''))
  if (Number(g.receptions) > 0 || Number(g.targets) > 0) out.push(n(g.receptions) + ' rec, ' + n(g.receiving_yards) + ' yd' + (Number(g.receiving_tds) ? ', ' + g.receiving_tds + ' TD' : ''))
  return out.join(' · ') || (pos === 'K' ? 'Kicking' : '—')
}

function PickSheet(props) {
  const [list, setList] = useState(props.picks)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const options = POSITION_STATS[props.pos] || []

  function toggle(k) {
    setMsg(null)
    if (list.some((p) => p.key === k)) setList(list.filter((p) => p.key !== k))
    else if (list.length < MAX_PICKED) setList(list.concat([{ key: k, per: 'total' }]))
    else setMsg('Up to ' + MAX_PICKED + ' stats. Take one off first.')
  }
  function per(k, v) {
    setList(list.map((p) => (p.key === k ? { key: k, per: v } : p)))
  }
  function move(i, d) {
    const j = i + d
    if (j < 0 || j >= list.length) return
    const next = list.slice()
    const t = next[i]
    next[i] = next[j]
    next[j] = t
    setList(next)
  }
  function save() {
    if (!list.length) {
      setMsg('Pick at least one stat.')
      return
    }
    setBusy(true)
    props.onSave(list).then((r) => {
      setBusy(false)
      if (r.ok) props.onClose()
      else setMsg(r.message)
    })
  }

  return (
    <>
      <button type="button" className="sb-scrim" aria-label="Close" onClick={props.onClose} />
      <div className="sb-sheet" role="dialog" aria-modal="true" aria-label="Stats shown">
        <div className="sb-sheet-h">
          <span>Stats shown · {props.pos}</span>
          <button type="button" className="sb-x" aria-label="Close" onClick={props.onClose}>✕</button>
        </div>
        <p className="sb-dim">Pick up to {MAX_PICKED}. Each can show the total or a per game figure.</p>
        <ol className="sb-picked">
          {list.map((p, i) => (
            <li key={p.key}>
              <span className="sb-order">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}>▼</button>
              </span>
              <span className="sb-picked-name">{STATS[p.key].label}</span>
              {p.key === 'games' || isRate(p.key) ? null : (
                <span className="sb-seg" role="group" aria-label={STATS[p.key].label + ': total or per game'}>
                  <button type="button" className={p.per === 'total' ? 'is-on' : ''} onClick={() => per(p.key, 'total')}>Total</button>
                  <button type="button" className={p.per === 'game' ? 'is-on' : ''} onClick={() => per(p.key, 'game')}>Per game</button>
                </span>
              )}
              <button type="button" className="sb-x" aria-label={'Remove ' + STATS[p.key].label} onClick={() => toggle(p.key)}>✕</button>
            </li>
          ))}
        </ol>
        <div className="sb-chips">
          {options.filter((k) => !list.some((p) => p.key === k)).map((k) => (
            <button key={k} type="button" className="sb-chip" onClick={() => toggle(k)}>+ {STATS[k].label}</button>
          ))}
        </div>
        {msg ? <p className="sb-warn" role="alert">{msg}</p> : null}
        <div className="sb-sheet-foot">
          <button type="button" className="sb-link" onClick={() => setList(DEFAULT_PICKS[props.pos])}>Reset</button>
          <button type="button" className="sb-apply" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
        <p className="sb-foot-note">
          {props.savedTo === 'account' ? 'Saved for your team, on every device.' : 'Saved in this browser.'}
        </p>
      </div>
    </>
  )
}
