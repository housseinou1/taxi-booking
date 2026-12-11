import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.yala.rider.mr',
  appName: 'Yala Rider',
  webDir: 'www',
  server: {
    androidScheme: 'http', // INTERNAL TEST BUILDS ONLY — revert to https for release.
    allowNavigation: ['api.yalataxi.live', '*.yalataxi.live'],
  },
  plugins: {
    SplashScreen: {
      // The approved splash screen must not disappear on a timer. It used to
      // auto-hide after a fixed 2000 ms, which exposed the React
      // "Checking your secure session..." card whenever the (network-bound)
      // session verification took longer than 2 s — i.e. on most real launches.
      //
      // Now the web layer hides the splash (frontend/src/native/splash.js) only
      // after the session verdict is in AND the login/dashboard screen has
      // painted, so the user sees: splash -> dashboard, or splash -> login.
      // `launchAutoHide: true` with a 12 s duration stays on as a native
      // backstop so a broken bundle can never leave the splash up forever.
      launchAutoHide: true,
      launchShowDuration: 12000,
      backgroundColor: '#00A651',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
