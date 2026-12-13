import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { formatShortDateTime } from '../../lib/formatDate';
import Breadcrumbs from '../../components/Breadcrumbs';
import NotificationPrefsForm from '../../components/NotificationPrefsForm';
import ExplainButton from '../../components/ExplainButton';
import AutoIrForm from '../../components/AutoIrForm';
import OwnerInfoPanel from '../../components/OwnerInfoPanel';
import ThemeToggle from '../../components/ThemeToggle';
import SignOutButton from '../../components/SignOutButton';

export const revalidate = 0;
export const metadata = { title: 'Settings' };

// OCTOBER 17, 2026 (UI test batch 1): "SETTINGS", OPENED FROM THE GEAR IN THE
// TOP BAR. Lewis, October 12: the gear "will link to a settings page that
// owners can set notifications, update their contact information, and chose
// automated options like auto moving players on and off IR" -- which is this
// page's three sections, under the new name. The APPEARANCE switch (light /
// dark) joined it, having left the app bar: the theme follows the phone
// (October 10) and the switch is the override. The Commissioner Portal pill
// sat here too until October 19 (UI test batch 3), when Lewis put it in the
// top bar and only there (components/AppBar.js).

/**
 * OWNER SETTINGS -- /settings. October 4, 2026.
 *
 * One page for the three things an owner sets for himself (commissioner
 * request, October 4 2026): automatic IR moves, how he is notified, and his
 * contact card. Menu: MY TEAM -> Owner Settings. /notifications forwards here.
 *
 * EVERYTHING ON THE PAGE IS THE SIGNED-IN OWNER'S OWN, and each read says so
 * in the database, not here:
 *   my_roster_prefs()        reads auth.uid(); his automation switches and
 *                            his team's last ten automatic moves
 *   my_notification_prefs()  reads auth.uid(); his channels and last notices
 *   owner_directory()        the league directory -- this page keeps only the
 *                            row flagged is_self, and OwnerInfoPanel's default
 *                            editScope ('self') is what lets him edit it
 *
 * The three sections fail separately: a failed read draws its own message in
 * its own section and leaves the other two working. None of them falls back
 * to a default that would look like a real setting.
 *
 * Timestamps are formatted HERE, in Eastern (lib/formatDate.js), and handed to
 * the client forms as labels; neither form formats a date.
 */
export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings'));

  const [rosterRes, notifyRes, dirRes] = await Promise.all([
    supabase.rpc('my_roster_prefs'),
    supabase.rpc('my_notification_prefs'),
    supabase.rpc('owner_directory'),
  ]);

  const rosterPrefs = rosterRes.data;
  const notifyPrefs = notifyRes.data;

  if (!rosterRes.error && !notifyRes.error && !rosterPrefs && !notifyPrefs) {
    return (
      <main className="page">
        <Breadcrumbs trail={[{ label: 'Settings' }]} />
        <h1>Settings</h1>
        <p>Your login is not linked to a team, so there is nothing to set.</p>
        <section id="signout" className="set-section">
          <h2 className="section-heading">Sign out</h2>
          <SignOutButton />
        </section>
      </main>
    );
  }

  const autoRecent = ((rosterPrefs && rosterPrefs.recent) || []).map(function (r) {
    return Object.assign({}, r, { createdLabel: formatShortDateTime(r.created_at) });
  });
  const notifyRecent = ((notifyPrefs && notifyPrefs.recent) || []).map(function (r) {
    return Object.assign({}, r, {
      createdLabel: formatShortDateTime(r.created_at),
      sentLabel: r.sent_at ? formatShortDateTime(r.sent_at) : null,
    });
  });
  const selfRows = (dirRes.data || []).filter(function (r) {
    return r.is_self;
  });

  return (
    <main className="page ntf-page set-page">
      <Breadcrumbs trail={[{ label: 'Settings' }]} />
      <div className="eyebrow">My team</div>
      <h1>Settings</h1>
      <p className="subhead">
        How the app looks, automatic IR moves, how you are warned about fines and poaching, and the
        contact card the league sees.
      </p>

      <nav className="set-nav" aria-label="Settings sections">
        <a href="#appearance">Appearance</a>
        <a href="#roster">Roster automation</a>
        <a href="#notifications">Notifications</a>
        <a href="#contact">Contact info</a>
        <a href="#signout">Sign out</a>
      </nav>

      <section id="appearance" className="set-section">
        <h2 className="section-heading">Appearance</h2>
        <p className="empty-note">
          The app follows your phone&rsquo;s light or dark setting. Pick one here to override it; your
          choice is kept on this device.
        </p>
        <ThemeToggle />
      </section>

      <section id="roster" className="set-section">
        <h2 className="section-heading">Roster automation</h2>
        {rosterRes.error ? (
          <p className="ntf-error">Your roster automation settings could not be read: {rosterRes.error.message}</p>
        ) : (
          <AutoIrForm initial={rosterPrefs} recent={autoRecent} />
        )}
      </section>

      <section id="notifications" className="set-section">
        {/* UI test batch 70 (December 13, 2026; Lewis: "This has too much explanation"):
            the prose that stood here moved behind info icons in NotificationPrefsForm; the
            general lines are behind the one beside this heading. */}
        <div className="edfl-explain-h edfl-explain-host">
          <h2 className="section-heading">Notifications</h2>
          <ExplainButton label="About notifications" title="About notifications">
            <ul>
              <li>
                Every message says what is wrong, how to fix it, the deadline and the fine, with the amounts
                taken from the league&apos;s rules at the moment it is sent.
              </li>
              <li>A warning that could not be delivered within six hours is dropped rather than sent late.</li>
              <li>Tick a box to get that notice that way. Tap a column&apos;s name to tick or untick the whole column.</li>
              <li>Send me a test goes to every channel you have saved.</li>
            </ul>
          </ExplainButton>
        </div>
        {notifyRes.error ? (
          <p className="ntf-error">Your notification settings could not be read: {notifyRes.error.message}</p>
        ) : (
          <NotificationPrefsForm initial={notifyPrefs} recent={notifyRecent} />
        )}
      </section>

      <section id="contact" className="set-section">
        <h2 className="section-heading">Contact info</h2>
        <OwnerInfoPanel rows={selfRows} loadError={dirRes.error ? dirRes.error.message : null} />
      </section>

      {/* UI test batch 38 (November 22, 2026): the team logo in the top bar
          opens this page, so Sign out lives here now (it was the logo's
          pop-up from batch 17). SignOutButton's path is unchanged. */}
      <section id="signout" className="set-section">
        <h2 className="section-heading">Sign out</h2>
        <SignOutButton />
      </section>
    </main>
  );
}
