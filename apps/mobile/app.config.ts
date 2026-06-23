import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'AnonChat',
  slug: 'anon-chat',
  version: '0.1.0',
  orientation: 'portrait',
  scheme: 'anonchat',
  userInterfaceStyle: 'dark',
  newArchEnabled: false,
  backgroundColor: '#000000',
  splash: {
    backgroundColor: '#000000',
    resizeMode: 'contain',
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.anonchat.app',
    backgroundColor: '#000000',
  },
  android: {
    package: 'com.anonchat.app',
    backgroundColor: '#000000',
    adaptiveIcon: {
      backgroundColor: '#000000',
    },
  },
  plugins: [
    'expo-router',
    [
      'expo-build-properties',
      {
        android: {
          kotlinVersion: '1.9.25',
        },
      },
    ],
    ['./plugins/withKotlinVersion', '1.9.25'],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001',
    eas: {
      projectId: process.env.EAS_PROJECT_ID || '12f9e30b-f016-4c55-80c1-849a0d48663b',
    },
  },
});
