import { Capacitor } from '@capacitor/core';
import { AccessControl, NativeBiometric } from '@capgo/capacitor-native-biometric';
import Cookies from 'js-cookie';

/** Native-only biometric helpers. Secrets are stored in the OS Keychain/Keystore. */
export const BIOMETRIC_TOKEN_KEY = 'biometric_payment_token';
const PAYMENT_VAULT_SERVER = 'bluesea-mobile-payment';
const BIOMETRIC_LOGIN_VAULT_SERVER = 'bluesea-mobile-biometric-login';

export type BiometricFlagKey =
  | 'biometricEnabled'
  | 'biometricLoginEnabled'
  | 'biometricPaymentEnabled';

const COOKIE_OPTS = { expires: 365, sameSite: 'strict' as const };

export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();

export interface BiometricAvailability {
  /** True only when the OS can currently authenticate with enrolled biometrics. */
  available: boolean;
  /** Sensor/modality reported by the native plugin, when known. */
  biometryType: string;
  /** Native plugin reason when authentication is not currently available. */
  errorCode: string;
  /** Whether the device has a secure PIN/pattern/password lock screen. */
  deviceIsSecure: boolean;
  /** True when the native plugin reports an actual biometric modality. */
  hardwareDetected: boolean;
}

export const getBiometricAvailability = async (): Promise<BiometricAvailability> => {
  if (!isNativePlatform()) {
    return { available: false, biometryType: 'NONE', errorCode: 'NATIVE_APP_REQUIRED', deviceIsSecure: false, hardwareDetected: false };
  }
  const result = await NativeBiometric.isAvailable();
  const biometryType = String(result?.biometryType ?? 'NONE').toUpperCase();
  const errorCode = String(result?.errorCode ?? '').toUpperCase();
  const hardwareDetected = biometryType !== 'NONE' && biometryType !== 'UNKNOWN';
  return {
    available: result?.isAvailable === true,
    biometryType,
    errorCode,
    deviceIsSecure: result?.deviceIsSecure === true,
    hardwareDetected,
  };
};

export const isBiometricSupported = async (): Promise<boolean> => {
  try {
    const result = await getBiometricAvailability();
    return result.available;
  } catch (error) {
    // Keep native bridge failures distinguishable from a phone with no sensor.
    console.error('Native biometric availability check failed:', error);
    return false;
  }
};

export const promptBiometric = async (reason: string): Promise<boolean> => {
  if (!isNativePlatform()) return false;
  try {
    await NativeBiometric.verifyIdentity({
      reason,
      title: 'Biometric Authentication',
      subtitle: reason,
      description: 'Please authenticate to continue',
    });
    return true;
  } catch (error) {
    console.info('Biometric authentication was not completed.');
    return false;
  }
};

/**
 * Read the payment token only through the native biometric-protected vault.
 * getSecureCredentials() displays the OS biometric prompt and will not return
 * credentials saved without biometric access control.
 */
export const getBiometricToken = async (): Promise<string> => {
  if (!isNativePlatform()) return '';

  try {
    const credentials = await NativeBiometric.getSecureCredentials({
      server: PAYMENT_VAULT_SERVER,
      reason: 'Confirm this payment with your fingerprint',
      title: 'Confirm Payment',
      subtitle: 'Authenticate to authorize this transaction',
      description: 'Your fingerprint is required before BlueSea can submit this payment.',
      negativeButtonText: 'Cancel',
      maxAttempts: 3,
    });

    return credentials.password || '';
  } catch (error) {
    // Code 21 means this vault has no biometric-protected item. This commonly
    // happens to credentials saved by older app versions with AccessControl.NONE.
    // Remove that legacy item; it must never be read as payment authorization.
    const errorCode = Number((error as { code?: string | number } | null)?.code);
    if (errorCode === 21) {
      try {
        await NativeBiometric.deleteCredentials({ server: PAYMENT_VAULT_SERVER });
      } catch (deleteError) {
        console.error('Could not clear an unprotected legacy payment credential:', deleteError);
      }
      setBiometricFlag('biometricEnabled', false);
      setBiometricFlag('biometricPaymentEnabled', false);
    }

    // Cancellation, lockout, unavailable biometrics, and missing credentials
    // all fail closed. Callers must use the transaction-PIN fallback.
    return '';
  }
};

