const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch monorepo root for shared packages
config.watchFolders = [monorepoRoot];

// Set server root to mobile project root (not the monorepo root).
// Without this, Metro computes serverRoot as the common ancestor of
// projectRoot and watchFolders, which becomes the monorepo root.
// On Windows, the Gradle plugin passes entry file as a relative path,
// and Metro resolves it from serverRoot — wrong root = file not found.
config.server = { ...config.server, unstable_serverRoot: projectRoot };

// Resolve modules from both mobile's node_modules and monorepo root's node_modules
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Ensure Metro doesn't try to resolve from other workspace packages
config.resolver.disableHierarchicalLookup = true;

// Enable symlink support for pnpm monorepo compatibility
config.resolver.unstable_enableSymlinks = true;

// Prefer react-native/browser builds over Node.js builds (fixes axios crypto error)
config.resolver.resolverMainFields = ['react-native', 'browser', 'main'];
config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionNames = ['react-native', 'browser', 'require', 'import'];

module.exports = config;
