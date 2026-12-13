'use client';

import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';

// SIGN OUT EVERYWHERE -- /settings/devices, UI test batch 74 (December 13, 2026).
// The same path as SignOutButton.js, with scope 'global': Supabase ends every
// session of this login (other phones and computers sign in again next time
// they load a page). Then a full load of '/', for the reasons SignOutButton
// gives. Phone alert subscriptions are not touched: those belong to the
// device, and the notifications page turns them off.
export default function SignOutEverywhereButton() {
  const [busy, setBusy] = useState(false);

  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch (e) {
      // Fall through: the load below re-reads the cookie either way.
    }
    window.location.assign('/');
  }

  return (
    <button type="button" className="btn btn-secondary" onClick={run} disabled={busy}>
      {busy ? 'Signing out…' : 'Sign out everywhere'}
    </button>
  );
}
