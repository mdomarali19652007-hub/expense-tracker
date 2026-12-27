import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { methodFor, type AiEntry, type EntryCard } from '@/lib/ai-entry';
import { expenseCategories, incomeCategories, useCategory } from '@/lib/categories';
import { currencyDecimals, currencySymbol, dayLabel, money } from '@/lib/format';
import { addDays, startOfDay, type RecurringFrequency, type Tx } from '@/lib/stats';
import { findPossibleDuplicate } from '@/lib/financial-intelligence';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';
import { TransactionRow } from './transaction-row';
import { DayPicker } from './tx-form';
import { Card, CategoryIcon, Chip, PressScale, T, tap } from './ui';

const REPEATS: { key: RecurringFrequency | null; label: string }[] = [
  { key: null, label: 'Never' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

/**
 * What the AI wants to add, as a small form in the chat. Everything on it can be changed, and
 * nothing is saved until "Add" is tapped.
 */
export function EntryCardView({
  card,
  onChange,
  onApprove,
  onDismiss,
  onUndo,
}: {
  card: EntryCard;
  onChange: (entries: AiEntry[]) => void;
  onApprove: () => void;
  onDismiss: () => void;
  onUndo: () => void;
}) {
  const { colors } = useAppTheme();
  const { txs } = useStore();
  /** Which entry is open for editing when there are several. */
  const [open, setOpen] = useState<number | null>(null);
  const { entries, status } = card;

  if (status === 'dismissed' || status === 'replaced') {
    return (
      <View style={styles.closed}>
        <Ionicons name={status === 'dismissed' ? 'close-circle-outline' : 'arrow-down-circle-outline'} size={16} color={colors.inkSoft} />
        <T variant="caption" color={colors.inkSoft}>
          {status === 'dismissed' ? 'Not added' : 'Changed below'}
        </T>
      </View>
    );
  }

  if (status === 'added') {
    const rows = card.ids.flatMap((id) => txs.find((t) => t.id === id) ?? []);
    return (
      <Card style={styles.card}>
        <View style={styles.between} accessibilityLiveRegion="polite">
          <View style={styles.inline}>
            <Ionicons name={rows.length ? 'checkmark-circle' : 'trash-outline'} size={18} color={rows.length ? colors.pos : colors.inkSoft} />
            <T variant="bodyStrong">{rows.length ? 'Added' : 'Deleted since'}</T>
          </View>
          {rows.length ? <Chip label="Undo" on={false} onPress={onUndo} /> : null}
        </View>
        {rows.map((t) => (
          <TransactionRow key={t.id} tx={t} showDate />
        ))}
      </Card>
    );
  }

  const many = entries.length > 1;
  const possibleDuplicates = entries.flatMap((entry) => {
    const match = findPossibleDuplicate(entry.tx, txs);
    return match ? [{ candidate: entry.tx, match }] : [];
  });
  const set = (i: number, next: AiEntry) => onChange(entries.map((e, n) => (n === i ? next : e)));
  const remove = (i: number) => {
    setOpen(null);
    onChange(entries.filter((_, n) => n !== i));
  };
  const ready = entries.length > 0 && entries.every((entry) =>
    entry.tx.amount > 0 && (entry.tx.type !== 'transfer' || (!!entry.tx.accountId && !!entry.tx.toAccountId && entry.tx.accountId !== entry.tx.toAccountId)),
  );
  const missingTransfer = entries.some((entry) => entry.tx.type === 'transfer'
    && (!entry.tx.accountId || !entry.tx.toAccountId || entry.tx.accountId === entry.tx.toAccountId));
  const addLabel = many ? 'Add all ' + entries.length : entries[0] ? 'Add ' + entries[0].tx.type : 'Add';

  return (
    <Card style={styles.card}>
      {entries.map((entry, i) => (
        <View key={i} style={many && i > 0 ? [styles.divided, { borderTopColor: colors.line }] : undefined}>
          {many && open !== i ? (
            <SummaryRow entry={entry} onPress={() => setOpen(i)} />
          ) : (
            <EntryForm
              entry={entry}
              onChange={(e) => set(i, e)}
              onClose={many ? () => setOpen(null) : undefined}
              onRemove={many ? () => remove(i) : undefined}
            />
          )}
        </View>
      ))}
      {possibleDuplicates.length ? (
        <View style={{ gap: 8, marginTop: 10, padding: 10, borderRadius: 14, backgroundColor: `${colors.neg}14` }}>
          <T variant="bodyStrong" color={colors.neg}>Possible existing match</T>
          <T variant="caption" color={colors.inkSoft}>
            Compare this proposal with your local history before adding; similar amount, title and date do not prove it is a duplicate.
          </T>
          {possibleDuplicates.map(({ candidate, match }) => (
            <View key={match.id} style={{ gap: 4 }}>
              <T variant="caption">{candidate.title} · {money(candidate.amount)}</T>
              <TransactionRow tx={match} showDate />
            </View>
          ))}
        </View>
      ) : null}
      {ready ? null : (
        <T variant="caption" color={colors.neg} style={{ marginTop: 8 }}>
          {missingTransfer ? 'Choose two different accounts for each transfer before adding.' : 'Enter an amount above zero.'}
        </T>
      )}
      <View style={styles.buttons}>
        <PressScale onPress={onDismiss} accessibilityRole="button" containerStyle={styles.fill} style={[styles.button, { backgroundColor: colors.surfaceAlt }]}>
          <T variant="bodyStrong">Don’t add</T>
        </PressScale>
        <PressScale
          onPress={onApprove}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          containerStyle={styles.wide}
          style={[styles.button, { backgroundColor: ready ? colors.ink : colors.line }]}>
          <Ionicons name="checkmark" size={18} color={ready ? colors.bg : colors.inkFaint} />
          <T variant="bodyStrong" color={ready ? colors.bg : colors.inkFaint} numberOfLines={1}>
            {addLabel}
          </T>
        </PressScale>
      </View>
    </Card>
  );
}


function SummaryRow({ entry: { tx, repeat }, onPress }: { entry: AiEntry; onPress: () => void }) {
  const { colors } = useAppTheme();
  const { accounts } = useStore();
  const category = useCategory(tx.category);
  const account = accounts.find((a) => a.id === tx.accountId)?.name;
  const detail = [tx.type === 'transfer' ? 'Transfer' : category.label, dayLabel(new Date(tx.date)), tx.type === 'transfer' ? null : account, repeat && `Every ${repeat.replace('ly', '')}`];
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded: false }}
      accessibilityLabel={`${tx.title}, ${money(tx.amount)}. Change`}
      style={styles.summary}>
      <CategoryIcon id={tx.category} dir={tx.type} size={38} />
      <View style={styles.fill}>
        <T variant="bodyStrong" numberOfLines={1}>
          {tx.title}
        </T>
        <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
          {detail.filter(Boolean).join(', ')}
        </T>
      </View>
      <T variant="bodyStrong" color={tx.type === 'income' ? colors.pos : colors.ink}>
        {money(tx.amount)}
      </T>
      <Ionicons name="chevron-down" size={16} color={colors.inkFaint} />
    </Pressable>
  );
}

