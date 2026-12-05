import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Personal Tracker',
  slug: 'personal-tracker',
  version: '0.1.0',
  orientation: 'portrait',
  scheme: 'personaltracker',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'com.vamsikd.personaltracker.app',
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    adaptiveIcon: {
      backgroundColor: '#0B0F14',
    },
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    'expo-system-ui',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-google-signin/google-signin',
  ],
  experiments: {
    typedRoutes: true,
  },
});
