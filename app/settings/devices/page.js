import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { formatShortDateTime } from '../../../lib/formatDate';
import SignOutButton from '../../../components/SignOutButton';
import SignOutEverywhereButton from '../../../components/SignOutEverywhereButton';
import ExplainButton from '../../../components/ExplainButton';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Devices and sign-in · Settings' };

/**
 * /settings/devices -- UI test batch 74 (December 13, 2026; Lewis liked
 * "Devices and sign-in" on the options canvas). The devices that get phone
 * alerts (my_notification_prefs().push_devices; turned on and off on the
 * Notifications page, where the browser's permission is asked), then sign out
 * here or on every device.
 */
export default async function DevicesSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/devices'));
  const supabase = await createSupabaseServerClient();
  const res = await supabase.rpc('my_notification_prefs');
  const devices = (res.data && Array.isArray(res.data.push_devices) ? res.data.push_devices : []);
  return (
    <main className="page set-page">
      <SettingsHead title="Devices and sign-in" />

      <h2 className="set-group">Phone alerts</h2>
      {res.error ? (
        <p className="ntf-error">Your devices could not be read: {res.error.message}</p>
      ) : (
        <div className="set-list">
          {devices.length === 0 ? (
            <div className="set-item">
              <span className="set-item-main">
                <span className="set-item-label">No device gets phone alerts</span>
              </span>
            </div>
          ) : (
            devices.map(function (d) {
              return (
                <div className="set-item" key={d.endpoint}>
                  <span className="set-item-main">
                    <span className="set-item-label">{d.label || 'A device'}</span>
                    <span className="set-item-sub">
                      Added {formatShortDateTime(d.created_at)}
                      {d.last_ok_at ? ' · last alert ' + formatShortDateTime(d.last_ok_at) : ''}
                    </span>
                  </span>
                </div>
              );
            })
          )}
          <a className="set-item set-item-link" href="/settings/notifications">
            <span className="set-item-main">
              <span className="set-item-label">Turn phone alerts on or off</span>
              <span className="set-item-sub">On the Notifications page</span>
            </span>
          </a>
        </div>
      )}

      <h2 className="set-group">Sign-in</h2>
      <div className="set-list">
        <div className="set-item">
          <span className="set-item-main">
            <span className="set-item-label">This device</span>
          </span>
          <SignOutButton />
        </div>
        <div className="set-item edfl-explain-host">
          <span className="set-item-main">
            <span className="set-item-label">Every device</span>
          </span>
          <ExplainButton label="About signing out everywhere" title="Sign out everywhere">
            <p>
              Ends your sign-in on every phone and computer, this one included. Use it if you signed in
              on a borrowed device or lost one. Phone alerts keep coming until you turn them off.
            </p>
          </ExplainButton>
          <SignOutEverywhereButton />
        </div>
      </div>
    </main>
  );
}
