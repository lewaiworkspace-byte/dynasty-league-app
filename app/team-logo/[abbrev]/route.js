import { NextResponse } from 'next/server';
import { readTeamLogoPaths } from '../../../lib/teamLogoPaths';

/**
 * /team-logo/<ABBREV> -- the team's logo, wherever it lives. UI test batch 74,
 * December 13, 2026 (Lewis: "add a section to change your team logo and
 * automatically load each owner's current logo").
 *
 * components/TeamDisc.js points every disc here. An owner's uploaded logo is a
 * public object in the team-logos Storage bucket, named by teams.logo_path
 * (team_logo_paths() lists the teams that have one); a team without one keeps
 * the league's file, public/team-logos/<ABBREV>.webp. Either way this answers
 * with a redirect, so the browser fetches the picture itself and a missing
 * file still draws the tri-graph underneath (TeamDisc's background trick).
 *
 * Gated by middleware.js like every page (discs appear only to signed-in
 * readers). A failed read falls back to the league's file, never to nothing.
 * The list of uploads is kept on the server for five minutes (lib/teamLogoPaths.js,
 * December 22, 2026) and cleared when an owner changes a logo.
 * Cached privately for five minutes: a new logo shows on the owner's other
 * pages within that time; the Settings page itself adds a cache-buster.
 */
const SAFE = /^[A-Z0-9]{2,5}$/;

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const abbrev = String((params && params.abbrev) || '').trim().toUpperCase();
  const fallback = new URL('/team-logos/' + (SAFE.test(abbrev) ? abbrev : 'NONE') + '.webp', request.url);
  let target = fallback;
  if (SAFE.test(abbrev)) {
    try {
      const row = (await readTeamLogoPaths()).find(function (r) {
        return r && r.abbrev === abbrev && r.logo_path;
      });
      if (row) {
        target = new URL(
          '/storage/v1/object/public/team-logos/' +
            String(row.logo_path)
              .split('/')
              .map(encodeURIComponent)
              .join('/'),
          process.env.NEXT_PUBLIC_SUPABASE_URL
        );
      }
    } catch (e) {
      target = fallback;
    }
  }
  const res = NextResponse.redirect(target, 302);
  res.headers.set('Cache-Control', 'private, max-age=300');
  return res;
}
