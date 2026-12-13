import { supabase } from './supabaseClient'
import { unpackStats, recentScorerIds, RECENT_SEASONS } from './statsPack'
export { RECENT_SEASONS }

export const FLEX_POSITIONS = ['RB', 'WR', 'TE']

export const COMMON_COLS = [
  { key: 'player', label: 'Player', fmt: 'text' },
  { key: 'position', label: 'Pos', fmt: 'text' },
  { key: 'season_year', label: 'Season', fmt: 'text' },
  { key: 'games', label: 'G', fmt: 'int' },
  { key: 'fantasy_points', label: 'FP', fmt: 'dec2' },
  { key: 'fppg', label: 'FPPG', fmt: 'dec2' },
]

export const QB_COLS = [
  { key: 'pass_attempts', label: 'Pass Att', fmt: 'int' },
  { key: 'completions', label: 'Comp', fmt: 'int' },
  { key: 'passing_yards', label: 'Pass Yds', fmt: 'int' },
  { key: 'passing_tds', label: 'Pass TD', fmt: 'int' },
  { key: 'interceptions', label: 'INT', fmt: 'int' },
  { key: 'rush_attempts', label: 'Rush Att', fmt: 'int' },
  { key: 'rushing_yards', label: 'Rush Yds', fmt: 'int' },
  { key: 'ypc', label: 'YPC', fmt: 'dec1' },
  { key: 'rushing_tds', label: 'Rush TD', fmt: 'int' },
]

export const SKILL_COLS = [
  { key: 'rush_attempts', label: 'Rush Att', fmt: 'int' },
  { key: 'rushing_yards', label: 'Rush Yds', fmt: 'int' },
  { key: 'ypc', label: 'YPC', fmt: 'dec1' },
  { key: 'rushing_tds', label: 'Rush TD', fmt: 'int' },
  { key: 'targets', label: 'Tgt', fmt: 'int' },
  { key: 'receptions', label: 'Rec', fmt: 'int' },
  { key: 'receiving_yards', label: 'Rec Yds', fmt: 'int' },
  { key: 'receiving_tds', label: 'Rec TD', fmt: 'int' },
  { key: 'kick_returns', label: 'KR', fmt: 'int' },
  { key: 'kick_return_yards', label: 'KR Yds', fmt: 'int' },
  { key: 'punt_returns', label: 'PR', fmt: 'int' },
  { key: 'punt_return_yards', label: 'PR Yds', fmt: 'int' },
  { key: 'ret_tds', label: 'Ret TD', fmt: 'int' },
]

export const K_COLS = [
  { key: 'xp_att', label: 'XPA', fmt: 'int' },
  { key: 'xp_made', label: 'XPM', fmt: 'int' },
  { key: 'fg_att', label: 'FGA', fmt: 'int' },
  { key: 'fg_made', label: 'FGM', fmt: 'int' },
]

export function statColsFor(position) {
  if (position === 'QB') return QB_COLS
  if (position === 'K') return K_COLS
  return SKILL_COLS
}

// THE PHONE PAGES' STAT ORDER AND LABELS (December 13, 2026). /stats and
// /stats/player/<id> draw stats as boxes, not table columns: receivers read
// receiving first, and labels are sentence case ("Pass yds"). The Excel
// exports keep statColsFor()'s order and labels unchanged.
const RECEIVING_FIRST = ['WR', 'TE']
const RECEIVING_KEYS = ['targets', 'receptions', 'receiving_yards', 'receiving_tds']

export function displayColsFor(position) {
  const cols = statColsFor(position)
  if (!RECEIVING_FIRST.includes(position)) return cols
  return [
    ...cols.filter((c) => RECEIVING_KEYS.includes(c.key)),
    ...cols.filter((c) => !RECEIVING_KEYS.includes(c.key)),
  ]
}

export function niceLabel(label) {
  return label.replace(/ (Att|Yds)\b/g, (m) => m.toLowerCase())
}

export function formatCell(value, fmt) {
  if (fmt === 'text') return value
  const n = Number(value || 0)
  if (fmt === 'dec2') return n.toFixed(2)
  if (fmt === 'dec1') return n.toFixed(1)
  return n.toLocaleString()
}

