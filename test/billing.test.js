import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyStripeSignature } from '../src/billing.js';

test('Stripe webhook signatures are accepted only when signed, recent, and unchanged', () => {
  const secret = 'whsec_test_secret';
  const now = 1_800_000_000_000;
  const timestamp = Math.floor(now / 1000);
  const body = Buffer.from(JSON.stringify({ id: 'evt_test', type: 'checkout.session.completed' }));
  const digest = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex');
  const header = `t=${timestamp},v1=${digest}`;

  assert.equal(verifyStripeSignature(body, header, secret, now), true);
  assert.equal(verifyStripeSignature(Buffer.from('{"id":"tampered"}'), header, secret, now), false);
  assert.equal(verifyStripeSignature(body, header, 'wrong_secret', now), false);
  assert.equal(verifyStripeSignature(body, header, secret, now + 301_000), false);
  assert.equal(verifyStripeSignature(body, 'not-a-signature', secret, now), false);
});

import express from 'express';
import { paymentLinkUrl, portalLinkUrl, sessionSubscriptionRow, createBillingRouter } from '../src/billing.js';

const USER = { id: '9242ddf3-0a35-4e98-8952-0c4204ad4b48', email: 'person@example.com' };

test('Payment Link URLs carry the user and only point at Stripe hosts', () => {
  const url = new URL(paymentLinkUrl('https://buy.stripe.com/abc123', USER));
  assert.equal(url.origin + url.pathname, 'https://buy.stripe.com/abc123');
  assert.equal(url.searchParams.get('client_reference_id'), USER.id);
  assert.equal(url.searchParams.get('prefilled_email'), USER.email);
  assert.equal(paymentLinkUrl('https://evil.example.com/abc123', USER), null);
  assert.equal(paymentLinkUrl('http://buy.stripe.com/abc123', USER), null);
  assert.equal(paymentLinkUrl('not a url', USER), null);
  assert.equal(paymentLinkUrl(undefined, USER), null);
  assert.equal(new URL(portalLinkUrl('https://billing.stripe.com/p/login/xyz', USER)).searchParams.get('prefilled_email'), USER.email);
  assert.equal(portalLinkUrl('https://buy.stripe.com/xyz', USER), null);
});

test('A completed Payment Link checkout becomes an active subscription row', () => {
  const row = sessionSubscriptionRow({ client_reference_id: USER.id, customer: 'cus_1', subscription: 'sub_1', payment_status: 'paid' });
  assert.deepEqual(row, {
    user_id: USER.id, stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', stripe_price_id: null,
    status: 'active', current_period_end: null, cancel_at_period_end: false,
  });
  assert.equal(sessionSubscriptionRow({ client_reference_id: USER.id, customer: 'cus_1', subscription: 'sub_1', payment_status: 'unpaid' }).status, 'incomplete');
  assert.equal(sessionSubscriptionRow({ client_reference_id: 'not-a-uuid', subscription: 'sub_1', payment_status: 'paid' }), null);
  assert.equal(sessionSubscriptionRow({ client_reference_id: USER.id, payment_status: 'paid' }), null);
});

