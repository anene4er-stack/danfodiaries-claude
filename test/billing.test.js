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
