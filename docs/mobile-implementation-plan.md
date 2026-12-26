# 7 Laws App — iOS and Android implementation plan

**Status:** Foundation, cloud builds, mobile navigation and dashboard, and sign-in links committed  
**Branch:** `mobile/ios-android-foundation`  
**Production baseline:** `main` (preserve unchanged)  
**Subscription pricing decision:** $8/month and $79/year

## 1. Goals and guardrails

Build iOS and Android apps from the existing 7 Laws App while preserving the production website and its backend. Mobile work must remain isolated on this branch until it has passed review and testing.

- Keep the existing Express API, Netlify deployment, Claude integration, Supabase data/authentication, and web Stripe checkout working.
- Do not commit production secrets, signing certificates, provisioning profiles, or service-role keys.
- Reuse the existing seven law frameworks and API endpoints rather than duplicating assessment logic in mobile clients.
- Maintain a shared mobile UI and business logic where practical.
- Treat the web subscription price as $8/month and $79/year. Verify Stripe product/price IDs and displayed website pricing before changing any production configuration.

## 2. Repository baseline

The current repository is a JavaScript web app with:
- Static frontend in `public/` (`index.html`, `app.js`, `styles.css`).
- Express API in `src/server.js`, exposed on Netlify through `netlify/functions/api.mjs`.
- Seven law modules: Correspondence, Proportionality, Cultivation, Compensation, Reciprocity, Rhythm, and Polarity.
- Claude integration, Supabase authentication/history/access, and Stripe billing modules.
- Automated Node test suite and GitHub Actions workflow.

The current stylesheet has no responsive media queries. The current page uses a header and wrapping law tabs, so a mobile-first navigation and dashboard redesign is required. The existing API should remain the source of truth for assessments, reflections, access rules, and history.

## 3. Recommended mobile architecture

Use **Capacitor** as the native container and retain a shared web technology stack for the first release. Add native iOS and Android projects only within this mobile branch.

Suggested structure (final paths to be confirmed after dependency and build review):
- `mobile/` — mobile-specific configuration, assets, and platform notes.
- `ios/` — generated native iOS project (created by Capacitor).
- `android/` — generated native Android project (created by Capacitor).
- Shared application UI remains in the web frontend or a clearly separated mobile entry point.

Before adding dependencies, inspect the current package scripts, Node version, and frontend assumptions. Pin compatible Capacitor package versions and commit the lockfile. Do not replace the existing Netlify build command or publish directory.

## 4. Mobile product experience

Design for phone screens first, with accessible touch targets, safe-area support, keyboard-aware forms, readable contrast, loading/empty/error states, and offline-aware messaging.

Primary navigation:
1. Home — welcome, progress snapshot, continue action, and recent activity.
2. Seven Laws — seven cards and dedicated law experiences.
3. Journal — create, review, and reflect on entries.
4. Assessments — assessment history and results.
5. AI Reflection — Claude-powered chat/reflection.
6. Profile — account, subscription, privacy, and settings.

Visual direction: premium dark navy, warm gold accents, restrained surfaces, sophisticated typography, calm and encouraging tone. Avoid changing the proprietary law names or their framework semantics.

## 5. Identity, data, and security

- Use Supabase authentication; never embed private Supabase or Anthropic credentials in the app bundle.
- Keep Claude requests on the existing server API.
- Continue enforcing authorization and Pro entitlements server-side.
- Store only necessary session material using an appropriate secure native storage approach; do not place access tokens in ordinary persistent web storage without a reviewed threat model.
- Preserve per-user history access and row-level security.
- Review deep links, logout/session expiry, network errors, rate limits, and analytics consent/privacy disclosures.
- Confirm mobile API origin configuration for development, staging, and production.

## 6. Subscription and store billing

Web pricing target: **$8/month and $79/year**.

Keep Stripe for website checkout and web customer portal. For subscriptions purchased inside native apps, implement the applicable Apple StoreKit / App Store In-App Purchase and Google Play Billing flows, subject to current store rules and eligibility. Do not assume web Stripe Payment Links can be used as an in-app purchase substitute.

Before implementation:
- Reconcile actual Stripe product/price IDs with the $8/$79 offer.
- Decide whether mobile users can sign in to an existing web-purchased subscription and how entitlements are synchronized.
- Design a server-verified receipt/purchase-token flow and a single entitlement model that safely handles web and store purchases.
- Implement restore purchases, renewal/cancellation/expiry handling, grace periods, refunds/revocations, and account linking.
- Review current Apple and Google policies and any regional/program exceptions at implementation time.

No production billing variables or prices should be changed as part of this planning commit.

## 7. Build and testing approach

### Phase A — foundation
- Confirm the Node/runtime baseline and existing test status.
- Add Capacitor dependencies and scripts on this branch only.
- Configure app identifiers, app display name, icons, splash assets, and environment-specific API base URLs.
- Generate iOS and Android shells without changing the Netlify production build.

