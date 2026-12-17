// lib/jwtSkewFetch.js -- the fetch the two session clients hand to Supabase.
//
// WHY THIS EXISTS (December 11, 2026). Every box on the League tab, and once
// the app bar, failed with "JWT issued at future" (PostgREST error PGRST303,
// HTTP 401). Both times the Auth log shows the same order of events: the
// middleware refreshed an expiring session (POST /token), and well under two
// seconds later the page's first database read was refused. The brand-new
// token's "iat" was a moment ahead of the clock the REST server checked it
// against. Supabase documents PGRST303 as a clock-skew bug in older PostgREST
// releases that rejects freshly issued tokens; the cure is a project upgrade
// (Supabase Dashboard > Project Settings > Infrastructure). Until then, and as
// a guard if it ever recurs, this waits and asks again: a second later the
// same token is no longer "from the future" and the read succeeds.
//
// WHAT IT RETRIES: only a 401 whose body names PGRST303. Every other answer,
// including every other 401 (a really expired or revoked token), is returned
// untouched on the first try, so a real sign-in problem still surfaces at
// once. At most MAX_RETRIES retries, RETRY_DELAY_MS apart, so a page waits at
// most a few seconds before the original refusal is shown as before.
//
// SECOND GUARD (December 17, 2026): ONE RETRY OF A COLD-START TIMEOUT. Every
// box on a Team page failed with "the database did not answer in time". The
// database log showed eleven "canceling statement due to statement timeout"
// errors (SQLSTATE 57014), every one on a connection the REST server had
// opened a few seconds earlier: after a quiet spell the idle connections had
// closed, one page load opened about ten new ones at once, and each had to
// load and prepare the big roster and cap functions before answering. Warm,
// the same reads take well under a second. So a request refused with 57014 is
// asked once more, after a short pause, and lands on a warm connection. A
// cancelled statement commits nothing, so asking again cannot apply anything
// twice; even so, only reads (GET, HEAD) and function calls (POST to
// /rest/v1/rpc/) are retried, never a direct insert, update or delete on a
// table. One retry only, so a real slow query still surfaces as before.
//
// Nothing here decides who may read what; the token and RLS still do.

export const SKEW_CODE = 'PGRST303';
export const MAX_RETRIES = 2;
export const RETRY_DELAY_MS = 1200;
export const TIMEOUT_CODE = '57014';
export const TIMEOUT_RETRY_DELAY_MS = 300;

function wait(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

// True when a response is PostgREST's "JWT issued at future" refusal. Reads a
// clone, so the caller can still read the original body.
export async function isSkewRefusal(response) {
  if (!response || response.status !== 401) return false;
  try {
    const text = await response.clone().text();
    return text.indexOf(SKEW_CODE) !== -1;
  } catch {
    return false;
  }
}

// True when a response is a statement-timeout refusal (SQLSTATE 57014). Reads a
// clone, so the caller can still read the original body.
export async function isTimeoutRefusal(response) {
  if (!response || response.ok) return false;
  try {
    const text = await response.clone().text();
    return text.indexOf('"' + TIMEOUT_CODE + '"') !== -1;
  } catch {
    return false;
  }
}

// True when asking again cannot write anything the first ask did not: a read,
// or a call to a database function (which a timeout rolled back whole).
export function isRetryableRequest(input, init) {
  const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  if (method !== 'POST') return false;
  const url = typeof input === 'string' ? input : (input && input.url) || String(input || '');
  return url.indexOf('/rest/v1/rpc/') !== -1;
}

// Builds a fetch that retries the skew refusal. baseFetch and delay are
// parameters so the test suite can run it without a network or a real clock.
export function makeJwtSkewFetch(baseFetch, delay) {
  const pause = delay || wait;
  return async function jwtSkewFetch(input, init) {
    const doFetch = baseFetch || globalThis.fetch;
    let response = await doFetch(input, init);
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (!(await isSkewRefusal(response))) break;
      await pause(RETRY_DELAY_MS);
      response = await doFetch(input, init);
    }
    if (isRetryableRequest(input, init) && (await isTimeoutRefusal(response))) {
      await pause(TIMEOUT_RETRY_DELAY_MS);
      response = await doFetch(input, init);
    }
    return response;
  };
}

export const jwtSkewFetch = makeJwtSkewFetch();
