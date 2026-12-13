'use server';

import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { getCurrentTeamOwner, NOT_A_TEAM_OWNER_REFUSAL } from '../../lib/getCurrentTeamOwner';
import { adminClient } from '../../lib/supabaseAdmin';

/**
 * NOTIFICATIONS -- Server Actions. October 1, 2026.
 *
 * Writes, each a thin call to one database function:
 *   save_my_notification_grid    the per-notice grid (Dec 13, 2026: one row per
 *                                notice, one box per channel), the email
 *                                override, the Discord ID and the public callout
 *   save_my_push_subscription    this device's browser subscription (phone push)
 *   send_my_test_notification    one test message on every channel he chose
 * and one that is not a function: removePushSubscription deletes this device's
 * subscription row with the service-role client, scoped to the signed-in
 * owner's own id (getCurrentTeamOwner) AND the endpoint the browser holds.
 *
 * The DATABASE is the gate for both: each function reads auth.uid() and acts
 * on the caller's own team_owners row only, so there is no owner id to pass
 * and nothing here an owner could point at somebody else. Validation (email
 * shape, the 17-to-20-digit Discord user id, one test every ten minutes) is in
 * the functions too, and their refusals are written to be read by an owner --
 * these actions RETURN them verbatim rather than throwing (CLAUDE.md ground
 * rule 9: a production build masks a thrown message). Before the database is
 * asked, getCurrentTeamOwner() refuses a login with no team_owners row (the
 * read-only observer, or a login not yet linked to a team), like every write
 * action.
 *
 * Rulings (Oct 1, 2026): channels are email, Discord DM and a public Discord
 * callout; the default is in-app + email; an owner may turn every outside
 * channel off. The in-app alert cannot be turned off and is not a setting.
 */

async function signedIn() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const owner = user ? await getCurrentTeamOwner() : null;
  return { supabase, user, owner };
}

function refusal(error, fallback) {
  const msg = error && error.message ? String(error.message) : '';
  return { ok: false, message: msg || fallback };
}

const GROUPS = [
  'new_problem', 'warn_24h', 'last_call', 'measured', 'charge_coming', 'auto_move', 'resolved',
  'poach_opened', 'poach_last_call', 'poach_result',
];
const CHANNELS = ['email', 'discord_dm', 'push'];

export async function saveNotificationGrid(input) {
  try {
    const { supabase, user, owner } = await signedIn();
    if (!user) return { ok: false, message: 'Your session has ended. Sign in again.' };
    if (!owner) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };

    // Only known rows and channels, only booleans: the database re-checks everything.
    const src = (input && input.grid) || {};
    const grid = {};
    GROUPS.forEach(function (g) {
      grid[g] = {};
      CHANNELS.forEach(function (c) {
        grid[g][c] = Boolean(src[g] && src[g][c]);
      });
    });

    const { data, error } = await supabase.rpc('save_my_notification_grid', {
      p_grid: grid,
      p_email_override: input && input.emailOverride ? String(input.emailOverride) : null,
      p_discord_user_id: input && input.discordUserId ? String(input.discordUserId) : null,
      p_discord_public_enabled: Boolean(input && input.discordPublicEnabled),
    });
    if (error) return refusal(error, 'Your preferences could not be saved.');
    return { ok: true, prefs: data };
  } catch (e) {
    return { ok: false, message: 'Your preferences could not be saved. Check your connection and try again.' };
  }
}

export async function savePushSubscription(input) {
  try {
    const { supabase, user, owner } = await signedIn();
    if (!user) return { ok: false, message: 'Your session has ended. Sign in again.' };
    if (!owner) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
    const { data, error } = await supabase.rpc('save_my_push_subscription', {
      p_endpoint: input && input.endpoint ? String(input.endpoint) : null,
      p_p256dh: input && input.p256dh ? String(input.p256dh) : null,
      p_auth: input && input.auth ? String(input.auth) : null,
      p_user_agent: input && input.userAgent ? String(input.userAgent).slice(0, 300) : null,
      p_device_label: input && input.deviceLabel ? String(input.deviceLabel).slice(0, 60) : null,
    });
    if (error) return refusal(error, 'Phone notifications could not be turned on.');
    return { ok: true, prefs: data };
  } catch (e) {
    return { ok: false, message: 'Phone notifications could not be turned on. Check your connection and try again.' };
  }
}

export async function removePushSubscription(input) {
  try {
    const { user, owner } = await signedIn();
    if (!user) return { ok: false, message: 'Your session has ended. Sign in again.' };
    if (!owner) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
    const endpoint = input && input.endpoint ? String(input.endpoint) : '';
    if (!endpoint) return { ok: false, message: 'This device has no phone notifications to turn off.' };
    const { error } = await adminClient()
      .from('push_subscriptions')
      .delete()
      .eq('owner_id', owner.id)
      .eq('endpoint', endpoint);
    if (error) return refusal(error, 'Phone notifications could not be turned off.');
    return { ok: true };
  } catch (e) {
    return { ok: false, message: 'Phone notifications could not be turned off. Check your connection and try again.' };
  }
}

export async function sendTestNotification() {
  try {
    const { supabase, user, owner } = await signedIn();
    if (!user) return { ok: false, message: 'Your session has ended. Sign in again.' };
    if (!owner) return { ok: false, message: NOT_A_TEAM_OWNER_REFUSAL };
    const { data, error } = await supabase.rpc('send_my_test_notification');
    if (error) return refusal(error, 'The test could not be sent.');
    return { ok: true, queued: data && typeof data.queued === 'number' ? data.queued : 0 };
  } catch (e) {
    return { ok: false, message: 'The test could not be sent. Check your connection and try again.' };
  }
}
