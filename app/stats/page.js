'use client'

import { useEffect, useMemo, useState } from 'react'
import PlayerRow from '../../components/PlayerRow'
import { supabase } from '../../lib/supabaseClient'
import { withFaces } from '../../lib/playerFaces'
import {
  COMMON_COLS,
  statColsFor,
  formatCell,
  fetchSeasonStats,
  fetchStatSeasons,
  aggregateByPlayer,
  exportRowsToExcel,
  FIRST_STATS_SEASON,
} from '../../lib/statsHelpers'

// FANTASY SCORING, PHONE-FIRST (December 13, 2026; Lewis picked Option C on the
// canvas "Fantasy Scoring page options": "rows that open to the stat line").
// It was a .ledger year table of 15 to 19 columns, which on a phone stacked
// every season into a card of unlabelled figures. Now:
//   - a position bar, a season select and a small Excel button;
//   - "Rank by" chips for points, per game, games and every stat column the
//     table had, so nothing that could be sorted before is lost;
//   - one PlayerRow per player-season (rank, season, games on the dim line;
//     the ranked figure on the right); a tap opens that season's full stat
//     line, with links to his every-season page and his Player Card;
//   - 50 rows at a time, so "All" (thousands of WR seasons) stays light.
// The season buttons are still read by fetchStatSeasons() (league_config).
// The figures are the view's, formatted exactly as the table formatted them.
const POSITION_FILTERS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K']
const PAGE = 50
const RECEIVING_FIRST = ['WR', 'TE']
const RECEIVING_KEYS = ['targets', 'receptions', 'receiving_yards', 'receiving_tds']

// Sentence case for the chip and box labels ("Pass Yds" -> "Pass yds"); the
// Excel export keeps the column labels as they were.
function nice(label) {
  return label.replace(/ (Att|Yds)\b/g, (m) => m.toLowerCase())
}

