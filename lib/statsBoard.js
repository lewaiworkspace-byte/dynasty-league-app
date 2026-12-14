// THE STATS BOARD -- /stats, option D (December 13, 2026).
//
// Lewis picked it on the canvas "Stats page options" from a screenshot of a
// leaders list he liked: one row per player (rank, face, name, position, NFL
// team, the EDFL team that holds him, FPTS on the right) and a strip of up to
// five stats under each row. He chose the strip's stats himself (up to 5 per
// position, each a total or per game), a time frame menu (this season, last
// season, a season, all time, a custom season/week range), and a "Ranked by"
// menu split into fantasy points and stats. A tap opens points by source, more
// stats and the game log.
//
// Where the numbers come from (all read-only):
//   - a season, or all time: edfl_stats_packs (one pre-built read per position,
//     kept for the visit); all time sums each player's seasons here.
//   - a custom range: rpc edfl_stats_range (stats_d_01), which sums whole
//     seasons from the stored totals and only the cut end seasons game by game.
//   - the game log: rpc edfl_player_game_log.
//   - the owner: active contracts; the NFL team and face: players, read only
//     for the rows on screen.
//   - the chosen stats: rpc my_stats_columns / save_my_stats_columns, kept per
//     owner and per position; this browser's copy stands in for an observer.
// The figures are the database's; this file only adds, divides and sorts them.

import { supabase } from './supabaseClient'
import { unpackStats } from './statsPack'

export const POSITIONS = ['ALL', 'QB', 'RB', 'WR', 'TE', 'FLEX', 'K']
const PACK_POSITIONS = { ALL: ['QB', 'RB', 'WR', 'TE', 'K'], FLEX: ['RB', 'WR', 'TE'] }
export function positionsFor(pos) {
  return PACK_POSITIONS[pos] || [pos]
}
export const MAX_PICKED = 5

// Every stat the board can show: label (menus, picker), short (strip), fmt.
export const STATS = {
  fantasy_points: { label: 'Fantasy points', short: 'FPTS', fmt: 'pts' },
  passing_points: { label: 'Passing points', short: 'PASS PTS', fmt: 'pts' },
  rushing_points: { label: 'Rushing points', short: 'RUSH PTS', fmt: 'pts' },
  receiving_points: { label: 'Receiving points', short: 'REC PTS', fmt: 'pts' },
  other_points: { label: 'Other points', short: 'OTH PTS', fmt: 'pts' },
  games: { label: 'Games', short: 'G', fmt: 'int' },
  pass_attempts: { label: 'Pass attempts', short: 'ATT', fmt: 'int' },
  completions: { label: 'Completions', short: 'CMP', fmt: 'int' },
  passing_yards: { label: 'Passing yards', short: 'PASS YD', fmt: 'int' },
  passing_tds: { label: 'Passing TDs', short: 'PASS TD', fmt: 'int' },
  interceptions: { label: 'Interceptions', short: 'INT', fmt: 'int' },
  passing_first_downs: { label: 'Passing 1st downs', short: 'PASS 1D', fmt: 'int' },
  times_sacked: { label: 'Times sacked', short: 'SCK', fmt: 'int' },
  rush_attempts: { label: 'Rush attempts', short: 'RUSH', fmt: 'int' },
  rushing_yards: { label: 'Rushing yards', short: 'RUSH YD', fmt: 'int' },
  rushing_tds: { label: 'Rushing TDs', short: 'RUSH TD', fmt: 'int' },
  rushing_first_downs: { label: 'Rushing 1st downs', short: 'RUSH 1D', fmt: 'int' },
  targets: { label: 'Targets', short: 'TGT', fmt: 'int' },
  receptions: { label: 'Receptions', short: 'REC', fmt: 'int' },
  receiving_yards: { label: 'Receiving yards', short: 'REC YD', fmt: 'int' },
  receiving_tds: { label: 'Receiving TDs', short: 'REC TD', fmt: 'int' },
  receiving_first_downs: { label: 'Receiving 1st downs', short: 'REC 1D', fmt: 'int' },
  fumbles_lost: { label: 'Fumbles lost', short: 'FL', fmt: 'int' },
  // Worked out from the stats above (Lewis, Dec 13: "Add targets, total TDs
  // (rush and receiving), completion percentage"). Not summed; see DERIVED.
  total_tds: { label: 'Total TDs (rush + rec)', short: 'TD', fmt: 'int' },
  completion_pct: { label: 'Completion %', short: 'CMP%', fmt: 'pct', rate: true },
  kick_return_yards: { label: 'Kick return yards', short: 'KR YD', fmt: 'int' },
  punt_return_yards: { label: 'Punt return yards', short: 'PR YD', fmt: 'int' },
  fg_made: { label: 'Field goals made', short: 'FGM', fmt: 'int' },
  fg_att: { label: 'Field goal attempts', short: 'FGA', fmt: 'int' },
  xp_made: { label: 'Extra points made', short: 'XPM', fmt: 'int' },
  xp_att: { label: 'Extra point attempts', short: 'XPA', fmt: 'int' },
}
const DERIVED = {
  total_tds: (r) => {
    const a = num(r.rushing_tds)
    const b = num(r.receiving_tds)
    return a === null && b === null ? null : (a || 0) + (b || 0)
  },
  completion_pct: (r) => {
    const att = num(r.pass_attempts)
    const c = num(r.completions)
    return att && c !== null ? (100 * c) / att : null
  },
}
export const SUM_KEYS = Object.keys(STATS).filter((k) => !DERIVED[k])
// A rate (completion %) has no per game figure, and ranking by it needs real
// volume: at least a quarter of the leader's attempts.
export function isRate(key) {
  return !!(STATS[key] && STATS[key].rate)
}
export function rateVolume(row, key) {
  return key === 'completion_pct' ? Number(row.pass_attempts || 0) : null
}

