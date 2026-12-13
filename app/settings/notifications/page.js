import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { formatShortDateTime } from '../../../lib/formatDate';
import NotificationPrefsForm from '../../../components/NotificationPrefsForm';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Notifications · Settings' };

/**
 * /settings/notifications -- the notification grid (UI test batch 70) on its own
 * page since batch 74 (December 13, 2026). /notifications redirects here, because
 * every email and DM written since October links to that old address.
 * my_notification_prefs() reads auth.uid(); timestamps are formatted here.
 */
export default async function NotificationSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/notifications'));
  const supabase = await createSupabaseServerClient();
  const res = await supabase.rpc('my_notification_prefs');
  const prefs = res.data;
  const recent = ((prefs && prefs.recent) || []).map(function (r) {
    return Object.assign({}, r, {
      createdLabel: formatShortDateTime(r.created_at),
      sentLabel: r.sent_at ? formatShortDateTime(r.sent_at) : null,
    });
  });
  return (
    <main className="page ntf-page set-page">
      <SettingsHead title="Notifications" explainTitle="About notifications">
        <ul>
          <li>
            Every message says what is wrong, how to fix it, the deadline and the fine, with the amounts
            taken from the league&apos;s rules at the moment it is sent.
          </li>
          <li>A warning that could not be delivered within six hours is dropped rather than sent late.</li>
          <li>Tick a box to get that notice that way. Tap a column&apos;s name to tick or untick the whole column.</li>
          <li>Send me a test goes to every channel you have saved.</li>
        </ul>
      </SettingsHead>
      {res.error ? (
        <p className="ntf-error">Your notification settings could not be read: {res.error.message}</p>
      ) : !prefs ? (
        <p className="empty-note">Your login is not linked to a team, so there is nothing to set.</p>
      ) : (
        <NotificationPrefsForm initial={prefs} recent={recent} />
      )}
    </main>
  );
}
