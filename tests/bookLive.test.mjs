import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveLine, parlayLive } from '../app/book/bookFormat.js';

// Shapes copied from a rolled-back run of book_11_live_status on the live database (Week 14, 2026).
const teams = { h: { abbrev: 'SUK' }, a: { abbrev: 'GCS' } };

test('a spread leg reads score, projection and margin, inked by the database call', function () {
  const leg = { kind: 'game', market: 'spread', pick_team_id: 'h', home_team_id: 'h', away_team_id: 'a', line_value: -14.5,
    live: { pick_pts: 238.2, opp_pts: 222.92, pick_proj: 248.62, opp_proj: 228.27, value: 0.78, proj: 5.85, final: false, tracking: 'won' } };
  const r = liveLine(leg, teams);
  assert.equal(r.tone, 'pos');
  assert.equal(r.text, 'SUK 238.20 – GCS 222.92 · proj 248.62–228.27 · +5.85 vs spread');
});

test('a losing moneyline on the away side is red and names the picked team first', function () {
  const leg = { kind: 'game', market: 'moneyline', pick_team_id: 'a', home_team_id: 'h', away_team_id: 'a',
    live: { pick_pts: 158.38, opp_pts: 240.23, pick_proj: 202.48, opp_proj: 240.23, value: -81.85, proj: -37.75, final: false, tracking: 'lost' } };
  const r = liveLine(leg, teams);
  assert.equal(r.tone, 'neg');
  assert.equal(r.text, 'GCS 158.38 – SUK 240.23 · proj 202.48–240.23');
});

test('a team total and a finished player leg', function () {
  const tot = { kind: 'game', market: 'home_total', side: 'under', home_team_id: 'h', away_team_id: 'a', line_value: 244.5,
    live: { value: 240.23, proj: 240.23, final: false, tracking: 'won' } };
  assert.equal(liveLine(tot, teams).text, 'SUK 240.23 · proj 240.23 vs 244.5');
  const prop = { kind: 'prop', market: 'points', side: 'under', line_value: 53.5, live: { value: 59.72, proj: 59.72, final: true, tracking: 'lost' } };
  const r = liveLine(prop, teams);
  assert.equal(r.tone, 'neg');
  assert.match(r.text, /^Final 59\.7 /);
});

test('no live object draws no line; a parlay counts legs on track', function () {
  assert.equal(liveLine({ kind: 'game', market: 'spread' }, teams), null);
  const p = parlayLive([{ live: { tracking: 'won' } }, { live: { tracking: 'lost' } }, { live: null }]);
  assert.deepEqual(p, { tone: 'neg', text: '1 of 2 legs on track · 1 off' });
});
