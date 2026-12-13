import test from 'node:test'
import assert from 'node:assert/strict'
import { unpackStats, recentScorerIds } from '../lib/statsPack.js'

test('unpackStats rebuilds view rows from the pack', () => {
  const pack = {
    cols: ['player_id', 'position', 'season_year', 'fantasy_points', 'targets'],
    names: { a: ['Jerry Rice', 'Rice', true] },
    rows: [['a', 'WR', 1999, 201.5, 130], ['a', 'WR', 2005, 12.1, null]],
  }
  const rows = unpackStats(pack)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], { player_id: 'a', position: 'WR', season_year: 1999, fantasy_points: 201.5, targets: 130, full_name: 'Jerry Rice', last_name: 'Rice', is_historical: true })
  assert.equal(rows[1].targets, null)
})

test('recentScorerIds keeps players who scored in the window only', () => {
  const rows = [
    { player_id: 'old', season_year: 2004, fantasy_points: 250 },
    { player_id: 'zero', season_year: 2025, fantasy_points: 0 },
    { player_id: 'zero', season_year: 2020, fantasy_points: 90 },
    { player_id: 'now', season_year: 2022, fantasy_points: 0.5 },
    { player_id: 'now', season_year: 2008, fantasy_points: 100 },
    { player_id: 'nil', season_year: 2026, fantasy_points: null },
  ]
  const ids = recentScorerIds(rows, 2022)
  assert.deepEqual([...ids], ['now'])
})
