import { getCurrentViewer } from '../../../lib/getCurrentTeamOwner';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import PoachAlert from '../../../components/PoachAlert';
import OptionAlert from '../../../components/OptionAlert';
import TeamCapSheet from './TeamCapSheet';
import Breadcrumbs from '../../../components/Breadcrumbs';
import { DesignatedCuts } from '../../waivers/WaiverBoard';
import { formatRoom } from '../../../lib/formatMoney';
import { EASTERN_TIME_ZONE } from '../../../lib/formatDate';
import { nextScheduledWaiverRun, waiverPriorityArgs } from '../../../lib/waiverPriority';

export const revalidate = 0;

const CONTRACT_TYPE_LABELS = {
  rookie: 'Rookie',
  fifth_year_option: '5th Year Option',
  veteran_free_agent: 'Veteran Free Agent',
  practice_squad: 'Practice Squad',
  franchise_tag_exclusive: 'Franchise Tag (Exclusive)',
  franchise_tag_non_exclusive: 'Franchise Tag (Non-Exclusive)',
  transition_tag: 'Transition Tag',
};

// THE CONTRACT MARKER, rule R-10 as it shipped in 2A. Colour on a roster row
// says what KIND of contract it is, and it marks the EXCEPTIONS: a rookie deal
// is teal, a practice squad deal is dimmed and dashed, and veteran free agency
// -- the majority of every roster -- is left alone. The three-colour version
// borrowed --c-cap and --c-ppv, and a currency colour means one thing
// everywhere (CLAUDE.md, CSS conventions).
//
// Keyed on contract_type, which is the contract's own kind. It is NOT
// roster_status: a practice-squad CONTRACT and a player sitting on the taxi
// squad this week are two different facts, and the roster table already shows
// the second one as its own tag beside the name.
//
// Anything not named here is unmarked. That is deliberate rather than a gap --
// the tags and the fifth-year option are neither of the two exceptions.
const CONTRACT_MARKER = {
  rookie: 'ct-rookie',
  practice_squad: 'ct-practice',
};

// THE GRID SPANS EVERY SEASON THE TEAM HAS MONEY IN, NEVER FEWER THAN FIVE
// (September 16, 2026). This was a flat HORIZON = 5, and void acceleration can
// land a real charge one season past a contract's last void year -- a 2031
// charge on a grid that stopped at 2030 was simply not shown. The span is now
// read from team_cap_by_season, which carries every season a contract or a
// dead-money event touches. MAX_SEASONS is a guard against a runaway row, not a
// rule: no contract shape today reaches it.
const MIN_SEASONS = 5;
const MAX_SEASONS = 10;

// How many rows the Overview's Coming up list shows. Small on purpose: the
// Overview is a glance, and the list has a full page behind it. (The second
// list, Recent moves, left the Overview on November 11, 2026, UI test batch 7:
// Lewis, "Drop 'Your recent moves' from the Home Page". /transactions carries
// every move.)
const COMING_UP_ROWS = 4;

// The error every part carries when edfl_team_page_reads fails as a whole
// (UI test batch 45). Each box prints it after its own "could not be loaded:".
// The real database message goes to the server log, not to the owner.
const READ_FAILED = { message: 'the database did not answer in time — reload the page in a moment' };

// A calendar entry's `detail` is a full paragraph of rule text -- the poaching
// window's runs to 700 characters. The Overview shows the first sentence's
// worth and sends the reader to /calendar for the rest. Cut on a word boundary
// so the tail never reads as a typo.
// "Wed, Sep 23 · 12:00 AM ET", the shape league_calendar's own day_label and
// time_label already come in. The waiver run is the one instant on the Coming
// Up list that does NOT come from that view -- waiver_runs holds a raw
// timestamptz -- and a list where one row reads "Sep 23, 12:00 AM ET" among
// three that read "Tue, Sep 22 · 12:00 AM ET" looks like a bug.
//
// The zone is pinned to the imported constant rather than repeated, and this
// runs in a Server Component, which never hydrates. lib/formatDate.js has no
// export of this exact shape and this is its only caller, so it is not worth a
// second one there yet; if a third surface wants it, move it.
function etWhen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-US', {
    timeZone: EASTERN_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const time = d.toLocaleTimeString('en-US', {
    timeZone: EASTERN_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
  return day + ' · ' + time + ' ET';
}

function firstLine(text, max) {
  if (!text) return null;
  const flat = String(text).replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > 40 ? cut.slice(0, space) : cut) + '…';
}

// "3rd", "11th", "22nd". The RECORD tile shows the rank alone, with no
// denominator: ui-patterns.md, text an owner reads never states the number of
// teams as a literal, and this page reads only its own standings row, so it has
// no count to print. Null for a rank that is missing or not a positive whole
// number, and the tile then leaves the rank out rather than printing it raw.
function ordinal(n) {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1) return null;
  const mod100 = v % 100;
  if (mod100 >= 11 && mod100 <= 13) return v + 'th';
  const mod10 = v % 10;
  if (mod10 === 1) return v + 'st';
  if (mod10 === 2) return v + 'nd';
  if (mod10 === 3) return v + 'rd';
  return v + 'th';
}

// THREE READS IN FLIGHT, NO MORE (UI test batch 41, November 22, 2026).
//
// makeBegin(n) returns begin(query): it queues a Supabase query (or any thenable)
// and starts it as soon as fewer than n of this page's reads are running, and
// returns a real Promise of its { data, error }. A query builder sends nothing
// until .then() is called on it, so queuing it costs nothing.
//
// WHY A LIMIT. Batch 40 started every read at once -- about 25 for one view --
// and the database's API layer has only about ten connections for the whole
// league. One Team HQ view took all of them; every other page, the app bar
// included, queued behind it, and the test site went from seconds to ten and
// more (measured November 22, 2026, 20:16-20:21Z: a one-row read took up to
// 4 s, though Postgres ran it in 0.6 ms). Three at a time keeps the page from
// waiting on one read after another without crowding out everyone else. Do not
// raise the limit, and do not start a read outside begin(), without measuring
// the test site under more than one viewer.
//
// A read that is queued but never awaited (the trade icons when the roster is
// empty) must not raise an unhandled rejection; the side .catch() only marks it
// handled. Awaiting the returned promise still throws exactly as awaiting the
// query did before.
function makeBegin(maxInFlight) {
  let running = 0;
  const waiting = [];
  function next() {
    while (running < maxInFlight && waiting.length > 0) {
      const job = waiting.shift();
      running += 1;
      Promise.resolve()
        .then(job.start)
        .then(job.resolve, job.reject)
        .finally(function () {
          running -= 1;
          next();
        });
    }
  }
  return function begin(query) {
    const queued = new Promise(function (resolve, reject) {
      waiting.push({
        start: function () {
          return query.then(function (result) {
            return result;
          });
        },
        resolve: resolve,
        reject: reject,
      });
      next();
    });
    queued.catch(function () {});
    return queued;
  };
}

