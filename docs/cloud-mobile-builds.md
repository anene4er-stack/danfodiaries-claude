# 7 Laws App — cloud mobile builds

The mobile development branch uses GitHub Actions as the cloud build environment. The iOS job runs on a hosted macOS runner (with Xcode); Android runs on Ubuntu with Java and the Android Gradle toolchain.

## Current foundation

- Capacitor 8.7.2 is installed by the workflow at build time and pinned to keep iOS and Android versions aligned.
- Node.js 22 is used by CI and meets Capacitor 8's Node requirement.
- Capacitor packages are installed without changing the existing production dependency lockfile during this foundation stage.
- The public directory is the Capacitor web asset directory. The Netlify publish directory and production API deployment are not changed.
- Native requests to /api/* are routed to https://7laws.app; browser requests remain same-origin.
- The Capacitor settings are in capacitor.config.json. (A capacitor.config.ts file needs TypeScript installed, which this project doesn't have; that is what failed the first two cloud builds.)
- CapacitorHttp is enabled, so the app's requests go through the phone's native networking. Inside the app, pages come from capacitor://localhost (iOS) or https://localhost (Android), and 7laws.app sends no cross-origin (CORS) headers, so plain web-view requests to the API would be blocked. Native HTTP avoids that without changing the production server. Keep app requests to plain JSON (no streamed responses), which native HTTP handles.
- The app shows no prices, Subscribe buttons or Stripe billing links: app stores don't allow selling Pro through the web checkout. Members still see their plan (free, Pro or complimentary). Store purchases replace this before release.
- The iOS job creates an unsigned simulator build. The Android job creates a debug APK. Neither artifact is a store-ready signed release.

## Run a cloud build

1. Open the repository Actions tab.
2. Select Mobile builds.
3. Choose Run workflow on mobile/ios-android-foundation.
4. When complete, download the 7-laws-ios-simulator and 7-laws-android-debug artifacts from the workflow run.

The workflow also runs for pull requests targeting main when mobile frontend or Capacitor configuration files change. It does not deploy the website or merge the mobile branch.

## Before TestFlight or Play Store release

- Confirm the final Apple bundle identifier and Android application ID. com.sevenlaws.app is provisional in this branch and must be checked for availability/ownership.
- Configure Apple Developer signing credentials and provisioning securely in GitHub Actions secrets or a dedicated signing service. Do not commit certificates, profiles, API keys, or private keys.
- Configure Android upload signing credentials securely.
- Implement and test native deep-link return for Supabase authentication, secure token storage, lifecycle behavior, and purchase restoration.
- Add server-verified Apple StoreKit and Google Play Billing purchase flows, including renewal, cancellation, refund/revocation, and account-linking behavior. Web Stripe remains separate.
- Test on physical devices and store sandbox accounts. Simulator/debug artifacts are for development only.

## Version compatibility

Capacitor 8 requires Node 22, Xcode 26, and Android Studio 2025.2.1 or newer for local development. Hosted GitHub Actions runners provide the cloud macOS/Xcode environment for the iOS simulator job. Check the current Capacitor support matrix before upgrading major versions.
