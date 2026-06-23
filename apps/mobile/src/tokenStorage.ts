/**
 * Mobile token persistence using expo-file-system.
 *
 * On React Native there is no `localStorage`, so the shared api client's
 * in-memory tokens are lost on every app restart. This module bridges the
 * gap by loading tokens from the filesystem into the shared api client on
 * startup, and syncing them back whenever they change.
 */
import * as FileSystem from 'expo-file-system';
import {
  setAccessToken,
  setRefreshToken,
  getAccessToken,
  getRefreshToken,
} from '@anon-chat/shared';

const TOKEN_FILE = `${FileSystem.documentDirectory}auth_tokens.json`;

interface StoredTokens {
  access: string | null;
  refresh: string | null;
}

async function readTokens(): Promise<StoredTokens | null> {
  try {
    const info = await FileSystem.getInfoAsync(TOKEN_FILE);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(TOKEN_FILE);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeTokens(tokens: StoredTokens): Promise<void> {
  try {
    await FileSystem.writeAsStringAsync(TOKEN_FILE, JSON.stringify(tokens));
  } catch {
    // Non-fatal — tokens will still work for the current session
  }
}

/**
 * Load persisted tokens from filesystem into the shared api client.
 * Call this BEFORE `refresh()` in the root layout.
 */
export async function loadPersistedTokens(): Promise<void> {
  try {
    const tokens = await readTokens();
    if (tokens?.access) setAccessToken(tokens.access);
    if (tokens?.refresh) setRefreshToken(tokens.refresh);
  } catch {
    // Non-fatal
  }
}

/**
 * Persist current in-memory tokens to filesystem.
 * Call this after login/register/refresh success.
 */
export async function persistTokens(): Promise<void> {
  await writeTokens({
    access: getAccessToken(),
    refresh: getRefreshToken(),
  });
}

/**
 * Clear persisted tokens.
 * Call on logout.
 */
export async function clearPersistedTokens(): Promise<void> {
  try {
    const info = await FileSystem.getInfoAsync(TOKEN_FILE);
    if (info.exists) {
      await FileSystem.deleteAsync(TOKEN_FILE, { idempotent: true });
    }
  } catch {
    // Non-fatal
  }
}
