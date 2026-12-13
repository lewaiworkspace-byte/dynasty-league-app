import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../lib/getCurrentTeamOwner';

export const revalidate = 0;

// RETIRED, December 13, 2026. Lewis: the Fifth Year Option "doesn't need its
// own page". The decision is made on the player's card (the "5th Year Option"
// button opens /player/<id>/option), every viewer sees a player's option status
// in his card's Contract box, and the owner's own Team HQ carries a strip for
// each decision waiting (components/OptionAlert.js). This route stays only so
// old links and bookmarks land somewhere useful: the owner's Team HQ, or the
// Team hub for a login with no team. Do not bring the board back here.
//
// The Server Actions in ./actions.js are still the one path to the database's
// exercise, decline and reverse functions: the option sheet and the officers'
// reversal panel (app/admin/fifth-year-option) both import them.
export default async function FifthYearOptionRetired() {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/owner');
  if (viewer.owner && viewer.owner.team_id) redirect('/team/' + viewer.owner.team_id);
  redirect('/owner');
}
