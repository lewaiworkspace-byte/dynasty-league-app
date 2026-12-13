import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { getCurrentTeamOwner } from '../../../lib/getCurrentTeamOwner';
import TeamLogoForm from '../../../components/TeamLogoForm';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Team logo · Settings' };

/** /settings/logo -- the owner's team logo (UI test batch 74). See TeamLogoForm.js. */
export default async function LogoSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/logo'));
  const owner = await getCurrentTeamOwner();
  if (!owner || !owner.team_id) {
    return (
      <main className="page set-page">
        <SettingsHead title="Team logo" />
        <p className="empty-note">Your login is not linked to a team, so there is no logo to change.</p>
      </main>
    );
  }
  const supabase = await createSupabaseServerClient();
  const [teamRes, pathsRes] = await Promise.all([
    supabase.from('teams').select('name, abbrev').eq('id', owner.team_id).maybeSingle(),
    supabase.rpc('team_logo_paths'),
  ]);
  const team = teamRes.data;
  if (teamRes.error || !team) {
    return (
      <main className="page set-page">
        <SettingsHead title="Team logo" />
        <p className="ntf-error">Your team could not be read{teamRes.error ? ': ' + teamRes.error.message : '.'}</p>
      </main>
    );
  }
  const hasCustom = (pathsRes.data || []).some(function (r) {
    return r.abbrev === team.abbrev;
  });
  return (
    <main className="page set-page">
      <SettingsHead title="Team logo" explainTitle="Team logo">
        <p>
          Shown everywhere {team.name} appears. A square PNG, JPEG or WebP picture under 1 MB works best;
          it is cut to a circle. You can go back to the league&apos;s logo at any time.
        </p>
      </SettingsHead>
      <TeamLogoForm teamId={owner.team_id} abbrev={team.abbrev} hasCustom={hasCustom} />
    </main>
  );
}
