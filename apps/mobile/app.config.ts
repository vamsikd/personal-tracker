import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Personal Tracker',
  slug: 'personal-tracker',
  version: '0.7.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'personaltracker',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'com.vamsikd.personaltracker.app',
    versionCode: 10,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
      backgroundColor: '#122028',
    },
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    'expo-system-ui',
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#01A687',
      },
    ],
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Allow Personal Tracker to unlock with biometrics.',
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          buildArchs: ['arm64-v8a'],
        },
      },
    ],
    './plugins/withFirebaseBom',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/messaging',
    '@react-native-google-signin/google-signin',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: {
      projectId: '6ce2552d-b121-462a-8400-15b267b7214b',
    },
  },
});
