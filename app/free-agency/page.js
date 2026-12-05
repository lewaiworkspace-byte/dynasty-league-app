import { redirect } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { formatDate, formatDateTime } from '../../lib/formatDate';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import { loadFreeAgencyState } from './actions';
import FreeAgencyBoard from './FreeAgencyBoard';
import Breadcrumbs from '../../components/Breadcrumbs';
import ExplainButton from '../../components/ExplainButton';

// Windows close on a wall clock and the board is sealed per viewer -- never cache.
export const revalidate = 0;
export const metadata = { title: 'Free agency' };

// IN-SEASON FREE AGENCY.
//
// LOGIN-GATED, NOT OFFICER-GATED. Any owner may open a window and offer into
// one. Only Resolve is the commissioner's (FA-8), and the database gates that
// independently.
//
// WHY THIS PAGE SHOWS SO LITTLE DURING A WINDOW. FA-3: nobody sees any offer's
// terms or who made them until the window resolves -- including the
// commissioner. The board shows a contested flag and nothing else,
// deliberately: FA-D ruled that even a COUNT leaks too much in a ten-team
// league. RLS on free_agent_offers is what actually enforces this, so there is
// nothing here that could accidentally widen it.
//
// POACHING LEFT THIS PAGE IN 2D-3 (September 19 2026, ET). It is /poaching
// now, per the approved artboards, and the board below still lists a live
// poach window with every other one -- a poach window IS a free agency window.
// What moved is the practice-squad list and the bid's entry point, which
// belong with the screen that answers "who is exposed".
//
// THE TITLE IS "Free agency" AGAIN, not "Free agency and poaching".
export default async function FreeAgencyPage({ searchParams }) {
  // READ-ONLY OBSERVER (October 6, 2026): a registered observer login may read this
  // page as well as an owner. getCurrentViewer() in lib/getCurrentTeamOwner.js says why
  // the gate, and only the gate, widens; every write on the page still refuses it.
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/free-agency');

  // /free-agency?offer=<player id> was the Players screen's Offer link until
  // Option C (December 3, 2026). The offer is the offer sheet now; an old link
  // lands there.
  const offerParam = searchParams && typeof searchParams.offer === 'string' ? searchParams.offer : null;
  if (offerParam && /^[0-9a-f-]{36}$/i.test(offerParam)) redirect('/players/offer/' + offerParam);

  // THE CALENDAR READ NO LONGER WAITS FOR THE BOARD (December 3, 2026). It
  // needs only the season, so it chains off the config read and the pair runs
  // beside the board's reads instead of after them.
  //
  // When free agency opens, and when it shuts. 5.14(a) is published only when
  // the commissioner has opened the market early; otherwise the In-Season
  // boundary governs.
  const configAndMarks = supabase
    .from('league_config')
    .select('league_short_name, current_season_year')
    .eq('id', true)
    .single()
    .then(async function (res) {
      const yr = res.data?.current_season_year || 2026;
      const m = await supabase
        .from('league_calendar_events')
        .select('rule_ref, starts_at, title')
        .eq('season_year', yr)
        .in('rule_ref', ['5.14(a)', '1.4(c)', '9.1(b)'])
        .order('starts_at', { ascending: true });
      return { config: res.data, marks: m.data };
    });
  const [{ config, marks }, state] = await Promise.all([configAndMarks, loadFreeAgencyState()]);

  const season = config?.current_season_year || 2026;
  const leagueName = config?.league_short_name || 'Dynasty League';

  const rows = marks || [];
  const pick = function (ref) {
    const hit = rows.find(function (r) { return r.rule_ref === ref; });
    return hit ? hit.starts_at : null;
  };
  const opensAt = pick('5.14(a)') || pick('1.4(c)');
  const closesAt = pick('9.1(b)');
  const isOpen = Boolean(opensAt) && new Date(opensAt).getTime() <= Date.now()
    && (!closesAt || new Date(closesAt).getTime() > Date.now());

  // THE CLOCK, HANDED DOWN RATHER THAN READ TWICE. The instant the server
  // rendered the page seeds the board's clock state, so the server's HTML and
  // the browser's first paint are the same string and there is nothing for
  // React to reconcile. A server component reading Date.now() is correct --
  // it never hydrates (CLAUDE.md). revalidate = 0, so this is genuinely the
  // instant the reader's request was served.
  const nowIso = new Date().toISOString();

  return (
    <main className="page">
      <Breadcrumbs trail={[{ label: 'Free Agency' }]} />

      <p className="eyebrow">
        {leagueName} &middot; Market &middot; {season}
      </p>
      {/* THE RULES, BEHIND THE EXPLAIN ICON (Lewis, December 4, 2026: "Combine the
          language in boxes 1 and 3 and reduce it into a simpler explanation. Then hide
          that information behind an info icon beside 'Free Agency'. Delete box 2
          completely"). Box 1 was this page's subhead, box 3 the board's sealed-offers
          note, box 2 the one-time "opened early" banner. ui-patterns.md: an
          explanation lives in the icon's card, never as a paragraph on the page. */}
      <div className="edfl-explain-h edfl-explain-host mk-fa-h">
        <h1>Free Agency</h1>
        <ExplainButton label="How free agency works" title="How free agency works">
          <ul>
            <li>Offer on any player without a contract. The first offer opens a 24-hour window, and any team can offer until it closes.</li>
            <li>The highest total PPV wins. The earliest offer breaks a tie.</li>
            <li>Offers are sealed: nobody, the commissioner included, sees who offered or how much until the window closes, or who opened it until it resolves.</li>
            <li>Contested means another team has offered too. How many is never shown.</li>
            <li>You can&apos;t withdraw or lower an offer, only replace it with a higher one before the window closes (Rule 5.14(d)).</li>
          </ul>
        </ExplainButton>
      </div>

      {!state.ok && <div className="form-error">{state.message}</div>}

      {state.ok && !isOpen && (
        <p className="empty-note">
          Free agency is not open.
          {opensAt
            ? ' It opens ' + formatDateTime(opensAt) + '.'
            : ''}
        </p>
      )}


      {/*
        Gated on the database's own is_past, not on a clock here -- the same
        boolean that decides whether the board draws its FIRST OFFER WINS tags,
        so the notice and the tags cannot disagree. Fails closed with them.
      */}
      {state.ok && isOpen && state.data.firstOfferExemptionActive && state.data.firstOfferUntil && (
        <p className="form-notice">
          Until midnight ET on{' '}
          {formatDate(state.data.firstOfferUntil)}, a player who has never held an EDFL
          contract is exempt from the 24-hour window:
          the first valid offer signs him on the spot. Players who have held a contract go to
          a window as normal.
        </p>
      )}

      {state.ok && (
        <FreeAgencyBoard
          season={season}
          nowIso={nowIso}
          board={state.data.board}
          resolved={state.data.resolved}
          myOffers={state.data.myOffers}
          myTeamId={state.data.teamId}
          canResolve={state.data.canResolve}
          isOpen={isOpen}
          readOnly={Boolean(viewer.observer)}
        />
      )}
    </main>
  );
}
