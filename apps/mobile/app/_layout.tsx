/**
 * Root layout - crash-safe wrapper.
 *
 * This file deliberately keeps imports MINIMAL (only React + RN core).
 * The actual app logic is in AppContent, loaded via require() in a try-catch.
 * If any import in AppContent crashes (e.g. @anon-chat/shared, socket.io,
 * axios), this wrapper catches it and displays the error on screen instead
 * of showing a silent blank screen.
 */
import React, { Component, useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';

// Capture fatal JS errors that Hermes silently swallows in release mode
let _fatalError: string | null = null;
try {
  const orig = (globalThis as any).ErrorUtils?.getGlobalHandler?.();
  (globalThis as any).ErrorUtils?.setGlobalHandler?.((error: Error, isFatal?: boolean) => {
    if (isFatal) _fatalError = `[FATAL] ${error?.message}\n${error?.stack}`;
    orig?.(error, isFatal);
  });
} catch { /* ErrorUtils not available */ }

// Try loading the actual app content
let AppContent: React.ComponentType | null = null;
let importError: string | null = null;

try {
  AppContent = require('../src/AppContent').default;
} catch (e: any) {
  importError = `Import Error:\n${e?.message || 'Unknown'}\n\n${e?.stack || ''}`;
}

// Error boundary for render-time crashes
class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { error: `${error.message}\n${error.stack}` };
  }

  render() {
    if (this.state.error) {
      return <ErrorScreen title="Render Error" message={this.state.error} />;
    }
    return this.props.children;
  }
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <View style={s.errorRoot}>
      <Text style={s.errorTitle}>{title}</Text>
      <ScrollView style={s.errorScroll}>
        <Text style={s.errorText} selectable>{message}</Text>
      </ScrollView>
    </View>
  );
}

function SplashScreen() {
  return (
    <View style={s.splashRoot}>
      <Text style={s.splashTitle}>AnonChat</Text>
      <ActivityIndicator color="#6C5CE7" size="large" style={s.splashSpinner} />
      <Text style={s.splashHint}>Loading...</Text>
    </View>
  );
}

export default function RootLayout() {
  const [fatalMsg, setFatalMsg] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);

  // Poll for fatal errors from ErrorUtils handler
  useEffect(() => {
    const id = setInterval(() => {
      if (_fatalError) { setFatalMsg(_fatalError); clearInterval(id); }
    }, 300);
    return () => clearInterval(id);
  }, []);

  // Show splash briefly then render app (gives time for error detection)
  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 300);
    return () => clearTimeout(timer);
  }, []);

  // Show import error
  if (importError) {
    return <ErrorScreen title="App Failed to Load" message={importError} />;
  }

  // Show fatal runtime error
  if (fatalMsg) {
    return <ErrorScreen title="Fatal Error" message={fatalMsg} />;
  }

  // Show splash screen briefly on startup
  if (showSplash) {
    return <SplashScreen />;
  }

  // AppContent loaded successfully - render it
  if (AppContent) {
    return (
      <ErrorBoundary>
        <AppContent />
      </ErrorBoundary>
    );
  }

  // Should not reach here
  return <ErrorScreen title="Error" message="AppContent is null" />;
}

const s = StyleSheet.create({
  errorRoot: {
    flex: 1,
    backgroundColor: '#330000',
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FF4444',
    marginBottom: 16,
    textAlign: 'center',
  },
  errorScroll: { flex: 1 },
  errorText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontFamily: 'monospace',
    lineHeight: 20,
  },
  splashRoot: {
    flex: 1,
    backgroundColor: '#0A0A0F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  splashTitle: {
    fontSize: 32,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 24,
  },
  splashSpinner: {
    marginBottom: 16,
  },
  splashHint: {
    fontSize: 14,
    color: '#666666',
  },
});
