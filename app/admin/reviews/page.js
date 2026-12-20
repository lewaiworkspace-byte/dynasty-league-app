import { redirect } from 'next/navigation';
import { getCurrentTeamOwner, isCommissionerOrCo, isReviewOfficer } from '../../../lib/getCurrentTeamOwner';
import { loadReviews, loadPlayerValueFlags } from '../../reviews/actions';
import ReviewDesk from './ReviewDesk';

// THE REVIEWS DESK (Rule Book v3.0 6.5(d), 7.10, 1.2(c); December 20, 2026).
//
// Everything an officer may rule on: trades, extensions and restructures in their Review
// Period (flagged, expedited, or approved but not applied), and owner flags on the Player
// Value Chart. Rulings are made here and never on the transaction log, which renders the
// same for every owner (transaction-log.md).
//
// GATE: the commissioner, a co-commissioner, or the treasurer (isReviewOfficer). The
// treasurer may only rule where every other officer is conflicted, and that is decided per
// item by edfl_officer_may_rule() in the database; the desk draws the buttons and passes
// the refusal through. Player Value answers are the commissioner's or a co-commissioner's
// alone (pvc_flag_answer), so the treasurer is shown those flags without controls.

export const revalidate = 0;
export const metadata = { title: 'Reviews' };

export default async function ReviewsPage() {
  const me = await getCurrentTeamOwner();
  if (!me) redirect('/login?next=/admin/reviews');
  if (!isReviewOfficer(me)) redirect('/');

  const [reviews, pvc] = await Promise.all([
    loadReviews({ openOnly: true }),
    loadPlayerValueFlags(),
  ]);

  return (
    <main className="page">
      <p className="page-actions"><a href="/admin">&larr; Commissioner Portal</a></p>
      <p className="eyebrow">Commissioner</p>
      <h1>Reviews</h1>
      {!reviews.ok && <div className="form-error">Items under review could not be loaded: {reviews.message}</div>}
      {!pvc.ok && <div className="form-error">Player Value flags could not be loaded: {pvc.message}</div>}
      {reviews.ok && !reviews.data.on && (
        <p className="empty-note">
          The Review Period is switched off. Trades are executed under Trade Approvals and
          restructures take effect at once, as before.
        </p>
      )}
      {reviews.ok && pvc.ok && (
        <ReviewDesk
          items={reviews.data.items}
          pvcFlags={pvc.data.flags.filter(function (f) { return f.status === 'open'; })}
          canAnswerPvc={isCommissionerOrCo(me)}
        />
      )}
    </main>
  );
}
