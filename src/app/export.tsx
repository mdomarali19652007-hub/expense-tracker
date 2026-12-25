import Ionicons from '@expo/vector-icons/Ionicons';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, PressScale, T } from '@/components/ui';
import { exportFileName, exportRanges, inRange, toCsv, toHtml } from '@/lib/export';
import type { IconName } from '@/lib/categories';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

type Format = 'csv' | 'pdf';

const FORMATS: { key: Format; icon: IconName; label: string; detail: string }[] = [
  { key: 'csv', icon: 'grid-outline', label: 'Spreadsheet (CSV)', detail: 'Opens in Excel, Google Sheets or Numbers' },
  { key: 'pdf', icon: 'document-text-outline', label: 'Statement (PDF)', detail: 'Totals, categories and every transaction' },
];

/** Hands a finished file to the share sheet (Drive, email, WhatsApp, Files…). */
async function share(uri: string, mimeType: string, UTI: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: 'Save or send your export' });
}

/** Writes text (or base64 bytes) to a fresh file in the app's own cache folder and returns it. */
async function cacheFile(name: string, content: string, encoding: 'utf8' | 'base64' = 'utf8') {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(content, { encoding });
  return f;
}

export default function Export() {
  const { colors } = useAppTheme();
  const { txs, accounts } = useStore();
  const { name } = useSettings();
  const params = useLocalSearchParams<{ month?: string }>();
  const ranges = exportRanges(new Date(), params.month ? new Date(params.month) : undefined);
  const [rangeKey, setRangeKey] = useState(ranges[0].key);
  const [format, setFormat] = useState<Format>('csv');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const range = ranges.find((r) => r.key === rangeKey) ?? ranges[0];
  const rows = inRange(txs, range);

  const run = async () => {
    if (busy || !rows.length) return;
    setBusy(true);
    setNote(null);
    const fileName = exportFileName(range, format);
    try {
      if (format === 'csv') {
        const csv = toCsv(rows, accounts);
        if (Platform.OS === 'web') {
          const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
        } else {
          await share((await cacheFile(fileName, csv)).uri, 'text/csv', 'public.comma-separated-values-text');
        }
      } else {
        const html = toHtml(rows, accounts, range, name);
        if (Platform.OS === 'web') {
          // The browser's print dialog has "Save as PDF".
          await Print.printAsync({ html });
        } else {
          // The printer's own file sits outside the app's sandbox in Expo Go, so neither the share
          // sheet nor the file API may read it. Take the bytes instead and write our own copy.
          const { base64 } = await Print.printToFileAsync({ html, base64: true });
          if (!base64) throw new Error('The PDF came back empty');
          const pdf = await cacheFile(fileName, base64, 'base64');
          await share(pdf.uri, 'application/pdf', 'com.adobe.pdf');
        }
      }
      setNote({ ok: true, text: `Exported ${rows.length} ${rows.length === 1 ? "transaction" : "transactions"}.` });
    } catch (e) {
      console.warn('Export failed', e);
      setNote({ ok: false, text: 'The export didn’t finish. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <T variant="bodyStrong">Export</T>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={{ gap: 10 }}>
          <T variant="label" color={colors.inkSoft}>
            Period
          </T>
          <View style={styles.wrap}>
            {ranges.map((r) => (
              <Chip key={r.key} label={r.label} on={r.key === range.key} onPress={() => setRangeKey(r.key)} />
            ))}
          </View>
          <T variant="caption" color={colors.inkSoft}>
            {rows.length ? `${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'} in this period` : 'Nothing recorded in this period'}
          </T>
        </Card>

        <Card style={{ gap: 4, paddingVertical: 8 }}>
          {FORMATS.map((f) => {
            const on = f.key === format;
            return (
              <PressScale
                key={f.key}
                onPress={() => setFormat(f.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                scaleTo={0.98}
                style={styles.option}>
                <View style={[styles.optIcon, { backgroundColor: on ? colors.ink : colors.surfaceAlt }]}>
                  <Ionicons name={f.icon} size={18} color={on ? colors.bg : colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{f.label}</T>
                  <T variant="caption" color={colors.inkSoft}>
                    {f.detail}
                  </T>
                </View>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.ink : colors.inkFaint} />
              </PressScale>
            );
          })}
        </Card>

        {note ? (
          <T variant="caption" color={note.ok ? colors.pos : colors.neg}>
            {note.text}
          </T>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <PressScale onPress={run} accessibilityRole="button" style={[styles.primary, { backgroundColor: colors.ink, opacity: busy || !rows.length ? 0.45 : 1 }]}>
          <Ionicons name="share-outline" size={18} color={colors.bg} />
          <T variant="bodyStrong" color={colors.bg}>
            {busy ? 'Preparing…' : Platform.OS === 'web' ? (format === 'csv' ? 'Download CSV' : 'Print or save PDF') : `Export ${format.toUpperCase()}`}
          </T>
        </PressScale>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 30, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  optIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 18, paddingBottom: 10, paddingTop: 6, width: '100%', maxWidth: 560, alignSelf: 'center' },
  primary: { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