/** Check whether a payment credential exists without displaying a prompt. */
export const hasBiometricToken = async (): Promise<boolean> => {
  if (!isNativePlatform()) return false;
  try {
    const result = await NativeBiometric.isCredentialsSaved({ server: PAYMENT_VAULT_SERVER });
    return result.isSaved === true;
  } catch {
    return false;
  }
};

/**
 * Store payment authorization in hardware-backed biometric-protected storage.
 * A fresh biometric authentication is required for every secure read.
 */
export const setBiometricToken = async (token: string): Promise<void> => {
  if (!isNativePlatform()) return;
  try {
    if (token) {
      await NativeBiometric.setCredentials({
        username: 'payment-confirmation',
        password: token,
        server: PAYMENT_VAULT_SERVER,
        accessControl: AccessControl.BIOMETRY_CURRENT_SET,
        authValidityDuration: 0,
        title: 'Protect Payment Authorization',
        negativeButtonText: 'Cancel',
        maxAttempts: 3,
      });
    } else {
      await NativeBiometric.deleteCredentials({ server: PAYMENT_VAULT_SERVER });
    }
  } catch (error) {
    console.error('Could not update secure payment biometric storage:', error);
    throw error;
  }
};

/** Store the backend-issued device token for the documented biometric-login API. */
export const setBiometricLoginToken = async (email: string, token: string): Promise<void> => {
  if (!isNativePlatform()) throw new Error('Biometric login is available only in the mobile app.');
  if (!email.trim() || !token.trim()) throw new Error('A valid email and enrolled biometric token are required.');
  await NativeBiometric.setCredentials({
    username: email.trim().toLowerCase(),
    password: token,
    server: BIOMETRIC_LOGIN_VAULT_SERVER,
    accessControl: AccessControl.BIOMETRY_CURRENT_SET,
    authValidityDuration: 0,
    title: 'Protect BlueSea Login',
    negativeButtonText: 'Cancel',
    maxAttempts: 3,
  });
};

/** One OS biometric prompt, then return the server-issued token from secure storage. */
export const getBiometricLoginToken = async (): Promise<{ email: string; biometricToken: string } | null> => {
  if (!isNativePlatform()) return null;
  try {
    const credentials = await NativeBiometric.getSecureCredentials({
      server: BIOMETRIC_LOGIN_VAULT_SERVER,
      reason: 'Sign in to your BlueSea account',
      title: 'BlueSea Fingerprint Login',
      subtitle: 'Authenticate to continue',
      description: 'Your fingerprint is required to sign in.',
      negativeButtonText: 'Cancel',
      maxAttempts: 3,
    });
    if (!credentials.username || !credentials.password) return null;
    return { email: credentials.username, biometricToken: credentials.password };
  } catch {
    return null;
  }
};

export const hasBiometricLoginToken = async (): Promise<boolean> => {
  if (!isNativePlatform()) return false;
  try {
    const result = await NativeBiometric.isCredentialsSaved({ server: BIOMETRIC_LOGIN_VAULT_SERVER });
    return result.isSaved === true;
  } catch {
    return false;
  }
};

export const clearBiometricLoginToken = async (): Promise<void> => {
  if (!isNativePlatform()) return;
  try {
    await NativeBiometric.deleteCredentials({ server: BIOMETRIC_LOGIN_VAULT_SERVER });
  } catch {
    // Safe if the secure item is already absent.
  }
};

export const getBiometricFlag = (key: BiometricFlagKey): boolean => {
  try {
    return Cookies.get(key) === 'true';
  } catch {
    return false;
  }
};

export const setBiometricFlag = (key: BiometricFlagKey, value: boolean): void => {
  try {
    if (value) Cookies.set(key, 'true', COOKIE_OPTS);
    else Cookies.remove(key);
  } catch {
    // Storage unavailable.
  }
};

export const biometricPaymentActive = (): boolean =>
  isNativePlatform() &&
  getBiometricFlag('biometricEnabled') &&
  getBiometricFlag('biometricPaymentEnabled');
