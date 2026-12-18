import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.ANTHROPIC_API_KEY ||= 'test-key';
process.env.SUPABASE_URL = 'https://proj.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon-key';
process.env.SUPABASE_JWT_SECRET = 'test-secret';
process.env.REQUIRE_AUTH = 'true';
delete process.env.REFLECTIONS_PER_DAY;

const { default: handler } = await import('../netlify/functions/api.mjs');
const { anthropic } = await import('../src/server.js');
const { createHistoryStore, dailyReflectionLimit } = await import('../src/history.js');

const context = { requestId: 'test', site: {}, deploy: {}, account: {}, server: {}, params: {}, cookies: { get() {}, set() {}, delete() {} } };

function token(sub = '11111111-1111-4111-8111-111111111111', secret = 'test-secret') {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'HS256', typ: 'JWT' });
  const body = enc({ sub, aud: 'authenticated', email: 'a@example.com', exp: Math.floor(Date.now() / 1000) + 3600 });
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

let ipCounter = 0;
function call(method, path, { body, auth, extra = {} } = {}) {
  const headers = { 'x-nf-client-connection-ip': `10.0.0.${++ipCounter % 250}`, ...extra };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (auth) headers.authorization = `Bearer ${auth}`;
  return handler(new Request(`https://example.netlify.app${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), context);
}

// Stands in for Supabase's REST API. `routes` answers by method and path prefix.
// Plan lookups (user_subscriptions) answer from `plan`, and grant lookups (pro_grants) find
// none; both are kept out of `calls`: these tests are about History, so the signed-in person
// is a Pro member unless a test says not.
let calls;
let routes;
let plan;
const realFetch = globalThis.fetch;
const realCreate = anthropic.messages.create;
const quiet = console.error;
beforeEach(() => {
  calls = [];
  routes = {};
  plan = [{ status: 'active' }];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.host !== 'proj.supabase.co') return realFetch(url, init);
    if (u.pathname === '/rest/v1/user_subscriptions') {
      return new Response(JSON.stringify(plan), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.pathname === '/rest/v1/pro_grants') {
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const entry = { method: init.method || 'GET', path: u.pathname.replace('/rest/v1/', ''), search: u.search, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(entry);
    const key = Object.keys(routes).find((k) => `${entry.method} ${entry.path}`.startsWith(k));
    const [status, data] = key ? routes[key](entry) : [500, { message: 'unexpected' }];
    return new Response(data === undefined ? '' : JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  };
  console.error = () => {};
});
afterEach(() => {
  globalThis.fetch = realFetch;
  anthropic.messages.create = realCreate;
  console.error = quiet;
});

const savedRow = { id: '22222222-2222-4222-8222-222222222222', created_at: '2026-12-10T12:00:00Z' };

test('an assessment from someone signed out is refused and nothing is saved', async () => {
  const res = await call('POST', '/api/rhythm/assess', { body: { season: 'peak', activity: 'executing' } });
  assert.equal(res.status, 401);
  assert.match((await res.json()).error, /Create a free account/);
  assert.equal(calls.length, 0);
});

test('a bad token on an assessment counts as signed out', async () => {
  const res = await call('POST', '/api/rhythm/assess', { body: { season: 'peak', activity: 'executing' }, auth: token(undefined, 'wrong-secret') });
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
});

test('a free account\'s Rhythm assessment is saved, and a Pro-only law is refused without saving', async () => {
  plan = [];
  routes['POST history_entries'] = () => [201, [savedRow]];
  const rhythm = await call('POST', '/api/rhythm/assess', { body: { season: 'peak', activity: 'executing' }, auth: token() });
  assert.equal(rhythm.status, 200);
  assert.deepEqual((await rhythm.json()).saved, savedRow);
  const polarity = await call('POST', '/api/polarity/assess', { body: { scale: 'anxiety-excitement', position: 2 }, auth: token() });
  assert.equal(polarity.status, 403);
  assert.deepEqual(calls.map((c) => c.body.law), ['rhythm']);
});

test('a free account cannot reflect, and it does not use up the daily count', async () => {
  plan = [];
  let claudeCalls = 0;
  anthropic.messages.create = async () => { claudeCalls += 1; return { content: [{ type: 'text', text: 'x' }] }; };
  const res = await call('POST', '/api/rhythm/reflect', { body: { content: 'A long day.' }, auth: token() });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /Join Pro/);
  assert.equal(claudeCalls, 0);
  assert.equal(calls.length, 0);
});

test('/api/access says what each person can use', async () => {
  const get = async (auth) => (await call('GET', '/api/access', { auth })).json();
  assert.deepEqual(await get(), { tiers: true, plan: 'none', laws: [], reflections: false, freeLaws: ['rhythm', 'compensation'] });
  plan = [];
  assert.deepEqual(await get(token()), { tiers: true, plan: 'free', laws: ['rhythm', 'compensation'], reflections: false, freeLaws: ['rhythm', 'compensation'] });
  plan = [{ status: 'active' }];
  const pro = await get(token());
  assert.equal(pro.plan, 'pro');
  assert.equal(pro.laws.length, 7);
  assert.equal(pro.reflections, true);
});

test('if the plan cannot be read, the person is treated as on the free plan', async () => {
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  const res = await call('GET', '/api/access', { auth: token() });
  assert.equal((await res.json()).plan, 'free');
});

test('a signed-in assessment is saved with the person\'s own token', async () => {
  routes['POST history_entries'] = () => [201, [savedRow]];
  const t = token();
  const res = await call('POST', '/api/polarity/assess', { body: { scale: 'anxiety-excitement', position: 2 }, auth: t });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.saved, savedRow);
  assert.equal(calls.length, 1);
  const [save] = calls;
  assert.equal(save.headers.Authorization, `Bearer ${t}`);
  assert.equal(save.headers.apikey, 'anon-key');
  assert.equal(save.body.law, 'polarity');
  assert.equal(save.body.kind, 'assessment');
  assert.deepEqual(save.body.input, { scale: 'anxiety-excitement', position: 2 });
  assert.ok(Array.isArray(save.body.result.recommendations));
  assert.equal('user_id' in save.body, false, 'the database sets the owner, not the server');
});

test('an invalid assessment is not saved', async () => {
  const res = await call('POST', '/api/polarity/assess', { body: { scale: 'nope', position: 9 }, auth: token() });
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});

test('if the history tables are missing, the assessment still works and says it was not saved', async () => {
  routes['POST history_entries'] = () => [404, { code: 'PGRST205', message: 'missing' }];
  const res = await call('POST', '/api/polarity/assess', { body: { scale: 'anxiety-excitement', position: 4 }, auth: token() });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).saved, null);
});

test('a reflection over the daily limit is refused before Claude is called', async () => {
  let claudeCalls = 0;
  anthropic.messages.create = async () => { claudeCalls += 1; return { content: [{ type: 'text', text: 'x' }] }; };
  routes['POST rpc/claim_reflection'] = () => [200, false];
  const res = await call('POST', '/api/rhythm/reflect', { body: { content: 'A long day.' }, auth: token() });
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /today's 10 reflections/);
  assert.equal(claudeCalls, 0);
  assert.deepEqual(calls.map((c) => c.path), ['rpc/claim_reflection']);
  assert.deepEqual(calls[0].body, { p_limit: 10 });
});

test('a reflection under the limit is written and saved with the entry', async () => {
  anthropic.messages.create = async () => ({ content: [{ type: 'text', text: '## Season\nYou are descending.' }] });
  routes['POST rpc/claim_reflection'] = () => [200, true];
  routes['POST history_entries'] = () => [201, [savedRow]];
  const res = await call('POST', '/api/rhythm/reflect', { body: { title: 'Tuesday', content: 'A long day.' }, auth: token() });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.reflection, '## Season\nYou are descending.');
  assert.deepEqual(body.saved, savedRow);
  const save = calls.find((c) => c.path === 'history_entries');
  assert.equal(save.body.kind, 'reflection');
  assert.equal(save.body.law, 'rhythm');
  assert.equal(save.body.title, 'Tuesday');
  assert.equal(save.body.input.content, 'A long day.');
  assert.equal(save.body.result.reflection, '## Season\nYou are descending.');
});

test('an assessment and a reflection from the same visit are saved with the same session', async () => {
  anthropic.messages.create = async () => ({ content: [{ type: 'text', text: 'A reflection.' }] });
  routes['POST rpc/claim_reflection'] = () => [200, true];
  routes['POST history_entries'] = () => [201, [savedRow]];
  const session = '33333333-3333-4333-8333-333333333333';
  const extra = { 'x-history-session': session.toUpperCase() };
  await call('POST', '/api/rhythm/assess', { body: { season: 'peak', activity: 'executing' }, auth: token(), extra });
  await call('POST', '/api/rhythm/reflect', { body: { content: 'A long day.' }, auth: token(), extra });
  const saves = calls.filter((c) => c.path === 'history_entries');
  assert.deepEqual(saves.map((c) => [c.body.kind, c.body.input.session]), [['assessment', session], ['reflection', session]]);
  assert.equal(saves[0].body.input.season, 'peak', 'the assessment answers are kept as sent');
});

test('a session header that is not an id is ignored', async () => {
  routes['POST history_entries'] = () => [201, [savedRow]];
  await call('POST', '/api/polarity/assess', { body: { scale: 'anxiety-excitement', position: 2 }, auth: token(), extra: { 'x-history-session': 'not-an-id' } });
  assert.deepEqual(calls[0].body.input, { scale: 'anxiety-excitement', position: 2 });
});

test('a failed Claude call is not saved', async () => {
  anthropic.messages.create = async () => { throw Object.assign(new Error('overloaded'), { status: 529 }); };
  routes['POST rpc/claim_reflection'] = () => [200, true];
  const res = await call('POST', '/api/rhythm/reflect', { body: { content: 'A long day.' }, auth: token() });
  assert.equal(res.status, 502);
  assert.equal(calls.some((c) => c.path === 'history_entries'), false);
});

test('without the database set up, reflections still work', async () => {
  anthropic.messages.create = async () => ({ content: [{ type: 'text', text: 'ok' }] });
  routes['POST rpc/claim_reflection'] = () => [404, { code: 'PGRST202' }];
  routes['POST history_entries'] = () => [404, { code: 'PGRST205' }];
  const res = await call('POST', '/api/polarity/reflect', { body: { content: 'Nervous about my talk.' }, auth: token() });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).saved, null);
});

test('the general journal endpoint is not part of any law\'s history', async () => {
  anthropic.messages.create = async () => ({ content: [{ type: 'text', text: 'ok' }] });
  const res = await call('POST', '/api/journal/reflect', { body: { content: 'A day.' }, auth: token() });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 0);
});

test('history needs sign-in', async () => {
  assert.equal((await call('GET', '/api/history')).status, 401);
  assert.equal((await call('GET', '/api/history', { auth: token(undefined, 'wrong-secret') })).status, 401);
  assert.equal(calls.length, 0);
});

test('history lists the person\'s items and today\'s reflection count', async () => {
  const items = [{ id: savedRow.id, law: 'rhythm', kind: 'assessment', title: null, input: {}, result: {}, created_at: savedRow.created_at }];
  routes['GET history_entries'] = () => [200, items];
  routes['GET reflection_usage'] = () => [200, [{ count: 3 }]];
  const res = await call('GET', '/api/history?law=rhythm', { auth: token() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { items, reflections: { usedToday: 3, dailyLimit: 10 } });
  const list = calls.find((c) => c.path === 'history_entries');
  assert.match(list.search, /law=eq\.rhythm/);
  assert.match(list.search, /order=created_at\.desc/);
  assert.match(list.search, /limit=100/);
});

test('an unknown law filter is ignored', async () => {
  routes['GET history_entries'] = () => [200, []];
  routes['GET reflection_usage'] = () => [200, []];
  const res = await call('GET', '/api/history?law=evil%26id=neq.0', { auth: token() });
  assert.equal(res.status, 200);
  assert.doesNotMatch(calls.find((c) => c.path === 'history_entries').search, /law=/);
});

test('history says when the database is not set up', async () => {
  routes['GET history_entries'] = () => [404, { code: 'PGRST205' }];
  routes['GET reflection_usage'] = () => [404, { code: 'PGRST205' }];
  const res = await call('GET', '/api/history', { auth: token() });
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /not set up/);
});

test('deleting checks the id and deletes only through the person\'s token', async () => {
  assert.equal((await call('DELETE', '/api/history/not-a-uuid', { auth: token() })).status, 400);
  assert.equal(calls.length, 0);

  routes['DELETE history_entries'] = () => [200, [{ id: savedRow.id }]];
  const t = token();
  const res = await call('DELETE', `/api/history/${savedRow.id}`, { auth: t });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { deleted: savedRow.id });
  assert.match(calls[0].search, new RegExp(`id=eq\\.${savedRow.id}`));
  assert.equal(calls[0].headers.Authorization, `Bearer ${t}`);

  routes['DELETE history_entries'] = () => [200, []];
  assert.equal((await call('DELETE', `/api/history/${savedRow.id}`, { auth: t })).status, 404);
});

test('the daily limit comes from REFLECTIONS_PER_DAY, within 1 to 100', () => {
  assert.equal(dailyReflectionLimit({}), 10);
  assert.equal(dailyReflectionLimit({ REFLECTIONS_PER_DAY: '5' }), 5);
  assert.equal(dailyReflectionLimit({ REFLECTIONS_PER_DAY: '500' }), 100);
  assert.equal(dailyReflectionLimit({ REFLECTIONS_PER_DAY: 'lots' }), 10);
  assert.equal(dailyReflectionLimit({ REFLECTIONS_PER_DAY: '0' }), 10);
});

test('the store is not configured without the Supabase address and public key', () => {
  assert.equal(createHistoryStore({ env: {} }).configured(), false);
  assert.equal(createHistoryStore({ env: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k' } }).configured(), true);
});
