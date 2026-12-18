// Which laws and features each person can use.
//
//  - Signed out: nothing yet. A free account unlocks the free laws.
//  - Free account: the assessments for the free laws, Rhythm and Compensation.
//  - Pro (an active or trialing subscription, or complimentary Pro): all seven laws and reflections.
//
// The limits apply whenever sign-in is set up (SUPABASE_URL and SUPABASE_ANON_KEY), which is
// also when the page shows its sign-in form. Without sign-in nobody can have an account, so
// everything stays open (for example when running the app locally).
//
// The plan is read from the user_subscriptions table (supabase/billing.sql) with the person's
// own sign-in token: row-level security lets them read only their own row, so no service key
// is needed. Complimentary Pro, for Kickstarter backers, investors and testers, comes from the
// pro_grants table (supabase/pro_grants.sql): a row with the person's email and an end date
// that has not passed (or none). Row-level security matches it to the email in the sign-in
// token. If neither can be read, the person is treated as on the free plan.

import { LAW_IDS } from './history.js';

export const FREE_LAWS = ['rhythm', 'compensation'];
export const PRO_STATUSES = ['active', 'trialing'];
export const UPGRADE_MESSAGE = 'Join Pro to have access to all 7 laws and reflections.';
export const SIGN_UP_MESSAGE = 'Create a free account or sign in to use the Rhythm and Compensation assessments.';

export const isProStatus = (status) => PRO_STATUSES.includes(status);

// The last day of the longest-running grant that is still valid ('YYYY-MM-DD'): null if one
// has no end date, undefined if there is none. A grant runs to the end of its end date (UTC).
export function currentGrant(grants, now = Date.now()) {
  const DAY = 24 * 60 * 60 * 1000;
  let best;
  for (const grant of grants) {
    if (grant?.ends_on == null) return null;
    const end = Date.parse(`${grant.ends_on}T00:00:00Z`) + DAY;
    if (Number.isFinite(end) && end > now && (best === undefined || grant.ends_on > best)) best = grant.ends_on;
  }
  return best;
}

export function createAccess({ env = process.env, fetchImpl } = {}) {
  const tiersOn = () => Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);

  // Reads rows from a table with the person's own token. Returns [] if they cannot be read.
  async function readOwnRows(req, what, path) {
    try {
      const base = env.SUPABASE_URL.replace(/\/+$/, '');
      const res = await (fetchImpl ?? globalThis.fetch)(`${base}/rest/v1/${path}`, {
        headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${req.accessToken}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const rows = await res.json();
        return Array.isArray(rows) ? rows : [];
      }
      // 404 means the table has not been created, which is normal before its SQL has been run.
      if (res.status !== 404) console.error(`${what} lookup failed: the database answered ${res.status}.`);
    } catch (error) {
      console.error(`${what} lookup failed:`, error?.name || 'Error');
    }
    return [];
  }

  // 'none' when signed out, otherwise 'free' or 'pro'. Looked up once per request. When Pro
  // comes only from a complimentary grant, req.grant.until holds its last day (null: no end).
  async function planFor(req) {
    if (!req.user || !req.accessToken) return 'none';
    if (req.plan) return req.plan;
    const [subscriptions, grants] = await Promise.all([
      readOwnRows(req, 'Plan', `user_subscriptions?select=status&user_id=eq.${encodeURIComponent(req.user.id)}&limit=1`),
      readOwnRows(req, 'Grant', 'pro_grants?select=ends_on&limit=20'),
    ]);
    let plan = 'free';
    if (isProStatus(subscriptions[0]?.status)) plan = 'pro';
    else {
      const until = currentGrant(grants);
      if (until !== undefined) {
        plan = 'pro';
        req.grant = { until };
      }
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
      ...(req.grant ? { grant: req.grant } : {}),
    });
  }

  return { tiersOn, planFor, assessment, pro, summary };
}