export default async function TeamPage({ params, searchParams }) {
  const { teamId } = params;

  // ?tab=roster&show=<section> -- how a roster-bar box on Overview lands on the
  // Roster tab filtered to its section (September 21, 2026). Read here, handed
  // to TeamCapSheet as initial state, validated there against its own list.
  // Next hands searchParams to a dynamic page as plain strings (or arrays);
  // anything else is ignored rather than trusted.
  const sp = searchParams || {};
  const initialTab = typeof sp.tab === 'string' ? sp.tab : null;
  const initialShow = typeof sp.show === 'string' ? sp.show : null;
  // ?pos=<pill> -- the Roster tab's position pill, kept in the address by
  // RosterList.js (December 20, 2026) so back, a reload or a link lands on the
  // same filter. Validated there against PILLS, like ?show=.
  const initialPos = typeof sp.pos === 'string' ? sp.pos : null;
  // ?cut=<contract id> -- the full player card's Cut link (UI test batch 10).
  // TeamCapSheet opens the Cut dialog for it on the owner's own roster only.
  const initialCut = typeof sp.cut === 'string' ? sp.cut : null;

  // ---- ONE CALL FOR THE PAGE'S READS (UI test batch 43, November 22, 2026) ----
  //
  // Lewis: "Try both of those fixes first" (fewer requests per page). The page
  // used to make about fifteen separate requests to the database API, and on the
  // test site each one cost 0.1-0.3 s however small it was. edfl_team_page_reads()
  // now returns every one of those reads in ONE call: each part is { data, error },
  // the same rows and columns the page selected before, read by the same rules
  // about which view needs what (the view flags further down mirror it). part(key)
  // hands one part to the code below, which awaits it where it always awaited
  // that read; a part the call did not read answers { data: null, error: null }.
  // Still separate: who is signed in, the waiver order (lib/waiverPriority.js),
  // and on the Roster view the projections and the roster rows' figures, which
  // need this week's number from the scoreboard first.
  //
  // IF THE WHOLE CALL FAILS THE PAGE STILL DRAWS (UI test batch 45, November 22,
  // 2026). Batch 43 threw an error page here; on the test site one call hit the
  // 8 s statement timeout and the whole Team page became Next's error screen.
  // Now a failed call answers every part with READ_FAILED as its error, and
  // each box says it couldn't load in its own place (the Overview's four
  // blocks, the Money table, the Roster list, the rail cells). The reads that
  // are not part of the call (the waiver run and order, the roster rows'
  // figures, projections) still draw if they answer. The team's own name is
  // then read on its own (one small public row) so the page keeps its title;
  // if that fails too, the page says the team couldn't be loaded -- never
  // "Team Not Found", which is only for a team id that truly matches nothing.
  const pageClient = await createSupabaseServerClient();
  const pageView = initialTab === 'roster' || initialTab === 'money' ? initialTab : 'overview';
  const readsP = pageClient
    .rpc('edfl_team_page_reads', {
      p_team_id: teamId,
      p_view: pageView,
      p_cut: Boolean(initialCut),
      p_coming_up: COMING_UP_ROWS,
    })
    .then(
      function (res) {
        if (res.error) {
          console.error('edfl_team_page_reads failed:', res.error.message);
          return { __failed: true };
        }
        return res.data || {};
      },
      function (e) {
        console.error('edfl_team_page_reads failed:', e && e.message ? e.message : e);
        return { __failed: true };
      }
    );
  function part(key) {
    return readsP.then(function (all) {
      if (all.__failed) return { data: null, error: READ_FAILED };
      return all[key] || { data: null, error: null };
    });
  }

  const [
    teamPart,
    { data: config },
    { data: capSettings, error: capSettingsErr },
    { data: cashRows, error: cashRowsErr },
    viewer,
  ] = await Promise.all([
    part('team'),
    part('config'),
    part('capSettings'),
    part('cashRows'),
    getCurrentViewer(),
  ]);

  // The team row. If its part failed, read it on its own: teams is public
  // read (policy "public read"), one row, three columns -- the same select
  // the part makes inside edfl_team_page_reads.
  let team = teamPart.data;
  let teamReadFailed = Boolean(teamPart.error);
  if (teamReadFailed) {
    const fallback = await pageClient
      .from('teams')
      .select('id, name, abbrev')
      .eq('id', teamId)
      .maybeSingle();
    if (!fallback.error) {
      team = fallback.data;
      teamReadFailed = false;
    }
  }

  // me is the owner row (null for anyone else). signedIn is true for an owner OR a
  // read-only observer (October 6, 2026): it opens the league-wide reads below --
  // waiver priority and position rankings -- and nothing that needs a team.
  // canCut, canMove, isMine and the own-team reads still key on me.
  const me = viewer.owner;
  const signedIn = Boolean(me || viewer.observer);

  const leagueName = config?.league_short_name || 'Dynasty League';

  if (teamReadFailed) {
    return (
      <main className="page">
        <p className="eyebrow">{leagueName}</p>
        <h1>Team</h1>
        <p className="form-error">
          This team couldn&apos;t load: {READ_FAILED.message}.
        </p>
        <p className="subhead">
          <a href="/">&larr; Home</a> &middot; <a href="/cap-sheet">Salary Cap</a>
        </p>
      </main>
    );
  }

  if (!team) {
    return (
      <main className="page">
        <p className="eyebrow">{leagueName}</p>
        <h1>Team Not Found</h1>
        <p className="subhead">
          <a href="/">&larr; Home</a> &middot; <a href="/cap-sheet">Salary Cap</a>
        </p>
      </main>
    );
  }

  const currentSeasonYear = config?.current_season_year || 2026;
  const minSpendPct = Number(config?.min_spend_pct) || 0.89;

  // OWN ROSTER ONLY, FOR EVERYONE INCLUDING THE COMMISSIONER (Sep 4, 2026).
  //
  // This read "own team OR isCommissionerOrCo" from August 25 until then, which
  // made a team page the place a commissioner cut somebody else's player.
  // Under the standing rule a League/Teams surface treats the commissioner as
  // an ordinary owner, so cut-from-any-roster moved to /admin/cuts, which now
  // mounts the same CutPlayerDialog against any contract.
  //
  // The capability was moved, not removed -- the Admin control shipped in the
  // same commit. Do not widen this back; add to /admin/cuts instead.
  //
  // cut_player() still enforces ownership itself. This flag only decides
  // whether the button is drawn.
  const canCut = Boolean(me && me.team_id === teamId);

  // Same rule, and deliberately a separate name rather than reusing canCut.
  // They are two different permissions in the rule book and nothing guarantees
  // they stay in step; one changing should not silently change the other.
  //
  // Also own-roster-only now, for the same reason as canCut. Moving a player
  // on somebody else's roster lives on /admin/cuts, which mounts this same
  // RosterMoveDialog against any contract. set_roster_status() still permits
  // it; only where the control is drawn changed.
  const canMove = canCut;

  // Whether this page is the viewer's OWN Team HQ. Used for wording -- "your"
  // against the team's name in the Position rankings box -- and for the
  // own-team reads, never as a gate. Every
  // read below is either league-public or gated by the database.
  const isMine = canCut;

  // ---- EACH VIEW READS ONLY WHAT IT DRAWS (UI test batch 42, November 22, 2026) ----
  //
  // Lewis: "too much emphasis on the Team Page, it isn't that important" -- and
  // "just make it lighter". The page used to read the data for every view on
  // every visit (about 28 reads), whichever view was open. Now:
  //   Overview  the banner and strip, the cap bar, Position rankings, the
  //             roster meters and Coming up
  //   Roster    contracts and their years, waivers, practice squad, injuries,
  //             the roster rows' figures, trade icons, projections and stats
  //   Money     the cap and cash table, the banner and strip
  // The scoreboard is read on every view (the banner's matchup, and the week the
  // Roster view projects). His own team also reads its contracts on every view,
  // because the designated-cuts block sits under all of them. A ?cut= link
  // reads the roster whatever the view, because the Cut dialog needs it. A read
  // that is skipped answers { data: null, error: null }, so no view shows an
  // error for something it never asked for. The Media view is gone (batch 42).
  const view = pageView;
  const wantRoster = view === 'roster' || Boolean(initialCut);
  const wantBanner = view !== 'roster';
  const wantOverview = view === 'overview';
  const SKIPPED = { data: null, error: null };

  // ---- THE READS: PARTS OF THE ONE CALL, PLUS THREE SEPARATE ONES ----------
  // (UI test batches 40-43, November 22, 2026)
  //
  // Every read that needs only the team and the season is a part of
  // edfl_team_page_reads() (above), awaited where it always was below, beside
  // its comment. The reads that stay separate -- the waiver run and its order,
  // and on the Roster view the projections and the roster rows' figures -- go
  // through begin() (makeBegin, above: three in flight at once, never more).
  // ONE session client serves every signed-in read.
  const authed = signedIn ? pageClient : null;
  const begin = makeBegin(3);
  const rankP = part('rankings');
  const capRowsP = part('capRows');
  const complianceRowP = part('complianceRow');
  const contractsP = part('contracts');
  const waiverRowsP = part('waiverRows');
  const taxiRowsP = part('taxiRows');
  const injuryRowsP = part('injuryRows');
  // The scoreboard, standings, calendar and next waiver run: four parts of the
  // one call, in the order the destructuring below expects.
  const overviewP = Promise.all([
    part('scoreRows'),
    part('standingsRow'),
    part('calendarRows'),
    part('waiverRunRows'),
  ]);
  const priorityP = authed && wantBanner
    ? begin(nextScheduledWaiverRun(authed)).then(function (runRes) {
        const run = runRes.data || null;
        return Promise.resolve(
          run ? begin(authed.rpc('waiver_priority_order', waiverPriorityArgs(run))) : { data: null }
        ).then(function (rows) {
          return { runRes: runRes, rows: rows };
        });
      })
    : null;
  const iconsP = part('icons');

  // EVERY OVERVIEW TOTAL IS READ FROM team_cap_by_season -- see the long note
  // further down, where the rows are turned into capBySeason. The read happens
  // here, before the season list exists, because the list is derived from it:
  // no upper bound on the season, one team, a handful of rows.
  const { data: capRows, error: capRowsError } = await capRowsP;

  let lastSeason = currentSeasonYear + MIN_SEASONS - 1;
  (capRows || []).forEach((r) => {
    const touched =
      Number(r.cap_used) !== 0 ||
      Number(r.dead_cap) !== 0 ||
      Number(r.cash_used) !== 0 ||
      Number(r.dead_cash) !== 0;
    if (touched && r.league_season_year > lastSeason) lastSeason = r.league_season_year;
  });
  lastSeason = Math.min(lastSeason, currentSeasonYear + MAX_SEASONS - 1);

  const seasons = [];
  for (let yr = currentSeasonYear; yr <= lastSeason; yr += 1) seasons.push(yr);

  // The ceiling the league enforces for a season is the ceiling the
  // commissioner set, or the base cap where none is set -- exactly
  // team_cap_compliance's COALESCE(cap_ceiling, fantasy_salary_cap). Picking the
  // one present value is not money arithmetic. Rule 5.5 adds each team's own
  // rollover; rollover is not calculated yet, so no season here includes it and
  // the footnote says so. This replaced a flat 111% applied to every season.
  const officialCaps = {};
  const officialCeilings = {};
  const provisionalCaps = {};
  (capSettings || []).forEach((r) => {
    const cap = r.fantasy_salary_cap === null ? null : Number(r.fantasy_salary_cap);
    if (cap === null || Number.isNaN(cap)) return;
    officialCaps[r.season_year] = cap;
    const ceiling = r.cap_ceiling === null ? cap : Number(r.cap_ceiling);
    officialCeilings[r.season_year] = Number.isNaN(ceiling) ? null : ceiling;
    provisionalCaps[r.season_year] = Boolean(r.is_provisional);
  });

  const cashAvailable = {};
  (cashRows || []).forEach((r) => {
    cashAvailable[r.season_year] = r.cash_available === null ? null : Number(r.cash_available);
  });

  // IN-SEASON COMPLIANCE (rule 3.6). One row, this team, current season.
  //
  // The view is present-tense by construction -- it has no season parameter
  // and reports on league_config.current_season_year -- so there is nothing
  // to filter but the team. maybeSingle() rather than single() because a
  // missing row is a legitimate state the banner renders, not an exception.
  //
  // THE ERROR IS CAPTURED. A compliance read that renders green because the
  // query failed is worse than none, so the Overview is handed the error and
  // says so (the ComplianceBanner that also read this row left Team HQ on
  // October 18, 2026). Same lesson as yearRows below.
  //
  // THE OVERVIEW'S ROSTER COUNTS AND CAP BAR READ THIS SAME ROW, deliberately.
  // The counts are the view's own active_count / ps_count / ir_count against
  // its own limit columns, so no roster count is made in JavaScript.
  const { data: complianceRow, error: complianceError } = await complianceRowP;

  // The error is kept (UI test batch 45): an empty Roster list that is really a
  // failed read says so instead of "No contracts on the books".
  const { data: contracts, error: contractsErr } = await contractsP;

  // ON WAIVERS -- October 6, 2026, commissioner's report: "I have cut Carson
  // Wentz, but he is still on my team while he is on waivers ... taking up a
  // spot on the practice squad."
  //
  // A waived contract stays status 'active' with its old roster_status until
  // the run resolves it (waiver_settle_claim / waiver_run_apply), so the read
  // above returns it and the table used to draw him in his old section. Ruling
  // W-10 (September 7) says a waived player is off the roster immediately and
  // only his cap and cash stay on the books, worst case, until the run. The
  // DATABASE already counts it that way -- edfl_on_waivers() is excluded from
  // team_inseason_compliance, team_roster_by_season, check_taxi_slot_limits and
  // edfl_compliance_excess -- so this only brings the roster table into line
  // with the counts the bar and the banner already show.
  //
  // Same predicate as edfl_on_waivers(): a placement with outcome 'pending'.
  // waiver_placements is public read (the wire is league information; the
  // CLAIMS are what is sealed, and this does not touch waiver_claims). One
  // team, pending only, so the row count is the handful of players this team
  // has on the wire.
  //
  // THE ERROR IS CAPTURED. If this read fails the table would silently put a
  // waived player back in his old section -- the exact wrong answer reported --
  // so TeamCapSheet says the read failed instead.
  const { data: waiverRows, error: waiverError } = await waiverRowsP;

  const waiverByContract = {};
  (waiverRows || []).forEach((w) => {
    const run = w.waiver_runs || null;
    waiverByContract[w.contract_id] = {
      placementId: w.id,
      waivedAtLabel: etWhen(w.waived_at),
      runAtLabel: run && run.runs_at ? etWhen(run.runs_at) : '',
      runWeek: run ? run.week_number : null,
    };
  });

  // Rule 3.3(i), for the roster table's name column. One read for the whole
  // team, filtered by team_id (SR-29) -- the view holds one row per active
  // contract, so this is bounded by the roster and cannot approach the
  // PostgREST 1,000-row ceiling.
  //
  // NOT CAPTURED AS AN ERROR, unlike complianceRow above. The badge is an
  // advisory: the check_taxi_eligibility trigger still refuses an illegal
  // move with its own sentence, so a failed read costs an owner information
  // and never a rule. A missing badge is the honest silent state; a banner
  // that renders green on a failed query is not.
  //
  // SEPTEMBER 21, 2026: the view gained held / hold_note / poach_exempt /
  // poachable_from / elevated / ps_rule_subject (psx_04, appended). EVERY row is
  // kept now, not only those with a `warning` -- the HELD and POACH EXEMPT tags,
  // the Hold control and the 3.3(b) roster filter all read the same map, and the
  // filter needs ps_rule_subject for a rookie with nothing to warn about. The
  // weeks badge itself still renders only on `warning`, exactly as before. One
  // row per active contract, so the map is the size of the roster.
  const { data: taxiRows } = await taxiRowsP;

  const taxiByContract = {};
  (taxiRows || []).forEach((r) => {
    taxiByContract[r.contract_id] = r;
  });

  // THE RED CROSS, AND RULE 3.4(b) -- September 20 2026 ruling.
  //
  // One read for the whole team, filtered by team_id (SR-29), keyed on
  // contract_id exactly like taxiRows above. The view holds one row per
  // active contract, so this is bounded by the roster.
  //
  // TWO FACTS, ONE READ, AND THEY ARE NOT THE SAME FACT:
  //   injury_flagged  the player carries a Sleeper designation of IR, Out,
  //                   Doubtful or PUP. This is what draws the cross, and it
  //                   draws it wherever he sits -- an injured man on the
  //                   ACTIVE roster is the case the cross is most useful for.
  //   ir_ineligible   the owner has him on injured reserve and he carries no
  //                   such designation. That is a compliance matter and the
  //                   banner above says so, composed by the view; the row
  //                   only marks him so the reader can find him.
  //
  // roster_status 'ir' is where the OWNER put him. injury_status is what the
  // NFL says about him. A player can be one without the other, which is the
  // whole reason this read exists.
  //
  // NOT CAPTURED AS AN ERROR, for the same reason the taxi read above is not:
  // the cross is advisory, and team_inseason_compliance owns the ruling. A
  // missing cross is the honest silent state.
  const { data: injuryRows } = await injuryRowsP;

  const injuryByContract = {};
  (injuryRows || []).forEach((r) => {
    if (r.injury_flagged || r.ir_ineligible) injuryByContract[r.contract_id] = r;
  });

  const contractIds = (contracts || []).map((c) => c.id);
  // A part of the one call (his own team only), awaited in the signed-in block below.
  const cutsP = part('cuts');

  // THE ERROR IS CAPTURED, NOT DISCARDED. This read used to be
  // a bare const { data } destructure, and that swallowed error is how the Overview
  // totals silently became dead-money-only: a failure here left yearRows
  // empty, every contract fell out of the aggregation, and the page reported
  // a Cap Hit of $31 as though it were the truth. The totals no longer come
  // from here at all, but the roster table still does, and an empty roster
  // with no explanation is its own bad failure.
  let yearRows = [];
  let yearRowsError = null;
  if (wantRoster && contractIds.length > 0) {
    // A part of the one call: every season from the current one; the roster
    // table below picks the seasons it draws.
    const { data, error } = await part('yearRows');
    yearRows = data || [];
    yearRowsError = error || null;
  }

  // DEAD IF CUT LEFT THE ROSTER ROWS on October 22, 2026 (UI test batch 5,
  // Lewis's note on the Roster design canvas: "only the cash and cap hit and
  // what year of the contract the player is in"), and with it this page's
  // team_cut_previews read. The live settlement is still one click away: the
  // Cut dialog asks the dead-money engine itself (compute_cut_charges), and
  // the player card's Contract tab reads team_cut_previews on its own page.

  // ---- THE OVERVIEW TAB'S OWN READS (phase 2B) -----------------------------
  //
  // All four are league-public and read with the anon client. The two that are
  // not -- waiver priority and the transaction log -- sit further down with the
  // other session-client reads, because neither view carries an anon grant.
  //
  // THE SCOREBOARD READ IS THE WHOLE SEASON FOR ONE TEAM. Fourteen rows at
  // most, so no row ceiling applies (SR-29 is satisfied by the team filter).
  // Reading the whole season rather than "this week" is what lets the tile show
  // last week's result underneath without a second query, and it means the tile
  // has something to draw before a week has been synced.
  const [
    { data: scoreRows },
    { data: standingsRow, error: standingsErr },
    { data: calendarRows, error: calendarErr },
    { data: waiverRunRows, error: waiverRunErr },
  ] = await overviewP;
  // Coming up is drawn from the calendar and the next waiver run; if either read
  // failed the block says so rather than "Nothing further is on the calendar"
  // (UI test batch 45).
  const comingUpError = calendarErr || waiverRunErr || null;

  const nextWaiverRun = (waiverRunRows || [])[0] || null;

  // EVERY OVERVIEW TOTAL IS READ FROM team_cap_by_season. NOTHING IS SUMMED
  // HERE, AND NOTHING MAY BE.
  //
  // This page used to build Cap Hit and Cash Committed in JavaScript: seed
  // each season with its dead money, then add each contract's cap_charge and
  // cash_value from contract_year_computed. The contract query's error was
  // discarded (a bare data destructure), so any failure left yearRows empty,
  // every find() missed, and the totals silently collapsed to DEAD MONEY
  // ALONE. Cash Over Cap read a Cap Hit of $31 against a true 1,461.67 and a
  // Cap Space of $1,470 against a true $38.33 -- and six teams with no
  // contract_events at all read $0 and a full $1,500 of room, including two
  // that were actually OVER the cap, three days before the September 7 hard
  // block. The page even contradicted itself: Cash Available was right, and
  // could not be reconciled with the Cash Committed row above it.
  //
  // team_cap_summary could not be used for this because it CROSS JOINs
  // league_cap_settings, which holds only 2026 and 2027 -- it returns nothing
  // for the later seasons this five-season grid shows. team_cap_by_season
  // (Sep 4 2026) is the same arithmetic extended to every season a contract
  // or event touches, which is why the aggregation could finally leave JS.
  //
  // (The read itself now sits above, where the season list is built from it.)
  const capBySeason = {};
  (capRows || []).forEach((r) => {
    capBySeason[r.league_season_year] = {
      capHit: r.cap_used,
      deadCap: r.dead_cap,
      capSpace: r.cap_space_remaining,
      salaryCap: r.fantasy_salary_cap,
      capIsSet: Boolean(r.cap_is_set),
      capIsProvisional: Boolean(r.cap_is_provisional),
      minSpend: r.min_required_spend,
      cashCommitted: r.cash_used,
      deadCash: r.dead_cash,
    };
  });

  // The grid's year tag reads provisionalCaps (from league_cap_settings), not
  // these per-team copies: a season with a cap row but no contract money for
  // this team has no team_cap_by_season row at all. PROV means a cap that IS
  // set and is still a placeholder; PROJ means no cap row exists.

  // THE OWNER DIRECTORY LEFT THIS PAGE on November 11, 2026 (UI test batch 7):
  // Lewis, "drop this from the home page" and "Owner directory moves to the
  // League Office, but adjusting the individual owner's inputs is under
  // Settings". It is /office/owners now (read-only cards), and /settings keeps
  // the owner's own card and its Edit button. owner_directory() is no longer
  // read here.
  //
  // DRAFT PICKS moved OFF this page in phase 2B, under ruling R-9: Team HQ has
  // three tabs -- Overview, Roster, Money -- and Draft stays a league-level
  // page. Nothing was lost: /draft-picks is the same board for every team and
  // already carries the per-team halves, and the Overview links to it. The
  // read that used to live here (draft_pick_board, authenticated-only because
  // it calls winning_bid_link) went with it. Do not re-add it here.
  //
  // WAIVER PRIORITY and POSITION RANKINGS are session-client reads, each for
  // the same kind of reason:
  //
  //   waiver_priority_order()        SECURITY DEFINER, granted to
  //                                  `authenticated` only. League-wide, not
  //                                  own-team -- every owner's priority is
  //                                  public information once signed in.
  //   edfl_team_position_rankings()  SECURITY DEFINER, `authenticated` only
  //                                  (UI test batch 7). Every team's season to
  //                                  date by position; this page keeps its own
  //                                  team's rows and the number of teams.
  //
  // Neither is narrowed to the team's own owner, and neither should be: this
  // is a team page any owner may read.
  let waiverPriority = null;
  // The run whose order the waiver tile shows, and whether reading it failed.
  // Both stay null/false for a reader who is not signed in.
  let waiverPriorityRun = null;
  let waiverPriorityRunFailed = false;
  // POSITION RANKINGS (UI test batch 7, Lewis, November 11, 2026). Every
  // figure, rank and difference is the function's; the page only keeps this
  // team's seven rows (QB, RB, WR, TE, K, FLEX, ALL) in the function's order.
  // A failed read is captured and the box says so (never an empty table).
  let positionRankings = null;
  let positionRankingsError = null;
  // DESIGNATED CUTS -- end-of-week cuts this owner has designated that have not fired
  // and were not withdrawn. OWN TEAM ONLY: read with the session client, and only when
  // the viewer is this team's owner. pending_cuts carries a contract_id and no team
  // column, so it is filtered on the active contracts already loaded above, and the
  // player's name comes from that same list rather than a second read.
  let pendingCuts = [];
  let pendingCutsError = null;
  if (signedIn) {
    // THE NEXT RUN'S ARGUMENTS, NOT THE DEFAULTS (October 7, 2026, batch 3).
    // Until then this call passed no arguments, on the stated belief that the
    // defaults ("this season, every week scored so far") were the order the
    // run uses. They are not: the run orders on the weeks before its own
    // (waiver_run_preview passes week_number - 1), so the bare call showed an
    // order no run uses after the last regular-season run and while a run was
    // overdue. lib/waiverPriority.js picks the run (nextScheduledWaiverRun) and
    // builds its arguments (waiverPriorityArgs) for this tile and for the
    // wire's chip alike, so the two are the same call (SR-65). This is a
    // separate read from "Coming up" below, which skips an overdue run.
    //
    // NO SCHEDULED RUN, NO FIGURE. After the season's last run (the playoff
    // wire is not built) the tile says so rather than ranking teams for a run
    // that does not exist. A FAILED run read is not "no run": it is captured
    // and the tile says the figure could not be read.
    const {
      runRes: { data: runRow, error: runErr },
      rows: { data: priorityRows },
    } = (await priorityP) || { runRes: SKIPPED, rows: SKIPPED };
    waiverPriorityRun = runRow || null;
    waiverPriorityRunFailed = Boolean(runErr);
    if (Array.isArray(priorityRows)) {
      const mine = priorityRows.find((r) => r.team_id === teamId);
      if (mine) {
        waiverPriority = {
          priority: Number(mine.priority),
          of: priorityRows.length,
          pointsFor: mine.points_for === null ? null : Number(mine.points_for),
          runId: waiverPriorityRun.id,
        };
      }
    }

    const { data: rankRows, error: rankErr } = (await rankP) || SKIPPED;
    if (rankErr) {
      positionRankingsError = rankErr.message;
    } else {
      const all = Array.isArray(rankRows) ? rankRows : [];
      const teamsSeen = {};
      all.forEach(function (r) {
        teamsSeen[r.team_id] = true;
      });
      positionRankings = {
        rows: all.filter(function (r) {
          return r.team_id === teamId;
        }),
        teamCount: Object.keys(teamsSeen).length,
      };
    }

    // OPEN NEGOTIATING WINDOWS left this page on October 22, 2026 (UI test
    // batch 5): the app bar's windows pill reads open_negotiation_windows() on
    // every page now (components/AppBar.js, components/WindowsPill.js).

    // The Media view (Dianna, Mort's Thoughts) left Team HQ in UI test batch 42
    // and was removed with Insider Threat (Lewis, December 16, 2026).

    if (me && me.team_id === teamId && contractIds.length > 0) {
      const { data: cutRows, error: cutErr } = await cutsP;
      pendingCuts = (cutRows || []).map((row) => {
        const c = (contracts || []).find((x) => x.id === row.contract_id);
        return {
          id: row.id,
          playerId: c && c.players ? c.players.id : null,
          playerName: c && c.players ? c.players.full_name : 'Unknown Player',
          firesAt: row.fires_at,
        };
      });
      // Captured, not discarded. The block is omitted when there are no rows,
      // so a failed read that rendered as nothing would read as "no cuts
      // designated" -- a plausible-looking wrong answer.
      pendingCutsError = cutErr ? cutErr.message : null;
    }
  }

  const rosterBySeason = {};
  seasons.forEach((yr) => {
    rosterBySeason[yr] = [];
  });

  (contracts || []).forEach((c) => {
    const totalSpan = c.total_years + (c.void_years || 0);
    seasons.forEach((yr) => {
      const y = yearRows.find(
        (r) => r.contract_id === c.id && r.league_season_year === yr
      );
      if (!y) return;

      const endYear = c.start_year + totalSpan - 1;

      rosterBySeason[yr].push({
        id: c.id,
        name: c.players?.full_name || 'Unknown Player',
        playerId: c.players?.id || null,
        position: c.players?.position || '—',
        // UI test batch 5 (October 22, 2026): the Sleeper-style row's headshot
        // and its "POS • NFL" line. A null Sleeper id draws the initials.
        sleeperId: c.players?.sleeper_player_id || null,
        nflTeam: c.players?.nfl_team || null,
        typeLabel: CONTRACT_TYPE_LABELS[c.contract_type] || c.contract_type,
        // The raw kind, for the Roster tab's 3.3(b) filter. typeLabel is a
        // display string and markerClass is a colour; neither is a key.
        contractType: c.contract_type,
        // R-10. The class name rather than the raw type, so the table never has
        // to know the mapping and a third marker is one line here.
        markerClass: CONTRACT_MARKER[c.contract_type] || '',
        // Where this player currently sits: active | taxi | ir. Displayed as a
        // tag beside the name when it is not 'active', and used by the roster
        // move dialog to know which destinations are worth offering. It is
        // never used to decide whether a move is LEGAL -- set_roster_status()
        // and the check_taxi_eligibility trigger own that.
        rosterStatus: c.roster_status || 'active',
        // Pending on the waiver wire (see waiverByContract above). Such a row is
        // drawn in the roster tab's own On Waivers section and in no other --
        // never in the section its roster_status names.
        onWaivers: Boolean(waiverByContract[c.id]),
        waiver: waiverByContract[c.id] || null,
        span: totalSpan > 1 ? c.start_year + '–' + endYear : String(c.start_year),
        startYear: c.start_year,
        yearInDeal: yr - c.start_year + 1,
        totalSpan: totalSpan,
        capCharge: y.cap_charge === null ? null : Number(y.cap_charge),
        cashValue: y.cash_value === null ? null : Number(y.cash_value),
        isVoidYear: Boolean(y.is_void_year),
      });
    });
  });

  // ---- THE MATCHUP TILE ----------------------------------------------------
  //
  // WHICH WEEK IS "THIS WEEK" is decided by week_starts_at against the server
  // clock, not by a week number written down anywhere. A Server Component
  // reading Date.now() is correct and never hydrates (CLAUDE.md); the same line
  // in a client component would be a hydration bug.
  //
  // The current week is the LAST week that has started. Before the season
  // starts nothing has, so the first row is shown as an upcoming fixture
  // rather than as a 0-0 result.
  const games = (scoreRows || []).slice().sort((a, b) => a.week_number - b.week_number);
  const nowMs = Date.now();
  let thisGame = null;
  let lastGame = null;
  games.forEach((g) => {
    const startsAt = g.week_starts_at ? new Date(g.week_starts_at).getTime() : null;
    if (startsAt !== null && startsAt <= nowMs) {
      lastGame = thisGame;
      thisGame = g;
    }
  });
  let thisWeekNotStarted = false;
  if (!thisGame && games.length > 0) {
    thisGame = games[0];
    thisWeekNotStarted = true;
  }

  function sideOf(g) {
    if (!g) return null;
    const meHome = g.home_team_id === teamId;
    const mine = meHome ? g.home_points : g.away_points;
    const theirs = meHome ? g.away_points : g.home_points;
    const known = (v) => v !== null && v !== undefined;
    return {
      weekNumber: g.week_number,
      // Phase 2G-2: carried so the tile can link to /matchup/[week]/[matchupId].
      // matchup_id is unique only WITHIN a week, which is why the route needs
      // both and why this rides alongside weekNumber rather than replacing it.
      matchupId: g.matchup_id,
      myName: meHome ? g.home_team : g.away_team,
      oppName: meHome ? g.away_team : g.home_team,
      // A SCORE IS NOT MONEY, and it is not rounded. It is also carried as the
      // string PostgREST returned rather than a Number: 0.00 is a real Sleeper
      // score and Number('0.00') renders as "0", which reads as "not reported"
      // beside a row that says a dash for exactly that.
      myPoints: known(mine) ? String(mine) : null,
      oppPoints: known(theirs) ? String(theirs) : null,
      // The comparison is numeric even though the display is not. Nothing here
      // declares a winner -- the view does that, in winner_team_id -- this only
      // decides which of two numbers is drawn brighter while a week is live.
      iLead:
        known(mine) && known(theirs) && Number(mine) !== Number(theirs)
          ? Number(mine) > Number(theirs)
          : null,
      hasScores: Boolean(g.has_scores),
      isFinal: Boolean(g.week_is_final),
      iWon: g.winner_team_id ? g.winner_team_id === teamId : null,
    };
  }

  const matchup = thisGame
    ? {
        ...sideOf(thisGame),
        notStarted: thisWeekNotStarted,
        previous: lastGame ? sideOf(lastGame) : null,
      }
    : null;

  // ---- THE ROSTER'S PROJECTIONS AND SEASON LINES (UI test batch 5) ---------
  //
  // Lewis, October 22, 2026, on the Roster design canvas and in the batch-5
  // chat: each row shows the player's season stats on a line under his name,
  // like Sleeper, led by this week's projection, and "the row order should be
  // by highest projected fantasy points".
  //
  // THE WEEK is the matchup tile's week -- the last week that has started --
  // or the week after it once that week is final, so the order is always for
  // the next points to be scored. Before the season, week 1.
  //
  // PROJECTIONS are player_week_projections, which is `authenticated` only:
  // read through the session client, and only for a signed-in viewer. A
  // withdrawn projection (withdrawn_at set) is not a projection. A signed-out
  // visitor gets no projections and the roster in cap-hit order, and the tab
  // says so. SEASON LINES are edfl_player_season_stats for the current season
  // (anon-readable), whichever season the Roster tab is showing -- they are
  // what the player has done, not a contract fact. Both reads are bounded by
  // this team's players and both errors are captured: a projection read that
  // failed silently would reorder the roster by cap hit and look like an
  // answer.
  const rosterPlayerIds = Array.from(
    new Set((contracts || []).map((c) => c.players?.id).filter(Boolean))
  );
  const projWeek = matchup
    ? matchup.isFinal
      ? matchup.weekNumber + 1
      : matchup.weekNumber
    : null;
  // The roster rows' figures (below) need only projWeek, so they start now and
  // run alongside the projections and season stats (UI test batch 40).
  const rowExtraP =
    wantRoster && signedIn && projWeek && contractIds.length > 0
      ? begin(
          authed.rpc('edfl_team_roster_rows', {
            p_team_id: teamId,
            p_season: currentSeasonYear,
            p_week: projWeek,
          })
        )
      : null;

  let projByPlayer = {};
  let projError = null;
  let statsByPlayer = {};
  let statsError = null;
  if (wantRoster && rosterPlayerIds.length > 0) {
    const projClient = signedIn && projWeek ? authed : null;
    const [projRes, statsRes] = await Promise.all(
      [
      projClient
        ? projClient
            .from('player_week_projections')
            .select('player_id, proj_points')
            .eq('season_year', currentSeasonYear)
            .eq('week_number', projWeek)
            .is('withdrawn_at', null)
            .in('player_id', rosterPlayerIds)
            .limit(rosterPlayerIds.length)
        : Promise.resolve({ data: [], error: null }),
      ].map(begin).concat([part('stats')])
    );
    projError = projRes.error ? projRes.error.message : null;
    statsError = statsRes.error ? statsRes.error.message : null;
    (projRes.data || []).forEach((r) => {
      projByPlayer[r.player_id] = r.proj_points;
    });
    (statsRes.data || []).forEach((r) => {
      statsByPlayer[r.player_id] = r;
    });
  }

  // ---- THE ROSTER ROWS' FIGURES (UI test batch 10, Option C) ---------------
  //
  // Lewis's Option C, November 11, 2026: each row carries his rank at his
  // position in total EDFL points (coloured by band), his Start % (split into
  // position and FLEX for an RB, WR or TE), his bye week, this week's game with
  // the opponent's rank against his position, this week's points, his injury
  // designation's short label and the row tint. EVERY ONE of those is a column
  // of edfl_team_roster_rows(team, season, week) (SECURITY DEFINER,
  // `authenticated` only, read with the session client); nothing is ranked,
  // divided or decided here. Keyed by contract id. A failed read is captured and
  // the Roster tab says so in red; the rows then show names alone.
  let rowExtra = {};
  let rowExtraError = null;
  if (signedIn && projWeek && contractIds.length > 0) {
    const { data: rcRows, error: rcErr } = (await rowExtraP) || SKIPPED;
    if (rcErr) rowExtraError = rcErr.message;
    (rcRows || []).forEach((r) => {
      rowExtra[r.contract_id] = r;
    });
  }

  // ---- THE TRADE BLOCK ICON ON EACH ROW (Lewis, Roster canvas, Nov 15 2026) -
  //
  // Four states, display only: 'none' (faint), 'interest' (red arrow),
  // 'block' (green arrow), 'both'. The state is a column of
  // edfl_team_roster_trade_icons(team) (SECURITY DEFINER, `authenticated`
  // only, session client): whether he is on the trade block, and whether
  // another team's watchlist marker that both the holder and the person
  // looking may already see is on him. Nothing is decided here. Keyed by
  // contract id. A failed read is shown in red and the rows draw no icon.
  let tradeIcons = {};
  let tradeIconsError = null;
  if (signedIn && contractIds.length > 0) {
    const { data: tiRows, error: tiErr } = (await iconsP) || SKIPPED;
    if (tiErr) tradeIconsError = tiErr.message;
    (tiRows || []).forEach((r) => {
      tradeIcons[r.contract_id] = r.trade_icon;
    });
  }

  // THE ORDER (Lewis's ruling, batch 5): highest projection for the week
  // first; a player with no projection goes last, those ordered by cap hit,
  // highest first; then by name, so two equal rows never swap between loads.
  // The same order in every season's view and under every filter pill --
  // TeamCapSheet filters this list and never re-sorts it.
  function projNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  seasons.forEach((yr) => {
    rosterBySeason[yr].forEach((row) => {
      row.proj = row.playerId ? projNum(projByPlayer[row.playerId]) : null;
      row.projLabel = row.proj === null ? null : String(projByPlayer[row.playerId]);
      row.stats = row.playerId ? statsByPlayer[row.playerId] || null : null;
    });
    rosterBySeason[yr].sort((a, b) => {
      if (a.proj !== null && b.proj !== null && a.proj !== b.proj) return b.proj - a.proj;
      if (a.proj !== null && b.proj === null) return -1;
      if (a.proj === null && b.proj !== null) return 1;
      const capDiff = (b.capCharge || 0) - (a.capCharge || 0);
      if (capDiff !== 0) return capDiff;
      return String(a.name).localeCompare(String(b.name));
    });
  });

  // A week with scores that is NOT final is still moving. Everything downstream
  // of this -- the tile's own label, and the caveat on the waiver priority --
  // hangs off it rather than off a date.
  const weekIsLive = Boolean(matchup && matchup.hasScores && !matchup.isFinal);

  // ---- COMING UP -----------------------------------------------------------
  //
  // The calendar plus the one instant the calendar does not carry: the waiver
  // run, which lives on waiver_runs. Merged by time so the reader gets the next
  // four things in the order they happen, whichever table they came from.
  const comingUp = [];
  if (nextWaiverRun) {
    const note = [];
    if (waiverPriority) {
      // The priority belongs to the run it was read for. While an earlier run
      // is overdue the tile's order is that run's, not this one's, so it is
      // not repeated against this run's line.
      if (waiverPriority.runId === nextWaiverRun.id) {
        note.push(
          'Your priority: ' +
            waiverPriority.priority +
            ' of ' +
            waiverPriority.of +
            (weekIsLive
              ? ' — provisional while this week is being played.'
              : '.')
        );
      }
    } else if (signedIn) {
      note.push('Waiver priority could not be read.');
    } else {
      // Not "sign in" -- under R-7 nobody reaches this page without a session.
      // This is the signed-in-but-unlinked case: a real login with no
      // team_owners row, which is what getCurrentTeamOwner() returns null for.
      note.push('Your login is not linked to a team yet.');
    }
    note.push('Priority is lowest points for, not record.');
    comingUp.push({
      key: 'waiver:' + nextWaiverRun.id,
      when: etWhen(nextWaiverRun.runs_at),
      at: nextWaiverRun.runs_at,
      title: 'Waiver wire runs — Week ' + nextWaiverRun.week_number,
      note: note.join(' '),
      flag: true,
    });
  }
  (calendarRows || []).forEach((r) => {
    comingUp.push({
      key: r.entry_id,
      // Already rendered in Eastern by the view. Do not reformat it.
      when: (r.day_label || '') + (r.time_label ? ' · ' + r.time_label : ''),
      at: r.starts_at,
      title: r.title,
      note: firstLine(r.detail, 150),
      flag: false,
      provisional: Boolean(r.is_provisional),
    });
  });
  comingUp.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const comingUpRows = comingUp.slice(0, COMING_UP_ROWS);

  // ---- THE STAT RAIL -------------------------------------------------------
  //
  // R-12 GOVERNS THESE FOUR, AND SR-22 DOES NOT. The rail is a headline, not a
  // money screen: cap room is formatRoom (rounds DOWN, so room never reads
  // higher than it is and an overage never reads smaller), cash the same. The
  // Money tab below is the money screen and still prints the exact figure to
  // the cent through formatExactMoney, which is what SR-22 is about. The rail
  // says where the exact number is, so the two can never be mistaken for a
  // disagreement.
  const thisSeason = capBySeason[currentSeasonYear] || {};
  const capRoomRaw = thisSeason.capSpace;
  const capRoomKnown = capRoomRaw !== null && capRoomRaw !== undefined;
  const capRoomNegative = capRoomKnown && Number(capRoomRaw) < 0;
  const cashRaw = cashAvailable[currentSeasonYear];
  // No cash row and a zero balance are different facts (CLAUDE.md).
  const cashKnown = cashRaw !== undefined && cashRaw !== null;

  const record = standingsRow
    ? standingsRow.wins +
      '–' +
      standingsRow.losses +
      (standingsRow.ties ? '–' + standingsRow.ties : '')
    : null;

  const rail = [
    {
      key: 'cap',
      label: 'CAP ROOM',
      value: capRowsError ? '—' : capRoomKnown ? formatRoom(capRoomRaw) : '—',
      tone: capRoomKnown ? (capRoomNegative ? 'is-bad' : 'is-cap') : 'is-none',
      note: capRowsError
        ? "couldn't load"
        : capRoomKnown
        ? capRoomNegative
          ? 'over the ' + currentSeasonYear + ' cap'
          : 'under the ' + currentSeasonYear + ' cap'
        : 'no cap set for ' + currentSeasonYear,
    },
    {
      key: 'cash',
      label: 'CASH',
      value: cashRowsErr ? '—' : cashKnown ? formatRoom(cashRaw) : '—',
      tone: cashKnown ? (Number(cashRaw) < 0 ? 'is-bad' : 'is-cash') : 'is-none',
      note: cashRowsErr ? "couldn't load" : cashKnown ? 'left to spend' : 'no budget set',
    },
    {
      key: 'record',
      label: 'RECORD',
      value: record || '—',
      tone: 'is-none',
      note: standingsErr
        ? "couldn't load"
        : standingsRow
        ? (standingsRow.games
            ? [ordinal(standingsRow.league_rank), standingsRow.points_for + ' PF']
                .filter(Boolean)
                .join(' · ')
            : 'no games played')
        : 'not in the standings',
    },
    {
      key: 'waiver',
      label: 'WAIVER',
      value: waiverPriority
        ? waiverPriority.priority + ' / ' + waiverPriority.of
        : '—',
      tone: 'is-none',
      note: waiverPriority
        ? weekIsLive
          ? 'provisional · lowest points for'
          : 'lowest points for'
        : !signedIn
        ? 'login not linked to a team'
        : waiverPriorityRun || waiverPriorityRunFailed
        ? 'could not be read'
        : 'no waiver run scheduled',
    },
  ];

  return (
    <>
      {/*
        THE HERO IS DARK IN BOTH THEMES, which is why every colour inside it is
        a literal in app/kit.css rather than a theme token. The app bar learned
        this the expensive way in phase 1: it sat on the same permanently dark
        --hero while its controls read --ink-2, so in light mode it was dark
        grey on near-black and nobody saw it because the league was in dark.
        Nothing in here may read --ink, --surface or a currency token.
      */}
      {/*
        NOT ON THE ROSTER VIEW (UI test batch 10, Lewis on the Roster canvas,
        November 11, 2026, 3:33 PM: "Remove" on the banner and "Remove all of
        this" on the Cap Room / Cash / Record / Waiver strip). Both stay on the
        Overview, Money and Media views; he chose Roster only.
      */}
      {view !== 'roster' && (
      <header className="edfl-hero">
        <div className="edfl-hero-inner">
          <div className="edfl-hero-row">
            <div>
              <p className="edfl-hero-eyebrow">
                {leagueName} &middot; {currentSeasonYear}
                {team.abbrev ? ' · ' + team.abbrev : ''}
              </p>
              <h1 className="edfl-hero-name">{team.name}</h1>
            </div>
            {matchup && (
              <div className="edfl-hero-side">
                <strong>
                  {matchup.notStarted || !matchup.hasScores
                    ? 'Week ' + matchup.weekNumber
                    : 'Week ' +
                      matchup.weekNumber +
                      ' · ' +
                      matchup.myPoints +
                      '–' +
                      matchup.oppPoints}
                </strong>
                {matchup.notStarted || !matchup.hasScores
                  ? 'vs ' + matchup.oppName
                  : matchup.isFinal
                  ? 'final vs ' + matchup.oppName
                  : 'live vs ' + matchup.oppName}
              </div>
            )}
          </div>
        </div>
      </header>
      )}

      {view !== 'roster' && (
      <div className="edfl-railband">
        <div className="edfl-rail">
          {rail.map((cell) => (
            <div className="edfl-rail-cell" key={cell.key}>
              <div className="edfl-rail-label">{cell.label}</div>
              <div className={'edfl-rail-value ' + cell.tone}>{cell.value}</div>
              <div className="edfl-rail-note">{cell.note}</div>
            </div>
          ))}
        </div>
      </div>
      )}

      <main className="page">
        {/* BREADCRUMBS (Sept 11, 2026) stay inside .page rather than moving up
            into the hero. They are drawn in theme ink, and theme ink on the
            permanently dark hero is the light-mode bug described above. */}
        {/* NO CAP SHEET CRUMB (Lewis, November 10, 2026, UI test batch 6):
            "I want 'Home' to be tied to the specific team that is logged in."
            Home already goes to /, which sends a linked owner to his own Team
            HQ, so on his own page the trail is Home alone (Breadcrumbs draws
            the last entry as the current page) and on another team's page it
            is Home > that team. Cap Sheet stays on the Owner's office tile and
            in League Office's page index. */}
        {/* Home is Matchups since UI test batch 42 (Lewis, November 22, 2026),
            so every team page, his own included, is Home > the team. */}
        <Breadcrumbs trail={[{ label: team.name }]} />

        {/*
          THE COMPLIANCE BANNER IS GONE (Lewis, October 18, 2026, UI test batch
          2: removed in both states). The compliance pill in the app bar says
          in or out and opens /roster-audit, which carries the reasons. The
          Overview's roster meters still read complianceRow below.
        */}
        {/*
          POACH ALERT (October 4, 2026 ruling: the team being poached is told
          "on the app home page", and Team HQ is the front door). OWN TEAM HQ
          ONLY, above the tabs so it cannot be
          switched away. my_poach_alerts() reads auth.uid() and returns this
          owner's open poach windows only; it renders nothing when there are none.
        */}
        {isMine && <PoachAlert />}

        {/*
          FIFTH YEAR OPTION ALERT (December 13, 2026): the retired board's job of
          telling an owner a decision is waiting. Own Team HQ only, one strip per
          player he can decide; renders nothing when there are none. The decision
          itself is made on the player's card (components/OptionAlert.js).
        */}
        {isMine && <OptionAlert />}

        {/*
          The "Open negotiating windows" block that sat here left on October 22,
          2026 (UI test batch 5, Lewis's note on the Roster design canvas): the
          app bar's windows pill, beside the compliance pill, carries it on every
          page (components/WindowsPill.js).
        */}
        <TeamCapSheet
          seasons={seasons}
          currentSeasonYear={currentSeasonYear}
          officialCaps={officialCaps}
          officialCeilings={officialCeilings}
          provisionalCaps={provisionalCaps}
          minSpendPct={minSpendPct}
          capBySeason={capBySeason}
          capRowsError={
            capRowsError || capSettingsErr || cashRowsErr
              ? (capRowsError || capSettingsErr || cashRowsErr).message
              : null
          }
          contractsError={contractsErr ? contractsErr.message : null}
          comingUpError={comingUpError ? comingUpError.message : null}
          yearRowsError={yearRowsError ? yearRowsError.message : null}
          cashAvailable={cashAvailable}
          rosterBySeason={rosterBySeason}
          projWeek={projWeek}
          projError={projError}
          projGated={!signedIn}
          statsError={statsError}
          waiverError={waiverError ? waiverError.message : null}
          taxiByContract={taxiByContract}
          injuryByContract={injuryByContract}
          canCut={canCut}
          canMove={canMove}
          teamId={teamId}
          teamName={team.name}
          isMine={isMine}
          complianceRow={complianceRow}
          complianceError={complianceError ? complianceError.message : null}
          initialTab={view}
          initialShow={initialShow}
          initialPos={initialPos}
          initialCut={initialCut}
          rowExtra={rowExtra}
          rowExtraError={rowExtraError}
          tradeIcons={tradeIcons}
          tradeIconsError={tradeIconsError}
          comingUp={comingUpRows}
          positionRankings={positionRankings}
          positionRankingsError={positionRankingsError}
          positionRankingsGated={!signedIn}
        />

        {/*
          UNDER THE ROSTER, OWN TEAM ONLY. Drawn only when the owner has at least one
          designated cut still waiting to fire; omitted entirely otherwise. A failed read
          renders its message rather than nothing -- see pendingCutsError above.
        */}
        {pendingCutsError && (
          <p className="form-error">
            Couldn&apos;t read your designated cuts: {pendingCutsError}
          </p>
        )}
        {pendingCuts.length > 0 && <DesignatedCuts cuts={pendingCuts} />}
      </main>
    </>
  );
}
