import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getAuthUser } from '../../lib/authUser';
import { getCurrentTeamOwner } from '../../lib/getCurrentTeamOwner';
import Breadcrumbs from '../../components/Breadcrumbs';
import TeamDisc from '../../components/TeamDisc';
import SignOutButton from '../../components/SignOutButton';

export const revalidate = 0;
export const metadata = { title: 'Settings' };

/**
 * SETTINGS -- the menu. UI test batch 74, December 13, 2026.
 *
 * Lewis: "The entire Settings page needs a revamp ... Hide all the explanations
 * behind info icons." He picked option B and iterated it to "B v2" on the
 * options canvas (December 13): a team card, then three short groups, each row
 * opening its own page under /settings, then Sign out.
 *
 *   team card            -> /settings/logo        (his logo, preloaded)
 *   Your team            Notifications, Roster automation, Contact card
 *   The app              Start page, Appearance, Devices and sign-in,
 *                        Add EDFL to your home screen (/install)
 *   More                 Connect an AI (moved from Data Center),
 *                        Help and feedback (moved from League Office)
 *
 * Notifications is first (Lewis). This page reads only what its rows print:
 * the owner's team (name, abbrev) and his start page. Each sub-page reads its
 * own data and fails on its own. Before batch 74 this was one long page of
 * five sections (October 4 - December 13, 2026).
 */
const START_LABELS = { league: 'League', team: 'Team', matchups: 'Matchups', players: 'Players' };

function Row({ href, label, sub, external }) {
  return (
    <a className="set-item set-item-link" href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener' : undefined}>
      <span className="set-item-main">
        <span className="set-item-label">{label}</span>
        {sub ? <span className="set-item-sub">{sub}</span> : null}
      </span>
      <svg className="set-item-chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 3.5L10.5 8 6 12.5" />
      </svg>
    </a>
  );
}

export default async function SettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings'));

  const owner = await getCurrentTeamOwner();
  const supabase = await createSupabaseServerClient();
  const [teamRes, startRes] = await Promise.all([
    owner && owner.team_id
      ? supabase.from('teams').select('name, abbrev').eq('id', owner.team_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    owner ? supabase.rpc('my_start_page') : Promise.resolve({ data: null, error: null }),
  ]);
  const team = teamRes.data;
  const start = typeof startRes.data === 'string' ? START_LABELS[startRes.data] : null;

  return (
    <main className="page set-page set-menu">
      <Breadcrumbs trail={[{ label: 'Settings' }]} />
      <h1>Settings</h1>

      {team ? (
        <a className="set-team" href="/settings/logo">
          <TeamDisc abbrev={team.abbrev} className="set-team-disc" />
          <span className="set-item-main">
            <span className="set-team-name">{team.name}</span>
            <span className="set-item-sub">Change team logo</span>
          </span>
          <svg className="set-item-chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 3.5L10.5 8 6 12.5" />
          </svg>
        </a>
      ) : (
        <p className="empty-note">Your login is not linked to a team, so only the app settings are here.</p>
      )}

      {owner ? (
        <>
          <h2 className="set-group">Your team</h2>
          <div className="set-list">
            <Row href="/settings/notifications" label="Notifications" sub="Email, Discord and phone" />
            <Row href="/settings/roster" label="Roster automation" sub="Automatic IR moves" />
            <Row href="/settings/contact" label="Contact card" sub="What the league sees, and your time zone" />
          </div>
        </>
      ) : null}

      <h2 className="set-group">The app</h2>
      <div className="set-list">
        {owner ? <Row href="/settings/start" label="Start page" sub={start || 'League'} /> : null}
        <Row href="/settings/appearance" label="Appearance" sub="Auto, Light or Dark" />
        <Row href="/settings/devices" label="Devices and sign-in" sub="Phone alerts and signing out" />
        <Row href="/install" label="Add EDFL to your home screen" sub="Open it like an app" />
      </div>

      <h2 className="set-group">More</h2>
      <div className="set-list">
        {owner ? <Row href="/settings/ai" label="Connect an AI" sub="Claude, ChatGPT, Gemini or Grok" /> : null}
        {/* Lewis, December 14, 2026: "Move the data center link to the Settings
            page, under Connect an AI." Any login may open /data, so no owner gate. */}
        <Row href="/data" label="Data Center" sub="Briefing pack and downloads" />
        <Row href="/settings/help" label="Help and feedback" sub="Guides, the Rule Book, tell us what to fix" />
      </div>

      {/* UI test batch 38 (November 22, 2026): the team logo in the top bar
          opens this page, so Sign out lives here. SignOutButton is unchanged. */}
      <div className="set-signout">
        <SignOutButton />
      </div>
    </main>
  );
}
