import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import Breadcrumbs from '../../components/Breadcrumbs';
import { HubTiles } from '../../components/HubTiles';

export const revalidate = 0;
export const metadata = { title: 'Team' };

/**
 * OWNER'S SUITE -- UI test batch 24, November 15, 2026 (Owner's Office since
 * UI test batch 1, October 17, 2026).
 *
 * Lewis (Book design session, 14:53 ET): everything in GM's Office moves into
 * Owner's Office, which is renamed Owner's Suite, and The Book takes GM's
 * Office's place in the office row. So this hub now holds both: first what a
 * general manager does to his roster (GM's Office's tiles, in their order:
 * Your roster, Restructure, Find a trade, All trades, Free agency,
 * Poaching, Waiver wire, Player talks (UI test batch 46, Dec 5, 2026: it replaced the Extend a
 * contract placeholder; /agency) and the Trade block placeholder;
 * Players left for the view row in UI test batch 33),
 * then the money (the five-season cap and cash table, Owner Cash Accounting, the Fifth
 * Year Option, the league's money pages, and the Fines and Revenue estimate
 * placeholders). /gm redirects here.
 *
 * TEAM -- UI test batch 38, November 22, 2026. The top bar's Team tab opens
 * this hub (Lewis's page-map ruling of November 21: the tabs are Players,
 * Team, League, Matchups and EDFL Bets; Owner's Suite as a tab is gone with
 * the office row). Its title, crumb and eyebrow say Team, and a Team overview
 * tile (Team HQ's Overview) leads the first group. The route stays /owner, and
 * /gm still redirects here.
 *
 * A HUB, NOT A SECOND ROSTER OR CAP SHEET. Every figure stays on the page that
 * computes it in the database, and the roster table and its dialogs stay on Team
 * HQ (team-hq.md); this page links there.
 *
 * Gate: login only. A login with no team sees the league-wide pages and an
 * explanation; the observer the same.
 */
export default async function OwnerSuitePage() {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/owner');

  const teamId = viewer.owner && viewer.owner.team_id ? viewer.owner.team_id : null;

  // UI test batch 48, Dec 5, 2026 (Lew: drop the tiles "covered in other
  // areas now"): Your roster left (the top bar's Players tab opens it), Find a
  // trade folded into Trades (its page has "+ Propose a Trade"), Poaching
  // left (Free agency's page, the Players tab's Poachable view and the
  // windows pill open it), Waiver wire left (the Players tab's Waivers view
  // and its "Your claims" link), and the Trade block placeholder left (the
  // player card carries it). Every route is still in lib/siteIndex.js.
  const roster = [];
  if (teamId) {
    roster.push({ href: '/team/' + teamId, label: 'Team overview' });
    roster.push({ href: '/restructure', label: 'Restructure a contract', note: 'Turn salary into signing bonus' });
  }
  roster.push({ href: '/trades', label: 'Trades', note: 'Every trade, and the trade builder' });
  roster.push({ href: '/free-agency', label: 'Free agency', note: 'Open windows, the pool and poaching' });
  if (teamId) roster.push({ href: '/agency', label: 'Player talks', note: 'Requests, extension talks, free-agent bids and conversations' });

  const money = [];
  if (teamId) {
    money.push({ href: '/team/' + teamId + '?tab=money', label: 'Money', note: 'Cap and cash, five seasons' });
    money.push({ href: '/cash', label: 'Owner Cash Accounting', note: 'Ledger, Team and Betting Budgets, five-season cash flow' });
    money.push({ href: '/fifth-year-option', label: 'Fifth Year Option' });
  }
  money.push({ href: '/cap-sheet', label: 'Salary Cap', note: 'Every team' });
  money.push({ href: '/league-finances', label: 'League Finances' });
  money.push({ label: 'Fines', note: 'Coming soon · your fines this season in one place (they are in your cash history today)' });
  money.push({ label: 'Revenue estimate', note: 'To be built' });

  return (
    <main className="page">
      <Breadcrumbs trail={[{ label: 'Team' }]} />
      <p className="eyebrow">Your team</p>
      <h1>Team</h1>
      <p className="subhead">
        Your roster, your cap and your cash. Moves and cuts are on your roster; tap the ••• on any of your players
        for his actions.
      </p>
      {!teamId ? (
        <p className="empty-note">Your login is not linked to a team, so your own roster and money pages are not drawn.</p>
      ) : null}
      <h2 className="section-heading">Roster and players</h2>
      <HubTiles tiles={roster} />
      <h2 className="section-heading" style={{ marginTop: 28 }}>Money</h2>
      <HubTiles tiles={money} />
    </main>
  );
}
