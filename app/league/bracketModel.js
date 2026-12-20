/**
 * THE PLAYOFF BRACKET (Lewis, December 16, 2026: "Need to build the playoff
 * brackets and matchups in the app ... I don't intend to use Sleeper next
 * season to produce the schedule").
 *
 * Shapes the 'bracket' part of edfl_league_page_reads and
 * edfl_matchups_page_reads (migration matchups_03_playoff_weeks): the season's
 * league_playoff_bracket rows, the written playoff_seeds and the playoff
 * weeks. The database decides everything: edfl_playoff_bracket_advance seeds,
 * pairs each week, settles each game (tie-breaks included) and writes the
 * winner. This file only places those games in their slots and names the
 * slots a later week has not filled yet ("Wild card winner"); it never works
 * out who plays whom.
 *
 * Returns null while no seeds are written (the regular season is not final):
 * the League tab keeps the Playoff Preview until then.
 */

export const ROUND_NAMES = {
  wild_card: 'Wild card',
  semifinal: 'Semifinal',
  fifth_place: '5th-place game',
  edfl_bowl: 'EDFL Bowl',
  consolation: '3rd-place game',
  toilet_round_1: 'Toilet Bowl round 1',
  toilet_final: 'Toilet Bowl final',
  seventh_place: '7th-place game',
};

