---
name: check-live-site
description: Check that the live 7 Laws App site on Netlify (7laws.app) is up after a deploy or merge, and diagnose failures, especially reflection errors, from Netlify's function logs. Use when asked to check, verify or test the live site or a deploy, or when visitors report errors.
---

# Check the live 7 Laws App site

The site is at https://7laws.app. Its Netlify project, GitHub repository and cloud environment still have older internal names, used below only because the tools need them.

The site is the Netlify project **danfodiaries-laws**:

- Site id: `723bee60-4aa5-4a3e-b561-faa75f52bada`
- URL: https://7laws.app (the custom domain; the Netlify default address also serves the site)
- Admin: https://app.netlify.com/projects/danfodiaries-laws

Netlify builds `main` from GitHub (`anene4er-stack/danfodiaries-claude`). The static page comes from `public/`. The API is a single function, `netlify/functions/api.mjs`, which wraps the Express app in `src/server.js`.

## 1. Make sure the site can be reached

The cloud session's network must allow `7laws.app`. The personal environment **danfodiaries** allows it. If `curl` fails with `CONNECT tunnel failed, response 403`, the session isn't on that environment. Do this:

1. Call `get_environment`.
2. If **danfodiaries** is listed in `saved_for_session_repositories`, move this session onto it with `switch_environment`.

Don't treat a blocked request as "the site is down".

## 2. Probe the site

```bash
B=https://7laws.app
for u in / /app.js /styles.css /api /api/config /api/access /health /api/rhythm /api/history; do
  echo "$u $(curl -s -o /dev/null -w '%{http_code}' $B$u)"
done
curl -s $B/ | grep -o '<title>[^<]*'
curl -s $B/health; echo
# Free and Pro: what a signed-out visitor gets
curl -s $B/api/access; echo
# Assessment without a sign-in: refused when sign-in is set up (free accounts get Rhythm and Compensation)
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"season":"valley","activity":"restoring"}' $B/api/rhythm/assess | tail -c 200
# Analytics: a valid event is accepted, anything else is refused
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"event":"page_view","visitorId":"livecheck-0000-0000-0000-000000000001","props":{"page":"about"}}' $B/api/events
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"event":"not_an_event","visitorId":"livecheck-0000-0000-0000-000000000001"}' $B/api/events
# Reflection: calls Claude once if a valid key is set
curl -s -D - -w '\n%{http_code}\n' -X POST -H 'Content-Type: application/json' \
  -d '{"content":"A short test entry."}' $B/api/rhythm/reflect | grep -iE '^x-nf-request-id|^\{|^[0-9]{3}$'
```

What a healthy site returns:

- Every GET returns 200, except `/api/history`, which returns 401 without a sign-in token.
- The page title is "7 Laws App", and `/api` reports `"name":"7 Laws App API"`.
- `/health` returns `{"status":"ok",...}`.
- `/api/access` returns `{"tiers":true,"plan":"none","laws":[],"reflections":false,"freeLaws":["rhythm","compensation"]}`. If it says `"tiers":false`, sign-in (Supabase) is not set up on Netlify, so every law and reflection is open to everyone.
- The signed-out assessment returns 401 "Create a free account or sign in to use the Rhythm and Compensation assessments. Join Pro…". With `"tiers":false` it returns 200 with JSON instead.
- Free accounts get the Rhythm and Compensation assessments; Pro (an `active` or `trialing` row in `user_subscriptions`) gets all seven laws and reflections. A signed-in request that gets 403 "Join Pro to have access to all 7 laws and reflections." is on the free plan. If a paying member gets 403, check their `user_subscriptions` row and that `supabase/billing.sql` has been run. Complimentary Pro (backers, investors) comes from a `pro_grants` row with the person's email and an `ends_on` date that has not passed; if a backer gets 403, check that row and that `supabase/pro_grants.sql` has been run.
- `GET /api/history` without a token returns 401 "Please sign in to see your history." A 503 "History is not set up on this site yet" for a signed-in request means `supabase/history.sql` has not been run in Supabase.
- The valid analytics event returns 202 `{"ok":true}` and the unknown one returns 400. Each accepted event is logged as `analytics <event> <law or page>`, so a `get-request-logs` search for `LogText` `analytics page_view` should find the test event. The check adds one test page view to the counts.

## 3. Read the reflection result

| Status and message | Meaning |
|---|---|
| 200 with `title` and `reflection` | Works. |
| 503 "Reflections are not set up on this site yet" | No `ANTHROPIC_API_KEY` is set on Netlify. This is expected if the owner chose assessments only. |
| 401 "Please sign in…", 401 "Sign in to use reflections…" or 503 "Sign-in is not configured…" | The app's own sign-in check (`src/auth.js`, `src/access.js`), not Anthropic. Reflections need a signed-in Pro member. |
| 403 "Join Pro to have access to all 7 laws and reflections." | Signed in, but on the free plan (`src/access.js`). |
| 429 | The per-visitor rate limit was hit (10 per minute). Wait and retry. |
| 502 "Something went wrong while contacting the assistant." | Anthropic refused the call. The real reason is only in the logs, so go to step 4. |

## 4. Find the real cause in Netlify's logs

Use the Netlify MCP tool `netlify-observability-services-reader`. Timestamps are in milliseconds; get the current time with `echo $(( $(date +%s) * 1000 ))`.

- **Logs by text:** call `get-request-logs` with the site id, a `from_ts` and `to_ts` window, and the filter `{"field":"LogText","op":"=","value":"Assistant request failed"}`. The server logs `Assistant request failed: <name> <status> <reason>`.
- **One request:** call `get-request-detail` with the `x-nf-request-id` from step 2.

How to read the status:

- **401:** the key is invalid, revoked or expired. Use the `danfodiaries-api-key-rotation` skill if it's available. Otherwise tell the owner to replace `ANTHROPIC_API_KEY` under Project configuration → Environment variables, then redeploy.
- **400:** the request was rejected, for example a parameter the model no longer accepts or an unknown model. Check the `CLAUDE_MODEL` value and the request in the router's `reflect` handler.
- **429 or 529:** Anthropic's rate limit or overload. Retry later.

## 5. Check which code is live

Netlify's `get-project` can report an empty `currentDeploy` even while the site is serving. Don't rely on it. Instead, compare the live files with `main`:

```bash
git fetch -q origin main
diff <(curl -s $B/app.js) <(git show origin/main:public/app.js) && echo "live app.js matches main"
```

If they differ, the newest deploy is still building or has failed. Ask the owner to look at https://app.netlify.com/projects/danfodiaries-laws/deploys.

## Rules

- Never print, read back or change `ANTHROPIC_API_KEY` or any other secret. Report only whether a key is present and what Anthropic answered.
- Don't change visitor access (public or private) or environment variables unless the owner asks.
- Report each check as passed or failed, with the status code. Say plainly which checks you couldn't run.
