import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tagoption.app',
  appName: 'TagOption',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    url: 'https://tagoption.ke',
    cleartext: true
  }
};

export default config;
