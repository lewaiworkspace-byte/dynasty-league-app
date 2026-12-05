// THE FACES ON A PLAYER ROW -- December 5, 2026.
//
// components/PlayerRow.js draws the Roster tab's face disc, which needs the
// player's Sleeper id (lib/playerHeadshot.js). Most lists' database functions
// return no Sleeper id, so this adds it with ONE filtered read of the players
// the list already holds (chunked at 100 to keep the URL short; never a bare
// select on players -- data-fetching.md).
//
// DECORATION ONLY, SO IT FAILS OPEN: a refused read leaves sleeper_id null and
// the row draws the player's initials, which is also what a player Sleeper has
// no headshot for looks like. It never turns a working list into an error.
//
// withFaces(supabase, rows, idKey) returns new row objects, each with
// sleeper_id added; the rows' order is untouched.

export async function withFaces(supabase, rows, idKey) {
  const key = idKey || 'player_id';
  const list = rows || [];
  const ids = Array.from(
    new Set(
      list
        .map(function (r) {
          return r ? r[key] : null;
        })
        .filter(Boolean)
    )
  );
  const faces = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const res = await supabase
      .from('players')
      .select('id, sleeper_player_id')
      .in('id', ids.slice(i, i + 100));
    if (res.error) break;
    (res.data || []).forEach(function (f) {
      faces.set(f.id, f.sleeper_player_id);
    });
  }
  return list.map(function (r) {
    return Object.assign({}, r, { sleeper_id: (r && faces.get(r[key])) || null });
  });
}
