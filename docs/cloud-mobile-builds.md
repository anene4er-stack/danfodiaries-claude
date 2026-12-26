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
- The workflow also installs @capacitor/app 8.1.3 (with --save in the build's own copy, never committed, because Capacitor only finds plugins listed in package.json) and runs scripts/mobile-app-links.mjs to register the sign-in link in the generated projects. See "Sign-in links" below.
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
- Test the sign-in link on real phones; implement secure token storage, lifecycle behavior, and purchase restoration.
- Consider replacing the custom-scheme sign-in link with Universal Links (iOS) and App Links (Android) on https://7laws.app once the Apple Team ID and Android signing key exist: they open the app without a prompt and fall back to the website on a computer.
- Add server-verified Apple StoreKit and Google Play Billing purchase flows, including renewal, cancellation, refund/revocation, and account-linking behavior. Web Stripe remains separate.
- Test on physical devices and store sandbox accounts. Simulator/debug artifacts are for development only.

## Version compatibility

Capacitor 8 requires Node 22, Xcode 26, and Android Studio 2025.2.1 or newer for local development. Hosted GitHub Actions runners provide the cloud macOS/Xcode environment for the iOS simulator job. Check the current Capacitor support matrix before upgrading major versions.

## Sign-in links

Supabase's confirmation email returns people to the address the page sends as `redirect_to`. On the
website that is the website. In the app it is **com.sevenlaws.app://auth-callback** (`APP_LINK` in
public/app.js; the scheme is the app id in capacitor.config.json, and a test checks they match).

- **Android:** an intent filter on MainActivity for that scheme and host.
- **iOS:** the scheme under CFBundleURLTypes in Info.plist. Capacitor's SceneDelegate already
  passes opened links to the app.
- **In the app:** the App plugin reports the link (as the launch address, or as an `appUrlOpen`
  event if the app was running). The page reads the session or error from it, signs in, and shows
  "Your email is confirmed and you are signed in." on the Profile tab. An expired link shows the
  reason in the sign-in box.
- **Supabase setting (one time, by the owner):** Authentication → URL Configuration → Redirect
  URLs → Add URL → `com.sevenlaws.app://auth-callback` → Save. Until then, Supabase ignores the
  app's address and sends the person to the Site URL (the website), where they are signed in on
  the website instead.
- **Limits:** the link opens the app only on a phone that has it installed. Opened on a computer,
  the browser can't follow it, so the app tells people to open the email on the same phone. If the
  app id changes, add the new address in Supabase too.
