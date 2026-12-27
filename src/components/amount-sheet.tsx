import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { PressScale, T } from '@/components/ui';
import { currencySymbol } from '@/lib/format';
import { F, useAppTheme } from '@/theme/theme';

/** Bottom sheet with one amount field, for typing an exact figure instead of nudging it. */
export function AmountSheet({
  title,
  hint,
  initial,
  confirmLabel = 'Save',
  allowZero = true,
  removeLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  hint?: string;
  initial: number;
  confirmLabel?: string;
  allowZero?: boolean;
  /** Adds a second button that clears the amount, the same as typing 0. */
  removeLabel?: string;
  onSubmit: (amount: number) => void | Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const [text, setText] = useState(initial ? String(Math.round(initial * 100) / 100) : '');
  const [error, setError] = useState('');
  const value = Number(text.replace(/,/g, ''));

  const submit = async (amount: number) => {
    if (!allowZero && !amount) return setError('Enter an amount above zero.');
    if (!Number.isFinite(amount) || amount < 0) return setError('Enter a plain amount, like 500.');
    try {
      await onSubmit(Math.round(amount * 100) / 100);
      onClose();
    } catch {
      setError('Couldn’t save that. Try again.');
    }
  };

  return (
    <Sheet visible onClose={onClose}>
      <View style={styles.sheet}>
        <T variant="h2">{title}</T>
        {hint ? (
          <T variant="caption" color={colors.inkSoft}>
            {hint}
          </T>
        ) : null}
        <View style={[styles.field, { backgroundColor: colors.surfaceAlt }]}>
          <T style={{ fontFamily: F.displayX, fontSize: 26 }} color={colors.inkSoft}>
            {currencySymbol()}
          </T>
          <TextInput
            value={text}
            onChangeText={(t) => {
              setError('');
              setText(t.replace(/[^0-9.]/g, ''));
            }}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            onSubmitEditing={() => submit(value)}
            accessibilityLabel={title}
            placeholder="0"
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, { color: colors.ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
          />
        </View>
        {error ? (
          <T variant="caption" color={colors.neg}>
            {error}
          </T>
        ) : null}
        <PressScale onPress={() => submit(value)} accessibilityRole="button" style={[styles.primary, { backgroundColor: colors.ink }]}>
          <T variant="bodyStrong" color={colors.bg}>
            {confirmLabel}
          </T>
        </PressScale>
        {removeLabel ? (
          <PressScale onPress={() => submit(0)} accessibilityRole="button" style={[styles.primary, { backgroundColor: colors.surfaceAlt }]}>
            <T variant="bodyStrong" color={colors.neg}>
              {removeLabel}
            </T>
          </PressScale>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: 16, height: 62 },
  input: { flex: 1, minWidth: 0, fontFamily: F.displayX, fontSize: 28, height: 62 },
  primary: { height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
