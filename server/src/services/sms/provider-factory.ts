import { SmsProvider, SmsRegionConfig } from './types';
import { ConsoleProvider } from './providers/console.provider';
import { SolapiProvider } from './providers/solapi.provider';

type ProviderConstructor = new () => SmsProvider;

/** Registry of available provider implementations */
const providerRegistry: Record<string, ProviderConstructor> = {
  console: ConsoleProvider,
  solapi: SolapiProvider,
};

/** Cached provider instances (singleton per provider name) */
const providerInstances = new Map<string, SmsProvider>();

/**
 * Parse region config from env var (cached at module load).
 * Format: "KR:solapi,US:twilio,JP:solapi"
 */
function parseRegionConfig(): SmsRegionConfig[] {
  const raw = process.env.SMS_REGION_CONFIG || '';
  if (!raw) return [];

  return raw.split(',').map((entry) => {
    const [region, provider] = entry.trim().split(':');
    return { region: region.toUpperCase(), provider: provider.toLowerCase() };
  });
}

// Cache parsed config at module load (safe for PM2 cluster — each worker loads once)
const cachedRegionConfig = parseRegionConfig();
const cachedDefaultProvider = process.env.SMS_DEFAULT_PROVIDER || 'console';
const cachedServerRegion = (process.env.SERVER_REGION || '').toUpperCase() || null;

function getOrCreateProvider(name: string): SmsProvider {
  const existing = providerInstances.get(name);
  if (existing) return existing;

  const Constructor = providerRegistry[name];
  if (!Constructor) {
    throw new Error(`Unknown SMS provider: "${name}". Available: ${Object.keys(providerRegistry).join(', ')}`);
  }

  const instance = new Constructor();
  providerInstances.set(name, instance);
  return instance;
}

/**
 * Get the server's configured region.
 * Uses SERVER_REGION env var. Returns null if not set.
 */
export function getServerRegion(): string | null {
  return cachedServerRegion;
}

/**
 * Get the SMS provider for the server's region.
 *
 * Resolution order:
 * 1. SERVER_REGION → region-specific provider from SMS_REGION_CONFIG
 * 2. Default provider from SMS_DEFAULT_PROVIDER
 * 3. Console provider (development fallback)
 *
 * All config is cached at module load for PM2 cluster safety.
 */
export function getProvider(): SmsProvider {
  // 1. Try server-region-specific provider
  if (cachedServerRegion) {
    const regionEntry = cachedRegionConfig.find(
      (c) => c.region === cachedServerRegion
    );
    if (regionEntry) {
      try {
        return getOrCreateProvider(regionEntry.provider);
      } catch (error) {
        console.warn(
          `[SMS] Failed to init provider "${regionEntry.provider}" for server region ${cachedServerRegion}, falling back to default:`,
          error instanceof Error ? error.message : error
        );
      }
    }
  }

  // 2. Try default provider
  try {
    return getOrCreateProvider(cachedDefaultProvider);
  } catch (error) {
    console.warn(
      `[SMS] Failed to init default provider "${cachedDefaultProvider}", falling back to console:`,
      error instanceof Error ? error.message : error
    );
  }

  // 3. Console fallback
  return getOrCreateProvider('console');
}

/**
 * Register a custom SMS provider at runtime.
 * Useful for adding new providers without modifying this file.
 */
export function registerProvider(name: string, constructor: ProviderConstructor): void {
  providerRegistry[name.toLowerCase()] = constructor;
}

/** List all registered provider names */
export function listProviders(): string[] {
  return Object.keys(providerRegistry);
}
