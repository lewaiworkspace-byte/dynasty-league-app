'use client'

import { useEffect, useMemo, useState } from 'react'
import Breadcrumbs from '../../../../components/Breadcrumbs'
import ScoringBoxes from '../../../../components/ScoringBoxes'
import { supabase } from '../../../../lib/supabaseClient'
import {
  COMMON_COLS,
  statColsFor,
  displayColsFor,
  niceLabel,
  formatCell,
  fetchPlayerStats,
  aggregateSeasons,
  exportRowsToExcel,
} from '../../../../lib/statsHelpers'

export default function PlayerStatsPage({ params }) {
  const playerId = params.playerId
  const [player, setPlayer] = useState(null)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    Promise.all([
      supabase.from('players').select('full_name, position').eq('id', playerId).single(),
      fetchPlayerStats(playerId),
    ])
      .then(([playerRes, statRows]) => {
        if (cancelled) return
        if (playerRes.error) throw playerRes.error
        setPlayer(playerRes.data)
        setRows(statRows)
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
  }, [playerId])

  const totalsRow = useMemo(
    () => (rows.length > 0 ? aggregateSeasons(rows, 'Total') : null),
    [rows]
  )

  const position = player ? player.position : 'QB'
  const statCols = displayColsFor(position)
  // Newest season first on the page; the export keeps oldest first.
  const seasons = [...rows].reverse()
  const columns = [
    ...COMMON_COLS.filter((c) => c.key !== 'player' && c.key !== 'position'),
    ...statColsFor(position),
  ]

  function handleExport() {
    const slug = player ? player.full_name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'player'
    const exportRows = totalsRow ? [...rows, totalsRow] : rows
    exportRowsToExcel('edfl-stats-' + slug + '.xlsx', columns, exportRows)
  }

  function seasonCard(row, label, isTotal) {
    return (
      <section key={label} className={'fs-season' + (isTotal ? ' is-total' : '')}>
        <div className="fs-season-head">
          <div>
            <h2>{label}</h2>
            <span>
              {formatCell(row.games, 'int')} {Number(row.games) === 1 ? 'game' : 'games'}
            </span>
          </div>
          <div className="fs-season-pts">
            <b>{formatCell(row.fantasy_points, 'dec2')}</b>
            <span>{formatCell(row.fppg, 'dec2')} a game</span>
          </div>
        </div>
        <div className="fs-boxes">
          {statCols.map((c) => (
            <div key={c.key} className="fs-box">
              <span>{niceLabel(c.label)}</span>
              <b>{formatCell(row[c.key], c.fmt)}</b>
            </div>
          ))}
        </div>
        <ScoringBoxes playerId={playerId} position={position} season={isTotal ? 'career' : row.season_year} />
      </section>
    )
  }

  // EVERY SEASON, PHONE-FIRST (December 13, 2026, with /stats Option C). It
  // was a .ledger year table, which on a phone stacked each season into a
  // card of unlabelled figures (Lewis's screenshot from the preview). Now one
  // card per season, newest first, each with its points and its stat line as
  // labelled boxes, and a Career card on top. Same figures, same formatting.
  return (
    <main className="page fs-page">
      <Breadcrumbs
        trail={[
          { label: 'Stats', href: '/stats' },
          { label: player ? player.full_name : 'Player' },
        ]}
      />

      {loadError && <div className="form-error">Failed to load: {loadError}</div>}

      {loading ? (
        <p className="empty-note">Loading…</p>
      ) : (
        <>
          <h1>{player ? player.full_name : 'Player'}</h1>
          <p className="subhead">
            {position} · every regular season under EDFL scoring
          </p>

          <div className="fs-row fs-player-acts">
            {/* A plain anchor with no target, so the Player Card opens in the
                pop-up sheet over this page (ui-patterns.md). */}
            <a href={'/player/' + playerId} className="fs-export">
              Player card
            </a>
            {rows.length > 0 ? (
              <button type="button" className="fs-export" onClick={handleExport}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
                </svg>
                Excel
              </button>
            ) : null}
          </div>

          {rows.length === 0 ? (
            <p className="empty-note">No stat data recorded for this player.</p>
          ) : (
            <div className="fs-seasons">
              {totalsRow && rows.length > 1 ? seasonCard(totalsRow, 'Career', true) : null}
              {seasons.map((row) => seasonCard(row, String(row.season_year), false))}
            </div>
          )}
        </>
      )}
    </main>
  )
}
