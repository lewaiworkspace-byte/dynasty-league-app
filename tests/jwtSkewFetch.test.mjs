// lib/jwtSkewFetch.js -- retries PostgREST's "JWT issued at future" refusal.
//
// The module's header says: only a 401 whose body names PGRST303 is retried,
// at most twice, a pause apart; every other answer, including every other
// 401, is returned on the first try. These tests pin that with a fake fetch
// and a pause that records instead of sleeping, so no network or clock is used.
//
// Each describe block ends with a control test proving its check can fire.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeJwtSkewFetch } from '../lib/jwtSkewFetch.js';

// PostgREST's refusal body, written out here rather than borrowed from the module.
const SKEW_BODY = '{"code":"PGRST303","details":null,"hint":null,"message":"JWT issued at future"}';
const EXPIRED_BODY = '{"code":"PGRST301","details":null,"hint":null,"message":"JWT expired"}';

function fakeFetch(answers) {
  const calls = [];
  const fn = async function (input, init) {
    calls.push({ input, init });
    const a = answers[Math.min(calls.length - 1, answers.length - 1)];
    return new Response(a.body, { status: a.status });
  };
  fn.calls = calls;
  return fn;
}

function fakePause() {
  const waits = [];
  const fn = async function (ms) {
    waits.push(ms);
  };
  fn.waits = waits;
  return fn;
}

describe('jwtSkewFetch', () => {
  test('a skew refusal followed by success is retried once and returns the success', async () => {
    const base = fakeFetch([
      { status: 401, body: SKEW_BODY },
      { status: 200, body: '[1]' },
    ]);
    const pause = fakePause();
    const res = await makeJwtSkewFetch(base, pause)('https://x/rest/v1/rpc/f', { method: 'POST', body: '{}' });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '[1]');
    assert.equal(base.calls.length, 2);
    assert.equal(pause.waits.length, 1);
    assert.equal(base.calls[1].init.body, '{}');
  });

  test('a skew refusal that persists is tried three times, then returned as the refusal', async () => {
    const base = fakeFetch([{ status: 401, body: SKEW_BODY }]);
    const pause = fakePause();
    const res = await makeJwtSkewFetch(base, pause)('https://x', {});
    assert.equal(res.status, 401);
    assert.equal(await res.text(), SKEW_BODY);
    assert.equal(base.calls.length, 3);
    assert.equal(pause.waits.length, 2);
  });

  test('another 401 (expired token) is returned on the first try', async () => {
    const base = fakeFetch([{ status: 401, body: EXPIRED_BODY }]);
    const pause = fakePause();
    const res = await makeJwtSkewFetch(base, pause)('https://x', {});
    assert.equal(res.status, 401);
    assert.equal(await res.text(), EXPIRED_BODY);
    assert.equal(base.calls.length, 1);
    assert.equal(pause.waits.length, 0);
  });

  test('a success is returned on the first try', async () => {
    const base = fakeFetch([{ status: 200, body: '[]' }]);
    const pause = fakePause();
    const res = await makeJwtSkewFetch(base, pause)('https://x', {});
    assert.equal(res.status, 200);
    assert.equal(base.calls.length, 1);
  });

  test('control: a fetch with no retry would have shown the skew refusal', async () => {
    const base = fakeFetch([
      { status: 401, body: SKEW_BODY },
      { status: 200, body: '[1]' },
    ]);
    const res = await base('https://x', {});
    assert.equal(res.status, 401);
    assert.notEqual(res.status, 200);
  });
});

const TIMEOUT_BODY = '{"code":"57014","details":null,"hint":null,"message":"canceling statement due to statement timeout"}';

describe('jwtSkewFetch: statement timeout (57014)', () => {
  test('a timed-out function call is retried once and returns the success', async () => {
    const base = fakeFetch([
      { status: 500, body: TIMEOUT_BODY },
      { status: 200, body: '[2]' },
    ]);
    const pause = fakePause();
    const res = await makeJwtSkewFetch(base, pause)('https://x/rest/v1/rpc/edfl_team_roster_rows', { method: 'POST', body: '{"p_team_id":"t"}' });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '[2]');
    assert.equal(base.calls.length, 2);
    assert.equal(pause.waits.length, 1);
    assert.equal(base.calls[1].init.body, '{"p_team_id":"t"}');
  });

  test('a timed-out read (GET) is retried once', async () => {
    const base = fakeFetch([
      { status: 500, body: TIMEOUT_BODY },
      { status: 200, body: '[]' },
    ]);
    const res = await makeJwtSkewFetch(base, fakePause())('https://x/rest/v1/teams?select=id', { method: 'GET' });
    assert.equal(res.status, 200);
    assert.equal(base.calls.length, 2);
  });

  test('a timeout that persists is tried twice, then returned as the refusal', async () => {
    const base = fakeFetch([{ status: 500, body: TIMEOUT_BODY }]);
    const res = await makeJwtSkewFetch(base, fakePause())('https://x/rest/v1/rpc/f', { method: 'POST', body: '{}' });
    assert.equal(res.status, 500);
    assert.equal(await res.text(), TIMEOUT_BODY);
    assert.equal(base.calls.length, 2);
  });

  test('a timed-out direct table write (PATCH, or POST to a table) is not retried', async () => {
    for (const [url, method] of [['https://x/rest/v1/contracts?id=eq.1', 'PATCH'], ['https://x/rest/v1/contracts', 'POST']]) {
      const base = fakeFetch([{ status: 500, body: TIMEOUT_BODY }, { status: 200, body: '[]' }]);
      const res = await makeJwtSkewFetch(base, fakePause())(url, { method, body: '{}' });
      assert.equal(res.status, 500);
      assert.equal(base.calls.length, 1);
    }
  });

  test('another 500 error is returned on the first try', async () => {
    const base = fakeFetch([{ status: 500, body: '{"code":"P0001","message":"refused"}' }, { status: 200, body: '[]' }]);
    const res = await makeJwtSkewFetch(base, fakePause())('https://x/rest/v1/rpc/f', { method: 'POST', body: '{}' });
    assert.equal(res.status, 500);
    assert.equal(base.calls.length, 1);
  });

  test('control: a fetch with no retry would have shown the timeout', async () => {
    const base = fakeFetch([{ status: 500, body: TIMEOUT_BODY }, { status: 200, body: '[]' }]);
    const res = await base('https://x/rest/v1/rpc/f', {});
    assert.equal(res.status, 500);
  });
});
