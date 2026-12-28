import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const VAULT_KEY_STORE = 'scholardrive_vault_master_key_v1';
const VAULT_PIN_STORE = 'scholardrive_vault_pin_hash_v1';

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
  try {
    const existing = await SecureStore.getItemAsync(VAULT_KEY_STORE);
    if (existing && existing.length >= 32) return existing;
    const fresh = await bytesToHex(32); // 256 bits
    await SecureStore.setItemAsync(VAULT_KEY_STORE, fresh, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return fresh;
  } catch {
    // Fallback for environments where SecureStore isn't available (e.g. web preview)
    return 'web-fallback-session-key-change-on-device';
  }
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

export async function hashPin(pin: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `scholardrive::${pin.trim()}`);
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
  const candidate = await hashPin(pin);
  try {
    const stored = await SecureStore.getItemAsync(VAULT_PIN_STORE);
    if (stored) return stored === candidate;
  } catch {
    // fallback below
  }
  return !!fallbackHash && fallbackHash === candidate;
}

export async function encryptVaultText(plaintext: string): Promise<string> {
  const keyHex = await getOrCreateVaultKey();
  const ivHex = await bytesToHex(16);
  const key = CryptoJS.enc.Hex.parse(keyHex.slice(0, 64).padEnd(64, '0'));
  const iv = CryptoJS.enc.Hex.parse(ivHex);
  const encrypted = CryptoJS.AES.encrypt(plaintext, key, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  return JSON.stringify({
    alg: 'AES-256-CBC',
    iv: ivHex,
    ct: encrypted.toString(),
  });
}

export async function decryptVaultText(payload: string): Promise<string | null> {
  try {
    const parsed = JSON.parse(payload) as { alg?: string; iv: string; ct: string };
    const keyHex = await getOrCreateVaultKey();
    const key = CryptoJS.enc.Hex.parse(keyHex.slice(0, 64).padEnd(64, '0'));
    const iv = CryptoJS.enc.Hex.parse(parsed.iv);
    const decrypted = CryptoJS.AES.decrypt(parsed.ct, key, {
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