function withRetTds(rows) {
  return rows.map((r) => ({
    ...r,
    ret_tds: Number(r.kick_return_tds || 0) + Number(r.punt_return_tds || 0),
  }))
}

// Pages past PostgREST's 1,000-row default ceiling, which otherwise
// truncates silently with no error.
//
// The .order() is not cosmetic and must not be dropped: without an ORDER BY,
// Postgres makes no guarantee that row order is stable between queries, so
// consecutive .range() pages can overlap (double-counting rows) or skip rows
// entirely -- and the result would look completely normal while being wrong.
// That risk is highest for an aggregating view like this one, where the
// planner has the most freedom to vary output order.
//
// (player_id, season_year) is unique per row: this view's grain is one row
// per player per season, which is also why aggregateByPlayer() has several
// season rows to collapse per player. Both callers below query that same
// view; a future caller pointed at a different table would need its own
// stable, unique ordering here.
async function fetchAllPages(buildQuery) {
  const pageSize = 1000
  let from = 0
  let all = []
  for (;;) {
    const { data, error } = await buildQuery()
      .order('player_id')
      .order('season_year')
      .range(from, from + pageSize - 1)
    if (error) throw error
    all = all.concat(data || [])
    if (!data || data.length < pageSize) break
    from += pageSize
  }
  return all
}

// THE SEASON LIST IS READ, NOT WRITTEN (October 5, 2026). It runs from the
// first imported season through the league year in progress, from
// league_config -- the same window lib/statsImport.js imports. It was a
// constant ending at 2025, which hid the season being played. Newest first.
// On a failed read it falls back to the first season alone and says so via
// `ok`, rather than inventing a current year.
export const FIRST_STATS_SEASON = 2021

export async function fetchStatSeasons() {
  const { data, error } = await supabase
    .from('league_config')
    .select('current_season_year')
    .eq('id', true)
    .maybeSingle()
  if (error || !data || !data.current_season_year) {
    return { ok: false, seasons: [FIRST_STATS_SEASON], current: null, first: FIRST_STATS_SEASON }
  }
  const current = Number(data.current_season_year)
  // December 13, 2026 (stat history): the oldest season is read from the
  // stored season totals, so imported history (back to 1999) gets its own
  // seasons in the list. FIRST_STATS_SEASON is only the fallback.
  let first = FIRST_STATS_SEASON
  const oldest = await supabase
    .from('edfl_player_season_totals')
    .select('season_year')
    .gt('games', 0)
    .order('season_year', { ascending: true })
    .limit(1)
  if (!oldest.error && oldest.data && oldest.data.length) {
    first = Math.min(Number(oldest.data[0].season_year), current)
  }
  const seasons = []
  for (let y = current; y >= first; y--) seasons.push(y)
  return { ok: true, seasons: seasons, current: current, first: first }
}

// ONE READ PER POSITION, KEPT FOR THE VISIT (December 13, 2026; Lewis: "ensure
// it is properly cached or that the data recall doesn't cause website lag").
// /stats used to ask the database again on every position or season tap. Now
// each position's seasons are read once, kept in memory until the page is
// reloaded (the stats refresh once a morning), and every season filter, FLEX
// and the career totals are cut from that copy. A failed read is not kept, so
// the next tap tries again.
const memo = new Map()
function remember(key, load) {
  if (!memo.has(key)) {
    const p = load()
    memo.set(key, p)
    p.catch(() => memo.delete(key))
  }
  return memo.get(key)
}

// ONE PRE-BUILT READ PER POSITION (December 13, 2026; stats back to 1999 made
// "All" for WR about 6,000 season lines, four times what it was, and paging
// them as row objects took four times as long). edfl_stats_packs holds each
// position's lines already serialised -- column names once, each player's name
// once, rows as arrays -- rebuilt by every import. It carries the same figures
// as edfl_player_season_stats, so the rows below are the view's rows. If the
// pack cannot be read (not built yet), the view is paged as before; a failed
// view read still throws.
function fetchPositionStats(pos) {
  return remember('pos:' + pos, async () => {
    const { data, error } = await supabase.from('edfl_stats_packs').select('pack').eq('position', pos).maybeSingle()
    if (!error && data && data.pack && Array.isArray(data.pack.rows)) {
      return withRetTds(unpackStats(data.pack))
    }
    return withRetTds(
      await fetchAllPages(() =>
        supabase.from('edfl_player_season_stats').select('*').eq('position', pos)
      )
    )
  })
}

