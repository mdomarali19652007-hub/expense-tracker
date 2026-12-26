import type { ExpoConfig } from 'expo/config';

/**
 * CI assigns every release attempt a strictly increasing Android versionCode.
 * Local builds keep the versionCode from app.json unless CI supplies build numbers.
 */
export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const buildNumber = Number(process.env.TALLY_BUILD_NUMBER);
  const attemptValue = Number(process.env.TALLY_BUILD_ATTEMPT);
  const attempt = Number.isSafeInteger(attemptValue) && attemptValue > 0 ? attemptValue : 1;
  const versionCode = Number.isSafeInteger(buildNumber) && buildNumber > 0
    ? 100_000 + buildNumber * 100 + attempt
    : config.android?.versionCode ?? 1;

  return {
    ...config,
    android: {
      ...config.android,
      versionCode,
      permissions: [...new Set([...(config.android?.permissions ?? []), 'REQUEST_INSTALL_PACKAGES'])],
    },
  };
};
