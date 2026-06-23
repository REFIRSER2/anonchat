#!/usr/bin/env node
/**
 * Version bump script for the monorepo.
 * Bumps version across all package.json files synchronously.
 *
 * Usage:
 *   node scripts/bump-version.js patch    # 0.1.0 -> 0.1.1
 *   node scripts/bump-version.js minor    # 0.1.0 -> 0.2.0
 *   node scripts/bump-version.js major    # 0.1.0 -> 1.0.0
 *   node scripts/bump-version.js 0.2.0    # explicit version
 */

const fs = require('fs');
const path = require('path');

const PACKAGE_PATHS = [
  'package.json',
  'apps/web/package.json',
  'apps/desktop/package.json',
  'apps/mobile/package.json',
  'server/package.json',
  'packages/shared/package.json',
];

function parseVersion(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return { major, minor, patch };
}

function bumpVersion(current, type) {
  const v = parseVersion(current);
  switch (type) {
    case 'major':
      return `${v.major + 1}.0.0`;
    case 'minor':
      return `${v.major}.${v.minor + 1}.0`;
    case 'patch':
      return `${v.major}.${v.minor}.${v.patch + 1}`;
    default:
      // Explicit version
      if (/^\d+\.\d+\.\d+$/.test(type)) return type;
      console.error(`Invalid bump type: ${type}`);
      process.exit(1);
  }
}

const rootDir = path.resolve(__dirname, '..');
const bumpType = process.argv[2] || 'patch';

// Read current version from root
const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const currentVersion = rootPkg.version;
const newVersion = bumpVersion(currentVersion, bumpType);

console.log(`Bumping version: ${currentVersion} -> ${newVersion}`);

let updated = 0;
for (const rel of PACKAGE_PATHS) {
  const fullPath = path.join(rootDir, rel);
  if (!fs.existsSync(fullPath)) {
    console.log(`  [skip] ${rel} (not found)`);
    continue;
  }
  const pkg = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
  pkg.version = newVersion;
  fs.writeFileSync(fullPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
  console.log(`  [ok] ${rel}`);
  updated++;
}

// Also update app.json for mobile (Expo)
const appJsonPath = path.join(rootDir, 'apps/mobile/app.json');
if (fs.existsSync(appJsonPath)) {
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf-8'));
  if (appJson.expo) {
    appJson.expo.version = newVersion;
    fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + '\n', 'utf-8');
    console.log(`  [ok] apps/mobile/app.json (expo.version)`);
    updated++;
  }
}

console.log(`\nDone! Updated ${updated} files to v${newVersion}`);
