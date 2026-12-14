'use server';

import { getAuthUser } from '../../../lib/authUser';
import { askEdfl } from '../../../lib/askEdfl';

/**
 * ASK EDFL -- Server Action for the AI search box on /settings/help.
 * December 14, 2026. Any signed-in login may ask (the observer too): it reads
 * only the Rule Book and the How-To Manual and writes nothing, so it needs the
 * session gate and no owner row. Refusals are RETURNED, never thrown
 * (CLAUDE.md ground rule 9).
 */
export async function askEdflAction(question) {
  const user = await getAuthUser();
  if (!user) return { ok: false, message: 'Sign in again to ask a question.' };
  return askEdfl(user.id, question);
}
