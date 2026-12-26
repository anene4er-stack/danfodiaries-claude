import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEvent, createAnalytics } from '../src/analytics.js';

const VISITOR = '3f2b8c1e-1d2a-4c5b-9e7f-0a1b2c3d4e5f';

test('only known events, visitor ids and properties are accepted', () => {
  assert.equal(cleanEvent({ event: 'steal_data', visitorId: VISITOR }), null);
  assert.equal(cleanEvent({ event: 'page_view', visitorId: 'x' }), null);
  assert.equal(cleanEvent({ event: 'page_view', visitorId: 'not ok; drop table' }), null);
  assert.equal(cleanEvent(null), null);

  const clean = cleanEvent({
    event: 'assessment_run',
    visitorId: VISITOR,
    props: { law: 'rhythm', page: 'nowhere', content: 'my private journal entry', email: 'a@b.co' },
  });
  assert.deepEqual(clean, { event: 'assessment_run', visitorId: VISITOR, properties: { law: 'rhythm' } });
});

test('the mobile app screens are counted as pages', () => {
  for (const page of ['home', 'laws', 'journal', 'profile']) {
    assert.deepEqual(cleanEvent({ event: 'page_view', visitorId: VISITOR, props: { page } }).properties, { page });
  }
});

test('events go to PostHog only when POSTHOG_KEY is set, and are always logged', async () => {
  const lines = [];
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true }; };
  const fakeRes = () => ({ code: 0, status(c) { this.code = c; return this; }, json() { return this; }, end() { return this; } });

  const off = createAnalytics({ env: {}, fetchImpl, log: (l) => lines.push(l) });
  const res1 = fakeRes();
  await off.handler({ body: { event: 'page_view', visitorId: VISITOR, props: { page: 'about' } } }, res1);
  assert.equal(res1.code, 202);
  assert.equal(calls.length, 0);
  assert.deepEqual(lines, ['analytics page_view about']);

  const on = createAnalytics({ env: { POSTHOG_KEY: 'phc_test', POSTHOG_HOST: 'https://eu.i.posthog.com/' }, fetchImpl, log: () => {} });
  const res2 = fakeRes();
  await on.handler({ body: { event: 'assessment_run', visitorId: VISITOR, props: { law: 'polarity' } } }, res2);
  assert.equal(res2.code, 202);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://eu.i.posthog.com/i/v0/e/');
  assert.equal(calls[0].body.api_key, 'phc_test');
  assert.equal(calls[0].body.event, 'assessment_run');
  assert.equal(calls[0].body.distinct_id, VISITOR);
  assert.equal(calls[0].body.properties.law, 'polarity');
  assert.equal(calls[0].body.properties.$process_person_profile, false);

  const res3 = fakeRes();
  await on.handler({ body: { event: 'nope', visitorId: VISITOR } }, res3);
  assert.equal(res3.code, 400);
  assert.equal(calls.length, 1);
});

test('a PostHog failure never breaks the request', async () => {
  const failing = createAnalytics({ env: { POSTHOG_KEY: 'phc_test' }, fetchImpl: async () => { throw new Error('down'); }, log: () => {} });
  assert.equal(await failing.send({ event: 'signup', visitorId: VISITOR, properties: {} }), false);
});

test('POST /api/events answers 202 for a valid event and 400 otherwise', async () => {
  delete process.env.POSTHOG_KEY;
  const { default: handler } = await import('../netlify/functions/api.mjs');
  const context = { requestId: 'test', site: {}, deploy: {}, account: {}, server: {}, params: {}, cookies: { get() {}, set() {}, delete() {} } };
  const post = (body) => handler(new Request('https://example.netlify.app/api/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nf-client-connection-ip': '8.8.4.4' },
    body: JSON.stringify(body),
  }), context);
  const quiet = console.log;
  console.log = () => {};
  try {
    assert.equal((await post({ event: 'page_view', visitorId: VISITOR, props: { page: 'rhythm' } })).status, 202);
    assert.equal((await post({ event: 'drop_tables', visitorId: VISITOR })).status, 400);
  } finally {
    console.log = quiet;
  }
});