// Players at this position who scored in the last RECENT_SEASONS seasons,
// cut from the same kept read as the table (no extra database call).
export async function fetchRecentScorerIds(position, current) {
  const positions = position === 'FLEX' ? FLEX_POSITIONS : [position]
  const lists = await Promise.all(positions.map(fetchPositionStats))
  const since = Number(current) - (RECENT_SEASONS - 1)
  return { since: since, ids: recentScorerIds([].concat(...lists), since) }
}

export async function fetchSeasonStats(position, season) {
  const positions = position === 'FLEX' ? FLEX_POSITIONS : [position]
  const lists = await Promise.all(positions.map(fetchPositionStats))
  const rows = [].concat(...lists)
  if (season === 'All' || season === 'Total') return rows
  return rows.filter((r) => String(r.season_year) === String(season))
}

export function fetchPlayerStats(playerId) {
  return remember('player:' + playerId, async () => {
    const rows = await fetchAllPages(() =>
      supabase.from('edfl_player_season_stats').select('*').eq('player_id', playerId)
    )
    rows.sort((a, b) => Number(a.season_year) - Number(b.season_year))
    return withRetTds(rows)
  })
}

// THE EDFL SCORING STATS (December 13, 2026; Lewis: "with EDFL specific
// scoring stats"). The season view carries the box-score columns only; what
// the league also scores -- first downs, 2-point conversions, sacks,
// incompletions, fumbles, return TDs, field goals by distance, PATs -- is per
// game in edfl_game_fantasy_points. One player's regular-season games are
// read when his row opens or his page loads (a few hundred rows at most),
// summed by season here, and kept for the visit like the reads above.
const SCORING_FIELDS = [
  'completions', 'attempts', 'passing_first_downs', 'passing_2pt_conversions', 'times_sacked',
  'rushing_first_downs', 'rushing_2pt_conversions',
  'receiving_first_downs', 'receiving_2pt_conversions',
  'fumbles', 'fumbles_lost', 'kick_return_tds', 'punt_return_tds',
  'fg_made_0_19', 'fg_made_20_29', 'fg_made_30_39', 'fg_made_40_49', 'fg_made_50_59', 'fg_made_60_plus',
  'fg_missed_0_19', 'fg_missed_20_29', 'fg_missed_30_39', 'fg_missed_40_plus',
  'pat_made', 'pat_missed',
]

const SCORING_QB = [
  { key: 'passing_first_downs', label: 'Pass 1st downs' },
  { key: 'incompletions', label: 'Incomplete' },
  { key: 'times_sacked', label: 'Sacked' },
  { key: 'passing_2pt_conversions', label: 'Pass 2-pt' },
  { key: 'rushing_first_downs', label: 'Rush 1st downs' },
  { key: 'rushing_2pt_conversions', label: 'Rush 2-pt' },
  { key: 'fumbles', label: 'Fumbles' },
  { key: 'fumbles_lost', label: 'Fumbles lost' },
]
const SCORING_SKILL = [
  { key: 'receiving_first_downs', label: 'Rec 1st downs' },
  { key: 'rushing_first_downs', label: 'Rush 1st downs' },
  { key: 'receiving_2pt_conversions', label: 'Rec 2-pt' },
  { key: 'rushing_2pt_conversions', label: 'Rush 2-pt' },
  { key: 'fumbles', label: 'Fumbles' },
  { key: 'fumbles_lost', label: 'Fumbles lost' },
  { key: 'kick_return_tds', label: 'KR TD' },
  { key: 'punt_return_tds', label: 'PR TD' },
]
const SCORING_K = [
  { key: 'fg_made_0_19', label: 'FG 0-19' },
  { key: 'fg_made_20_29', label: 'FG 20-29' },
  { key: 'fg_made_30_39', label: 'FG 30-39' },
  { key: 'fg_made_40_49', label: 'FG 40-49' },
  { key: 'fg_made_50_59', label: 'FG 50-59' },
  { key: 'fg_made_60_plus', label: 'FG 60+' },
  { key: 'fg_missed_0_19', label: 'Miss 0-19' },
  { key: 'fg_missed_20_29', label: 'Miss 20-29' },
  { key: 'fg_missed_30_39', label: 'Miss 30-39' },
  { key: 'fg_missed_40_plus', label: 'Miss 40+' },
  { key: 'pat_made', label: 'PAT made' },
  { key: 'pat_missed', label: 'PAT missed' },
]

