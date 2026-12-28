import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const VAULT_KEY_STORE = 'scholardrive_vault_master_key_v1';
const VAULT_PIN_STORE = 'scholardrive_vault_pin_hash_v1';
const PIN_PBKDF2_PREFIX = 'pbkdf2_v2$';
const PIN_PBKDF2_ITERATIONS = 10000;

// Ephemeral in-memory key strictly for web previews where native Keychain does not exist.
let webEphemeralKeyHex: string | null = null;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function deriveSubkeys(masterKeyHex: string): { encKey: CryptoJS.lib.WordArray; macKey: CryptoJS.lib.WordArray } {
  const normalized = masterKeyHex.slice(0, 64).padEnd(64, '0');
  const encKey = CryptoJS.enc.Hex.parse(normalized);
  const macHex = CryptoJS.HmacSHA256('scholardrive_mac_v2', encKey).toString(CryptoJS.enc.Hex);
  return { encKey, macKey: CryptoJS.enc.Hex.parse(macHex) };
}

async function bytesToHex(len: number): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(len);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates or retrieves a device-bound 256-bit key stored in iOS Keychain / Android Keystore.
 */
export async function getOrCreateVaultKey(): Promise<string> {
  if (Platform.OS === 'web') {
    if (!webEphemeralKeyHex) {
      webEphemeralKeyHex = await bytesToHex(32);
    }
    return webEphemeralKeyHex;
  }
  const existing = await SecureStore.getItemAsync(VAULT_KEY_STORE);
  if (existing && existing.length >= 32) return existing;
  const fresh = await bytesToHex(32); // 256 bits
  await SecureStore.setItemAsync(VAULT_KEY_STORE, fresh, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return fresh;
}

/**
 * Export the 256-bit AES Vault key so the user can move/mirror it to their iPad securely.
 */
export async function exportVaultRecoveryKey(): Promise<string> {
  return getOrCreateVaultKey();
}

/**
 * Import an existing 256-bit AES Vault key (64 hex chars) from another device (e.g. iPhone → iPad).
 */
export async function importVaultRecoveryKey(rawKey: string): Promise<{ ok: boolean; error?: string }> {
  const cleaned = rawKey.trim().toLowerCase().replace(/\s+/g, '');
  if (!/^[0-9a-f]{32,128}$/.test(cleaned)) {
    return { ok: false, error: 'Invalid recovery key — paste the exact 64-character hex key.' };
  }
  try {
    await SecureStore.setItemAsync(VAULT_KEY_STORE, cleaned.slice(0, 64), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not save key to device Keychain.' };
  }
}

export async function hashPin(pin: string, existingSaltHex?: string): Promise<string> {
  const saltHex = existingSaltHex || (await bytesToHex(16));
  const derived = CryptoJS.PBKDF2(pin.trim(), CryptoJS.enc.Hex.parse(saltHex), {
    keySize: 256 / 32,
    iterations: PIN_PBKDF2_ITERATIONS,
    hasher: CryptoJS.algo.SHA256,
  }).toString(CryptoJS.enc.Hex);
  return `${PIN_PBKDF2_PREFIX}${saltHex}$${derived}`;
}

async function legacyHashPin(pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `scholardrive::${pin.trim()}`);
}

async function matchesStoredPin(pin: string, stored: string): Promise<boolean> {
  if (stored.startsWith(PIN_PBKDF2_PREFIX)) {
    const parts = stored.slice(PIN_PBKDF2_PREFIX.length).split('$');
    if (parts.length !== 2) return false;
    const candidate = await hashPin(pin, parts[0]);
    return constantTimeEqual(candidate, stored);
  }
  const legacy = await legacyHashPin(pin);
  return constantTimeEqual(legacy, stored);
}

export async function saveVaultPin(pin: string): Promise<string> {
  const digest = await hashPin(pin);
  try {
    await SecureStore.setItemAsync(VAULT_PIN_STORE, digest, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    // caller also saves hash inside settings
  }
  return digest;
}

export async function verifyVaultPin(pin: string, fallbackHash?: string): Promise<boolean> {
  try {
    const stored = await SecureStore.getItemAsync(VAULT_PIN_STORE);
    if (stored) {
      const ok = await matchesStoredPin(pin, stored);
      // Transparently upgrade legacy SHA-256 PIN hashes to salted PBKDF2 on successful unlock.
      if (ok && !stored.startsWith(PIN_PBKDF2_PREFIX)) {
        saveVaultPin(pin).catch(() => {});
      }
      return ok;
    }
  } catch {
    // fallback below
  }
  if (!fallbackHash) return false;
  return matchesStoredPin(pin, fallbackHash);
}

export async function encryptVaultText(plaintext: string): Promise<string> {
  const keyHex = await getOrCreateVaultKey();
  const ivHex = await bytesToHex(16);
  const { encKey, macKey } = deriveSubkeys(keyHex);
  const iv = CryptoJS.enc.Hex.parse(ivHex);
  const encrypted = CryptoJS.AES.encrypt(plaintext, encKey, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const ct = encrypted.toString();
  const mac = CryptoJS.HmacSHA256(`${ivHex}:${ct}`, macKey).toString(CryptoJS.enc.Hex);
  return JSON.stringify({
    alg: 'AES-256-CBC+HMAC-SHA256',
    iv: ivHex,
    ct,
    mac,
  });
}

export async function decryptVaultText(payload: string): Promise<string | null> {
  try {
    const parsed = JSON.parse(payload) as { alg?: string; iv: string; ct: string; mac?: string };
    const keyHex = await getOrCreateVaultKey();
    const { encKey, macKey } = deriveSubkeys(keyHex);

    // Verify Encrypt-then-MAC integrity tag when present (backward compatible with legacy payloads).
    if (parsed.mac) {
      const expectedMac = CryptoJS.HmacSHA256(`${parsed.iv}:${parsed.ct}`, macKey).toString(CryptoJS.enc.Hex);
      if (!constantTimeEqual(expectedMac, parsed.mac)) {
        return null;
      }
    }

    const iv = CryptoJS.enc.Hex.parse(parsed.iv);
    const decrypted = CryptoJS.AES.decrypt(parsed.ct, encKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    const text = decrypted.toString(CryptoJS.enc.Utf8);
    return text || null;
  } catch {
    return null;
  }
}

export async function authenticateWithBiometrics(prompt = 'Unlock ScholarDrive Vault'): Promise<{
  success: boolean;
  available: boolean;
  error?: string;
}> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      return { success: false, available: false, error: 'Biometrics not set up on this device.' };
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: prompt,
      fallbackLabel: 'Use PIN',
      cancelLabel: 'Cancel',
    });
    return { success: result.success, available: true, error: result.success ? undefined : 'Authentication cancelled' };
  } catch {
    return { success: false, available: false, error: 'Biometric authentication unavailable.' };
  }
}
