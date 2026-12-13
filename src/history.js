// A signed-in person's history: their saved assessments and reflections, and the daily
// reflection count. Stored in the Supabase database (see supabase/history.sql).
//
// The server talks to Supabase's REST API with the person's own sign-in token, so the
// database's row-level security decides what they can read and change: only their own rows.
// No service key is used. Until the SQL has been run, saving is skipped, the daily cap is not
// enforced, and the History tab says it is not set up yet; everything else keeps working.

import express from 'express';

export const LAW_IDS = new Set([
  'correspondence', 'proportionality', 'cultivation', 'compensation', 'reciprocity', 'rhythm', 'polarity',
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 100;

// The database tables or functions are missing: the SQL has not been run yet.
export class NotSetUpError extends Error {}
export class StoreError extends Error {}

const today = (now) => new Date(now()).toISOString().slice(0, 10); // UTC date, as the database uses

export function createHistoryStore({ env = process.env, fetchImpl, now = () => Date.now() } = {}) {
  const configured = () => Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);

  async function call(token, path, { method = 'GET', body, prefer } = {}) {
    const headers = {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    const res = await (fetchImpl ?? globalThis.fetch)(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (res.status === 404 || ['PGRST202', 'PGRST205', '42P01', '42883'].includes(data?.code)) {
      throw new NotSetUpError('History tables are not set up.');
    }
    if (!res.ok) throw new StoreError(`Database answered ${res.status}${data?.code ? ` (${data.code})` : ''}.`);
    return data;
  }

  return {
    configured,

    async save(token, { law, kind, title, input, result }) {
      const rows = await call(token, 'history_entries?select=id,created_at', {
        method: 'POST',
        body: { law, kind, title: title ?? null, input: input ?? {}, result: result ?? {} },
        prefer: 'return=representation',
      });
      return Array.isArray(rows) ? rows[0] : null;
    },

    async list(token, { law } = {}) {
      const filter = law ? `&law=eq.${encodeURIComponent(law)}` : '';
      return call(token, `history_entries?select=id,law,kind,title,input,result,created_at&order=created_at.desc&limit=${LIST_LIMIT}${filter}`);
    },

    async remove(token, id) {
      const rows = await call(token, `history_entries?id=eq.${id}&select=id`, { method: 'DELETE', prefer: 'return=representation' });
      return Array.isArray(rows) && rows.length > 0;
    },

    // Counts one reflection against today's limit. Returns false when the limit is reached.
    async claimReflection(token, limit) {
      return (await call(token, 'rpc/claim_reflection', { method: 'POST', body: { p_limit: limit } })) === true;
    },

    async reflectionsToday(token) {
      const rows = await call(token, `reflection_usage?select=count&day=eq.${today(now)}`);
      return Array.isArray(rows) && rows[0] ? Number(rows[0].count) || 0 : 0;
    },
  };
}

export function dailyReflectionLimit(env = process.env) {
  const n = Number.parseInt(env.REFLECTIONS_PER_DAY, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 10;
}

const quietLog = (what, error) => {
  if (error instanceof NotSetUpError) return; // expected until the SQL is run
  console.error(`History ${what} failed:`, error?.name || 'Error', error?.message || '');
};

export function createHistory({ store = createHistoryStore(), env = process.env } = {}) {
  const ready = (req) => Boolean(req.user && req.accessToken && store.configured());

  // Saves a successful assessment or reflection for a signed-in person, then answers with
  // the same result plus `saved` ({ id, created_at }, or null if it could not be saved).
  //
  // The page sends an X-History-Session header (a random id per visit to a law tab), so an
  // assessment and a reflection from the same visit are kept together as one session in
  // History. It is stored in the row's input as `session`.
  function record(kind) {
    return (req, res, next) => {
      const law = req.params.law; // read now: the law's own router replaces req.params
      if (!ready(req) || !LAW_IDS.has(law)) return next();
      const header = req.headers?.['x-history-session'];
      const session = typeof header === 'string' && UUID.test(header) ? header.toLowerCase() : undefined;
      const send = res.json.bind(res);
      res.json = (body) => {
        if (res.statusCode >= 400 || !body || typeof body !== 'object' || Array.isArray(body)) return send(body);
        const input = req.body && typeof req.body === 'object' ? req.body : {};
        const row = kind === 'reflection'
          ? { law, kind, title: body.title, input: { title: input.title, content: input.content, focus: input.focus, session }, result: body }
          : { law, kind, title: null, input: session ? { ...input, session } : input, result: body };
        store.save(req.accessToken, row)
          .then((saved) => send({ ...body, saved: saved || null }))
          .catch((error) => { quietLog('save', error); send({ ...body, saved: null }); });
        return res;
      };
      next();
    };
  }

  // Enforces the daily reflection limit for signed-in people. If the database is not set up
  // or cannot be reached, the reflection goes ahead (the per-minute limit still applies).
  async function claimReflection(req, res, next) {
    if (!ready(req) || !LAW_IDS.has(req.params.law)) return next();
    const limit = dailyReflectionLimit(env);
    try {
      if (!(await store.claimReflection(req.accessToken, limit))) {
        return res.status(429).json({
          error: `You have used today's ${limit} reflections. You can reflect again after midnight UTC; assessments are unlimited.`,
        });
      }
    } catch (error) {
      quietLog('daily limit check', error);
    }
    return next();
  }

  const router = express.Router();
  const notReady = (res) => res.status(503).json({ error: 'History is not set up on this site yet.' });

  router.get('/', async (req, res) => {
    if (!store.configured()) return notReady(res);
    const law = typeof req.query.law === 'string' && LAW_IDS.has(req.query.law) ? req.query.law : undefined;
    try {
      const [items, used] = await Promise.all([
        store.list(req.accessToken, { law }),
        store.reflectionsToday(req.accessToken).catch(() => 0),
      ]);
      res.json({ items: Array.isArray(items) ? items : [], reflections: { usedToday: used, dailyLimit: dailyReflectionLimit(env) } });
    } catch (error) {
      if (error instanceof NotSetUpError) return notReady(res);
      quietLog('list', error);
      res.status(502).json({ error: 'Your history could not be loaded. Please try again.' });
    }
  });

  router.delete('/:id', async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Unknown history item.' });
    if (!store.configured()) return notReady(res);
    try {
      if (!(await store.remove(req.accessToken, req.params.id))) return res.status(404).json({ error: 'That item was not found.' });
      res.json({ deleted: req.params.id });
    } catch (error) {
      if (error instanceof NotSetUpError) return notReady(res);
      quietLog('delete', error);
      res.status(502).json({ error: 'That item could not be deleted. Please try again.' });
    }
  });

  return { record, claimReflection, router };
}
