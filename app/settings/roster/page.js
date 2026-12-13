import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { formatShortDateTime } from '../../../lib/formatDate';
import AutoIrForm from '../../../components/AutoIrForm';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Roster automation · Settings' };

/**
 * /settings/roster -- automatic IR moves (rulings AI-1, AI-2, October 4, 2026)
 * on their own page since UI test batch 74. my_roster_prefs() reads auth.uid():
 * his two switches and his team's last ten automatic moves.
 */
export default async function RosterSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/roster'));
  const supabase = await createSupabaseServerClient();
  const res = await supabase.rpc('my_roster_prefs');
  const prefs = res.data;
  const recent = ((prefs && prefs.recent) || []).map(function (r) {
    return Object.assign({}, r, { createdLabel: formatShortDateTime(r.created_at) });
  });
  return (
    <main className="page ntf-page set-page">
      <SettingsHead title="Roster automation" />
      {res.error ? (
        <p className="ntf-error">Your roster automation settings could not be read: {res.error.message}</p>
      ) : !prefs ? (
        <p className="empty-note">Your login is not linked to a team, so there is nothing to set.</p>
      ) : (
        <AutoIrForm initial={prefs} recent={recent} />
      )}
    </main>
  );
}