const REC_SET = ['receiving_points', 'rushing_points', 'targets', 'receptions', 'receiving_yards',
  'receiving_tds', 'total_tds', 'receiving_first_downs', 'rush_attempts', 'rushing_yards', 'rushing_tds',
  'fumbles_lost', 'kick_return_yards', 'punt_return_yards', 'games']
// The stats each position offers in the picker and under "Ranked by".
export const POSITION_STATS = {
  QB: ['passing_points', 'rushing_points', 'pass_attempts', 'completions', 'completion_pct', 'passing_yards',
    'passing_tds', 'total_tds', 'targets', 'interceptions', 'passing_first_downs', 'times_sacked', 'rush_attempts',
    'rushing_yards', 'rushing_tds', 'fumbles_lost', 'games'],
  RB: ['rushing_points', 'receiving_points', 'rush_attempts', 'rushing_yards', 'rushing_tds',
    'rushing_first_downs', 'targets', 'receptions', 'receiving_yards', 'receiving_tds', 'total_tds',
    'fumbles_lost', 'kick_return_yards', 'games'],
  WR: REC_SET,
  TE: REC_SET,
  FLEX: ['rushing_points', 'receiving_points', 'rush_attempts', 'rushing_yards', 'rushing_tds',
    'targets', 'receptions', 'receiving_yards', 'receiving_tds', 'total_tds', 'fumbles_lost', 'games'],
  K: ['fg_made', 'fg_att', 'xp_made', 'xp_att', 'other_points', 'games'],
  ALL: ['passing_points', 'rushing_points', 'receiving_points', 'other_points', 'passing_yards', 'passing_tds',
    'completion_pct', 'rushing_yards', 'rushing_tds', 'targets', 'receptions', 'receiving_yards', 'receiving_tds',
    'total_tds', 'games'],
}
const T = (key) => ({ key: key, per: 'total' })
export const DEFAULT_PICKS = {
  QB: ['passing_yards', 'passing_tds', 'interceptions', 'rushing_yards', 'rushing_tds'].map(T),
  RB: ['rushing_yards', 'rushing_tds', 'receptions', 'receiving_yards', 'receiving_tds'].map(T),
  WR: ['receiving_points', 'targets', 'receptions', 'receiving_yards', 'receiving_tds'].map(T),
  TE: ['receiving_points', 'targets', 'receptions', 'receiving_yards', 'receiving_tds'].map(T),
  FLEX: ['rushing_yards', 'receptions', 'receiving_yards', 'rushing_tds', 'receiving_tds'].map(T),
  K: ['fg_made', 'fg_att', 'xp_made', 'xp_att', 'games'].map(T),
  ALL: ['passing_points', 'rushing_points', 'receiving_points', 'other_points', 'games'].map(T),
}
// "Ranked by", fantasy points side: what each position can rank on.
export function fantasyRankKeys(pos) {
  const parts = {
    QB: ['passing_points', 'rushing_points'],
    RB: ['rushing_points', 'receiving_points'],
    WR: ['receiving_points', 'rushing_points'],
    TE: ['receiving_points', 'rushing_points'],
    FLEX: ['rushing_points', 'receiving_points'],
    K: ['other_points'],
    ALL: ['passing_points', 'rushing_points', 'receiving_points'],
  }
  return [{ key: 'fantasy_points', per: 'total' }, { key: 'fantasy_points', per: 'game' }].concat(
    (parts[pos] || []).map(T)
  )
}
export function statRankKeys(pos) {
  return (POSITION_STATS[pos] || [])
    .filter((k) => !/_points$/.test(k))
    .map(T)
}