async function withBillingApp(env, run) {
  const saved = {};
  const keys = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_MONTHLY', 'STRIPE_PRICE_ANNUAL', 'APP_URL',
    'STRIPE_PAYMENT_LINK_MONTHLY', 'STRIPE_PAYMENT_LINK_ANNUAL', 'STRIPE_PORTAL_LINK', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
  for (const key of keys) { saved[key] = process.env[key]; delete process.env[key]; }
  Object.assign(process.env, env);
  const realFetch = globalThis.fetch;
  const dbCalls = [];
  const dbRows = { lookup: [] };
  const app = express();
  app.use('/api/billing/webhook', express.raw({ type: 'application/json' }));
  app.use(express.json());
  app.use('/api/billing', createBillingRouter({ requireSignedIn: (req, _res, next) => { req.user = USER; next(); } }));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = async (input, init) => {
    const target = String(input);
    if (target.startsWith(base)) return realFetch(input, init);
    dbCalls.push({ target, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : undefined });
    const rows = target.includes('select=user_id') ? dbRows.lookup : [];
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try { await run({ base, dbCalls, dbRows }); }
  finally {
    globalThis.fetch = realFetch;
    server.close();
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
}

function signedWebhook(secret, event) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex');
  return { body, headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${timestamp},v1=${digest}` } };
}

test('Subscribe returns the Payment Link for the plan without needing a Stripe secret key', async () => {
  await withBillingApp({ STRIPE_PAYMENT_LINK_MONTHLY: 'https://buy.stripe.com/monthly1', STRIPE_PAYMENT_LINK_ANNUAL: 'https://buy.stripe.com/annual1' }, async ({ base }) => {
    const post = (path, body) => fetch(`${base}/api/billing/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const monthly = await (await post('checkout', { plan: 'monthly' })).json();
    assert.equal(new URL(monthly.url).pathname, '/monthly1');
    assert.equal(new URL(monthly.url).searchParams.get('client_reference_id'), USER.id);
    assert.equal(new URL((await (await post('checkout', { plan: 'annual' })).json()).url).pathname, '/annual1');
    assert.equal((await post('checkout', { plan: 'constructor' })).status, 400);
    assert.equal((await post('checkout', {})).status, 400);
  });
});

test('Without Payment Links or a Stripe key, checkout says billing is not configured', async () => {
  await withBillingApp({ SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'service' }, async ({ base }) => {
    const response = await fetch(`${base}/api/billing/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: 'monthly' }) });
    assert.equal(response.status, 503);
  });
});

test('The webhook records a Payment Link subscription and later updates find the user by subscription id', async () => {
  const secret = 'whsec_link_test';
  const env = { STRIPE_WEBHOOK_SECRET: secret, SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'service' };
  await withBillingApp(env, async ({ base, dbCalls, dbRows }) => {
    const send = async (event) => {
      const { body, headers } = signedWebhook(secret, event);
      return fetch(`${base}/api/billing/webhook`, { method: 'POST', headers, body });
    };

    const completed = await send({ type: 'checkout.session.completed', data: { object: { client_reference_id: USER.id, customer: 'cus_9', subscription: 'sub_9', payment_status: 'paid', metadata: {} } } });
    assert.equal(completed.status, 200);
    assert.equal(dbCalls.length, 1);
    assert.equal(dbCalls[0].method, 'POST');
    assert.equal(dbCalls[0].body.user_id, USER.id);
    assert.equal(dbCalls[0].body.status, 'active');
    assert.equal(dbCalls[0].body.stripe_subscription_id, 'sub_9');

    dbRows.lookup = [{ user_id: USER.id }];
    const periodEnd = 1_900_000_000;
    const updated = await send({ type: 'customer.subscription.updated', data: { object: { id: 'sub_9', customer: 'cus_9', status: 'past_due', current_period_end: periodEnd, cancel_at_period_end: true, metadata: {}, items: { data: [{ price: { id: 'price_x' } }] } } } });
    assert.equal(updated.status, 200);
    assert.match(dbCalls[1].target, /stripe_subscription_id=eq\.sub_9/);
    assert.equal(dbCalls[2].body.user_id, USER.id);
    assert.equal(dbCalls[2].body.status, 'past_due');
    assert.equal(dbCalls[2].body.cancel_at_period_end, true);

    dbRows.lookup = [];
    const before = dbCalls.length;
    const unknown = await send({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_unknown', status: 'canceled', metadata: {} } } });
    assert.equal(unknown.status, 200);
    assert.equal(dbCalls.length, before + 1);

    const bad = await fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=1,v1=00' }, body: '{}' });
    assert.equal(bad.status, 400);
  });
});

test('A Payment Link checkout with a bad client_reference_id is acknowledged without writing', async () => {
  const secret = 'whsec_link_test';
  await withBillingApp({ STRIPE_WEBHOOK_SECRET: secret, SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'service' }, async ({ base, dbCalls }) => {
    const { body, headers } = signedWebhook(secret, { type: 'checkout.session.completed', data: { object: { client_reference_id: 'nope', subscription: 'sub_1', payment_status: 'paid' } } });
    const response = await fetch(`${base}/api/billing/webhook`, { method: 'POST', headers, body });
    assert.equal(response.status, 200);
    assert.equal(dbCalls.length, 0);
  });
});
