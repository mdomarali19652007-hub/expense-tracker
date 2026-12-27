import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBackup } from '@/components/backup';
import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, PressScale, Segmented, T, Toggle } from '@/components/ui';
import { CURRENCIES, currencyInfo } from '@/lib/currency';
import { biometricReady, biometricUnlock, clearPin, lockSupported } from '@/lib/lock';
import { notificationPermission, notificationsSupported } from '@/lib/notify';
import { useSettings, type ThemePref } from '@/state/settings';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

const REMINDER_HOURS = [19, 20, 21, 22];
const QUIET_START_HOURS = [20, 21, 22, 23];
const QUIET_END_HOURS = [6, 7, 8, 9];
const hourLabel = (h: number) => String(h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const settings = useSettings();
  const { txs, eraseAll, loadSample } = useStore();
  const backup = useBackup();
  const [name, setName] = useState(settings.name);
  const [aiInstructions, setAiInstructions] = useState(settings.aiCustomInstructions);
  const [aiInstructionsSaved, setAiInstructionsSaved] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [ask, setAsk] = useState<'erase' | 'sample' | 'unlock' | null>(null);
  const [notifDenied, setNotifDenied] = useState(false);
  const [lockNote, setLockNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [dataFeedback, setDataFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [nameSaved, setNameSaved] = useState(false);
  const saveName = () => {
    const clean = name.trim().slice(0, 40);
    if (clean === settings.name) return;
    settings.set('name', clean);
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 1600);
  };

  const q = search.trim().toLowerCase();
  const currencies = CURRENCIES.filter((c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  const current = CURRENCIES.find((c) => c.code === settings.currency);

  const run = async (kind: 'erase' | 'sample') => {
    setAsk(null);
    setBusy(true);
    setDataFeedback(null);
    try {
      await (kind === 'erase' ? eraseAll() : loadSample());
      setDataFeedback({ kind: 'success', message: kind === 'erase' ? 'All transactions erased and budgets reset.' : 'Sample transactions loaded successfully.' });
    } catch (e) {
      console.warn('Data operation failed', e);
      setDataFeedback({ kind: 'error', message: 'Could not complete this action. Your data may be unchanged; please try again.' });
    } finally {
      setBusy(false);
    }
  };

  /** Turning a notification toggle on asks for permission; if refused, the toggle stays off. */
  const toggleNotify = async (key: 'budgetAlerts' | 'billReminders' | 'dailyReminder' | 'smartCheckups', on: boolean) => {
    if (on && !(await notificationPermission(true))) {
      setNotifDenied(true);
      return;
    }
    setNotifDenied(false);
    settings.set(key, on);
  };

  const toggleBiometric = async (on: boolean) => {
    setLockNote('');
    if (on) {
      if (!(await biometricReady())) return setLockNote('No fingerprint is set up on this phone.');
      if (!(await biometricUnlock())) return setLockNote('Fingerprint wasn’t confirmed, so it stays off.');
    }
    settings.set('lockBiometric', on);
  };

  const webInput = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Settings</T>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Section title="Profile">
          <Card style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T variant="caption" color={colors.inkSoft}>
                Your name
              </T>
              {nameSaved ? (
                <T variant="caption" color={colors.pos}>
                  Saved
                </T>
              ) : null}
            </View>
            <TextInput
              value={name}
              onChangeText={setName}
              onBlur={saveName}
              onSubmitEditing={saveName}
              returnKeyType="done"
              maxLength={40}
              placeholder="What should we call you?"
              placeholderTextColor={colors.inkFaint}
              style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }, webInput]}
            />
          </Card>
        </Section>

        <Section title="Money">
          <Card style={{ paddingVertical: 6 }}>
            <DataRow icon="repeat" label="Recurring transactions" onPress={() => router.push('/recurring')} />
            <DataRow icon="pricetags-outline" label="Categories" onPress={() => router.push('/categories')} />
            <DataRow icon="sparkles-outline" label="AI chat" onPress={() => router.push('/ai-setup')} />
            <DataRow icon="options-outline" label="Automation rules" onPress={() => router.push('/ai-automation' as never)} />
            <DataRow icon="bulb-outline" label="AI memory" onPress={() => router.push('/ai-memory' as never)} />
            <DataRow icon="time-outline" label="AI activity log" onPress={() => router.push('/ai-activity' as never)} />
            <DataRow icon="flag-outline" label="Savings goals" onPress={() => router.push('/goals')} />
            <DataRow icon="document-text-outline" label="Monthly reports" onPress={() => router.push('/reports')} />
            <DataRow icon="share-outline" label="Export" onPress={() => router.push('/export')} />
          </Card>
        </Section>

        <Section title="Tally AI personalization">
          <Card style={{ gap: 14 }}>
            <View style={{ gap: 8 }}>
              <T variant="bodyStrong">Tone</T>
              <View style={styles.optionsRow}>
                {([
                  ['friendly', 'Friendly'],
                  ['professional', 'Professional'],
                  ['casual', 'Casual'],
                ] as const).map(([value, label]) => (
                  <Chip key={value} label={label} on={settings.aiTone === value} onPress={() => settings.set('aiTone', value)} />
                ))}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <T variant="bodyStrong">Response length</T>
              <View style={styles.optionsRow}>
                {([
                  ['brief', 'Brief'],
                  ['balanced', 'Balanced'],
                  ['detailed', 'Detailed'],
                ] as const).map(([value, label]) => (
                  <Chip key={value} label={label} on={settings.aiDetail === value} onPress={() => settings.set('aiDetail', value)} />
                ))}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <T variant="bodyStrong">Proactivity</T>
              <View style={styles.optionsRow}>
                {([
                  ['low', 'Only when asked'],
                  ['balanced', 'Relevant tips'],
                  ['high', 'More proactive'],
                ] as const).map(([value, label]) => (
                  <Chip key={value} label={label} on={settings.aiProactivity === value} onPress={() => settings.set('aiProactivity', value)} />
                ))}
              </View>
              <T variant="caption" color={colors.inkSoft}>Suggestions never change financial records without your confirmation.</T>
            </View>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T variant="bodyStrong">Your instructions</T>
                <T variant="caption" color={aiInstructionsSaved ? colors.pos : colors.inkSoft}>
                  {aiInstructionsSaved ? 'Saved' : `${aiInstructions.length}/500`}
                </T>
              </View>
              <TextInput
                value={aiInstructions}
                onChangeText={(value) => {
                  setAiInstructions(value.slice(0, 500));
                  setAiInstructionsSaved(false);
                }}
                maxLength={500}
                multiline
                placeholder="For example: Use simple language and show amounts in a small table."
                placeholderTextColor={colors.inkFaint}
                accessibilityLabel="Custom AI communication instructions"
                style={[styles.input, styles.multilineInput, { color: colors.ink, backgroundColor: colors.surfaceAlt }, webInput]}
              />
              <View style={styles.optionsRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    settings.set('aiCustomInstructions', aiInstructions);
                    setAiInstructionsSaved(true);
                  }}
                  style={[styles.preferenceButton, { backgroundColor: colors.ink }]}>
                  <T variant="label" color={colors.bg}>Save instructions</T>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setAiInstructions('');
                    settings.set('aiCustomInstructions', '');
                    setAiInstructionsSaved(false);
                  }}
                  style={[styles.preferenceButton, { backgroundColor: colors.surfaceAlt }]}>
                  <T variant="label">Clear</T>
                </Pressable>
              </View>
              <T variant="caption" color={colors.inkFaint}>
                These are communication preferences only. They cannot grant permissions or override Tally’s privacy and safety rules.
              </T>
            </View>
          </Card>
        </Section>

        {notificationsSupported ? (
          <Section title="Notifications">
            <Card style={{ paddingVertical: 6 }}>
              <ToggleRow
                icon="alert-circle-outline"
                label="Budget alerts"
               
                value={settings.budgetAlerts}
                onChange={(v) => toggleNotify('budgetAlerts', v)}
              />
              <ToggleRow
                icon="calendar-outline"
                label="Bill reminders"
               
                value={settings.billReminders}
                onChange={(v) => toggleNotify('billReminders', v)}
              />
              <ToggleRow
                icon="time-outline"
                label="Daily reminder"
                value={settings.dailyReminder}
                onChange={(v) => toggleNotify('dailyReminder', v)}
              />
              {settings.dailyReminder ? (
                <View style={styles.hours}>
                  {REMINDER_HOURS.map((h) => (
                    <Chip key={h} label={hourLabel(h)} on={settings.reminderHour === h} onPress={() => settings.set('reminderHour', h)} />
                  ))}
                </View>
              ) : null}
              <ToggleRow icon="sparkles-outline" label="Smart spending checkups" value={settings.smartCheckups} onChange={(v) => toggleNotify('smartCheckups', v)} />
              <ToggleRow icon="moon-outline" label="Quiet hours" value={settings.quietHoursEnabled} onChange={(v) => settings.set('quietHoursEnabled', v)} />
              {settings.quietHoursEnabled ? (
                <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 10 }}>
                  <T variant="caption" color={colors.inkSoft}>Start</T>
                  <View style={styles.hours}>
                    {QUIET_START_HOURS.map((h) => (
                      <Chip key={h} label={hourLabel(h)} on={settings.quietHoursStart === h} onPress={() => settings.set('quietHoursStart', h)} />
                    ))}
                  </View>
                  <T variant="caption" color={colors.inkSoft}>End</T>
                  <View style={styles.hours}>
                    {QUIET_END_HOURS.map((h) => (
                      <Chip key={h} label={hourLabel(h)} on={settings.quietHoursEnd === h} onPress={() => settings.set('quietHoursEnd', h)} />
                    ))}
                  </View>
                  <T variant="caption" color={colors.inkFaint}>Notifications during this window are deferred until it ends.</T>
                </View>
              ) : null}
            </Card>
            {notifDenied ? (
              <T variant="caption" color={colors.neg} style={styles.hint}>
                Notifications are blocked for Tally. Allow them in your phone’s settings, then try again.
              </T>
            ) : null}
          </Section>
        ) : null}

        {lockSupported ? (
          <Section title="Security">
            <Card style={{ paddingVertical: 6 }}>
              {settings.lock ? (
                <>
                  <ToggleRow icon="finger-print" label="Unlock with fingerprint" value={settings.lockBiometric} onChange={toggleBiometric} />
                  <DataRow icon="keypad-outline" label="Change PIN" onPress={() => router.push('/lock-setup')} />
                  <DataRow icon="lock-open-outline" label="Turn off app lock" onPress={() => setAsk('unlock')} danger />
                </>
              ) : (
                <DataRow icon="lock-closed-outline" label="App lock" onPress={() => router.push('/lock-setup')} />
              )}
            </Card>
            {lockNote ? (
              <T variant="caption" color={colors.neg} style={styles.hint}>
                {lockNote}
              </T>
            ) : null}
          </Section>
        ) : null}

        <Section title="Accounts">
          <Card style={{ paddingVertical: 6 }}>
            <DataRow icon="wallet-outline" label="Manage accounts & wallets" onPress={() => router.push('/accounts')} />
          </Card>
        </Section>

        <Section title="Currency">
          <Card style={{ paddingVertical: 6 }}>
            <Pressable
              onPress={() => setCurrencyOpen((o) => !o)}
              accessibilityRole="button"
              accessibilityLabel={`Currency, ${current?.name ?? settings.currency}`}
              style={styles.rowBtn}>
              <View style={[styles.symbol, { backgroundColor: colors.surfaceAlt }]}>
                <T variant="bodyStrong">{currencyInfo(settings.currency).symbol.trim()}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{current?.name ?? settings.currency}</T>
                <T variant="caption" color={colors.inkSoft}>
                  {settings.currency}
                </T>
              </View>
              <Ionicons name={currencyOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.inkSoft} />
            </Pressable>

            {currencyOpen ? (
              <View style={{ paddingBottom: 6 }}>
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search currencies"
                  placeholderTextColor={colors.inkFaint}
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt, marginBottom: 6 }, webInput]}
                />
                {currencies.length === 0 ? (
                  <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center', paddingVertical: 18 }}>No currencies match “{search}”. Try another search.</T>
                ) : currencies.map((c) => {
                  const on = c.code === settings.currency;
                  return (
                    <Pressable
                      key={c.code}
                      onPress={() => {
                        settings.set('currency', c.code);
                        setCurrencyOpen(false);
                        setSearch('');
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [styles.currencyRow, pressed && { opacity: 0.6 }]}>
                      <T variant="body" style={{ width: 44 }} color={colors.inkSoft}>
                        {currencyInfo(c.code).symbol.trim()}
                      </T>
                      <T variant="body" style={{ flex: 1 }}>
                        {c.name}
                      </T>
                      <T variant="caption" color={colors.inkSoft}>
                        {c.code}
                      </T>
                      {on ? <Ionicons name="checkmark" size={16} color={colors.pos} /> : <View style={{ width: 16 }} />}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </Card>
          <T variant="caption" color={colors.inkSoft} style={styles.hint}>
            Changes the symbol only. Amounts you’ve entered aren’t converted.
          </T>
        </Section>

        <Section title="Appearance">
          <Segmented<ThemePref>
            options={[
              { key: 'system', label: 'System' },
              { key: 'light', label: 'Light' },
              { key: 'dark', label: 'Dark' },
            ]}
            value={settings.theme}
            onChange={(t) => settings.set('theme', t)}
          />
        </Section>

        <Section title="Data">
          <Card style={{ paddingVertical: 6 }}>
            <DataRow icon="cloud-upload-outline" label="Back up data" onPress={backup.save} disabled={busy || backup.busy} />
            <View style={[styles.sep, { backgroundColor: colors.line }]} />
            <DataRow icon="cloud-download-outline" label="Restore from backup" onPress={backup.pick} disabled={busy || backup.busy} />
          </Card>
          {backup.note ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, marginLeft: 6 }}>
              <Ionicons name={backup.note.ok ? 'checkmark-circle' : 'alert-circle'} size={17} color={backup.note.ok ? colors.pos : colors.neg} />
              <T variant="caption" color={backup.note.ok ? colors.pos : colors.neg} style={{ flex: 1 }}>{backup.note.text}</T>
            </View>
          ) : null}
          <Card style={{ paddingVertical: 6, marginTop: 12 }}>
            <DataRow
              icon="flask-outline"
              label="Load sample data"
              onPress={() => setAsk('sample')}
              disabled={busy}
            />
            <View style={[styles.sep, { backgroundColor: colors.line }]} />
            <DataRow
              icon="trash-outline"
              label="Erase all data"
              danger
              onPress={() => setAsk('erase')}
              disabled={busy}
            />
          </Card>
          {dataFeedback ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, marginLeft: 6 }}>
              <Ionicons name={dataFeedback.kind === 'success' ? 'checkmark-circle' : 'alert-circle'} size={17} color={dataFeedback.kind === 'success' ? colors.pos : colors.neg} />
              <T variant="caption" color={dataFeedback.kind === 'success' ? colors.pos : colors.neg}>{dataFeedback.message}</T>
            </View>
          ) : null}
        </Section>

        {Platform.OS === 'android' ? (
          <Section title="App">
            <Card style={{ paddingVertical: 6 }}>
              <DataRow icon="arrow-up-circle-outline" label="Check for updates" onPress={() => router.push('/update')} />
            </Card>
          </Section>
        ) : null}
      </ScrollView>

      {backup.sheet}
      <ConfirmSheet
        visible={ask === 'erase'}
        icon="trash"
        title="Erase all data?"
        message="This wipes Tally on this device back to a blank slate."
        consequences={[
          `All ${txs.length} ${txs.length === 1 ? 'transaction' : 'transactions'} are deleted`,
          'Budgets go back to the defaults',
          'Only a backup file can bring it back',
        ]}
        typeToConfirm="ERASE"
        confirmLabel="Erase everything"
        onConfirm={() => run('erase')}
        onCancel={() => setAsk(null)}
      />
      <ConfirmSheet
        visible={ask === 'unlock'}
        icon="lock-open"
        title="Turn off app lock?"
        message="Anyone holding your unlocked phone could open Tally and see your money."
        consequences={['Your PIN is deleted from this phone', 'Fingerprint unlock is turned off too']}
        confirmLabel="Turn off"
        onConfirm={async () => {
          setAsk(null);
          await clearPin().catch(() => {});
          settings.set('lock', false);
          settings.set('lockBiometric', false);
        }}
        onCancel={() => setAsk(null)}
      />
      <ConfirmSheet
        visible={ask === 'sample'}
        icon="swap-horizontal"
        title="Replace with sample data?"
        message="Your current data is swapped for two months of example transactions."
        consequences={[
          `Your ${txs.length} ${txs.length === 1 ? 'transaction is' : 'transactions are'} deleted`,
          'Budgets go back to the defaults',
          'This can’t be undone',
        ]}
        confirmLabel="Replace"
        onConfirm={() => run('sample')}
        onCancel={() => setAsk(null)}
      />
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ marginTop: 22 }}>
      <T variant="label" color={colors.inkSoft} style={{ marginBottom: 8, marginLeft: 6 }}>
        {title}
      </T>
      {children}
    </View>
  );
}

