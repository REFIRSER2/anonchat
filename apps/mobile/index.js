// Local entry wrapper for pnpm monorepo compatibility.
// package.json "main" points here instead of "expo-router/entry" to avoid
// symlink-related path resolution issues during Android Gradle release builds.
//
// Wrapped in try-catch to display crash info on screen instead of silent crash.

let _bootError = null;

try {
  require('react-native-gesture-handler');
} catch (e) {
  _bootError = '[gesture-handler] ' + (e?.message || 'Unknown') + '\n' + (e?.stack || '');
}

try {
  if (!_bootError) {
    require('expo-router/entry');
  }
} catch (e) {
  _bootError = '[expo-router] ' + (e?.message || 'Unknown') + '\n' + (e?.stack || '');
}

// If expo-router failed to load, register a fallback crash screen
if (_bootError) {
  const React = require('react');
  const { AppRegistry, View, Text, ScrollView } = require('react-native');

  function BootCrashScreen() {
    return React.createElement(
      View,
      { style: { flex: 1, backgroundColor: '#330000', paddingTop: 60, paddingHorizontal: 20 } },
      React.createElement(
        Text,
        { style: { fontSize: 22, fontWeight: '700', color: '#FF4444', marginBottom: 16 } },
        'Boot Crash'
      ),
      React.createElement(
        ScrollView,
        { style: { flex: 1 } },
        React.createElement(
          Text,
          { style: { fontSize: 12, color: '#FFFFFF', fontFamily: 'monospace', lineHeight: 20 }, selectable: true },
          _bootError
        )
      )
    );
  }

  AppRegistry.registerComponent('main', function () { return BootCrashScreen; });
}
