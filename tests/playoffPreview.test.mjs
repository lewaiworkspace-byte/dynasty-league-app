import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playoffPreview } from '../app/league/leagueModel.js';

function seeds() {
  const codes = ['SUK', 'DWS', 'AWF', 'GCS', 'ROO', 'TIT', 'TAA', 'COC', 'CRY', 'SAM'];
  return codes.map(function (c, i) {
    return { seed: i + 1, team_id: 't' + i, team_code: c, wins: 10 - i, losses: 4 + i, ties: 0,
             points_for: 3000 - i * 20, coin_toss: false, regular_season_final: false };
  });
}

test('live seeds: whole preview follows the live week, points not added twice', function () {
  const p = playoffPreview({ seeds: seeds(), weeks_total: 14, weeks_final: 13, first_playoff_week: 15,
    live_week: 14, seeds_live: true, live_points: [{ team_id: 't6', points: 500 }] }, null);
  assert.equal(p.seedsLive, true);
  assert.equal(p.sub, 'If Week 14 ended now · last week of the season');
  assert.equal(p.race[0].code, 'TIT');
  assert.equal(p.race[1].pf, '2,880.00');
  assert.equal(p.race[0].gap, 'Leads');
  assert.equal(p.wc[0][1].code, 'TIT');
});

test('older read without seeds_live still adds the live points to the race', function () {
  const p = playoffPreview({ seeds: seeds(), weeks_total: 14, weeks_final: 13, first_playoff_week: 15,
    live_week: 14, live_points: [{ team_id: 't6', points: 500 }] }, null);
  assert.equal(p.seedsLive, false);
  assert.equal(p.race[0].code, 'TAA');
  assert.equal(p.sub, 'If the season ended today · 1 week left');
});

test('no live week: unchanged', function () {
  const p = playoffPreview({ seeds: seeds(), weeks_total: 14, weeks_final: 13, first_playoff_week: 15 }, null);
  assert.equal(p.seedsLive, false);
  assert.equal(p.race[0].gap, 'In');
});
