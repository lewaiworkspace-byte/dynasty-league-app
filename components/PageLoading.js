/**
 * THE PAGE-LOADING SCREEN -- live speed batch 1, December 3, 2026.
 *
 * What a page shows between a tap on the top bar and its own reads arriving.
 * Every page here is rendered on the server after one or more database calls,
 * and until today no page had a loading.js, so a tap left the old page frozen
 * on screen for one to three seconds with no sign anything had happened.
 *
 * Each top-bar destination has a one-line loading.js that renders this:
 * app/matchups, app/players, app/team/[teamId], app/owner, app/league,
 * app/book, app/office and app/settings; app/watchlist since live speed
 * batch 2; and since live speed batch 3 (December 22, 2026) the pages reached
 * from them that read the database, from app/player/[playerId] to app/values. Next shows it the moment the route
 * changes and swaps in the page when its reads finish; on a full page load it
 * is streamed first, under the app bar.
 *
 * IT READS NOTHING AND SAYS NOTHING ABOUT THE LEAGUE. A placeholder that
 * guessed at a page's shape from data would be a second copy of that page's
 * reads. Grey blocks only, the same on every page: a title bar, then three
 * cards. No hooks and no 'use client', so it costs no script.
 *
 * For a screen reader it is one polite status, "Loading", and the blocks are
 * hidden from it. The shimmer stops under prefers-reduced-motion (kit.css,
 * the "page-loading screen" block).
 */
export default function PageLoading() {
  return (
    <main className="page edfl-pageload" aria-busy="true">
      <p className="edfl-pageload-sr" role="status">
        Loading
      </p>
      <div className="edfl-pageload-blocks" aria-hidden="true">
        <div className="edfl-pageload-title" />
        <div className="edfl-pageload-card">
          <div className="edfl-pageload-line is-wide" />
          <div className="edfl-pageload-line" />
          <div className="edfl-pageload-line is-short" />
        </div>
        <div className="edfl-pageload-card">
          <div className="edfl-pageload-line is-wide" />
          <div className="edfl-pageload-line" />
          <div className="edfl-pageload-line is-short" />
        </div>
        <div className="edfl-pageload-card">
          <div className="edfl-pageload-line is-wide" />
          <div className="edfl-pageload-line is-short" />
        </div>
      </div>
    </main>
  );
}
