import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { getCurrentTeamOwner, isCommissionerOrCo } from '../../../lib/getCurrentTeamOwner';
import { formatShortDateTime } from '../../../lib/formatDate';
import FeedbackForm from '../../../components/FeedbackForm';
import AskEdflBox from '../../../components/AskEdflBox';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Help and feedback · Settings' };

/**
 * /settings/help -- UI test batch 74, December 13, 2026. Lewis moved Help and
 * feedback here from League Office: the three manuals (still listed in League
 * Office's "Every page" index) and App Feedback, which was a "Coming soon" tile
 * there. Officers see the last 50 notes (officer_app_feedback()).
 *
 * December 14, 2026 (Lewis: "Add the AI powered search function to the help
 * and feedback page"): Ask EDFL heads the page, components/AskEdflBox.js and
 * lib/askEdfl.js (Claude Haiku over the Rule Book and the App User Guide). The box is
 * drawn only when ANTHROPIC_API_KEY is set in Vercel, so the switch is the key.
 */
export default async function HelpSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/help'));
  const me = await getCurrentTeamOwner();
  const officer = isCommissionerOrCo(me);
  let feedback = null;
  let feedbackError = null;
  if (officer) {
    const supabase = await createSupabaseServerClient();
    const res = await supabase.rpc('officer_app_feedback');
    if (res.error) feedbackError = res.error.message;
    else feedback = res.data || [];
  }
  const docs = [
    { href: '/library/how-to', label: 'App User Guide', sub: 'How to do things in the app' },
    { href: '/library/rule-book', label: 'League Rule Book', sub: 'The rules of the league' },
    { href: '/library/technical-manual', label: 'App Technical Manual', sub: 'How the app works underneath' },
  ];
  return (
    <main className="page set-page">
      <SettingsHead title="Help and feedback" />
      {process.env.ANTHROPIC_API_KEY ? <AskEdflBox /> : null}
      <div className="set-list">
        {docs.map(function (d) {
          return (
            <a className="set-item set-item-link" href={d.href} key={d.href}>
              <span className="set-item-main">
                <span className="set-item-label">{d.label}</span>
                <span className="set-item-sub">{d.sub}</span>
              </span>
            </a>
          );
        })}
      </div>

      {me ? (
        <>
          <h2 className="set-group">Feedback</h2>
          <FeedbackForm />
        </>
      ) : null}

      {officer ? (
        <>
          <h2 className="set-group">Feedback from owners (officers)</h2>
          {feedbackError ? (
            <p className="ntf-error">Feedback could not be read: {feedbackError}</p>
          ) : feedback.length === 0 ? (
            <p className="empty-note">No feedback yet.</p>
          ) : (
            <div className="set-list">
              {feedback.map(function (f) {
                return (
                  <div className="set-item set-item-block" key={f.id}>
                    <span className="set-item-sub">
                      {(f.team_name || 'An owner') + ' · ' + formatShortDateTime(f.created_at)}
                    </span>
                    <span className="set-feedback-body">{f.body}</span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}
