import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, IconButton, T } from '@/components/ui';
import { PrimaryButton } from '@/components/tx-form';
import { downloadAndOpenUpdate, fetchLatestAppUpdate, type AppUpdate } from '@/lib/app-updates';
import { useAppTheme } from '@/theme/theme';

export default function UpdateScreen() {
  const { colors } = useAppTheme();
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [checking, setChecking] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [openedInstaller, setOpenedInstaller] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      setUpdate(await fetchLatestAppUpdate());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check for updates.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchLatestAppUpdate()
      .then((latest) => { if (active) { setUpdate(latest); setError(''); } })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Could not check for updates.'); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  const install = async () => {
    if (!update || downloading) return;
    setDownloading(true);
    setProgress(0);
    setError('');
    setOpenedInstaller(false);
    try {
      await downloadAndOpenUpdate(update, setProgress);
      setOpenedInstaller(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the update.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 10 }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <T variant="bodyStrong">Tally updates</T>
        <View style={{ width: 44 }} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center', padding: 20, gap: 16 }}>
        <Card style={{ padding: 20, gap: 14 }}>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Ionicons name={update ? 'cloud-download-outline' : 'checkmark-circle-outline'} size={42} color={colors.ink} />
            <T variant="title" style={{ textAlign: 'center' }}>{checking ? 'Checking for updates' : update ? 'A new version is ready' : 'You’re up to date'}</T>
            <T variant="body" color={colors.inkSoft} style={{ textAlign: 'center' }}>
              {checking ? 'Looking for the latest Tally release.' : update ? `Tally ${update.version} · build ${update.buildNumber}` : 'There is no newer Android build available right now.'}
            </T>
          </View>

          {checking ? <ActivityIndicator color={colors.ink} /> : null}
          {downloading ? <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Downloading APK… {Math.round(progress * 100)}%</T> : null}
          {openedInstaller ? (
            <T variant="body" color={colors.pos} style={{ textAlign: 'center' }}>
              Android’s installer opened. Review the update and tap Install to finish.
            </T>
          ) : null}
          {error ? <T variant="caption" color={colors.neg}>{error}</T> : null}

          {update && !checking ? (
            <PrimaryButton label={downloading ? 'Downloading…' : 'Download and install'} icon="arrow-forward" disabled={downloading} onPress={install} />
          ) : !checking ? (
            <PrimaryButton label="Check again" icon="checkmark" onPress={() => void check()} />
          ) : null}
        </Card>

        <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>
          Tally downloads the APK here and verifies it before opening Android’s installer. Android asks you to confirm installation. Your transactions and settings stay on this phone.
        </T>
      </View>
    </SafeAreaView>
  );
}
