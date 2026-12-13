import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createSupabaseServerClient } from '../../../lib/supabaseServerClient';
import { getAuthUser } from '../../../lib/authUser';
import { getCurrentTeamOwner, isCommissionerOrCo } from '../../../lib/getCurrentTeamOwner';
import { formatShortDateTime } from '../../../lib/formatDate';
import ConnectorPanel from '../../../components/ConnectorPanel';
import SettingsHead from '../SettingsHead';

export const revalidate = 0;
export const metadata = { title: 'Connect an AI · Settings' };

/**
 * /settings/ai -- CONNECT AN AI. UI test batch 74, December 13, 2026. Lewis:
 * "Move it from Data Center. Make sure it is not duplicative of the Connect
 * Claude tab." This is the only place connector keys live now; /data keeps its
 * downloads and a one-line pointer here. Same reads as before:
 *   my_api_keys()       the owner's own keys
 *   officer_api_keys()  every key in the league, officers only
 * and the same two actions (app/data/actions.js, unchanged).
 */
export default async function AiSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/settings/ai'));
  const me = await getCurrentTeamOwner();
  const supabase = await createSupabaseServerClient();
  const officer = isCommissionerOrCo(me);
  const [keysRes, officerRes] = await Promise.all([
    me ? supabase.rpc('my_api_keys') : Promise.resolve({ data: [], error: null }),
    officer ? supabase.rpc('officer_api_keys') : Promise.resolve(null),
  ]);

  function labelled(rows) {
    return (rows || []).map(function (k) {
      return Object.assign({}, k, {
        createdLabel: formatShortDateTime(k.created_at),
        lastUsedLabel: k.last_used_at ? formatShortDateTime(k.last_used_at) : null,
      });
    });
  }

  const h = headers();
  const host = h.get('x-forwarded-host') || h.get('host') || 'dynasty-league-app-gold.vercel.app';
  const proto = h.get('x-forwarded-proto') || (host.indexOf('localhost') === 0 ? 'http' : 'https');
  const baseUrl = proto + '://' + host;

  return (
    <main className="page set-page dc-page">
      <SettingsHead title="Connect an AI" />
      {me ? (
        <ConnectorPanel
          keys={labelled(keysRes.data)}
          baseUrl={baseUrl}
          loadError={keysRes.error ? keysRes.error.message : null}
          officerKeys={officerRes && !officerRes.error ? labelled(officerRes.data) : null}
          officerError={officerRes && officerRes.error ? officerRes.error.message : null}
        />
      ) : (
        <p className="empty-note">Your login is not linked to a team, so it cannot hold a connector link.</p>
      )}
    </main>
  );
}
