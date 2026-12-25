import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The owner's own API key for the AI. It stays in the phone's secure storage: never in the database,
 * so never in a backup, and never built into the app, where anyone with the APK could read it.
 */
const KEY = 'tally.ai-key';

// SecureStore doesn't exist on web, so there the key only lasts until the page reloads.
let webKey: string | null = null;
const web = Platform.OS === 'web';

export const readAiKey = async () => (web ? webKey : SecureStore.getItemAsync(KEY));
export const saveAiKey = async (key: string) => {
  if (web) webKey = key;
  else await SecureStore.setItemAsync(KEY, key);
};
export const clearAiKey = async () => {
  if (web) webKey = null;
  else await SecureStore.deleteItemAsync(KEY);
};
