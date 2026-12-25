import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** SecureStore and biometrics don't exist on web, so the lock is a phone-only feature. */
export const lockSupported = Platform.OS !== 'web';

export const PIN_LENGTH = 4;
const PIN_KEY = 'tally.pin';

export const readPin = () => SecureStore.getItemAsync(PIN_KEY);
export const savePin = (pin: string) => SecureStore.setItemAsync(PIN_KEY, pin);
export const clearPin = () => SecureStore.deleteItemAsync(PIN_KEY);

/** True when the phone has a fingerprint (or face) sensor with at least one enrolled. */
export async function biometricReady() {
  if (!lockSupported) return false;
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

/** Shows the system biometric prompt. Falls back to the app's own PIN pad, not the phone passcode. */
export async function biometricUnlock() {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Tally',
      cancelLabel: 'Use PIN',
      disableDeviceFallback: true,
    });
    return r.success;
  } catch {
    return false;
  }
}
