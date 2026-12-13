import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import StartPageForm from '../../../components/StartPageForm';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Start page · Settings' };

/** /settings/start -- where '/' sends this owner (UI test batch 74). */
export default async function StartSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/start'));
  const supabase = await createSupabaseServerClient();
  const res = await supabase.rpc('my_start_page');
  return (
    <main className="page set-page">
      <SettingsHead title="Start page" explainTitle="Start page">
        <p>
          The page EDFL opens on when you launch it or tap the home address. It is saved on your account,
          so it follows you to every phone and computer. League unless you pick another.
        </p>
      </SettingsHead>
      {res.error ? (
        <p className="ntf-error">Your start page could not be read: {res.error.message}</p>
      ) : (
        <StartPageForm initial={typeof res.data === 'string' ? res.data : 'league'} />
      )}
    </main>
  );
}