// ---- values and formatting ----------------------------------------------

function num(v) {
  return v === null || v === undefined || v === '' ? null : Number(v)
}
// A stat's value for a pick: the total, or the total over games. A stat the
// source did not record (null) stays null and draws as a dash, never as 0.
export function pickValue(row, pick) {
  const v = DERIVED[pick.key] ? DERIVED[pick.key](row) : num(row[pick.key])
  if (v === null) return null
  if (pick.per === 'game' && pick.key !== 'games' && !isRate(pick.key)) {
    const g = Number(row.games || 0)
    return g > 0 ? v / g : null
  }
  return v
}
export function pickLabel(pick, long) {
  const s = STATS[pick.key] || { label: pick.key, short: pick.key }
  if (pick.per === 'game' && pick.key !== 'games' && !isRate(pick.key)) {
    if (pick.key === 'fantasy_points') return long ? 'Points a game' : 'FPTS/G'
    return long ? s.label + ' a game' : s.short + '/G'
  }
  return long ? s.label : s.short
}
const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const ONE = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export function formatPick(value, pick) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const fmt = (STATS[pick.key] || {}).fmt
  if (fmt === 'pct') return ONE.format(value) + '%'
  if (pick.per === 'game' && pick.key !== 'games') return ONE.format(value)
  return fmt === 'pts' ? ONE.format(value) : INT.format(value)
}
export function samePick(a, b) {
  return a && b && a.key === b.key && (a.per || 'total') === (b.per || 'total')
}

// ---- reads ---------------------------------------------------------------

const memo = new Map()
function remember(key, load) {
  if (!memo.has(key)) {
    const p = load()
    memo.set(key, p)
    p.catch(() => memo.delete(key))
  }
  return memo.get(key)
}

async function pageView(pos) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('edfl_player_season_stats')
      .select('*')
      .eq('position', pos)
      .order('player_id')
      .order('season_year')
      .range(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

// One position's season lines, read once per visit (the pack; the view if the
// pack is missing).
function seasonLines(pos) {
  return remember('pack:' + pos, async () => {
    const { data, error } = await supabase
      .from('edfl_stats_packs')
      .select('pack')
      .eq('position', pos)
      .maybeSingle()
    if (!error && data && data.pack && Array.isArray(data.pack.rows)) return unpackStats(data.pack)
    return pageView(pos)
  })
}

// The league's season and the last week played, for the menus.
export function fetchCalendar() {
  return remember('calendar', async () => {
    const cfg = await supabase.from('league_config').select('current_season_year').eq('id', true).maybeSingle()
    if (cfg.error || !cfg.data) throw new Error('The current season could not be read.')
    const current = Number(cfg.data.current_season_year)
    const oldest = await supabase
      .from('edfl_player_season_totals')
      .select('season_year')
      .gt('games', 0)
      .order('season_year', { ascending: true })
      .limit(1)
    const first = !oldest.error && oldest.data && oldest.data.length ? Number(oldest.data[0].season_year) : current
    const wk = await supabase
      .from('nfl_games')
      .select('week')
      .eq('season_year', current)
      .eq('season_type', 'REG')
      .lt('kickoff_at', new Date().toISOString())
      .order('week', { ascending: false })
      .limit(1)
    const lastWeek = !wk.error && wk.data && wk.data.length ? Number(wk.data[0].week) : null
    return { current: current, first: first, lastWeek: lastWeek }
  })
}

// Add up each player's lines into one row (all time, or a season's lines).
export function sumByPlayer(lines) {
  const by = new Map()
  for (const r of lines) {
    let t = by.get(r.player_id)
    if (!t) {
      t = {
        player_id: r.player_id, full_name: r.full_name, last_name: r.last_name,
        position: r.position, is_historical: r.is_historical,
        first_season: r.season_year, last_season: r.season_year,
      }
      for (const k of SUM_KEYS) t[k] = null
      by.set(r.player_id, t)
    }
    t.first_season = Math.min(t.first_season, r.season_year)
    t.last_season = Math.max(t.last_season, r.season_year)
    for (const k of SUM_KEYS) {
      const v = num(r[k])
      if (v !== null) t[k] = (t[k] || 0) + v
    }
  }
  return Array.from(by.values())
}

// The rows for a position and a time frame.
//   frame: { kind: 'season', season } | { kind: 'all' }
//        | { kind: 'range', fromSeason, fromWeek, toSeason, toWeek }
export async function fetchBoard(pos, frame) {
  const positions = positionsFor(pos)
  if (frame.kind === 'range') {
    const { data, error } = await supabase.rpc('edfl_stats_range', {
      p_positions: positions,
      p_from_season: frame.fromSeason,
      p_from_week: frame.fromWeek,
      p_to_season: frame.toSeason,
      p_to_week: frame.toWeek,
    })
    if (error) throw error
    return (data || []).map((r) => {
      const o = Object.assign({}, r)
      for (const k of SUM_KEYS) o[k] = num(r[k])
      return o
    })
  }
  const lists = await Promise.all(positions.map(seasonLines))
  const lines = [].concat(...lists)
  if (frame.kind === 'all') return sumByPlayer(lines)
  return sumByPlayer(lines.filter((r) => Number(r.season_year) === Number(frame.season)))
}

// Owner team (active contract) for every player, read once per visit.
export function fetchOwners() {
  return remember('owners', async () => {
    const teams = await supabase.from('teams').select('id, abbrev')
    if (teams.error) throw teams.error
    const abbrev = new Map((teams.data || []).map((t) => [t.id, t.abbrev]))
    const map = new Map()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('contracts')
        .select('player_id, team_id')
        .eq('status', 'active')
        .order('id')
        .range(from, from + 999)
      if (error) throw error
      for (const c of data || []) map.set(c.player_id, abbrev.get(c.team_id) || null)
      if (!data || data.length < 1000) break
    }
    return map
  })
}