export const BRACKET_NAMES = { playoffs: 'Playoffs', toilet_bowl: 'Toilet Bowl' };

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function pts2(v) {
  const n = num(v);
  if (n === null) return null;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// One side of a game the database has paired.
function side(g, which, seedsByTeam, myTeamId) {
  const id = g[which + '_team_id'];
  const s = seedsByTeam[id] || {};
  const decided = g.status === 'decided' && g.winner_team_id;
  // The final score once the game is decided; until then the live score from
  // team_week_scores (home_live_points, migration matchups_06_bracket_live_scores),
  // the same number the Matchups tab shows.
  const final = num(g[which + '_points']);
  const live = num(g[which + '_live_points']);
  return {
    team_id: id,
    seed: g[which + '_seed'],
    code: g[which + '_code'] || s.team_code || '',
    name: g[which + '_team'] || s.team_name || '',
    points: pts2(final !== null ? final : live),
    won: Boolean(decided && g.winner_team_id === id),
    lost: Boolean(decided && g.loser_team_id === id),
    mine: myTeamId !== null && myTeamId !== undefined && id === myTeamId,
    tbd: false,
  };
}

function tbdSide(label) {
  return { team_id: null, seed: null, code: '', name: label, points: null, won: false, lost: false, mine: false, tbd: true };
}

function seedSide(seed, seedsBySeed, myTeamId) {
  const s = seedsBySeed[seed];
  if (!s) return tbdSide('Seed ' + seed);
  return {
    team_id: s.team_id, seed: seed, code: s.team_code || '', name: s.team_name || s.team_code || '',
    points: null, won: false, lost: false,
    mine: myTeamId !== null && myTeamId !== undefined && s.team_id === myTeamId, tbd: false,
  };
}

// While a game is not decided, mark the side ahead on points (leading).
function rowsWithLead(g, rows) {
  if (g.status === 'decided') return rows;
  const a = num(g.home_points !== null && g.home_points !== undefined ? g.home_points : g.home_live_points);
  const b = num(g.away_points !== null && g.away_points !== undefined ? g.away_points : g.away_live_points);
  if (a === null || b === null || a === b) return rows;
  rows[a > b ? 0 : 1].leading = true;
  return rows;
}

function gameOf(g, seedsByTeam, myTeamId) {
  return {
    key: g.week_number + '-' + g.matchup_id,
    week: g.week_number,
    id: g.matchup_id,
    round: g.round,
    label: ROUND_NAMES[g.round] || g.round,
    status: g.status,
    awaitingToss: g.status === 'awaiting_coin_toss',
    tiebreak: g.decided_by && g.decided_by !== 'points' ? String(g.decided_by).toUpperCase() : null,
    href: '/matchups?week=' + g.week_number + '&box=' + g.matchup_id,
    rows: rowsWithLead(g, [side(g, 'home', seedsByTeam, myTeamId), side(g, 'away', seedsByTeam, myTeamId)]),
  };
}

function placeholder(key, week, round, rows) {
  return {
    key: key, week: week, id: null, round: round, label: ROUND_NAMES[round] || round,
    status: 'unpaired', awaitingToss: false, tiebreak: null, href: null, rows: rows,
  };
}

export function bracketModel(data, myTeamId) {
  if (!data || !Array.isArray(data.seeds) || data.seeds.length === 0) return null;
  const games = Array.isArray(data.games) ? data.games : [];
  const weeks = (Array.isArray(data.weeks) ? data.weeks : [])
    .map(function (w) { return w.week_number; })
    .sort(function (a, b) { return a - b; });
  if (weeks.length < 3) return null;
  const w1 = weeks[0];
  const w2 = weeks[1];
  const w3 = weeks[2];

  const seedsBySeed = {};
  const seedsByTeam = {};
  data.seeds.forEach(function (s) {
    seedsBySeed[s.seed] = s;
    seedsByTeam[s.team_id] = s;
  });

  function find(week, round) {
    return games
      .filter(function (g) { return g.week_number === week && g.round === round; })
      .sort(function (a, b) { return a.matchup_id - b.matchup_id; })
      .map(function (g) { return gameOf(g, seedsByTeam, myTeamId); });
  }
  // The games of a round, or as many unpaired slots as the round holds.
  function slots(week, round, n, make) {
    const got = find(week, round);
    if (got.length > 0) return got;
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(make(i));
    return out;
  }

  const wc = slots(w1, 'wild_card', 2, function (i) {
    const pair = i === 0 ? [3, 6] : [4, 5];
    return placeholder('wc' + i, w1, 'wild_card', [seedSide(pair[0], seedsBySeed, myTeamId), seedSide(pair[1], seedsBySeed, myTeamId)]);
  });
  const semis = slots(w2, 'semifinal', 2, function (i) {
    return placeholder('sf' + i, w2, 'semifinal', [seedSide(i + 1, seedsBySeed, myTeamId), tbdSide('Wild card winner')]);
  });
  const fifth = slots(w2, 'fifth_place', 1, function () {
    return placeholder('p5', w2, 'fifth_place', [tbdSide('Wild card loser'), tbdSide('Wild card loser')]);
  });
  const bowl = slots(w3, 'edfl_bowl', 1, function () {
    return placeholder('bowl', w3, 'edfl_bowl', [tbdSide('Semifinal winner'), tbdSide('Semifinal winner')]);
  });
  const third = slots(w3, 'consolation', 1, function () {
    return placeholder('p3', w3, 'consolation', [tbdSide('Semifinal loser'), tbdSide('Semifinal loser')]);
  });
  const tb1 = slots(w1, 'toilet_round_1', 2, function (i) {
    const pair = i === 0 ? [7, 10] : [8, 9];
    return placeholder('tb' + i, w1, 'toilet_round_1', [seedSide(pair[0], seedsBySeed, myTeamId), seedSide(pair[1], seedsBySeed, myTeamId)]);
  });
  const tbFinal = slots(w2, 'toilet_final', 1, function () {
    return placeholder('tbf', w2, 'toilet_final', [tbdSide('Round 1 loser'), tbdSide('Round 1 loser')]);
  });
  const seventh = slots(w2, 'seventh_place', 1, function () {
    return placeholder('p7', w2, 'seventh_place', [tbdSide('Round 1 winner'), tbdSide('Round 1 winner')]);
  });

  const byes = [seedSide(1, seedsBySeed, myTeamId), seedSide(2, seedsBySeed, myTeamId)];

  // The EDFL Bowl winner, once the database has decided it.
  const bowlGame = bowl[0];
  const champ = bowlGame && bowlGame.status === 'decided'
    ? bowlGame.rows.find(function (r) { return r.won; }) || null
    : null;

  return {
    weeks: { w1: w1, w2: w2, w3: w3 },
    byes: byes,
    playoffs: [
      { key: 'r1', title: 'Wild card', week: w1, games: wc },
      { key: 'r2', title: 'Semifinals', week: w2, games: semis.concat(fifth) },
      { key: 'r3', title: 'EDFL Bowl', week: w3, games: bowl.concat(third) },
    ],
    toilet: [
      { key: 't1', title: 'Round 1', week: w1, games: tb1 },
      { key: 't2', title: 'Final', week: w2, games: tbFinal.concat(seventh) },
    ],
    champion: champ,
  };
}

/**
 * The round of each game in one week, for the Matchups tab: matchup_id ->
 * { label, bracket, seeds, winner }. The winner is the database's (it holds
 * the RB 9.2(k) tie-break), so a tied playoff game still shows who advanced.
 */
export function roundsForWeek(data, week) {
  const out = {};
  if (!data || !Array.isArray(data.games)) return out;
  data.games.forEach(function (g) {
    if (g.week_number !== week) return;
    out[g.matchup_id] = {
      label: ROUND_NAMES[g.round] || g.round,
      bracket: g.bracket,
      bracketName: BRACKET_NAMES[g.bracket] || g.bracket,
      seeds: g.home_seed && g.away_seed ? g.home_seed + ' v ' + g.away_seed : null,
      winner: g.status === 'decided' ? g.winner_team_id || null : null,
      tiebreak: g.decided_by && g.decided_by !== 'points' ? String(g.decided_by).toUpperCase() : null,
    };
  });
  return out;
}