export function scoringColsFor(position) {
  if (position === 'QB') return SCORING_QB
  if (position === 'K') return SCORING_K
  return SCORING_SKILL
}

// Returns { bySeason: { <year>: totals }, career: totals }. Throws on a failed
// read; the caller shows that it failed, never a row of zeros.
export function fetchScoringLines(playerId) {
  return remember('scoring:' + playerId, async () => {
    let all = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('edfl_game_fantasy_points')
        .select('game_id, season_year, ' + SCORING_FIELDS.join(', '))
        .eq('player_id', playerId)
        .eq('season_type', 'REG')
        .order('game_id')
        .range(from, from + 999)
      if (error) throw error
      all = all.concat(data || [])
      if (!data || data.length < 1000) break
    }
    const bySeason = {}
    const career = {}
    function add(t, r) {
      for (const f of SCORING_FIELDS) t[f] = (t[f] || 0) + Number(r[f] || 0)
      t.incompletions = t.attempts - t.completions
    }
    for (const r of all) {
      const y = String(r.season_year)
      if (!bySeason[y]) bySeason[y] = {}
      add(bySeason[y], r)
      add(career, r)
    }
    return { bySeason, career: all.length ? career : null }
  })
}

const SUM_FIELDS = [
  'games', 'fantasy_points',
  'pass_attempts', 'completions', 'passing_yards', 'passing_tds', 'interceptions',
  'rush_attempts', 'rushing_yards', 'rushing_tds',
  'targets', 'receptions', 'receiving_yards', 'receiving_tds',
  'kick_returns', 'kick_return_yards', 'kick_return_tds',
  'punt_returns', 'punt_return_yards', 'punt_return_tds',
  'xp_att', 'xp_made', 'fg_att', 'fg_made',
]

function round2(n) {
  return Math.round(n * 100) / 100
}

function round1(n) {
  return Math.round(n * 10) / 10
}

// Collapse several season rows for one player into a single totals row.
// FPPG and YPC are recomputed from the summed totals, not averaged.
export function aggregateSeasons(rows, seasonLabel) {
  const total = { ...rows[0] }
  for (const f of SUM_FIELDS) {
    let sum = 0
    for (const r of rows) sum += Number(r[f] || 0)
    total[f] = sum
  }
  total.fantasy_points = round2(total.fantasy_points)
  total.fppg = total.games > 0 ? round2(total.fantasy_points / total.games) : 0
  total.ypc = total.rush_attempts > 0 ? round1(total.rushing_yards / total.rush_attempts) : 0
  total.ret_tds = Number(total.kick_return_tds || 0) + Number(total.punt_return_tds || 0)
  total.season_year = seasonLabel
  return total
}

// Group per-season rows by player and return one career-total row each.
export function aggregateByPlayer(rows, seasonLabel) {
  const byPlayer = new Map()
  for (const r of rows) {
    if (!byPlayer.has(r.player_id)) byPlayer.set(r.player_id, [])
    byPlayer.get(r.player_id).push(r)
  }
  const totals = []
  for (const group of byPlayer.values()) {
    totals.push(aggregateSeasons(group, seasonLabel))
  }
  return totals
}

// Export the given rows/columns to a downloaded .xlsx file.
// xlsx is dynamically imported so it only loads when actually exporting.
export async function exportRowsToExcel(filename, columns, rows) {
  const XLSX = await import('xlsx')
  const header = columns.map((c) => c.label)
  const data = rows.map((row) =>
    columns.map((c) => {
      if (c.key === 'player') return row.full_name
      if (c.fmt === 'text') return row[c.key]
      return Number(row[c.key] || 0)
    })
  )
  const worksheet = XLSX.utils.aoa_to_sheet([header, ...data])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'EDFL Stats')
  XLSX.writeFile(workbook, filename)
}