type FieldName = 'category' | 'date' | 'account' | 'to' | 'repeat';

/** `onClose` folds it back to one line, and `onRemove` takes it off the card; both only when there are several. */
function EntryForm({ entry, onChange, onClose, onRemove }: { entry: AiEntry; onChange: (e: AiEntry) => void; onClose?: () => void; onRemove?: () => void }) {
  const { colors } = useAppTheme();
  const { accounts } = useStore();
  const { tx, repeat } = entry;
  const category = useCategory(tx.category);
  const [open, setOpen] = useState<FieldName | null>(null);
  // Kept as typed, so "12." doesn't jump back to "12" halfway through.
  const [amount, setAmount] = useState(Number.isInteger(tx.amount) ? String(tx.amount) : tx.amount.toFixed(2));
  const transfer = tx.type === 'transfer';
  const web = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

  const patch = (p: Partial<Tx>) => onChange({ ...entry, tx: { ...tx, ...p } });
  const toggle = (f: FieldName) => setOpen(open === f ? null : f);
  const accountName = (id?: string) => accounts.find((a) => a.id === id)?.name ?? 'Choose';
  const setAccounts = (accountId?: string, toAccountId?: string) => {
    const from = accounts.find((a) => a.id === accountId);
    patch({
      accountId, toAccountId, method: methodFor(from),
      ...(transfer ? { title: `${accountName(accountId)} → ${accountName(toAccountId)}` } : {}),
    });
    setOpen(null);
  };

  const today = startOfDay(new Date());
  const daysAgo = Math.round((today.getTime() - startOfDay(new Date(tx.date)).getTime()) / 86_400_000);

  return (
    <View>
      <View style={[styles.head, onClose && { paddingTop: 10 }]}>
        <CategoryIcon id={tx.category} dir={tx.type} size={46} />
        <View style={[styles.fill, { gap: 6 }]}>
          {transfer ? (
            <T variant="bodyStrong" numberOfLines={2}>
              {tx.title}
            </T>
          ) : (
            <TextInput
              value={tx.title}
              onChangeText={(title) => patch({ title })}
              maxLength={80}
              accessibilityLabel="Title"
              placeholder={category.label}
              placeholderTextColor={colors.inkFaint}
              style={[styles.box, styles.title, { color: colors.ink, backgroundColor: colors.surfaceAlt }, web]}
            />
          )}
          <View style={[styles.box, styles.amountRow, { backgroundColor: colors.surfaceAlt }]}>
            <T style={styles.amount} color={tx.type === 'income' ? colors.pos : colors.ink}>
              {currencySymbol()}
            </T>
            <TextInput
              value={amount}
              onChangeText={(raw) => {
                const [whole, ...rest] = raw.replace(/[^\d.]/g, '').split('.');
                const next = rest.length && currencyDecimals() ? `${whole}.${rest.join('').slice(0, currencyDecimals())}` : whole;
                setAmount(next);
                patch({ amount: Number(next) || 0 });
              }}
              keyboardType="decimal-pad"
              maxLength={12}
              selectTextOnFocus
              accessibilityLabel="Amount"
              placeholder="0"
              placeholderTextColor={colors.inkFaint}
              style={[styles.amount, styles.fill, { color: tx.type === 'income' ? colors.pos : colors.ink }, web]}
            />
          </View>
        </View>
        {onClose ? (
          <Pressable
            onPress={() => {
              tap();
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Close ${tx.title}`}
            hitSlop={14}
            style={styles.fold}>
            <Ionicons name="chevron-up" size={16} color={colors.inkFaint} />
          </Pressable>
        ) : null}
      </View>

      {transfer ? null : (
        <FieldRow label="Category" value={category.label} open={open === 'category'} onPress={() => toggle('category')}>
          {(tx.type === 'income' ? incomeCategories() : expenseCategories()).map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              color={c.color}
              on={c.id === tx.category}
              onPress={() => {
                patch({ category: c.id });
                setOpen(null);
              }}
            />
          ))}
        </FieldRow>
      )}
      <FieldRow label="Date" value={dayLabel(new Date(tx.date))} open={open === 'date'} onPress={() => toggle('date')}>
        <View style={styles.full}>
          <DayPicker
            daysAgo={daysAgo}
            onChange={(n) => {
              patch({ date: addDays(new Date(), -n).toISOString() });
              setOpen(null);
            }}
          />
        </View>
      </FieldRow>
      <FieldRow label={transfer ? 'From' : tx.type === 'income' ? 'Received in' : 'Paid from'} value={accountName(tx.accountId)} open={open === 'account'} onPress={() => toggle('account')}>
        {accounts
          .filter((a) => a.id !== tx.toAccountId)
          .map((a) => (
            <Chip key={a.id} label={a.name} on={a.id === tx.accountId} onPress={() => setAccounts(a.id, tx.toAccountId)} />
          ))}
      </FieldRow>
      {transfer ? (
        <FieldRow label="To" value={accountName(tx.toAccountId)} open={open === 'to'} onPress={() => toggle('to')}>
          {accounts
            .filter((a) => a.id !== tx.accountId)
            .map((a) => (
              <Chip key={a.id} label={a.name} on={a.id === tx.toAccountId} onPress={() => setAccounts(tx.accountId, a.id)} />
            ))}
        </FieldRow>
      ) : (
        <FieldRow label="Repeats" value={REPEATS.find((r) => r.key === repeat)?.label ?? 'Never'} open={open === 'repeat'} onPress={() => toggle('repeat')}>
          {REPEATS.map((r) => (
            <Chip
              key={r.label}
              label={r.label}
              on={r.key === repeat}
              onPress={() => {
                onChange({ ...entry, repeat: r.key });
                setOpen(null);
              }}
            />
          ))}
        </FieldRow>
      )}
      <View style={[styles.field, styles.note, { borderTopColor: colors.line }]}>
        <T variant="body" color={colors.inkSoft}>
          Note
        </T>
        <TextInput
          value={tx.note ?? ''}
          onChangeText={(note) => patch({ note: note || undefined })}
          multiline
          rows={Platform.OS === 'web' ? 1 : undefined}
          maxLength={300}
          accessibilityLabel="Note"
          placeholder="None"
          placeholderTextColor={colors.inkFaint}
          style={[styles.noteText, { color: colors.ink }, web]}
        />
      </View>
      {onRemove ? (
        <View style={styles.remove}>
          <Chip label="Leave this one out" on={false} onPress={onRemove} />
        </View>
      ) : null}
    </View>
  );
}

/** "Category ........ Food ⌄". Tapping it opens the choices right underneath. */
function FieldRow({ label, value, open, onPress, children }: { label: string; value: string; open: boolean; onPress: () => void; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.divided, { borderTopColor: colors.line }]}>
      <Pressable
        onPress={() => {
          tap();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}, ${value}. Change`}
        style={styles.field}>
        <T variant="body" color={colors.inkSoft}>
          {label}
        </T>
        <View style={[styles.inline, styles.value]}>
          <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {value}
          </T>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.inkFaint} />
        </View>
      </Pressable>
      {open ? <View style={styles.choices}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wide: { flex: 1.5 },
  full: { width: '100%' },
  card: { padding: 14, borderRadius: 22 },
  closed: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 10 },
  /** Marks what can be typed over. */
  box: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 0 },
  fold: { alignSelf: 'flex-start', paddingTop: 11 },
  title: { fontFamily: F.bodyBold, fontSize: 15, height: 38 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 44 },
  amount: { fontFamily: F.displayX, fontSize: 24, letterSpacing: -0.5, padding: 0, minWidth: 0 },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 44 },
  value: { flexShrink: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  note: { borderTopWidth: StyleSheet.hairlineWidth },
  noteText: { flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 21, textAlign: 'right', paddingVertical: 10, paddingHorizontal: 0 },
  remove: { flexDirection: 'row', paddingTop: 4, paddingBottom: 12 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 10 },
  button: { height: 48, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
});
