// Unpacks one edfl_stats_packs value (stats_hist_03) into the rows
// edfl_player_season_stats would have returned: column names once, each
// player's name once, rows as arrays. Pure, so it is tested without a client.
export function unpackStats(pack) {
  const cols = pack.cols
  const names = pack.names || {}
  return (pack.rows || []).map(function (a) {
    const o = {}
    for (let i = 0; i < cols.length; i++) o[cols[i]] = a[i]
    const n = names[o.player_id] || []
    o.full_name = n[0]
    o.last_name = n[1]
    o.is_historical = n[2] === true
    return o
  })
}

// RECENT SCORERS (December 13, 2026; Lewis asked for a switch between every
// player since 1999 and players who scored in the past 5 years). The ids of
// players with any season from `since` on that scored fantasy points. Pure.
export const RECENT_SEASONS = 5

export function recentScorerIds(rows, since) {
  const ids = new Set()
  for (const r of rows) {
    if (Number(r.season_year) >= since && Number(r.fantasy_points) > 0) ids.add(r.player_id)
  }
  return ids
}
