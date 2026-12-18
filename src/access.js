// Which laws and features each person can use.
//
//  - Signed out: nothing yet. A free account unlocks the free laws.
//  - Free account: the assessments for the free laws, Rhythm and Compensation.
//  - Pro (an active or trialing subscription): all seven laws and reflections.
//
// The limits apply whenever sign-in is set up (SUPABASE_URL and SUPABASE_ANON_KEY), which is
// also when the page shows its sign-in form. Without sign-in nobody can have an account, so
// everything stays open (for example when running the app locally).
//
// The plan is read from the user_subscriptions table (supabase/billing.sql) with the person's
// own sign-in token: row-level security lets them read only their own row, so no service key
// is needed. If it cannot be read, the person is treated as on the free plan.

import { LAW_IDS } from './history.js';

export const FREE_LAWS = ['rhythm', 'compensation'];
export const PRO_STATUSES = ['active', 'trialing'];
export const UPGRADE_MESSAGE = 'Join Pro to have access to all 7 laws and reflections.';
export const SIGN_UP_MESSAGE = 'Create a free account or sign in to use the Rhythm and Compensation assessments.';

export const isProStatus = (status) => PRO_STATUSES.includes(status);

export function createAccess({ env = process.env, fetchImpl } = {}) {
  const tiersOn = () => Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);

  // 'none' when signed out, otherwise 'free' or 'pro'. Looked up once per request.
  async function planFor(req) {
    if (!req.user || !req.accessToken) return 'none';
    if (req.plan) return req.plan;
    let plan = 'free';
    try {
      const base = env.SUPABASE_URL.replace(/\/+$/, '');
      const res = await (fetchImpl ?? globalThis.fetch)(
        `${base}/rest/v1/user_subscriptions?select=status&user_id=eq.${encodeURIComponent(req.user.id)}&limit=1`,
        {
          headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${req.accessToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && isProStatus(rows[0]?.status)) plan = 'pro';
      } else {
        console.error(`Plan lookup failed: the database answered ${res.status}.`);
      }
    } catch (error) {
      console.error('Plan lookup failed:', error?.name || 'Error');
    }
    req.plan = plan;
    return plan;
  }

  const signInFirst = (res, message) => res.status(401).json({ error: message, access: 'sign-in' });
  const needsPro = (res) => res.status(403).json({ error: UPGRADE_MESSAGE, access: 'pro' });

  // For POST /api/:law/assess, after the sign-in token has been read.
  async function assessment(req, res, next) {
    const law = req.params.law;
    if (!tiersOn() || !LAW_IDS.has(law)) return next();
    if (!req.user) return signInFirst(res, `${SIGN_UP_MESSAGE} ${UPGRADE_MESSAGE}`);
    if (FREE_LAWS.includes(law) || (await planFor(req)) === 'pro') return next();
    return needsPro(res);
  }

  // For reflections and anything else that calls Claude: Pro only.
  async function pro(req, res, next) {
    if (!tiersOn()) return next();
    if (!req.user) return signInFirst(res, `Sign in to use reflections. ${UPGRADE_MESSAGE}`);
    if ((await planFor(req)) === 'pro') return next();
    return needsPro(res);
  }

  // GET /api/access: what the page should show as open or locked for this person.
  async function summary(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!tiersOn()) {
      return res.json({ tiers: false, plan: 'open', laws: [...LAW_IDS], reflections: true, freeLaws: FREE_LAWS });
    }
    const plan = await planFor(req);
    res.json({
      tiers: true,
      plan,
      laws: plan === 'pro' ? [...LAW_IDS] : plan === 'free' ? FREE_LAWS : [],
      reflections: plan === 'pro',
      freeLaws: FREE_LAWS,
    });
  }

  return { tiersOn, planFor, assessment, pro, summary };
}
