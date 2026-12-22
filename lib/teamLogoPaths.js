import { unstable_cache } from 'next/cache';
import { adminClient } from './supabaseAdmin';

/**
 * WHICH TEAMS HAVE AN UPLOADED LOGO, READ AT MOST ONCE EVERY FIVE MINUTES -- December 22, 2026
 * (audit item 11, Lew's go).
 *
 * /team-logo/<ABBREV> answers one request per disc on a page, and each one asked the database for
 * the same short list. This keeps one copy in Next's data cache for five minutes, the age the
 * browser already allows a logo redirect. setTeamLogo() and resetTeamLogo() clear it by its tag,
 * so an owner's change is read at once.
 *
 * SERVER-ONLY: team_logo_paths() is closed to signed-out callers and a cached function cannot read
 * cookies, so it asks as service_role. It returns public file names and nothing about the viewer.
 * A failed read THROWS, so a failure is never cached.
 */
export const TEAM_LOGO_TAG = 'edfl-team-logo-paths';

export const readTeamLogoPaths = unstable_cache(
  async function () {
    const { data, error } = await adminClient().rpc('team_logo_paths');
    if (error) throw new Error(error.message);
    return data || [];
  },
  ['edfl-team-logo-paths'],
  { revalidate: 300, tags: [TEAM_LOGO_TAG] }
);
