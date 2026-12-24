import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Provisional store identifier; confirm ownership/availability before release.
  appId: 'com.sevenlaws.app',
  appName: '7 Laws App',
  webDir: 'public',
  ios: { contentInset: 'automatic' },
  android: { allowMixedContent: false },
};

export default config;
