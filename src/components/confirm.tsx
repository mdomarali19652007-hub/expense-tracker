import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import type { IconName } from '@/lib/categories';
import { F, useAppTheme } from '@/theme/theme';
import { Sheet } from './sheet';
import { PressScale, T } from './ui';

export type ConfirmProps = {
  visible: boolean;
  title: string;
  message: string;
  /** Bullet list of exactly what will happen. */
  consequences?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  /** For a change that destroys nothing: ink instead of red. */
  calm?: boolean;
  icon?: IconName;
  /** When set, the confirm button stays disabled until this word is typed. */
  typeToConfirm?: string;
  /** A choice the action needs, shown between the consequences and the buttons. */
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  /** Tapping outside or Back, where that differs from the first button. */
  onDismiss?: () => void;
};

/**
 * Bottom sheet for actions that need a yes: a red warning (or a calm one), the consequences spelled out, Cancel as the
 * easy default and the destructive button second. Tapping outside cancels.
 */
export function ConfirmSheet(props: ConfirmProps) {
  // The body mounts afresh each time the sheet opens, which resets the typed word.
  return (
    <Sheet visible={props.visible} onClose={props.onDismiss ?? props.onCancel} label="Cancel" drag={props.children ? 'handle' : 'card'}>
      <Body {...props} />
    </Sheet>
  );
}

function Body({ title, message, consequences, confirmLabel, icon = 'warning', typeToConfirm, cancelLabel = 'Cancel', calm, children, onConfirm, onCancel }: ConfirmProps) {
  const { colors } = useAppTheme();
  const tint = calm ? colors.ink : colors.neg;
  const [typed, setTyped] = useState('');
  const armed = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();

  return (
    <View style={styles.sheet}>
      <View style={[styles.badge, { backgroundColor: calm ? colors.surfaceAlt : `${colors.neg}1F` }]}>
        <Ionicons name={icon} size={26} color={tint} />
      </View>
      <T variant="h2" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="body" color={colors.inkSoft} style={{ textAlign: 'center' }}>
        {message}
      </T>

      {consequences?.length ? (
        <View style={[styles.list, { backgroundColor: colors.surfaceAlt }]}>
          {consequences.map((c) => (
            <View key={c} style={styles.listRow}>
              <Ionicons name="close-circle" size={16} color={colors.neg} style={{ marginTop: 2 }} />
              <T variant="body" style={{ flex: 1 }}>
                {c}
              </T>
            </View>
          ))}
        </View>
      ) : null}

      {children}

      {typeToConfirm ? (
        <View style={{ gap: 6, alignSelf: 'stretch' }}>
          <T variant="caption" color={colors.inkSoft}>
            Type {typeToConfirm} to confirm
          </T>
          <TextInput
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={typeToConfirm}
            placeholderTextColor={colors.inkFaint}
            style={[
              styles.input,
              { color: colors.ink, borderColor: armed ? colors.neg : colors.line, backgroundColor: colors.bg },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
          />
        </View>
      ) : null}

      <View style={styles.buttons}>
        <PressScale onPress={onCancel} containerStyle={{ flex: 1 }} style={[styles.btn, { backgroundColor: colors.surfaceAlt }]}>
          <T variant="bodyStrong">{cancelLabel}</T>
        </PressScale>
        <PressScale
          onPress={armed ? onConfirm : () => {}}
          disabled={!armed}
          accessibilityState={{ disabled: !armed }}
          containerStyle={{ flex: 1 }}
          style={[styles.btn, { backgroundColor: tint, opacity: armed ? 1 : 0.4 }]}>
          <T variant="bodyStrong" color={calm ? colors.bg : '#fff'}>
            {confirmLabel}
          </T>
        </PressScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { alignItems: 'center', gap: 12, flexShrink: 1 },
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  list: { alignSelf: 'stretch', borderRadius: 18, padding: 14, gap: 10 },
  listRow: { flexDirection: 'row', gap: 10 },
  input: { fontFamily: F.bodyBold, fontSize: 16, height: 48, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, letterSpacing: 2 },
  buttons: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 6 },
  btn: { height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
