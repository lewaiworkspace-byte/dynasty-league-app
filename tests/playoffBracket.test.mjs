import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bracketModel, roundsForWeek } from '../app/league/bracketModel.js';

const codes = ['SUK', 'DWS', 'AWF', 'GCS', 'ROO', 'TIT', 'TAA', 'COC', 'CRY', 'SAM'];
function seeds() {
  return codes.map(function (c, i) {
    return { seed: i + 1, team_id: 't' + (i + 1), team_code: c, team_name: c + ' name', wins: 10 - i, losses: 4 + i, ties: 0 };
  });
}
const weeks = [{ week_number: 15 }, { week_number: 16 }, { week_number: 17 }];
function g(week, id, bracket, round, hs, as, extra) {
  return Object.assign({
    season_year: 2026, week_number: week, matchup_id: id, bracket: bracket, round: round, status: 'scheduled',
    home_seed: hs, away_seed: as, home_team_id: 't' + hs, away_team_id: 't' + as,
    home_team: codes[hs - 1] + ' name', away_team: codes[as - 1] + ' name',
    home_code: codes[hs - 1], away_code: codes[as - 1], home_points: null, away_points: null,
    winner_team_id: null, loser_team_id: null, decided_by: null,
  }, extra || {});
}
const wk15 = [
  g(15, 1, 'playoffs', 'wild_card', 3, 6), g(15, 2, 'playoffs', 'wild_card', 4, 5),
  g(15, 3, 'toilet_bowl', 'toilet_round_1', 7, 10), g(15, 4, 'toilet_bowl', 'toilet_round_1', 8, 9),
];

test('no seeds written: no bracket (the preview stays)', function () {
  assert.equal(bracketModel({ seeds: [], games: [], weeks: weeks }, null), null);
  assert.equal(bracketModel(null, null), null);
});

test('Week 15 paired: wild card and Toilet Bowl games, later rounds as slots', function () {
  const b = bracketModel({ seeds: seeds(), games: wk15, weeks: weeks }, 't6');
  assert.deepEqual(b.byes.map(function (r) { return r.code; }), ['SUK', 'DWS']);
  const wc = b.playoffs[0].games;
  assert.equal(wc.length, 2);
  assert.equal(wc[0].href, '/matchups?week=15&box=1');
  assert.equal(wc[0].rows[1].code, 'TIT');
  assert.equal(wc[0].rows[1].mine, true);
  const sf = b.playoffs[1].games;
  assert.deepEqual(sf.map(function (x) { return x.label; }), ['Semifinal', 'Semifinal', '5th-place game']);
  assert.equal(sf[0].rows[0].code, 'SUK');
  assert.equal(sf[0].rows[1].tbd, true);
  assert.equal(sf[0].href, null);
  assert.deepEqual(b.playoffs[2].games.map(function (x) { return x.label; }), ['EDFL Bowl', '3rd-place game']);
  assert.deepEqual(b.toilet[1].games.map(function (x) { return x.label; }), ['Toilet Bowl final', '7th-place game']);
  assert.equal(b.champion, null);
});

test('decided games mark the winner; the bowl winner is champion', function () {
  const done = { status: 'decided' };
  const games = [
    g(15, 1, 'playoffs', 'wild_card', 3, 6, Object.assign({ winner_team_id: 't6', loser_team_id: 't3', decided_by: 'qb' }, done)),
    g(16, 1, 'playoffs', 'semifinal', 1, 6),
    g(17, 1, 'playoffs', 'edfl_bowl', 1, 2, Object.assign({ winner_team_id: 't2', loser_team_id: 't1', decided_by: 'points' }, done)),
  ];
  const b = bracketModel({ seeds: seeds(), games: games, weeks: weeks }, null);
  const wc = b.playoffs[0].games[0];
  assert.equal(wc.rows[1].won, true);
  assert.equal(wc.rows[0].lost, true);
  assert.equal(wc.tiebreak, 'QB');
  assert.equal(b.playoffs[1].games[0].rows[1].code, 'TIT');
  assert.equal(b.champion.code, 'DWS');
});

test('roundsForWeek names each game and carries the database winner', function () {
  const r = roundsForWeek({ games: wk15.concat([g(16, 1, 'playoffs', 'semifinal', 1, 6)]) }, 15);
  assert.equal(Object.keys(r).length, 4);
  assert.equal(r[1].label, 'Wild card');
  assert.equal(r[1].seeds, '3 v 6');
  assert.equal(r[3].bracketName, 'Toilet Bowl');
  assert.equal(r[1].winner, null);
});