export default function StatsPage() {
  const [position, setPosition] = useState('QB')
  const [season, setSeason] = useState('All')
  const [seasonList, setSeasonList] = useState({ ok: true, seasons: [], current: null })

  useEffect(() => {
    let cancelled = false
    fetchStatSeasons().then((r) => {
      if (!cancelled) setSeasonList(r)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const lastSeason = seasonList.seasons.length ? seasonList.seasons[0] : FIRST_STATS_SEASON
  const totalLabel = FIRST_STATS_SEASON + '-' + String(lastSeason).slice(-2)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [sortKey, setSortKey] = useState('fantasy_points')
  const [sortDir, setSortDir] = useState('desc')
  const [shown, setShown] = useState(PAGE)
  const [openKey, setOpenKey] = useState(null)
  const [faces, setFaces] = useState({})

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    setShown(PAGE)
    setOpenKey(null)
    fetchSeasonStats(position, season)
      .then((data) => {
        if (cancelled) return
        setRows(season === 'Total' ? aggregateByPlayer(data, totalLabel) : data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [position, season, totalLabel])

  // Receivers read receiving first; the export keeps the table's column order.
  const statCols = RECEIVING_FIRST.includes(position)
    ? [
        ...statColsFor(position).filter((c) => RECEIVING_KEYS.includes(c.key)),
        ...statColsFor(position).filter((c) => !RECEIVING_KEYS.includes(c.key)),
      ]
    : statColsFor(position)
  const columns = [...COMMON_COLS, ...statColsFor(position)]
  const rankBy = [
    { key: 'fantasy_points', label: 'Points', fmt: 'dec2' },
    { key: 'fppg', label: 'Per game', fmt: 'dec2' },
    { key: 'games', label: 'Games', fmt: 'int' },
    ...statCols.map((c) => ({ key: c.key, label: nice(c.label), fmt: c.fmt })),
  ]
  const sortCol = rankBy.find((c) => c.key === sortKey) || rankBy[0]

  // A position without the ranked stat (Pass yds, then K) falls back to points.
  useEffect(() => {
    if (!rankBy.some((c) => c.key === sortKey)) {
      setSortKey('fantasy_points')
      setSortDir('desc')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position])

  const sortedRows = useMemo(() => {
    const copy = [...rows]
    copy.sort((a, b) => {
      const result = Number(a[sortKey] || 0) - Number(b[sortKey] || 0)
      return sortDir === 'asc' ? result : -result
    })
    return copy
  }, [rows, sortKey, sortDir])

  const visible = sortedRows.slice(0, shown)

  // Faces for the rows on screen only (lib/playerFaces.js fails open to
  // initials), so "All" never asks for thousands of players at once.
  const missingIds = visible
    .map((r) => r.player_id)
    .filter((id) => id && !(id in faces))
  const missingKey = Array.from(new Set(missingIds)).join(',')
  useEffect(() => {
    if (!missingKey) return
    let cancelled = false
    const ids = missingKey.split(',')
    withFaces(
      supabase,
      ids.map((id) => ({ player_id: id }))
    ).then((list) => {
      if (cancelled) return
      setFaces((prev) => {
        const next = { ...prev }
        list.forEach((f) => {
          next[f.player_id] = f.sleeper_id
        })
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [missingKey])

  function pickSort(key) {
    setOpenKey(null)
    if (key === sortKey) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  function handleExport() {
    const name = 'edfl-stats-' + position + '-' + season + '.xlsx'
    exportRowsToExcel(name, columns, sortedRows)
  }

  function rightFor(row) {
    if (sortKey === 'fantasy_points') {
      return { top: formatCell(row.fantasy_points, 'dec2'), bottom: formatCell(row.fppg, 'dec2') + ' a game' }
    }
    if (sortKey === 'fppg') {
      return { top: formatCell(row.fppg, 'dec2'), bottom: formatCell(row.fantasy_points, 'dec2') + ' pts' }
    }
    return { top: formatCell(row[sortKey], sortCol.fmt), bottom: sortCol.label }
  }

  function lineFor(row, rank) {
    const parts = ['#' + rank, row.season_year, formatCell(row.games, 'int') + (Number(row.games) === 1 ? ' game' : ' games')]
    if (sortKey !== 'fantasy_points' && sortKey !== 'fppg') {
      parts.push(formatCell(row.fantasy_points, 'dec2') + ' pts')
    }
    return parts.join(' · ')
  }

  return (
    <main className="page fs-page">
      <p className="page-actions">
        <a href="/">&larr; Home</a>
      </p>
      <h1>Fantasy scoring</h1>
      <p className="subhead">
        NFL regular seasons {FIRST_STATS_SEASON} to {seasonList.current || 'now'}, under EDFL scoring.
      </p>
      <details className="fs-about">
        <summary>About these numbers</summary>
        <p>
          Real NFL game data, scored under the league&apos;s scoring settings. Career totals
          combine every season.
          {seasonList.current
            ? ' ' +
              seasonList.current +
              ' is in progress and refreshes every morning from nflverse. It covers every player, rostered or not.'
            : ''}
        </p>
        <p>
          The official weekly matchup scores are a separate number and can differ slightly
          after an NFL stat correction.
        </p>
      </details>
      {!seasonList.ok ? (
        <p className="form-error">The season list could not be read; showing what could be loaded.</p>
      ) : null}

      <div className="fs-controls">
        <div className="fs-seg" role="group" aria-label="Position">
          {POSITION_FILTERS.map((p) => {
            const on = p === position
            return (
              <button
                key={p}
                type="button"
                className={'fs-seg-btn' + (on ? ' is-on' : '')}
                aria-pressed={on}
                onClick={() => setPosition(p)}
              >
                {p}
              </button>
            )
          })}
        </div>

        <div className="fs-row">
          <label className="fs-select">
            <span className="fs-label">Season</span>
            <select value={season} onChange={(e) => setSeason(e.target.value)}>
              <option value="All">All seasons</option>
              <option value="Total">Career totals ({totalLabel})</option>
              {seasonList.seasons.map((s) => (
                <option key={s} value={String(s)}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="fs-export"
            onClick={handleExport}
            disabled={loading || sortedRows.length === 0}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
            </svg>
            Excel
          </button>
        </div>

        <div className="fs-rank">
          <span className="fs-label">Rank by</span>
          <div className="fs-chips" role="group" aria-label="Rank by">
            {rankBy.map((c) => {
              const on = c.key === sortKey
              return (
                <button
                  key={c.key}
                  type="button"
                  className={'fs-chip' + (on ? ' is-on' : '')}
                  aria-pressed={on}
                  onClick={() => pickSort(c.key)}
                >
                  {c.label}
                  {on ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {loadError && <div className="form-error">Failed to load stats: {loadError}</div>}

      {loading ? (
        <p className="empty-note">Loading…</p>
      ) : loadError ? null : sortedRows.length === 0 ? (
        <p className="empty-note">
          No stat data found for this filter. If nothing shows for any
          filter, the historical data import has not been run yet.
        </p>
      ) : (
        <>
          <p className="fs-count">
            {sortedRows.length.toLocaleString()} {season === 'Total' ? 'players' : 'player seasons'}
            {sortDir === 'asc' ? ', lowest first' : ', highest first'}. Tap one for the full stat line.
          </p>
          <ul className="rc-list fs-list">
            {visible.map((row, i) => {
              const key = row.player_id + '-' + row.season_year
              const open = openKey === key
              return (
                <PlayerRow
                  key={key}
                  name={row.full_name}
                  position={row.position}
                  sleeperId={faces[row.player_id] || null}
                  line={lineFor(row, i + 1)}
                  right={rightFor(row)}
                  rowClass={open ? 'is-open' : undefined}
                  onPress={() => setOpenKey(open ? null : key)}
                  expanded={open}
                  action={
                    open ? (
                      <div className="fs-open">
                        <div className="fs-boxes">
                          {statCols.map((c) => (
                            <div key={c.key} className="fs-box">
                              <span>{nice(c.label)}</span>
                              <b>{formatCell(row[c.key], c.fmt)}</b>
                            </div>
                          ))}
                        </div>
                        {row.player_id ? (
                          <div className="fs-links">
                            <a href={'/stats/player/' + row.player_id}>Every season</a>
                            <a href={'/player/' + row.player_id}>Player card</a>
                          </div>
                        ) : null}
                      </div>
                    ) : null
                  }
                />
              )
            })}
          </ul>
          {shown < sortedRows.length ? (
            <div className="fs-more">
              <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>
                Show {Math.min(PAGE, sortedRows.length - shown)} more
              </button>
            </div>
          ) : null}
        </>
      )}
    </main>
  )
}
