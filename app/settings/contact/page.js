import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import OwnerInfoPanel from '../../../components/OwnerInfoPanel';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Contact card · Settings' };

/**
 * /settings/contact -- the owner's own contact card (UI test batch 74). Only the
 * is_self row of owner_directory(), at OwnerInfoPanel's default self-edit scope
 * (settings-and-owner-info.md). His time zone is set in the card's Edit form.
 */
export default async function ContactSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/contact'));
  const supabase = await createSupabaseServerClient();
  const res = await supabase.rpc('owner_directory');
  const selfRows = (res.data || []).filter(function (r) {
    return r.is_self;
  });
  return (
    <main className="page set-page">
      <SettingsHead title="Contact card" explainTitle="Who sees your card">
        <p>
          Signed-in owners only. You choose which of your details the league can see; the commissioner
          and co-commissioner see all of them. Your time zone and when you are best reached are in Edit.
        </p>
      </SettingsHead>
      <OwnerInfoPanel rows={selfRows} loadError={res.error ? res.error.message : null} />
    </main>
  );
}
