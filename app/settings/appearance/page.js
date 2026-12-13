import { redirect } from 'next/navigation';
import { getAuthUser } from '../../../lib/authUser';
import ThemeToggle from '../../../components/ThemeToggle';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Appearance · Settings' };

/** /settings/appearance -- Auto / Light / Dark (UI test batch 74). Kept on this device. */
export default async function AppearanceSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/appearance'));
  return (
    <main className="page set-page">
      <SettingsHead title="Appearance" explainTitle="Appearance">
        <p>
          Auto matches your phone or computer, and switches when it does. Light or Dark keeps that look
          whatever the device does. Your choice is kept on this device only.
        </p>
      </SettingsHead>
      <section className="set-section">
        <ThemeToggle />
      </section>
    </main>
  );
}
