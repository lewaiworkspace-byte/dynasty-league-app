import test from 'node:test'
import assert from 'node:assert/strict'
import { unpackStats } from '../lib/statsPack.js'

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
