'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import PlayerLink from '../../components/PlayerLink'
import {
  COMMON_COLS,
  statColsFor,
  formatCell,
  fetchSeasonStats,
  fetchStatSeasons,
  fetchRecentScorerIds,
  RECENT_SEASONS,
  aggregateByPlayer,
  exportRowsToExcel,
  FIRST_STATS_SEASON,
} from '../../lib/statsHelpers'

// The season buttons are read from league_config by fetchStatSeasons()
// (October 5, 2026) -- they were a constant ending at 2025, which hid the
// season in progress once its stats began importing daily.
const POSITION_FILTERS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'K']

export default function StatsPage() {
  const [position, setPosition] = useState('QB')
  const [season, setSeason] = useState('All')
  const [seasonList, setSeasonList] = useState({ ok: true, seasons: [], current: null, first: null })
  // UI test batch 73: 'recent' shows players who scored in the last
  // RECENT_SEASONS seasons; 'all' adds everyone since the first imported
  // season, historical players included.
  const [who, setWho] = useState('recent')
  const [recent, setRecent] = useState(null)
  const [recentError, setRecentError] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetchStatSeasons().then((r) => {
      if (!cancelled) setSeasonList(r)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!seasonList.current) return
    let cancelled = false
    fetchRecentScorerIds(seasonList.current)
      .then((r) => {
        if (!cancelled) setRecent(r)
      })
      .catch((err) => {
        if (!cancelled) setRecentError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [seasonList.current])

  const firstSeason = seasonList.first || FIRST_STATS_SEASON
  const SEASONS = ['All', 'Total'].concat(seasonList.seasons)
  const lastSeason = seasonList.seasons.length ? seasonList.seasons[0] : firstSeason
  const totalLabel = firstSeason + '-' + String(lastSeason).slice(-2)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [sortKey, setSortKey] = useState('fantasy_points')
  const [sortDir, setSortDir] = useState('desc')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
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

  // A failed recent-scorer read shows every player and says so; it never
  // silently drops rows.
  const recentReady = who === 'recent' && recent && !recentError
  const shownRows = useMemo(
    () => (recentReady ? rows.filter((r) => recent.ids.has(r.player_id)) : rows),
    [rows, recent, recentReady]
  )

  const sortedRows = useMemo(() => {
    const copy = [...shownRows]
    copy.sort((a, b) => {
      let result
      if (sortKey === 'player') {
        result =
          (a.last_name || '').localeCompare(b.last_name || '') ||
          (a.full_name || '').localeCompare(b.full_name || '')
      } else if (sortKey === 'position') {
        result = (a.position || '').localeCompare(b.position || '')
      } else {
        result = Number(a[sortKey] || 0) - Number(b[sortKey] || 0)
      }
      return sortDir === 'asc' ? result : -result
    })
    return copy
  }, [shownRows, sortKey, sortDir])

  function handleSort(key) {
    if (key === sortKey) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDir(key === 'player' || key === 'position' ? 'asc' : 'desc')
    }
  }

  function handleExport() {
    const name = 'edfl-stats-' + position + '-' + season + (who === 'all' ? '-all' : '') + '.xlsx'
    exportRowsToExcel(name, columns, sortedRows)
  }

  const columns = [...COMMON_COLS, ...statColsFor(position)]

  const activeStyle = {
    background: 'var(--accent-gold)',
    color: '#14161a',
  }

  return (
    <main className="page">
      <div style={{ margin: '12px 0' }}>
        <Link href="/" className="btn">
          Return to Home
        </Link>
      </div>

      <h1>Fantasy Scoring</h1>
      <p className="empty-note">
        Real NFL game data, regular seasons from {firstSeason} through{' '}
        {seasonList.current || 'the current season'}, scored under EDFL
        scoring settings. Click any column header to sort, or a player
        name for their full history. Total combines every season.
      </p>
      {seasonList.current ? (
        <p className="empty-note">
          {seasonList.current} is in progress and refreshes every morning from
          nflverse. It covers every player, rostered or not; the official weekly
          matchup scores come from Sleeper and can differ slightly after stat
          corrections.
        </p>
      ) : null}
      {!seasonList.ok ? (
        <p className="form-error">The season list could not be read; showing what could be loaded.</p>
      ) : null}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
        {POSITION_FILTERS.map((p) => (
          <button
            key={p}
            type="button"
            className="btn"
            style={p === position ? activeStyle : undefined}
            onClick={() => setPosition(p)}
          >
            {p}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
        {SEASONS.map((s) => (
          <button
            key={s}
            type="button"
            className="btn"
            style={s === season ? activeStyle : undefined}
            onClick={() => setSeason(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '12px 0' }}>
        <button
          type="button"
          className="btn"
          style={who === 'recent' ? activeStyle : undefined}
          onClick={() => setWho('recent')}
        >
          Scored in the last {RECENT_SEASONS} seasons
        </button>
        <button
          type="button"
          className="btn"
          style={who === 'all' ? activeStyle : undefined}
          onClick={() => setWho('all')}
        >
          All players since {firstSeason}
        </button>
      </div>
      {who === 'recent' && recent ? (
        <p className="empty-note">
          Showing players who scored fantasy points in {recent.since}–{seasonList.current}.
          Their older seasons still count in All and Total.
        </p>
      ) : null}
      {who === 'recent' && recentError ? (
        <p className="form-error">
          The recent-scorer list could not be read ({recentError}); showing every player.
        </p>
      ) : null}

      {loadError && <div className="form-error">Failed to load stats: {loadError}</div>}

      {loading || (who === 'recent' && seasonList.current && !recent && !recentError) ? (
        <p className="empty-note">Loading…</p>
      ) : sortedRows.length === 0 && recentReady && rows.length > 0 ? (
        <p className="empty-note">
          None of these players scored in {recent.since}–{seasonList.current}. Switch to all
          players since {firstSeason} to see them.
        </p>
      ) : sortedRows.length === 0 ? (
        <p className="empty-note">
          No stat data found for this filter. If nothing shows for any
          filter, the historical data import has not been run yet.
        </p>
      ) : (
        <>
          <div style={{ margin: '12px 0' }}>
            <button type="button" className="btn" onClick={handleExport}>
              Export to Excel
            </button>
          </div>
          {/* UI test batch 39 (November 22, 2026): the year table scrolls
              sideways inside its own box, so the page never does (SR-60).
              Measured on the test site before: the page ran 65px wide at
              1280 and up to 464px at 768. */}
          <div className="table-scroll">
            <table className="ledger year-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      {col.label}
                      {sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row) => (
                  <tr key={row.player_id + '-' + row.season_year}>
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={col.fmt === 'text' ? undefined : 'num'}
                      >
                        {col.key === 'player' ? (
                          <PlayerLink playerId={row.player_id}>
                            {row.full_name}
                          </PlayerLink>
                        ) : (
                          formatCell(row[col.key], col.fmt)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}
