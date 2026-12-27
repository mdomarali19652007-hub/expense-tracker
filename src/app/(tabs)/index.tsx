import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AddExpenseButton } from '@/components/add-button';
import { MiniRing, WeeklyBars } from '@/components/charts';
import { BudgetWarning } from '@/components/budget-warning';
import { StreakCard } from '@/components/streak-card';
import { TransactionRow } from '@/components/transaction-row';
import { Card, IconButton, PressScale, Screen, SectionHeader, T } from '@/components/ui';

import { currencySymbol, greeting, money, monthLong, splitMoney, weekdayShort } from '@/lib/format';
import { addDays, between, dailySeries, daysInMonth, startOfDay, startOfMonth, sum } from '@/lib/stats';
import { useSettings } from '@/state/settings';
import { useNow } from '@/lib/use-now';
import { useMonthBudget, useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

export default function Home() {
  const { colors, mode, toggle } = useAppTheme();
  const { txs } = useStore();
  const { name } = useSettings();

  const now = useNow();
  const { total: totalBudget } = useMonthBudget(now);
  const tonight = addDays(startOfDay(now), 1);
  const monthTx = between(txs, startOfMonth(now), tonight);
  const spent = sum(monthTx, 'expense');
  const used = totalBudget ? spent / totalBudget : 0;
  const daysLeft = daysInMonth(now) - now.getDate() + 1;
  const left = totalBudget - spent;

  const weekStart = addDays(startOfDay(now), -6);
  const week = dailySeries(txs, weekStart, 7);
  const weekLabels = week.map((_, i) => weekdayShort(addDays(weekStart, i)).slice(0, 2));
  const weekTotal = week.reduce((a, b) => a + b, 0);

  return (
    <Screen>
      <View style={styles.header}>
        <PressScale
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          containerStyle={{ flex: 1 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.avatar, { backgroundColor: '#FFCF5C' }]}>
            {name ? (
              <T variant="h2" color="#151A23">
                {name[0].toUpperCase()}
              </T>
            ) : (
              <Ionicons name="person" size={20} color="#151A23" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <T variant="caption" color={colors.inkSoft}>
              {greeting(now)}
              {name ? ',' : ''}
            </T>
            <T variant="h2" numberOfLines={1}>
              {name || 'Welcome'}
            </T>
          </View>
        </PressScale>
        <IconButton icon={mode === 'dark' ? 'sunny-outline' : 'moon-outline'} label="Toggle light or dark mode" onPress={toggle} />
      </View>

      <View>
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <T variant="body" color={colors.inkSoft}>
                Spent in {monthLong(now)}
              </T>
              <BigAmount value={spent} />
            </View>
            {totalBudget ? <MiniRing progress={used} size={56} track={colors.line} ink={colors.ink} /> : null}
          </View>

          {totalBudget ? (
            <T variant="caption" color={colors.inkSoft}>
              {money(Math.abs(left), { cents: false })} {left < 0 ? 'over budget' : 'left'} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} to go
            </T>
          ) : (
            <PressScale onPress={() => router.navigate('/budgets')} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 6 }}>
              <T variant="caption">Set a monthly budget</T>
            </PressScale>
          )}

          <View style={{ marginTop: 14 }}>
            <BudgetWarning link />
          </View>
        </View>

        <View style={{ marginTop: 14 }}>
          <StreakCard />
        </View>

        <View>
          <SectionHeader title="This week" action={money(weekTotal)} />
          <Card>
            {weekTotal > 0 ? (
              <WeeklyBars values={week} labels={weekLabels} />
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 22, gap: 8 }}>
                <Ionicons name="bar-chart-outline" size={28} color={colors.inkFaint} />
                <T variant="bodyStrong">A suspiciously quiet week</T>
                <T variant="caption" color={colors.inkSoft}>Log something and watch the bars grow.</T>
                {txs.length ? <AddExpenseButton /> : null}
              </View>
            )}
          </Card>
        </View>

        <View>
          <SectionHeader title="Recent" action="See all" onAction={() => router.navigate('/activity')} />
          <Card style={{ paddingVertical: 8 }}>
            {txs.length ? txs.slice(0, 5).map((t) => (
              <TransactionRow key={t.id} tx={t} />
            )) : (
              <View style={{ alignItems: 'center', paddingVertical: 26, gap: 8 }}>
                <Ionicons name="receipt-outline" size={28} color={colors.inkFaint} />
                <T variant="bodyStrong">So quiet in here</T>
                <T variant="caption" color={colors.inkSoft}>Did you spend nothing? Impressive. If not, start here.</T>
                <AddExpenseButton label="Add your first expense" />
              </View>
            )}
          </Card>
        </View>
      </View>
    </Screen>
  );
}

/** "$ 652 .43": whole dollars large, cents small and dim. */
function BigAmount({ value }: { value: number }) {
  const { colors } = useAppTheme();
  const { whole, cents } = splitMoney(value);
  return (
    <T style={styles.amount} color={colors.ink} numberOfLines={1}>
      {currencySymbol()} {whole}
      {cents ? (
        <T style={styles.cents} color={colors.inkFaint}>
          {' '}.{cents}
        </T>
      ) : null}
    </T>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  hero: { paddingHorizontal: 4, paddingTop: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  amount: { fontFamily: F.display, fontSize: 46, lineHeight: 56, letterSpacing: -1.2, marginTop: 4 },
  cents: { fontFamily: F.display, fontSize: 22, letterSpacing: -0.3 },
});
