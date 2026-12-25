import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinPad } from '@/components/app-lock';
import { Card, IconButton, PressScale, T, Toggle } from '@/components/ui';
import { biometricReady, biometricUnlock, savePin } from '@/lib/lock';
import { useSettings } from '@/state/settings';
import { useAppTheme } from '@/theme/theme';

/** Choose a 4-digit PIN (typed twice), then optionally allow the fingerprint too. */
export default function LockSetup() {
  const { colors } = useAppTheme();
  const settings = useSettings();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [bioReady, setBioReady] = useState(false);
  const [useBio, setUseBio] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    biometricReady().then(setBioReady);
  }, []);

  const finish = async () => {
    if (!pin || saving) return;
    setSaving(true);
    try {
      // Prove the sensor works before relying on it.
      const bio = bioReady && useBio ? await biometricUnlock() : false;
      await savePin(pin);
      settings.set('lockBiometric', bio);
      settings.set('lock', true);
      router.back();
    } catch {
      setError('Could not save the PIN on this phone.');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.top}>
        <IconButton icon="close" label="Cancel" onPress={() => router.back()} />
      </View>
      {pin ? (
        <View style={styles.done}>
          <T variant="title">PIN set</T>
          {bioReady ? (
            <Card style={styles.row}>
              <T variant="bodyStrong" style={{ flex: 1 }}>Unlock with fingerprint</T>
              <Toggle value={useBio} onChange={setUseBio} label="Unlock with fingerprint" />
            </Card>
          ) : null}
          {error ? (
            <T variant="caption" color={colors.neg}>
              {error}
            </T>
          ) : null}
          <PressScale onPress={finish} style={[styles.primary, { backgroundColor: colors.ink, opacity: saving ? 0.5 : 1 }]}>
            <T variant="bodyStrong" color={colors.bg}>
              Turn on app lock
            </T>
          </PressScale>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: 40 }}>
          <PinPad
            key={first ? 'confirm' : 'choose'}
            title={first ? 'Type it again' : 'Choose a 4-digit PIN'}
            error={error}
            onComplete={(p) => {
              if (!first) {
                setError('');
                setFirst(p);
              } else if (p === first) {
                setError('');
                setPin(p);
              } else {
                setFirst(null);
                setError('The PINs didn’t match. Start again.');
              }
            }}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 18, paddingTop: 10, flexDirection: 'row' },
  done: { flex: 1, justifyContent: 'center', gap: 16, paddingHorizontal: 22, width: '100%', maxWidth: 480, alignSelf: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  primary: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
});
