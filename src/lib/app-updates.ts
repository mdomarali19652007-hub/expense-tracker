import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const MANIFEST_URL = 'https://github.com/mdomarali19652007-hub/expense-tracker/releases/latest/download/update.json';
const APK_URL_PREFIX = 'https://github.com/mdomarali19652007-hub/expense-tracker/releases/download/';
const RELEASE_URL_PREFIX = 'https://github.com/mdomarali19652007-hub/expense-tracker/releases/tag/';
const CHECKED_AT_KEY = 'appUpdate.checkedAt';
const NOTIFIED_BUILD_KEY = 'appUpdate.notifiedVersionCode';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const APK_MIME = 'application/vnd.android.package-archive';

export type AppUpdate = {
  version: string;
  buildNumber: number;
  androidVersionCode: number;
  apkUrl: string;
  releaseUrl: string;
  sha256: string;
  publishedAt: string;
};

function validManifest(value: unknown): value is AppUpdate {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.version === 'string'
    && typeof item.buildNumber === 'number' && Number.isSafeInteger(item.buildNumber) && item.buildNumber > 0
    && typeof item.androidVersionCode === 'number' && Number.isSafeInteger(item.androidVersionCode) && item.androidVersionCode > 0
    && typeof item.apkUrl === 'string' && item.apkUrl.startsWith(APK_URL_PREFIX)
    && typeof item.releaseUrl === 'string' && item.releaseUrl.startsWith(RELEASE_URL_PREFIX)
    && typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(item.sha256)
    && typeof item.publishedAt === 'string';
}

/** Fetches the public release manifest. No transaction, account or device data is sent. */
export async function fetchLatestAppUpdate(): Promise<AppUpdate | null> {
  if (Platform.OS !== 'android') return null;

  const response = await fetch(`${MANIFEST_URL}?check=${Date.now()}`, {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Update check failed (HTTP ${response.status}).`);

  const raw: unknown = await response.json();
  if (!validManifest(raw)) throw new Error('The update server returned an invalid release manifest.');

  const installedCode = Number(Constants.expoConfig?.android?.versionCode ?? 1);
  return raw.androidVersionCode > installedCode ? raw : null;
}

/** Checks at most once per six hours, and only notifies once for each versionCode. */
export async function getUpdateToNotify(): Promise<AppUpdate | null> {
  const now = Date.now();
  const previousCheck = Number(await SecureStore.getItemAsync(CHECKED_AT_KEY));
  if (Number.isFinite(previousCheck) && previousCheck > 0 && now >= previousCheck && now - previousCheck < CHECK_INTERVAL_MS) {
    return null;
  }

  const update = await fetchLatestAppUpdate();
  await SecureStore.setItemAsync(CHECKED_AT_KEY, String(now));
  if (!update) return null;

  const notifiedCode = Number(await SecureStore.getItemAsync(NOTIFIED_BUILD_KEY));
  return Number.isFinite(notifiedCode) && notifiedCode >= update.androidVersionCode ? null : update;
}

export async function markUpdateNotified(versionCode: number) {
  await SecureStore.setItemAsync(NOTIFIED_BUILD_KEY, String(versionCode));
}

/** Downloads the APK to cache, verifies the published SHA-256, then opens Android's installer. */
export async function downloadAndOpenUpdate(update: AppUpdate, onProgress?: (progress: number) => void) {
  if (Platform.OS !== 'android') throw new Error('Automatic APK installation is only available on Android.');
  if (!update.apkUrl.startsWith(APK_URL_PREFIX) || !/^[a-f0-9]{64}$/i.test(update.sha256)) {
    throw new Error('This update link is not trusted.');
  }

  const destination = new File(Paths.cache, `Tally-${update.androidVersionCode}.apk`);
  if (destination.exists) destination.delete();

  const task = File.createDownloadTask(update.apkUrl, destination, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (totalBytes > 0) onProgress?.(Math.min(1, bytesWritten / totalBytes));
    },
  });
  const downloaded = await task.downloadAsync();
  if (!downloaded || !downloaded.exists || (downloaded.size ?? 0) < 512 * 1024) {
    throw new Error('The APK download was incomplete. Please try again.');
  }

  const digest = await downloaded.digest('SHA-256');
  if (digest.toLowerCase() !== update.sha256.toLowerCase()) {
    downloaded.delete();
    throw new Error('The downloaded APK failed its integrity check. Please try again.');
  }
  if (!(await File.canPreview(downloaded, { mimeType: APK_MIME }))) {
    throw new Error('Android could not open the APK installer on this device.');
  }

  await File.preview(downloaded, { title: 'Install Tally update', mimeType: APK_MIME });
}
