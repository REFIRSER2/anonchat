const { withProjectBuildGradle } = require('expo/config-plugins');

/**
 * Custom config plugin to force Kotlin version in android/build.gradle.
 *
 * Expo SDK 52 / RN 0.76 uses:
 *   kotlinVersion = findProperty('android.kotlinVersion') ?: '1.9.24'
 *
 * This plugin replaces the fallback version in the findProperty pattern
 * AND handles the legacy direct-assignment format as a fallback.
 */
function withKotlinVersion(config, targetVersion = '1.9.25') {
  return withProjectBuildGradle(config, (config) => {
    if (config.modResults.language === 'groovy') {
      let contents = config.modResults.contents;

      // Pattern 1: Modern Expo/RN format — findProperty('android.kotlinVersion') ?: '1.9.24'
      contents = contents.replace(
        /(kotlinVersion\s*=\s*findProperty\s*\(\s*['"]android\.kotlinVersion['"]\s*\)\s*\?:\s*['"])[\d.]+(['"])/,
        `$1${targetVersion}$2`,
      );

      // Pattern 2: Legacy direct assignment — kotlinVersion = "1.9.24"
      contents = contents.replace(
        /kotlinVersion\s*=\s*["'][\d.]+["']/,
        `kotlinVersion = "${targetVersion}"`,
      );

      config.modResults.contents = contents;
    }
    return config;
  });
}

module.exports = withKotlinVersion;
