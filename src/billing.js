import express from 'express';
import crypto from 'node:crypto';

const PLAN_PRICES = {
  monthly: () => process.env.STRIPE_PRICE_MONTHLY,
  annual: () => process.env.STRIPE_PRICE_ANNUAL,
};
const APP_URL = () => (process.env.APP_URL || '').replace(/\/+$/, '');

function stripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
function stripeHeaders() {
  return { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' };
}
async function stripeRequest(path, params, method = 'POST') {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: stripeHeaders(),
    body: method === 'GET' ? undefined : new URLSearchParams(params),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || 'The payment provider could not complete the request.');
    error.status = response.status;
    throw error;
  }
  return data;
}
async function dbRequest(path, { method = 'GET', body } = {}) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const response = await fetch(`${base}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error('Subscription records could not be updated.');
  return data;
}
function verifyStripeSignature(rawBody, header, secret, now = Date.now()) {
  if (!rawBody || typeof header !== 'string' || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((part) => part.split('=')));
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || Math.abs(Math.floor(now / 1000) - timestamp) > 300 || !parts.v1) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(parts.v1, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function subscriptionRow(subscription, userId) {
  return {
    user_id: userId,
    stripe_customer_id: String(subscription.customer || ''),
    stripe_subscription_id: subscription.id,
    stripe_price_id: subscription.items?.data?.[0]?.price?.id || null,
    status: subscription.status,
    current_period_end: subscription.current_period_end ? new Date(subscription.current_period_end * 1000).toISOString() : null,
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
  };
}

export function createBillingRouter({ requireSignedIn }) {
  const router = express.Router();
  const signedIn = requireSignedIn;

  router.get('/status', signedIn, async (req, res) => {
    if (!stripeConfigured()) return res.status(503).json({ error: 'Billing is not configured yet.' });
    try {
      const rows = await dbRequest(`user_subscriptions?select=status,current_period_end,cancel_at_period_end&user_id=eq.${encodeURIComponent(req.user.id)}&limit=1`);
      const sub = rows?.[0] || null;
      res.json({ plan: sub && ['active', 'trialing'].includes(sub.status) ? 'pro' : 'free', subscription: sub });
    } catch {
      res.status(502).json({ error: 'Your subscription status could not be loaded.' });
    }
  });

  router.post('/checkout', signedIn, async (req, res) => {
    if (!stripeConfigured()) return res.status(503).json({ error: 'Billing is not configured yet.' });
    const plan = req.body?.plan;
    const price = PLAN_PRICES[plan]?.();
    if (!price) return res.status(400).json({ error: 'Choose a valid subscription plan.' });
    if (!APP_URL()) return res.status(503).json({ error: 'APP_URL is not configured.' });
    try {
      const existing = await dbRequest(`user_subscriptions?select=stripe_customer_id&user_id=eq.${encodeURIComponent(req.user.id)}&limit=1`);
      let customerId = existing?.[0]?.stripe_customer_id;
      if (!customerId) {
        const customer = await stripeRequest('customers', {
          email: req.user.email || '',
          'metadata[supabase_user_id]': req.user.id,
        });
        customerId = customer.id;
        await dbRequest('user_subscriptions?on_conflict=user_id', {
          method: 'POST', body: { user_id: req.user.id, stripe_customer_id: customerId, status: 'incomplete' },
        });
      }
      const session = await stripeRequest('checkout/sessions', {
        mode: 'subscription',
        customer: customerId,
        'line_items[0][price]': price,
        'line_items[0][quantity]': '1',
        success_url: `${APP_URL()}/?billing=success`,
        cancel_url: `${APP_URL()}/?billing=cancelled`,
        'metadata[supabase_user_id]': req.user.id,
        'subscription_data[metadata][supabase_user_id]': req.user.id,
      });
      res.json({ url: session.url });
    } catch (error) {
      res.status(502).json({ error: error.status === 400 ? error.message : 'Checkout could not be started. Please try again.' });
    }
  });

  router.post('/portal', signedIn, async (req, res) => {
    if (!stripeConfigured()) return res.status(503).json({ error: 'Billing is not configured yet.' });
    if (!APP_URL()) return res.status(503).json({ error: 'APP_URL is not configured.' });
    try {
      const rows = await dbRequest(`user_subscriptions?select=stripe_customer_id&user_id=eq.${encodeURIComponent(req.user.id)}&limit=1`);
      const customerId = rows?.[0]?.stripe_customer_id;
      if (!customerId) return res.status(404).json({ error: 'No billing account was found.' });
      const session = await stripeRequest('billing_portal/sessions', {
        customer: customerId, return_url: APP_URL(),
      });
      res.json({ url: session.url });
    } catch {
      res.status(502).json({ error: 'Billing management could not be opened.' });
    }
  });

  router.post('/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    if (!process.env.STRIPE_WEBHOOK_SECRET || !verifyStripeSignature(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)) {
      return res.status(400).send('Invalid webhook signature.');
    }
    let event;
    try { event = JSON.parse(req.body.toString('utf8')); }
    catch { return res.status(400).send('Invalid event body.'); }
    try {
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const userId = session.metadata?.supabase_user_id;
        if (userId && session.subscription) {
          const subscription = await stripeRequest(`subscriptions/${session.subscription}`, {}, 'GET');
          await dbRequest('user_subscriptions?on_conflict=user_id', {
            method: 'POST', body: subscriptionRow(subscription, userId),
          });
        }
      } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
        const subscription = event.data.object;
        const userId = subscription.metadata?.supabase_user_id;
        if (userId) await dbRequest('user_subscriptions?on_conflict=user_id', {
          method: 'POST', body: subscriptionRow(subscription, userId),
        });
      }
      res.json({ received: true });
    } catch {
      res.status(500).json({ error: 'Webhook processing failed. Stripe can retry this event.' });
    }
  });

  return router;
}

export { verifyStripeSignature };
