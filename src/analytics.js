// Anonymous usage counts: which pages people open, which assessments they run,
// whether they sign up and whether they come back.
//
// The page sends small events to POST /api/events. Only the event names and
// property values listed here are accepted, so no journal text, email address
// or other personal detail can be recorded. Each accepted event is:
//  - written to the server log as one line ("analytics <event> <law>"), so it can be
//    counted in Netlify's logs even with nothing else set up; and
//  - sent to PostHog when POSTHOG_KEY is set, as an anonymous event keyed by a random
//    visitor id the browser keeps. PostHog then shows counts, funnels and retention.

export const EVENTS = new Set([
  'page_view',
  'assessment_run',
  'reflection_written',
  'signup',
  'signin',
]);

export const LAWS = new Set([
  'correspondence', 'proportionality', 'cultivation', 'compensation', 'reciprocity', 'rhythm', 'polarity',
]);

// home, laws, journal and profile are screens in the iOS and Android apps.
const PAGES = new Set(['about', 'history', 'home', 'laws', 'journal', 'profile', ...LAWS]);
const VISITOR_ID = /^[A-Za-z0-9-]{8,64}$/;

// Returns { event, visitorId, properties } for a valid event, otherwise null.
export function cleanEvent(body) {
  const { event, visitorId, props } = body || {};
  if (typeof event !== 'string' || !EVENTS.has(event)) return null;
  if (typeof visitorId !== 'string' || !VISITOR_ID.test(visitorId)) return null;
  const properties = {};
  if (props && typeof props === 'object') {
    if (typeof props.law === 'string' && LAWS.has(props.law)) properties.law = props.law;
    if (typeof props.page === 'string' && PAGES.has(props.page)) properties.page = props.page;
  }
  return { event, visitorId, properties };
}

export function createAnalytics({ env = process.env, fetchImpl = globalThis.fetch, log = console.log, timeoutMs = 2000 } = {}) {
  async function send({ event, visitorId, properties }) {
    const apiKey = env.POSTHOG_KEY;
    if (!apiKey) return false;
    const host = (env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${host}/i/v0/e/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          event,
          distinct_id: visitorId,
          properties: { ...properties, $process_person_profile: false, source: 'web' },
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      return res.ok;
    } catch {
      return false; // analytics must never break the page
    } finally {
      clearTimeout(timer);
    }
  }

  // Express handler for POST /api/events. Always answers 202 for a valid event,
  // whether or not PostHog accepted it, and 400 for anything else.
  async function handler(req, res) {
    const clean = cleanEvent(req.body);
    if (!clean) return res.status(400).json({ error: 'Unknown event.' });
    log(`analytics ${clean.event} ${clean.properties.law || clean.properties.page || ''}`.trim());
    await send(clean);
    res.status(202).json({ ok: true });
  }

  return { handler, send };
}
