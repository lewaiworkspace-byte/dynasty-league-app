import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import {
  loadTransactionKinds,
  loadTeamsForFilter,
  loadTransactionPage,
  loadSeasonStart,
} from './actions';
import TransactionLog from './TransactionLog';
import ReviewBox from '../../components/ReviewBox';
import { loadReviews } from '../reviews/actions';

export const revalidate = 0;
export const metadata = { title: 'League transactions' };

// THE LEAGUE TRANSACTION LOG. Every roster move in the league, for every member.
//
// LOGIN-GATED, NOT OFFICER-GATED. This is a League surface: every owner sees the
// same rows in the same order, and there is no control on it that only some
// owners get. The only gate is being a league member.
//
// WHAT IS DELIBERATELY NOT HERE. Auction bidding -- winning and losing bids --
// is public on verified tiers since the September 3 ruling, but it would drown
// the thing this page is for. Losing bids belong on tier results and the player
// card. Commissioner corrections are out for the same reason and because rule
// 1.11 already presents commissioner_actions as their record.
//
// DECEMBER 13, 2026 REDESIGN (Lewis: "sloppy and unhelpful"; approved canvas
// "Transactions page redesign"): moves first, grouped by day; eight kind tiles,
// a team select and a time-frame bar, each applying on tap. TransactionLog.js
// carries the detail. The page opens on This season when the season's start is
// known, and on All when it is not.
export default async function TransactionsPage() {
  // READ-ONLY OBSERVER (October 6, 2026): a registered observer login may read this
  // page as well as an owner. getCurrentViewer() in lib/getCurrentTeamOwner.js says why
  // the gate, and only the gate, widens; every write on the page still refuses it.
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/transactions');

  // Three independent reads at once, then the first page, which needs the
  // season's start for its window (data-fetching.md: a handful, not a crowd).
  const [kinds, teams, season, reviews] = await Promise.all([
    loadTransactionKinds(),
    loadTeamsForFilter(),
    loadSeasonStart(),
    loadReviews(),
  ]);
  const seasonFrom = season.ok ? season.data : null;
  const first = await loadTransactionPage({ sort: 'newest', from: seasonFrom });

  const failure =
    (!kinds.ok && kinds.message) ||
    (!teams.ok && teams.message) ||
    (!first.ok && first.message) ||
    null;

  return (
    <main className="page">
      <p className="page-actions">
        <a href="/">&larr; Home</a>
      </p>
      <p className="eyebrow">League</p>
      {/*
        UNDER REVIEW (Rule Book v3.0 7.10; December 20, 2026). Trades, extensions and
        restructures waiting out their Review Period, and those decided in the last week,
        each with the Flag button. Drawn only while league_config.review_period_on is set
        (loadReviews answers on:false otherwise). The SAME for every viewer: the button is
        drawn for everyone and the database refuses a party (transaction-log.md). A failed
        read is a panel's content, so it shows its error rather than an empty list.
      */}
      {!reviews.ok && <div className="form-error">Items under review could not be loaded: {reviews.message}</div>}
      {reviews.ok && reviews.data.on && reviews.data.items.length > 0 && (
        <section className="rv-section">
          <h2 className="section-heading">Under review</h2>
          {reviews.data.items.map(function (item) {
            return (
              <ReviewBox
                key={item.id}
                item={item}
                readOnly={!viewer.owner}
                link={item.tradeId ? '/trades/' + item.tradeId : null}
              />
            );
          })}
        </section>
      )}
      {failure ? (
        <>
          <h1>Transactions</h1>
          <div className="form-error">{failure}</div>
        </>
      ) : (
        <TransactionLog
          initialRows={first.data.rows}
          initialCursorAt={first.data.cursorAt}
          initialCursorId={first.data.cursorId}
          pageSize={first.data.pageSize}
          kinds={kinds.data}
          teams={teams.data}
          seasonFrom={seasonFrom}
          initialRange={seasonFrom ? 'season' : 'all'}
        />
      )}
    </main>
  );
}
