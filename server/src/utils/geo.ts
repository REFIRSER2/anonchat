import geoip from 'geoip-lite';

/**
 * Get ISO 3166-1 alpha-2 country code from an IP address.
 * Returns null for local/private IPs (dev environment).
 */
export function getCountryFromIp(ip: string): string | null {
  // Normalize IPv6-mapped IPv4
  const normalizedIp = ip.replace(/^::ffff:/, '');

  // Skip geo check for local/private IPs
  if (
    normalizedIp === '127.0.0.1' ||
    normalizedIp === '::1' ||
    normalizedIp.startsWith('192.168.') ||
    normalizedIp.startsWith('10.') ||
    normalizedIp.startsWith('172.16.') ||
    normalizedIp.startsWith('172.17.') ||
    normalizedIp.startsWith('172.18.') ||
    normalizedIp.startsWith('172.19.') ||
    normalizedIp.startsWith('172.2') ||
    normalizedIp.startsWith('172.30.') ||
    normalizedIp.startsWith('172.31.') ||
    normalizedIp === 'localhost'
  ) {
    return null;
  }

  const geo = geoip.lookup(normalizedIp);
  return geo?.country || null;
}

/**
 * Extract client IP from Express request.
 * Handles x-forwarded-for header and req.ip.
 */
export function getClientIp(req: { ip?: string; headers: Record<string, string | string[] | undefined> }): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const firstIp = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0];
    return firstIp.trim();
  }
  return req.ip || '127.0.0.1';
}

/**
 * Check if IP country and GPS country match.
 * Returns true if they match or if either is null (skip check).
 */
export function isVpnDetected(ipCountry: string | null, gpsCountry: string | null): boolean {
  // If either is null, we can't determine VPN usage - skip check
  if (!ipCountry || !gpsCountry) {
    return false;
  }

  return ipCountry.toUpperCase() !== gpsCountry.toUpperCase();
}