### Phase B — responsive mobile UI
- Establish mobile navigation and dashboard shell.
- Adapt the seven law screens, assessments, journal, history, AI reflection, and account/billing views.
- Add accessibility, safe-area, keyboard, and device-size coverage.

### Phase C — native integration
- Configure iOS and Android projects.
- Add secure session handling, app links/deep links, lifecycle/network handling, and platform-specific purchase integration.
- Keep native capabilities minimal and permission requests justified.

### Phase D — quality and release
- Run existing backend tests and add mobile/API integration tests.
- Test on physical iOS and Android devices and supported OS versions.
- Verify authentication, seven law flows, history isolation, subscription entitlement, restore, and failure states.
- Complete privacy disclosures, store listing assets, signing, and release checklists.
- Release through internal/TestFlight and Play testing tracks before public submission.

## 8. iOS build environment — setup required

The owner currently needs help setting up the Apple development environment. Capacitor iOS builds and signing require macOS with Xcode. Options:
- Use a Mac locally or a trusted cloud macOS build provider for CI/builds.
- Enroll in the Apple Developer Program when ready to distribute.
- Configure signing and provisioning securely in the build environment; never commit certificates or profiles.
- Validate on simulator and physical iPhone before TestFlight.

Android builds can be produced with Android Studio/SDK on a supported development machine or CI runner. Set up a Google Play Developer account before distribution.

## 9. Definition of done

- Production website and existing API behavior remain unchanged until a separately reviewed release.
- Existing tests pass; mobile-specific tests are added.
- Both platform builds install and complete the core user journeys.
- All seven law experiences, journal, history, authentication, and AI reflection work.
- Purchase and restore flows are verified in Apple/Google sandbox environments, and entitlements are correctly enforced server-side.
- No private keys or secrets are present in the repository.
- Release candidate has passed device, accessibility, privacy, and store-policy review.

## 10. Immediate next steps

1. Inspect `package.json`, current scripts, dependency compatibility, and existing test results.
2. Confirm app identifiers and whether the existing site is the desired shared UI foundation.
3. Add Capacitor in this branch and generate native platform shells.
4. Create the mobile-first navigation/dashboard design and responsive implementation.
5. Establish a staging environment and mobile billing architecture before connecting production store products.


## 11. Foundation implementation progress

Committed on the isolated mobile development branch:
- Capacitor 8.7.2 configuration using the existing public web assets.
- Native-only premium navy and warm-gold styling; the normal browser stylesheet/theme is not changed.
- Native API URL routing to the existing HTTPS production API, while browser requests remain same-origin.
- GitHub Actions cloud build workflow for an Android debug APK and an unsigned iOS simulator app.
- Cloud build and release prerequisites documented in docs/cloud-mobile-builds.md.

The Capacitor packages are pinned and installed in the mobile workflow without modifying the existing production dependency lockfile during this foundation stage. The app identifier com.sevenlaws.app is provisional and must be confirmed before store submission. The first workflow run still needs to verify the generated platform projects and build artifacts. Native authentication deep links, secure session storage, and Apple/Google purchase verification remain subsequent implementation work.

## 12. Mobile navigation and dashboard

Inside the iOS and Android apps only (the website keeps its header tabs and is unchanged):

- **Tab bar** at the bottom with five tabs: Home, Laws, Journal, History and Profile. It sits above
  the phone's home indicator (safe areas), and each tab is at least 54 points tall. The phone's
  back button goes back through screens.
- **Home:** a greeting; the person's plan (not signed in, Free, Pro or Complimentary Pro); a
  "Continue" card for the law last opened on this phone, or the latest law in their History
  (or "Start here" with Rhythm for someone new); shortcuts to run an assessment or write in the
  journal; progress (how many of the 7 laws they have assessed, and counts of assessments and
  reflections); and their three most recent History sessions.
- **Laws:** the seven laws as numbered cards with maxim and description, and Free or Pro tags for
  anyone not on Pro. Each opens the existing law screen, which gains a "‹ All laws" link.
- **Journal:** write an entry, choose which law Claude reads it through, and see recent
  reflections. A half-written entry is kept while the app is open, never stored on the phone.
  Free and signed-out members see that reflections need Pro, without prices.
- **History:** the existing History screen.
- **Profile:** sign-in or the account and plan, a link to About, and the privacy notes that the
  website shows in its footer.

Analytics counts the new screens as pages (home, laws, journal, profile). Assessments, reflections,
access rules and History still come from the existing API unchanged.

## 13. Sign-in links that open the app

Confirmation emails sent from the app link to com.sevenlaws.app://auth-callback, which the phone
opens in the app; the app signs the person in and shows it on the Profile tab. Details, and the
one-time Supabase Redirect URLs setting, are in docs/cloud-mobile-builds.md ("Sign-in links").

Still to do: secure session storage, store purchases, offline messages, and testing on real
phones and screen readers.
