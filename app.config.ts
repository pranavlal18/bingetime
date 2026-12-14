import { ExpoConfig, ConfigContext } from 'expo/config';

// arm64-v8a covers every real device since ~2019. Dev builds keep x86_64 so
// Android emulators can still run the dev client.
const EAS_BUILD_PROFILE = process.env.EAS_BUILD_PROFILE;
const androidAbi =
  EAS_BUILD_PROFILE === 'development' ? 'arm64-v8a,x86_64' : 'arm64-v8a';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'BingeTime',
  slug: 'bingetime',
  version: '1.3.7',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  scheme: 'bingetime',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.bingetime.app',
  },
  android: {
    softwareKeyboardLayoutMode: 'resize',
    adaptiveIcon: {
      backgroundColor: '#F6F2EA',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    package: 'com.bingetime.app',
    // appVersionSource is 'local': versionCode must be bumped manually on
    // every production release, otherwise Android sees every APK as the
    // same versionCode (1) and may refuse it as not-an-update.
    versionCode: 6,
  },
  web: {
    favicon: './assets/favicon.png',
    bundler: 'metro',
  },
  plugins: [
    'expo-router',
    'expo-image',
    'expo-font',
    'expo-asset',
    'expo-audio',
    'expo-sharing',
    [
      'expo-media-library',
      {
        photosPermission: 'Allow BingeTime to access your photos.',
        savePhotosPermission: 'Allow BingeTime to save Wrapped story cards to your photos.',
        granularPermissions: ['photo'],
      },
    ],
    [
      'expo-notifications',
      {
        iosDisplayInForeground: true,
        androidMode: 'default',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'BingeTime needs access to your photos to set your profile picture and background.',
      },
    ],
    [
      'expo-alternate-app-icons',
      [
        {
          name: 'CinemaB',
          ios: './assets/icons/kinetic-crimson.png',
          android: {
            foregroundImage: './assets/icons/kinetic-crimson-fg.png',
            backgroundColor: '#EDE0C8',
          },
        },
        {
          name: 'KineticAmber',
          ios: './assets/icons/kinetic-amber.png',
          android: {
            foregroundImage: './assets/icons/kinetic-amber-fg.png',
            backgroundColor: '#12110F',
          },
        },
        {
          name: 'KineticCyber',
          ios: './assets/icons/kinetic-cyber.png',
          android: {
            foregroundImage: './assets/icons/kinetic-cyber-fg.png',
            backgroundColor: '#090C14',
          },
        },
        {
          name: 'BingeTimer',
          ios: './assets/icons/binge-timer.png',
          android: {
            foregroundImage: './assets/icons/binge-timer-fg.png',
            backgroundColor: '#100E1B',
          },
        },
        {
          name: 'BingeStack',
          ios: './assets/icons/binge-stack.png',
          android: {
            foregroundImage: './assets/icons/binge-stack-fg.png',
            backgroundColor: '#0D1F12',
          },
        },
        {
          name: 'MatineeTicket',
          ios: './assets/icons/matinee-ticket.png',
          android: {
            foregroundImage: './assets/icons/matinee-ticket-fg.png',
            backgroundColor: '#171211',
          },
        },
      ],
    ],
    ['./plugins/withAndroidAbi', { abi: androidAbi }],
  ],
  extra: {
    // NOTE: EXPO_PUBLIC_* values are intentionally NOT bridged into extra.
    // The fingerprint runtime hashes the evaluated expoConfig, and env values
    // differ between eas-cli (local "@VAR" refs) and EAS builders (injected
    // secrets) — bridging them here breaks fingerprint equality at build time
    // (CONFIGURE_EXPO_UPDATES mismatch). Libs read process.env.EXPO_PUBLIC_*
    // directly instead (Metro inlines them; see src/lib/supabase.ts, tmdb.ts).
    // exaApiKey stays bridged: EXA_API_KEY is not EXPO_PUBLIC_*, so Metro
    // won't inline it. It is unset in every EAS profile today (undefined on
    // both fingerprint sides); if it is ever added as an EAS secret, remove
    // it from extra or fingerprint builds will fail the equality check.
    exaApiKey: process.env.EXA_API_KEY,
    router: {},
    eas: {
      projectId: '4dc857f1-241b-49eb-93ad-3966ee5eb459',
    },
  },
  // Fingerprint runtime: hashes only native-affecting inputs (plugins,
  // native deps, native config). JS-only changes and version/versionCode
  // bumps do NOT move the runtime, so OTAs stay deliverable across releases;
  // a native change moves it automatically and withholds incompatible OTAs.
  // (Replaces policy 'appVersion', which orphaned every OTA on each bump.)
  runtimeVersion: {
    policy: 'fingerprint',
  },
  updates: {
    url: 'https://u.expo.dev/4dc857f1-241b-49eb-93ad-3966ee5eb459',
    // Automatic OTA: check + download on launch, apply on next cold start.
    // (Explicit even though it's the default — no manual check/toast in JS.)
    checkAutomatically: 'ON_LOAD',
  },
});
