import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, PressScale, T } from '@/components/ui';
import { notificationPermission } from '@/lib/notify';
import { parseAutomationRules, type AutomationRule, type AutomationRuleType } from '@/lib/automation-rules';
import { expenseCategories as allExpenseCategories } from '@/lib/categories';
import { money } from '@/lib/format';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

const RULE_TYPES: { id: AutomationRuleType; label: string; detail: string }[] = [
  { id: 'categorize_keyword', label: 'Auto-categorize', detail: 'Apply a category to future expense titles containing a keyword.' },
  { id: 'transaction_threshold', label: 'Transaction alert', detail: 'Show a local alert when a new expense reaches your amount.' },
  { id: 'monthly_spending_threshold', label: 'Monthly spending alert', detail: 'Alert once when recorded spending crosses your monthly amount.' },
];
const newRuleId = () => `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function AiAutomation() {
  const { colors } = useAppTheme();
  const settings = useSettings();
  // Re-renders when categories change; the list itself also holds the built-in ones.
  useStore();
  const parsed = useMemo(() => parseAutomationRules(settings.aiAutomationRules), [settings.aiAutomationRules]);
  const rules = parsed.valid ? parsed.rules : [];
  const expenseCategories = allExpenseCategories();
  const [type, setType] = useState<AutomationRuleType>('categorize_keyword');
  const [keyword, setKeyword] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState<AutomationRule | null>(null);
  const [removePending, setRemovePending] = useState<AutomationRule | null>(null);
  const [resetPending, setResetPending] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const chosenCategory = expenseCategories.find((category) => category.id === categoryId) ?? expenseCategories[0];
  const threshold = Number(amount);
  const formReady = type === 'categorize_keyword'
    ? keyword.trim().length >= 2 && !!chosenCategory
    : Number.isFinite(threshold) && threshold > 0;

  const prepareRule = async () => {
    if (!formReady || busy) return;
    setError('');
    if (type !== 'categorize_keyword' && !(await notificationPermission(true))) {
      setError('Allow Tally notifications before creating a spending alert. No rule was saved.');
      return;
    }
    if (rules.length >= 50) {
      setError('You can save up to 50 automation rules.');
      return;
    }
    const id = newRuleId();
    const rule: AutomationRule = type === 'categorize_keyword'
      ? { id, version: 1, type, keyword: keyword.trim().toLocaleLowerCase(), category: chosenCategory!.id, enabled: true }
      : { id, version: 1, type, amount: threshold, enabled: true };
    setPending(rule);
  };

  const saveRule = async () => {
    if (!pending || !parsed.valid) return;
    setBusy(true);
    try {
      settings.set('aiAutomationRules', JSON.stringify([...rules, pending]));
      setKeyword('');
      setAmount('');
      setPending(null);
      setError('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this rule.');
    } finally {
      setBusy(false);
    }
  };

  const updateRule = (rule: AutomationRule, next: AutomationRule | null) => {
    if (!parsed.valid) return;
    try {
      settings.set('aiAutomationRules', JSON.stringify(next
        ? rules.map((current) => current.id === rule.id ? next : current)
        : rules.filter((current) => current.id !== rule.id)));
      setError('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update this rule.');
    }
  };

  const pendingDescription = pending?.type === 'categorize_keyword'
    ? `Future expense titles containing “${pending.keyword}” will use ${expenseCategories.find((item) => item.id === pending.category)?.label ?? 'the selected category'}.`
    : pending?.type === 'transaction_threshold'
      ? `Tally will alert locally when a new expense is at least ${money(pending.amount)}.`
      : pending
        ? `Tally will alert once when this month's recorded expenses cross ${money(pending.amount)}.`
        : '';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Automation rules</T>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={{ gap: 8 }}>
          <T variant="bodyStrong">Local, limited automations</T>
          <T variant="caption" color={colors.inkSoft}>
            Rules use a fixed set of conditions and actions. They run on this device; no scripts, remote code, or unrestricted data access are supported.
          </T>
        </Card>

        {!parsed.valid ? (
          <Card style={{ gap: 10, marginTop: 12 }}>
            <T variant="bodyStrong" color={colors.neg}>Saved rules need attention</T>
            <T variant="caption" color={colors.inkSoft}>{parsed.error}</T>
            <PressScale onPress={() => setResetPending(true)} style={[styles.button, { backgroundColor: colors.neg }]}>
              <T variant="label" color="#fff">Clear invalid rules</T>
            </PressScale>
          </Card>
        ) : (
          <View style={{ gap: 10, marginTop: 18 }}>
            <T variant="h2">Your rules</T>
            {rules.length === 0 ? (
              <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
                <Ionicons name="options-outline" size={28} color={colors.inkFaint} />
                <T variant="bodyStrong">No automation rules yet</T>
                <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Choose a condition below to create your first local rule.</T>
              </Card>
            ) : rules.map((rule) => (
              <Card key={rule.id} style={{ gap: 10 }}>
                <View style={styles.ruleHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T variant="bodyStrong">{ruleDescription(rule, expenseCategories.map((category) => ({ id: category.id, label: category.label })))}</T>
                    <T variant="caption" color={rule.enabled ? colors.pos : colors.inkFaint}>{rule.enabled ? 'Enabled' : 'Paused'}</T>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${rule.enabled ? 'Disable' : 'Enable'} automation`}
                    onPress={() => updateRule(rule, { ...rule, enabled: !rule.enabled })}
                    style={[styles.smallButton, { backgroundColor: colors.surfaceAlt }]}>
                    <T variant="label">{rule.enabled ? 'Pause' : 'Enable'}</T>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete automation"
                    onPress={() => setRemovePending(rule)}
                    style={[styles.smallButton, { backgroundColor: `${colors.neg}18` }]}>
                    <T variant="label" color={colors.neg}>Delete</T>
                  </Pressable>
                </View>
              </Card>
            ))}
          </View>
        )}

        <View style={{ gap: 12, marginTop: 22 }}>
          <T variant="h2">Create a rule</T>
          <Card style={{ gap: 12 }}>
            <View style={styles.options}>
              {RULE_TYPES.map((item) => (
                <Chip key={item.id} label={item.label} on={type === item.id} onPress={() => setType(item.id)} />
              ))}
            </View>
            <T variant="caption" color={colors.inkSoft}>{RULE_TYPES.find((item) => item.id === type)?.detail}</T>
            {type === 'categorize_keyword' ? (
              <>
                <TextInput
                  value={keyword}
                  onChangeText={setKeyword}
                  maxLength={60}
                  placeholder="Keyword in expense title"
                  placeholderTextColor={colors.inkFaint}
                  accessibilityLabel="Keyword for automatic categorization"
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]}
                />
                <View style={styles.options}>
                  {expenseCategories.map((category) => (
                    <Chip key={category.id} label={category.label} on={chosenCategory?.id === category.id} onPress={() => setCategoryId(category.id)} />
                  ))}
                </View>
              </>
            ) : (
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                maxLength={14}
                placeholder="Amount threshold"
                placeholderTextColor={colors.inkFaint}
                accessibilityLabel="Spending amount threshold"
                style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]}
              />
            )}
            <PressScale onPress={prepareRule} disabled={!formReady || busy || !parsed.valid} style={[styles.button, { backgroundColor: colors.ink, opacity: formReady && parsed.valid && !busy ? 1 : 0.45 }]}>
              <T variant="label" color={colors.bg}>{busy ? 'Saving…' : 'Review rule'}</T>
            </PressScale>
            {error ? <T variant="caption" color={colors.neg}>{error}</T> : null}
          </Card>
        </View>

        <Card style={{ gap: 8, marginTop: 16 }}>
          <T variant="bodyStrong">Bill reminders</T>
          <T variant="caption" color={colors.inkSoft}>
            Bill reminders already use your reviewed recurring schedules. Manage those schedules or change reminders in Settings.
          </T>
          <PressScale onPress={() => router.push('/recurring')} style={[styles.smallButton, { alignSelf: 'flex-start', backgroundColor: colors.surfaceAlt }]}>
            <T variant="label">Review recurring schedules</T>
          </PressScale>
        </Card>
      </ScrollView>

      <ConfirmSheet
        visible={pending !== null}
        icon="options-outline"
        title="Enable this automation?"
        message={pendingDescription}
        consequences={pending?.type === 'categorize_keyword'
          ? ['Only future expense entries are affected', 'You can still edit a saved transaction afterward', 'The rule only matches the keyword and category shown here']
          : ['The rule uses local recorded expenses only', 'Tally will not send transaction details to an AI provider', 'You can pause or delete the rule at any time']}
        confirmLabel="Save and enable"
        calm
        onConfirm={saveRule}
        onCancel={() => setPending(null)}
      />
      <ConfirmSheet
        visible={removePending !== null}
        icon="trash-outline"
        title="Delete this rule?"
        message={removePending ? ruleDescription(removePending, expenseCategories.map((category) => ({ id: category.id, label: category.label }))) : ''}
        consequences={['The rule will stop running on this device', 'Existing transactions will not be changed']}
        confirmLabel="Delete rule"
        onConfirm={() => {
          if (removePending) updateRule(removePending, null);
          setRemovePending(null);
        }}
        onCancel={() => setRemovePending(null)}
      />
      <ConfirmSheet
        visible={resetPending}
        icon="trash-outline"
        title="Clear saved rules?"
        message="The invalid local rules will be removed."
        consequences={['No transactions will be changed', 'You can create new rules afterward']}
        confirmLabel="Clear rules"
        onConfirm={() => {
          settings.set('aiAutomationRules', '[]');
          setResetPending(false);
          setError('');
        }}
        onCancel={() => setResetPending(false)}
      />
    </SafeAreaView>
  );
}

function ruleDescription(rule: AutomationRule, categories: { id: string; label: string }[]) {
  if (rule.type === 'categorize_keyword') {
    return `Expense title contains “${rule.keyword}” → ${categories.find((category) => category.id === rule.category)?.label ?? 'unknown category'}`;
  }
  return rule.type === 'transaction_threshold'
    ? `Expense amount at or above ${money(rule.amount)}`
    : `Monthly spending reaches ${money(rule.amount)}`;
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 60, width: '100%', maxWidth: 560, alignSelf: 'center' },
  ruleHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { height: 48, borderRadius: 14, paddingHorizontal: 14, fontSize: 15 },
  button: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center' },
  smallButton: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
});
