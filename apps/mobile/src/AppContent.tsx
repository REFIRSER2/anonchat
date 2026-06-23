/**
 * Main app content - loaded by _layout.tsx via require() in a try-catch.
 * If this file or any of its imports crash, the error is caught and displayed
 * by the crash-safe wrapper in _layout.tsx.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore, configureApiUrl } from '@anon-chat/shared';
import Constants from 'expo-constants';
import { colors, spacing } from './theme';
import { loadPersistedTokens, persistTokens, clearPersistedTokens } from './tokenStorage';

// Set API base URL for both HTTP and Socket.IO
let API_URL = 'http://localhost:3001';
try {
  API_URL =
    Constants.expoConfig?.extra?.apiUrl ||
    process.env.EXPO_PUBLIC_API_URL ||
    'http://localhost:3001';
} catch { /* expo-constants may fail in edge cases */ }

try {
  configureApiUrl(API_URL);
} catch { /* api client init failure */ }

function useProtectedRoute(isReady: boolean) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!isReady) return;

    const inAuthScreen = segments[0] === 'auth';

    if (!isAuthenticated && !inAuthScreen) {
      router.replace('/auth');
    } else if (isAuthenticated && inAuthScreen) {
      router.replace('/');
    }
  }, [isAuthenticated, segments, isReady]);
}

export default function AppContent() {
  const [isReady, setIsReady] = useState(false);
  const refresh = useAuthStore((s) => s.refresh);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useProtectedRoute(isReady);

  // Persist tokens whenever auth state changes
  useEffect(() => {
    if (isReady) {
      if (isAuthenticated) {
        persistTokens();
      } else {
        clearPersistedTokens();
      }
    }
  }, [isAuthenticated, isReady]);

  useEffect(() => {
    let resolved = false;

    // Timeout: proceed even if server is unreachable
    const timeout = setTimeout(() => {
      if (!resolved) { resolved = true; setIsReady(true); }
    }, 5000);

    // Load tokens from filesystem, then try to refresh session
    loadPersistedTokens()
      .then(() => refresh())
      .catch(() => {})
      .finally(() => {
        if (!resolved) { resolved = true; clearTimeout(timeout); setIsReady(true); }
      });

    return () => clearTimeout(timeout);
  }, []);

  if (!isReady) {
    return (
      <GestureHandlerRootView style={styles.flex}>
        <View style={styles.loading}>
          <StatusBar style="light" />
          <Text style={styles.loadingTitle}>AnonChat</Text>
          <ActivityIndicator color="#6C5CE7" size="large" />
          <Text style={styles.loadingHint}>서버 연결 중...</Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background.primary },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="room/[id]" />
          <Stack.Screen name="auth" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loading: {
    flex: 1,
    backgroundColor: '#0A0A0F',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  loadingHint: {
    fontSize: 14,
    color: '#666666',
    marginTop: 8,
  },
});
