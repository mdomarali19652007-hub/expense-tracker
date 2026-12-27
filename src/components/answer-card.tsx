import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { AnswerCard, AnswerRow } from '@/lib/ai-answer';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';
import { MeterBar } from './charts';
import { Card, CategoryIcon, T, tap } from './ui';

/** Rows shown before "Show all". */
const FOLD = 5;

/** The chat's answer to a question about saved records. */
export function AnswerCardView({ answer }: { answer: AnswerCard }) {
  const { colors } = useAppTheme();
  const [all, setAll] = useState(false);
  const { title, scope, figure, used, stats, rows, note } = answer;
  const tint = (tone?: 'pos' | 'neg') => (tone ? colors[tone] : colors.ink);
  const shown = all ? rows : rows.slice(0, FOLD);

  return (
    <Card style={styles.card}>
      <View style={styles.between} accessibilityLiveRegion="polite">
        <T variant="bodyStrong" style={styles.fill} numberOfLines={2}>{title}</T>
        {scope ? <T variant="caption" color={colors.inkSoft}>{scope}</T> : null}
      </View>
      {figure ? (
        <View accessible>
          <T variant="caption" color={colors.inkSoft}>{figure.label}</T>
          <T variant="title" color={tint(figure.tone)} numberOfLines={1} adjustsFontSizeToFit selectable>{figure.value}</T>
        </View>
      ) : null}
      {used === undefined ? null : <MeterBar progress={used} track={colors.surfaceAlt} />}
      {stats.length ? (
        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} accessible style={[styles.stat, { backgroundColor: colors.surfaceAlt }]}>
              <T variant="caption" color={colors.inkSoft} numberOfLines={1}>{s.label}</T>
              <T variant="label" color={tint(s.tone)} numberOfLines={1} adjustsFontSizeToFit>{s.value}</T>
            </View>
          ))}
        </View>
      ) : null}
      {shown.length ? (
        <View>
          {shown.map((row, i) => (
            <Row key={row.key} row={row} divided={i > 0 || !!figure || stats.length > 0} />
          ))}
        </View>
      ) : null}
      {rows.length > FOLD ? (
        <Pressable
          onPress={() => {
            tap();
            setAll(!all);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          style={styles.more}>
          <T variant="label">{all ? 'Show less' : `Show all ${rows.length}`}</T>
          <Ionicons name={all ? 'chevron-up' : 'chevron-down'} size={14} color={colors.ink} />
        </Pressable>
      ) : null}
      {note ? <T variant="caption" color={colors.inkSoft}>{note}</T> : null}
    </Card>
  );
}

function Row({ row, divided }: { row: AnswerRow; divided: boolean }) {
  const { colors } = useAppTheme();
  const { txs } = useStore();
  // Deleted since the answer was given: there is nothing left to open.
  const opens = !!row.txId && txs.some((t) => t.id === row.txId);
  return (
    <Pressable
      disabled={!opens}
      accessible
      accessibilityRole={opens ? 'button' : undefined}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: row.txId! } })}
      style={({ pressed }) => [styles.row, divided && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, pressed && { opacity: 0.6 }]}>
      {row.category ? <CategoryIcon id={row.category} dir={row.type} size={34} /> : null}
      <View style={[styles.fill, { gap: 4 }]}>
        <View style={styles.between}>
          <T variant="bodyStrong" style={styles.fill} numberOfLines={1}>{row.label}</T>
          <T variant="bodyStrong" color={row.type === 'income' ? colors.pos : colors.ink}>{row.value}</T>
        </View>
        {row.detail ? <T variant="caption" color={colors.inkSoft} numberOfLines={1}>{row.detail}</T> : null}
        {row.used === undefined ? null : <MeterBar progress={row.used} height={5} track={colors.surfaceAlt} />}
        {row.share === undefined ? null : (
          <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
            <View style={[styles.track, { width: `${row.share * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        )}
        {row.note ? <T variant="caption" color={colors.inkSoft}>{row.note}</T> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', gap: 12, padding: 14 },
  fill: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  stats: { flexDirection: 'row', gap: 6 },
  stat: { flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  track: { height: 5, borderRadius: 3 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40 },
});
