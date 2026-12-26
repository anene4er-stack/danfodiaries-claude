import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LINK_HOST, addAndroidLink, addIosLink, linkScheme, registerLink } from '../scripts/mobile-app-links.mjs';

// Shortened copies of the files `npx cap add` generates (Capacitor 8).
const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity
            android:name=".MainActivity"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>
        <provider android:name="androidx.core.content.FileProvider" android:exported="false"></provider>
    </application>
</manifest>
`;
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleIdentifier</key>
	<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
	<key>UIViewControllerBasedStatusBarAppearance</key>
	<true/>
</dict>
</plist>
`;
const SCHEME = 'com.sevenlaws.app';

test('the app link in the page matches the app id the native projects register', () => {
  const page = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const link = /const APP_LINK = '([^']+)'/.exec(page)?.[1];
  assert.equal(link, `${linkScheme(new URL('..', import.meta.url).pathname)}://${LINK_HOST}`);
});

test('Android: the link opens MainActivity, and adding it twice changes nothing', () => {
  const once = addAndroidLink(MANIFEST, SCHEME);
  const activity = once.slice(once.indexOf('<activity'), once.indexOf('</activity>'));
  assert.match(activity, /<action android:name="android\.intent\.action\.VIEW" \/>/);
  assert.match(activity, /<category android:name="android\.intent\.category\.BROWSABLE" \/>/);
  assert.match(activity, /<data android:scheme="com\.sevenlaws\.app" android:host="auth-callback" \/>/);
  assert.match(activity, /android\.intent\.category\.LAUNCHER/); // the launcher entry is kept
  assert.equal(addAndroidLink(once, SCHEME), once);
  assert.throws(() => addAndroidLink('<manifest></manifest>', SCHEME), /MainActivity/);
});

test('iOS: the scheme is added to URL types, and adding it twice changes nothing', () => {
  const once = addIosLink(PLIST, SCHEME);
  assert.match(once, /<key>CFBundleURLTypes<\/key>\s*<array>\s*<dict>[\s\S]*<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>com\.sevenlaws\.app<\/string>/);
  assert.ok(once.trimEnd().endsWith('</dict>\n</plist>'));
  assert.equal(addIosLink(once, SCHEME), once);
  const other = PLIST.replace('<dict>\n', '<dict>\n\t<key>CFBundleURLTypes</key>\n\t<array></array>\n');
  assert.throws(() => addIosLink(other, SCHEME), /by hand/);
});

test('registerLink edits the generated project files in place', () => {
  const root = mkdtempSync(join(tmpdir(), 'app-links-'));
  writeFileSync(join(root, 'capacitor.config.json'), JSON.stringify({ appId: SCHEME }));
  mkdirSync(join(root, 'android/app/src/main'), { recursive: true });
  mkdirSync(join(root, 'ios/App/App'), { recursive: true });
  writeFileSync(join(root, 'android/app/src/main/AndroidManifest.xml'), MANIFEST);
  writeFileSync(join(root, 'ios/App/App/Info.plist'), PLIST);
  assert.deepEqual(registerLink('android', root).changed, true);
  assert.deepEqual(registerLink('ios', root).changed, true);
  assert.deepEqual(registerLink('ios', root), { path: join(root, 'ios/App/App/Info.plist'), link: 'com.sevenlaws.app://auth-callback', changed: false });
  assert.throws(() => registerLink('web', root), /android or ios/);
});
