import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../lib/supabaseServerClient';

// Nothing is rendered here. Kept dynamic so the redirect is never cached.
export const revalidate = 0;

/**
 * THE FRONT DOOR -- commissioner ruling R-8, phase 2C; changed by Lewis on
 * November 22, 2026 (UI test batch 42) and again on December 13, 2026 (UI test
 * batch 74).
 *
 * `/` SENDS EACH SIGNED-IN LOGIN TO HIS OWN START PAGE. Lewis, December 13:
 * each owner sets his own opening page, saved on his account, and League is the
 * default. my_start_page() reads auth.uid() and answers league | team |
 * matchups | players ('league' for anyone who has not chosen, the observer
 * included). It was /matchups for everyone from batch 42, then /league from December 7.
 *
 * middleware.js makes this same redirect before the page is reached (so the app
 * shell is never built for `/`). This file is the fallback and must say the
 * same thing: change the two together.
 *
 * SIGNED OUT NEVER REACHES HERE: the middleware sends every gated path to
 * /login first.
 *
 * redirect() THROWS. It must not be wrapped in a try/catch, so the read is
 * finished first and the redirect is the last statement.
 */
const START_PAGES = { league: '/league', team: '/owner', matchups: '/matchups', players: '/players' };

export default async function HomePage() {
  let start = 'league';
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.rpc('my_start_page');
    if (typeof data === 'string' && START_PAGES[data]) start = data;
  } catch (e) {
    start = 'league';
  }
  redirect(START_PAGES[start]);
}
