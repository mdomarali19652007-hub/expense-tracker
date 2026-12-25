import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast } from '@/components/celebrate';
import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, CategoryIcon, IconButton, PressScale, Segmented, T } from '@/components/ui';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  colorChoices,
  expenseCategories,
  fallbackFor,
  iconChoices,
  incomeCategories,
  type Category,
  type CategoryKind,
  type IconName,
} from '@/lib/categories';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

type Draft = { id?: string; label: string; icon: IconName; color: string; kind: CategoryKind };

export default function Categories() {
  const { colors } = useAppTheme();
  const { txs, recurringRules, saveCategory, deleteCategory } = useStore();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (text: string) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? null : t)), 2000);
  };

  const list = kind === 'expense' ? expenseCategories() : incomeCategories();
  const usage = (id: string) => txs.filter((t) => t.category === id).length;

  const targets = deleting ? list.filter((c) => c.id !== deleting.id) : [];
  const destination = targets.find((c) => c.id === moveTo) ?? (deleting ? fallbackFor(deleting) : undefined);
  const moving = deleting ? usage(deleting.id) : 0;
  // A repeat can outlive the transactions it made, so it needs a home as well.
  const repeats = deleting ? recurringRules.filter((r) => r.active && r.category === deleting.id).length : 0;
  const movingText = [moving ? count(moving, 'transaction') : '', repeats ? count(repeats, 'repeat') : ''].filter(Boolean).join(' and ');

  const startNew = () => {
    setError('');
    setDraft({ label: '', icon: CATEGORY_ICONS[0], color: CATEGORY_COLORS[0], kind });
  };

  const save = async () => {
    if (!draft) return;
    const label = draft.label.trim();
    if (!label) return setError('Give the category a name.');
    const clash = [...expenseCategories(), ...incomeCategories()].some(
      (c) => c.id !== draft.id && c.label.toLowerCase() === label.toLowerCase(),
    );
    if (clash) return setError('A category with that name already exists.');
    setBusy(true);
    try {
      await saveCategory({ ...draft, label });
      setDraft(null);
      flash(draft.id ? `${label} updated` : `${label} added. Pick it when you add a transaction`);
    } catch {
      setError('Could not save the category. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const webInput = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Categories</T>
        <IconButton icon="add" label="New category" onPress={startNew} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Segmented
          options={[
            { key: 'expense', label: 'Expenses' },
            { key: 'income', label: 'Income' },
          ]}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setDraft(null);
          }}
        />

        {draft ? (
          <Card style={{ marginTop: 16, gap: 12 }}>
            <View style={styles.row}>
              <View style={[styles.preview, { backgroundColor: draft.color }]}>
                <Ionicons name={draft.icon} size={22} color="#151A23" />
              </View>
              <T variant="h2" style={{ flex: 1 }}>
                {draft.id ? 'Edit category' : `New ${draft.kind} category`}
              </T>
              <PressScale accessibilityLabel="Close" onPress={() => setDraft(null)}>
                <Ionicons name="close" size={20} color={colors.inkSoft} />
              </PressScale>
            </View>
            <TextInput
              value={draft.label}
              onChangeText={(label) => setDraft({ ...draft, label })}
              placeholder="Name, e.g. Rent or Pets"
              placeholderTextColor={colors.inkFaint}
              maxLength={24}
              autoFocus
              style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }, webInput]}
            />
            <T variant="caption" color={colors.inkSoft}>
              Icon
            </T>
            <View style={styles.wrap}>
              {iconChoices(draft.id).map((icon) => {
                const on = draft.icon === icon;
                return (
                  <PressScale
                    key={icon}
                    accessibilityLabel={icon.replace('-outline', '')}
                    accessibilityState={{ selected: on }}
                    onPress={() => setDraft({ ...draft, icon })}
                    style={[styles.iconCell, { backgroundColor: on ? colors.ink : colors.surfaceAlt }]}>
                    <Ionicons name={icon} size={19} color={on ? colors.bg : colors.ink} />
                  </PressScale>
                );
              })}
            </View>
            <T variant="caption" color={colors.inkSoft}>
              Colour
            </T>
            <View style={styles.wrap}>
              {colorChoices(draft.id).map((color) => (
                <PressScale
                  key={color}
                  accessibilityLabel={`Colour ${color}`}
                  accessibilityState={{ selected: draft.color === color }}
                  onPress={() => setDraft({ ...draft, color })}
                  style={[styles.swatch, { backgroundColor: color, borderColor: draft.color === color ? colors.ink : 'transparent' }]}
                >{null}</PressScale>
              ))}
            </View>
            {error ? (
              <T variant="caption" color={colors.neg}>
                {error}
              </T>
            ) : null}
            <PressScale onPress={busy ? () => {} : save} style={[styles.save, { backgroundColor: colors.ink, opacity: busy ? 0.5 : 1 }]}>
              <T variant="bodyStrong" color={colors.bg}>
                {draft.id ? 'Save changes' : 'Create category'}
              </T>
            </PressScale>
          </Card>
        ) : (
          <PressScale onPress={startNew} style={[styles.add, { borderColor: colors.line }]}>
            <Ionicons name="add-circle-outline" size={18} color={colors.ink} />
            <T variant="label">Add {kind === 'expense' ? 'an expense' : 'an income'} category</T>
          </PressScale>
        )}

        <View style={{ gap: 8, marginTop: 18 }}>
          {list.map((c) => (
            // Rows below a deleted one slide up into the gap.
            <Animated.View key={c.id} layout={LinearTransition.duration(260)} exiting={FadeOut.duration(140)}>
            <Card style={styles.item}>
              <CategoryIcon id={c.id} size={40} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{c.label}</T>
                <T variant="caption" color={colors.inkSoft}>
                  {c.custom ? 'Custom' : 'Built in'} · {count(usage(c.id), 'transaction')}
                </T>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <IconButton
                  icon="create-outline"
                  label={`Edit ${c.label}`}
                  onPress={() => {
                    setError('');
                    setDraft({ id: c.id, label: c.label, icon: c.icon, color: c.color, kind: c.kind as CategoryKind });
                  }}
                />
                <IconButton
                  icon="trash-outline"
                  label={`Delete ${c.label}`}
                  onPress={() => {
                    if (list.length < 2) return flash(`Keep at least one ${kind} category`);
                    setMoveTo(null);
                    setDeleting(c);
                  }}
                />
              </View>
            </Card>
            </Animated.View>
          ))}
        </View>
      </ScrollView>

      <Toast text={toast} />
      <ConfirmSheet
        visible={deleting !== null}
        icon="trash"
        title={`Delete “${deleting?.label ?? ''}”?`}
        message="The category is removed. Nothing you recorded is lost."
        consequences={
          kind === 'expense' ? ['Its budget limit is removed', 'This can’t be undone'] : ['This can’t be undone']
        }
        confirmLabel="Delete category"
        onConfirm={async () => {
          const target = deleting;
          setDeleting(null);
          // Saving an open edit form would bring the category back.
          if (target && draft?.id === target.id) setDraft(null);
          if (target && destination)
            await deleteCategory(target.id, destination.id)
              .then(() => flash(movingText ? `${target.label} deleted. ${movingText} moved to ${destination.label}` : `${target.label} deleted`))
              .catch(() => flash('Could not delete the category. Try again.'));
        }}
        onCancel={() => setDeleting(null)}>
        {movingText ? (
          <View style={styles.move}>
            <T variant="bodyStrong">Move {movingText} to</T>
            <ScrollView style={styles.moveList} contentContainerStyle={styles.wrap} accessibilityRole="radiogroup">
              {targets.map((c) => {
                const on = c.id === destination?.id;
                return (
                  <PressScale
                    key={c.id}
                    accessibilityRole="radio"
                    accessibilityLabel={`Move to ${c.label}`}
                    aria-checked={on}
                    onPress={() => setMoveTo(c.id)}
                    style={[styles.target, { backgroundColor: on ? colors.ink : colors.surfaceAlt }]}>
                    <CategoryIcon id={c.id} size={28} />
                    <T variant="label" color={on ? colors.bg : colors.ink}>
                      {c.label}
                    </T>
                  </PressScale>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </ConfirmSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 60, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  preview: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  input: { height: 48, borderRadius: 14, paddingHorizontal: 14, fontFamily: F.body, fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  move: { alignSelf: 'stretch', gap: 10 },
  // About three and a half rows, so a long list visibly scrolls.
  moveList: { maxHeight: 176, flexGrow: 0 },
  target: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 999, paddingLeft: 8, paddingRight: 14 },
  iconCell: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  save: { height: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  add: { marginTop: 16, height: 52, borderWidth: 1, borderStyle: 'dashed', borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
