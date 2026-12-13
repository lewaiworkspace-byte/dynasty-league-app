import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';
import {
  loadTransactionKinds,
  loadTeamsForFilter,
  loadTransactionPage,
  loadSeasonStart,
} from './actions';
import TransactionLog from './TransactionLog';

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
  const [kinds, teams, season] = await Promise.all([
    loadTransactionKinds(),
    loadTeamsForFilter(),
    loadSeasonStart(),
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
