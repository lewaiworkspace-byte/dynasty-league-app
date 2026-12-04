import { redirect } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import { loadPoachingState } from './actions';
import PoachingBoard from './PoachingBoard';
import Breadcrumbs from '../../components/Breadcrumbs';
import ExplainButton from '../../components/ExplainButton';

// A poach window closes on a wall clock and the board is sealed per viewer --
// never cache.
export const revalidate = 0;
export const metadata = { title: 'Poaching' };

// POACHING -- RULE 5.17. Phase 2D-3, September 19 2026 (ET).
//
// A NEW ROUTE, AND WHY. Until today this was a section inside
// /free-agency's board: a practice-squad table under the free agency pool,
// drawn only while the market was open, plus a poach path threaded through the
// shared offer form. The approved artboard makes it a screen, and the reading
// is better for it -- the first question a poaching screen answers is "who of
// mine is exposed", which a section at the bottom of another market's page
// could never lead with.
//
// LOGIN-GATED, NOT OFFICER-GATED. Any owner may bid on any other team's
// practice squad player, and the holding team may bid to keep him. There is no
// officer control on this screen at all: R-1 puts Preview and Resolve on the
// board that holds the offers, and a poach window sits on /free-agency's board
// with every other live window.
//
// THE REDIRECT IS THE SECOND LINE, NOT THE FIRST. middleware.js closes every
// route but /login, /auth/callback and /api/cron/*, so a new route is shut by
// default and this page could carry no gate at all. It carries one anyway --
// belt and braces, the same as the other thirty (CLAUDE.md).
//
// NOTHING ON THIS PAGE DECIDES WHETHER POACHING IS OPEN. poachable_players
// carries the calendar test as its own flag and the 5.17 calendar row carries
// is_past; both are evaluated in the database at query time. There is no clock
// comparison here and there must not be one.
export default async function PoachingPage({ searchParams }) {
  // /poaching?bid=<player id> was the Players screen's Poach link until Option C
  // (December 3, 2026). The bid is the offer sheet now; an old link lands there.
  const bid = searchParams && typeof searchParams.bid === 'string' ? searchParams.bid : null;
  if (bid && /^[0-9a-f-]{36}$/i.test(bid)) redirect('/players/offer/' + bid);

  // READ-ONLY OBSERVER (October 6, 2026): a registered observer login may read this
  // page as well as an owner. getCurrentViewer() in lib/getCurrentTeamOwner.js says why
  // the gate, and only the gate, widens; every write on the page still refuses it.
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/poaching');

  const [{ data: config }, state] = await Promise.all([
    supabase
      .from('league_config')
      .select('league_short_name, current_season_year')
      .eq('id', true)
      .single(),
    loadPoachingState(),
  ]);

  const season = config?.current_season_year || 2026;
  const leagueName = config?.league_short_name || 'Dynasty League';

  // THE CLOCK, HANDED DOWN RATHER THAN READ TWICE. The instant the server
  // rendered the page seeds the board's clock state, so the server's HTML and
  // the browser's first paint are the same string and there is nothing for
  // React to reconcile. The board replaces it with the browser's own on mount.
  // revalidate = 0, so this is genuinely the instant the reader's request was
  // served. The 2D-2 pattern.
  const nowIso = new Date().toISOString();

  const premium =
    state.ok && state.data.rookiePremium !== null && state.data.rookiePremium !== undefined
      ? Math.round(Number(state.data.rookiePremium) * 100) + '%'
      : null;

  return (
    <main className="page">
      <Breadcrumbs trail={[{ label: 'Poaching' }]} />

      <p className="eyebrow">
        {leagueName} &middot; Market &middot; Rule 5.17
      </p>
      {/* THE RULES, BEHIND THE EXPLAIN ICON (Lewis, December 4, 2026, the same
          treatment as /free-agency): the intro paragraph, the exposure rules and
          the sealed-bid note, combined and simplified. The percentage is
          league_config's (poach_rookie_bid_premium), never a literal. */}
      <div className="edfl-explain-h edfl-explain-host mk-fa-h">
        <h1>Poaching</h1>
        <ExplainButton label="How poaching works" title="How poaching works">
          <ul>
            <li>A bid on another team&apos;s practice squad player opens a sealed 24-hour window. Any team can bid, including the team that holds him, and a tie goes to that team.</li>
            <li>A winning bid puts him on the winner&apos;s active roster.</li>
            <li>On a rookie deal, a rival bid must be worth at least {premium ? premium + ' ' : ''}more than his contract: the floor on his card. A floor of none means no rookie deal, so the best legal bid wins.</li>
            <li>To keep your player once a window opens, bid before it closes. Your own bid isn&apos;t held to the floor.</li>
            <li>Bids are sealed: nobody, the commissioner included, sees who bid or how much until the window resolves.</li>
            <li>You can exempt up to two of your practice squad players (rule 5.17(l)). A player just back from your active roster can&apos;t be poached for 24 hours (rule 5.17(m)).</li>
          </ul>
        </ExplainButton>
      </div>

      {!state.ok && <div className="form-error">{state.message}</div>}

      {state.ok && (
        <>
          <PoachingBoard
            season={season}
            nowIso={nowIso}
            squads={state.data.squads}
            poachingOpen={state.data.poachingOpen}
            opensAt={state.data.opensAt}
            closesAt={state.data.closesAt}
            windowHasOpened={state.data.windowHasOpened}
            windows={state.data.windows}
            myOffers={state.data.myOffers}
            myTeamId={state.data.teamId}
            readOnly={Boolean(viewer.observer)}
          />
        </>
      )}
    </main>
  );
}
