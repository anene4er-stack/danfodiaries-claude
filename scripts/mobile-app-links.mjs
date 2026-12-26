// Registers the app's sign-in link (<appId>://auth-callback, for example
// com.sevenlaws.app://auth-callback) in the generated Android and iOS projects, so the phone opens
// the app when a Supabase confirmation email sends someone there. The app reads the link in
// public/app.js (APP_LINK). Run after `npx cap add`; running it again changes nothing.
//
// Usage: node scripts/mobile-app-links.mjs android|ios [project folder]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LINK_HOST = 'auth-callback';

// The link's scheme is the app id from capacitor.config.json.
export function linkScheme(root = '.') {
  return JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8')).appId;
}

// Adds an intent filter for the link to MainActivity in AndroidManifest.xml.
export function addAndroidLink(manifest, scheme) {
  if (manifest.includes(`android:scheme="${scheme}"`)) return manifest;
  const activity = manifest.search(/<activity\b[^>]*android:name="\.MainActivity"/);
  if (activity < 0) throw new Error('AndroidManifest.xml has no MainActivity.');
  const close = manifest.indexOf('</activity>', activity);
  if (close < 0) throw new Error('AndroidManifest.xml: MainActivity is not closed.');
  const lineStart = manifest.lastIndexOf('\n', close) + 1;
  const filter = [
    '',
    '            <!-- Sign-in links from confirmation emails open the app (scripts/mobile-app-links.mjs). -->',
    '            <intent-filter>',
    '                <action android:name="android.intent.action.VIEW" />',
    '                <category android:name="android.intent.category.DEFAULT" />',
    '                <category android:name="android.intent.category.BROWSABLE" />',
    `                <data android:scheme="${scheme}" android:host="${LINK_HOST}" />`,
    '            </intent-filter>',
    '',
  ].join('\n');
  return `${manifest.slice(0, lineStart)}${filter}\n${manifest.slice(lineStart)}`;
}

// Adds the link's scheme to CFBundleURLTypes in Info.plist.
export function addIosLink(plist, scheme) {
  if (plist.includes(`<string>${scheme}</string>`) && plist.includes('<key>CFBundleURLSchemes</key>')) return plist;
  if (plist.includes('<key>CFBundleURLTypes</key>')) {
    throw new Error('Info.plist already lists URL types; add the scheme to them by hand.');
  }
  const close = plist.lastIndexOf('</dict>');
  if (close < 0) throw new Error('Info.plist has no top-level <dict>.');
  const entry = [
    '\t<key>CFBundleURLTypes</key>',
    '\t<array>',
    '\t\t<dict>',
    '\t\t\t<key>CFBundleURLName</key>',
    `\t\t\t<string>${scheme}</string>`,
    '\t\t\t<key>CFBundleURLSchemes</key>',
    '\t\t\t<array>',
    `\t\t\t\t<string>${scheme}</string>`,
    '\t\t\t</array>',
    '\t\t</dict>',
    '\t</array>',
    '',
  ].join('\n');
  return `${plist.slice(0, close)}${entry}${plist.slice(close)}`;
}

const FILES = {
  android: ['android/app/src/main/AndroidManifest.xml', addAndroidLink],
  ios: ['ios/App/App/Info.plist', addIosLink],
};

export function registerLink(platform, root = '.') {
  const target = FILES[platform];
  if (!target) throw new Error('Say which project: android or ios.');
  const [file, add] = target;
  const path = join(root, file);
  const before = readFileSync(path, 'utf8');
  const scheme = linkScheme(root);
  const after = add(before, scheme);
  if (after !== before) writeFileSync(path, after);
  return { path, link: `${scheme}://${LINK_HOST}`, changed: after !== before };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { path, link, changed } = registerLink(process.argv[2], process.argv[3]);
    console.log(`${changed ? 'Registered' : 'Already registered'} ${link} in ${path}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