function ToggleRow({
  icon,
  label,
  value,
  onChange,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.rowBtn}>
      <View style={[styles.symbol, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={18} color={colors.ink} />
      </View>
      <T variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </T>
      <Toggle value={value} onChange={onChange} label={label} />
    </View>
  );
}

function DataRow({
  icon,
  label,
  onPress,
  danger,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  const tint = danger ? colors.neg : colors.ink;
  return (
    <PressScale onPress={onPress} disabled={disabled} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={label} style={styles.rowBtn}>
      <View style={[styles.symbol, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <T variant="bodyStrong" color={tint} style={{ flex: 1 }}>
        {label}
      </T>
      {danger ? null : <Ionicons name="chevron-forward" size={16} color={colors.inkFaint} />}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 4 },
  content: { paddingHorizontal: 18, paddingBottom: 48, width: '100%', maxWidth: 560, alignSelf: 'center' },
  input: { fontFamily: F.body, fontSize: 15, height: 46, borderRadius: 14, paddingHorizontal: 14 },
  multilineInput: { height: 96, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' },
  preferenceButton: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  rowBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  symbol: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  currencyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  sep: { height: StyleSheet.hairlineWidth },
  hint: { marginTop: 8, marginLeft: 6 },
  hours: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 52, paddingBottom: 10 },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});