// NFL team and Sleeper id (the face) for the rows on screen only.
const details = new Map()
export async function fetchDetails(ids) {
  const need = ids.filter((id) => id && !details.has(id))
  for (let i = 0; i < need.length; i += 100) {
    const res = await supabase
      .from('players')
      .select('id, nfl_team, sleeper_player_id')
      .in('id', need.slice(i, i + 100))
    if (res.error) break
    for (const p of res.data || []) details.set(p.id, { nfl: p.nfl_team, sleeper: p.sleeper_player_id })
  }
  const out = {}
  for (const id of ids) out[id] = details.get(id) || null
  return out
}

export async function fetchGameLog(playerId, range) {
  const { data, error } = await supabase.rpc('edfl_player_game_log', {
    p_player: playerId,
    p_from_season: range.fromSeason,
    p_from_week: range.fromWeek,
    p_to_season: range.toSeason,
    p_to_week: range.toWeek,
  })
  if (error) throw error
  return data || []
}

// ---- the chosen stats ------------------------------------------------------

const LOCAL_KEY = 'edfl-stats-columns'
function readLocal() {
  try {
    return JSON.parse(window.localStorage.getItem(LOCAL_KEY) || '{}') || {}
  } catch (e) {
    return {}
  }
}
function writeLocal(all) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(all))
  } catch (e) {
    /* private mode: the choice lasts this visit */
  }
}
export function cleanPicks(list, pos) {
  const allowed = POSITION_STATS[pos] || []
  const out = []
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || allowed.indexOf(p.key) === -1) continue
    const pick = { key: p.key, per: p.per === 'game' && !isRate(p.key) ? 'game' : 'total' }
    if (!out.some((q) => q.key === pick.key)) out.push(pick)
    if (out.length === MAX_PICKED) break
  }
  return out
}

// { ok, picks: { POS: [...] }, saved: 'account' | 'browser' }
export async function loadPicks() {
  const local = readLocal()
  const { data, error } = await supabase.rpc('my_stats_columns')
  if (error || !data || typeof data !== 'object') return { picks: local, saved: 'browser' }
  return { picks: Object.assign({}, local, data), saved: 'account' }
}

// Returns { ok: true, saved } or { ok: false, message } (the database's words).
export async function savePicks(pos, picks) {
  const all = readLocal()
  all[pos] = picks
  writeLocal(all)
  const { error } = await supabase.rpc('save_my_stats_columns', { p_position: pos, p_cols: picks })
  if (error) {
    if (error.code === 'EDFL2' && /signed-in team owner/.test(error.message || '')) {
      return { ok: true, saved: 'browser' }
    }
    return { ok: false, message: error.message || 'Your choice could not be saved.' }
  }
  return { ok: true, saved: 'account' }
}
