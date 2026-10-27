import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'mx.nucleo.app',
  appName: 'Núcleo',
  webDir: 'www',
  server: { hostname: 'localhost', androidScheme: 'https', cleartext: false },
  android: { allowMixedContent: false },
  plugins: {
    PushNotifications: { presentationOptions: [] },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1500,
      launchFadeOutDuration: 150,
      showSpinner: false,
      backgroundColor: '#F6F5F2',
      androidScaleType: 'CENTER_INSIDE',
      androidSplashResourceName: 'nu_arranque',
    },
  },
};
export default config;
