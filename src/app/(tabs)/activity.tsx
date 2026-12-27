import Ionicons from '@expo/vector-icons/Ionicons';
import { useDeferredValue, useState, useTransition } from 'react';
import { Platform, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddExpenseButton } from '@/components/add-button';
import { ActivityFilterSheet } from '@/components/activity-filter-sheet';
import { RowSkeletons, useReady } from '@/components/motion';
import { TransactionRow } from '@/components/transaction-row';
import { Card, PressScale, T } from '@/components/ui';
import { categoryOf, type CategoryId } from '@/lib/categories';
import { dayLabel, money } from '@/lib/format';
import { sum, type Tx } from '@/lib/stats';
import { useNow } from '@/lib/use-now';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

type Filter = 'all' | 'expense' | 'income' | CategoryId;
type DateFilter = 'all' | 'today' | 'week' | 'month';

export default function Activity() {
  const { colors } = useAppTheme();
  const { txs, loaded, loadError, retryLoad, accounts } = useStore();
  // `chip` updates at once so the tap shows instantly; `filter` follows in a transition, and the
  // list shows a skeleton until React has the new rows ready.
  const [chip, setChip] = useState<Filter>('all');
  const [filter, setFilter] = useState<Filter>('all');
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const deferredQuery = useDeferredValue(query);
  const ready = useReady();
  const activeFilterCount = Number(chip !== 'all') + Number(dateFilter !== 'all') + Number(accountFilter !== 'all') + Number(Boolean(minAmount.trim() || maxAmount.trim()));

  const q = deferredQuery.trim().toLowerCase();
  const now = useNow();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const min = minAmount.trim() ? Number(minAmount) : null;
  const max = maxAmount.trim() ? Number(maxAmount) : null;
  const shown = txs.filter((t) => {
    if (filter === 'income' && t.type !== 'income') return false;
    if (filter === 'expense' && t.type !== 'expense') return false;
    if (filter !== 'all' && filter !== 'income' && filter !== 'expense' && t.category !== filter) return false;
    const date = new Date(t.date);
    if (dateFilter === 'today' && (date < todayStart || date >= tomorrowStart)) return false;
    if (dateFilter === 'week' && (date < weekStart || date >= tomorrowStart)) return false;
    if (dateFilter === 'month' && (date < monthStart || date >= tomorrowStart)) return false;
    if (accountFilter !== 'all' && t.accountId !== accountFilter) return false;
    if (min !== null && Number.isFinite(min) && t.amount < min) return false;
    if (max !== null && Number.isFinite(max) && t.amount > max) return false;
    const accountName = accounts.find((account) => account.id === t.accountId)?.name.toLowerCase() ?? '';
    return !q || t.title.toLowerCase().includes(q) || categoryOf(t.category).label.toLowerCase().includes(q) || accountName.includes(q);
  });

  const sections: { title: string; spent: number; data: Tx[] }[] = [];
  for (const t of shown) {
    const label = dayLabel(new Date(t.date), now);
    const g = sections[sections.length - 1];
    if (g && g.title === label) g.data.push(t);
    else sections.push({ title: label, spent: 0, data: [t] });
  }
  for (const g of sections) g.spent = sum(g.data, 'expense');

  const showAll = () => {
    setQuery('');
    setChip('all');
    setFilter('all');
    setDateFilter('all');
    setAccountFilter('all');
    setMinAmount('');
    setMaxAmount('');
  };

  const header = (
    <View>
      <View style={styles.titleRow}>
        <T variant="title">Activity</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <PressScale
            onPress={() => setFilterOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Open filters${activeFilterCount ? `, ${activeFilterCount} active` : ''}`}
            style={[styles.filterButton, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Ionicons name="options-outline" size={16} color={colors.ink} />
            <T variant="label">Filters</T>
            {activeFilterCount > 0 ? (
              <View style={[styles.filterCount, { backgroundColor: colors.ink }]}>
                <T variant="caption" color={colors.bg}>{activeFilterCount}</T>
              </View>
            ) : null}
          </PressScale>
          <View style={[styles.countPill, { backgroundColor: colors.surface }]}>
            <T variant="caption" color={colors.inkSoft}>{shown.length}</T>
          </View>
        </View>
      </View>

      <View style={[styles.search, { backgroundColor: colors.surface }]}>
        <Ionicons name="search" size={17} color={colors.inkSoft} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search transactions"
          placeholderTextColor={colors.inkFaint}
          style={[styles.input, { color: colors.ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        />
        {query ? <Ionicons name="close-circle" size={17} color={colors.inkFaint} onPress={() => setQuery('')} /> : null}
      </View>
      <T variant="caption" color={colors.inkSoft} style={{ marginTop: 8 }}>
        {shown.length} {shown.length === 1 ? 'transaction' : 'transactions'}
      </T>
    </View>
  );

  const loading = !ready || !loaded || isPending || deferredQuery !== query;

  // Virtualised: only the rows near the viewport are mounted, so a filter change stays cheap.
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <SectionList
        sections={loading ? [] : sections}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={7}
        renderSectionHeader={({ section }) => (
          <View style={styles.groupHead}>
            <T variant="label" color={colors.inkSoft}>
              {section.title}
            </T>
            <T variant="label" color={colors.inkSoft}>
              {money(-section.spent)}
            </T>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <View
            style={[
              styles.rowWrap,
              { backgroundColor: colors.surface },
              index === 0 && styles.rowFirst,
              index === section.data.length - 1 && styles.rowLast,
            ]}>
            <TransactionRow tx={item} />
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={{ marginTop: 14 }}>
              <RowSkeletons count={6} />
            </View>
          ) : (
          <Card style={{ alignItems: 'center', paddingVertical: 36, gap: 8 }}>
            {loadError ? (
              <>
                <Ionicons name="alert-circle-outline" size={28} color={colors.neg} />
                <T variant="bodyStrong">Couldn’t load activity</T>
                <T variant="caption" color={colors.inkSoft}>{loadError}</T>
                <PressScale onPress={retryLoad} style={{ backgroundColor: colors.ink, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 }}>
                  <T variant="label" color={colors.bg}>Try again</T>
                </PressScale>
              </>
            ) : txs.length === 0 && !q && filter === 'all' ? (
              <>
                <Ionicons name="receipt-outline" size={28} color={colors.inkFaint} />
                <T variant="bodyStrong">Nothing here. Not even a coffee.</T>
                <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Your first expense goes right here.</T>
                <AddExpenseButton label="Add your first expense" />
              </>
            ) : (
              <>
                <Ionicons name="search-outline" size={28} color={colors.inkFaint} />
                <T variant="bodyStrong">Looked everywhere. Nope.</T>
                <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Try a different search or filter.</T>
                <PressScale onPress={showAll} accessibilityRole="button" style={{ backgroundColor: colors.ink, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, marginTop: 6 }}>
                  <T variant="label" color={colors.bg}>{activeFilterCount ? 'Clear search and filters' : 'Clear search'}</T>
                </PressScale>
              </>
            )}
          </Card>
          )
        }
      />
      {filterOpen ? (
        <ActivityFilterSheet
          visible={filterOpen}
          onClose={() => setFilterOpen(false)}
          accounts={accounts}
          values={{ tag: chip, date: dateFilter, accountId: accountFilter, minAmount, maxAmount }}
          onApply={(values) => {
            setChip(values.tag);
            startTransition(() => setFilter(values.tag));
            setDateFilter(values.date);
            setAccountFilter(values.accountId);
            setMinAmount(values.minAmount);
            setMaxAmount(values.maxAmount);
            setFilterOpen(false);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterButton: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1 },
  filterCount: { minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  countPill: { minWidth: 30, height: 30, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 48,
    marginTop: 12,
  },
  input: { flex: 1, fontFamily: F.body, fontSize: 15, height: '100%' },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 130 },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 8, marginTop: 14 },
  rowWrap: { paddingHorizontal: 18 },
  rowFirst: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 6 },
  rowLast: { borderBottomLeftRadius: 26, borderBottomRightRadius: 26, paddingBottom: 6 },
});
