'use client'

import { useEffect, useState } from 'react'
import { fetchScoringLines, scoringColsFor, formatCell } from '../lib/statsHelpers'

// THE EDFL SCORING STATS FOR ONE SEASON OR A CAREER (December 13, 2026).
// Drawn under the box-score boxes on /stats (an opened row) and on
// /stats/player/<id> (each season card). The read is lib/statsHelpers.js's
// fetchScoringLines(): one player's regular-season games, read once and kept
// for the visit, so every card on his page shares it. It decides nothing.
//   playerId, position, season ('career' for the career totals)
// A failed read says so; it never draws a row of zeros.
export default function ScoringBoxes({ playerId, position, season }) {
  const [state, setState] = useState({ loading: true, data: null, error: null })

  useEffect(() => {
    let cancelled = false
    if (!playerId) return undefined
    fetchScoringLines(playerId)
      .then((d) => {
        if (!cancelled) setState({ loading: false, data: d, error: null })
      })
      .catch((e) => {
        if (!cancelled) setState({ loading: false, data: null, error: e.message || 'read failed' })
      })
    return () => {
      cancelled = true
    }
  }, [playerId])

  if (!playerId) return null
  if (state.loading) return <p className="fs-scoring-note">Loading EDFL scoring stats…</p>
  if (state.error) return <p className="fs-scoring-note">The EDFL scoring stats could not be read.</p>
  const t = season === 'career' ? state.data.career : state.data.bySeason[String(season)]
  if (!t) return <p className="fs-scoring-note">No game-by-game line for this season.</p>
  return (
    <div className="fs-scoring">
      <span className="fs-scoring-h">EDFL scoring</span>
      <div className="fs-boxes">
        {scoringColsFor(position).map((c) => (
          <div key={c.key} className="fs-box">
            <span>{c.label}</span>
            <b>{formatCell(t[c.key], 'int')}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
