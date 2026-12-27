import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NextButton, StepFrame } from '@/components/onboarding';
import { PressScale, T } from '@/components/ui';
import { CURRENCIES, currencyInfo } from '@/lib/currency';
import { useSettings } from '@/state/settings';
import { F, useAppTheme } from '@/theme/theme';

export default function CurrencyStep() {
  const { colors } = useAppTheme();
  const settings = useSettings();
  const [code, setCode] = useState(settings.currency);

  const next = () => {
    if (code !== settings.currency) settings.set('currency', code);
    router.push('/onboarding/expense');
  };

  return (
    <StepFrame
      step={2}
      says={settings.name ? `Nice to meet you, ${settings.name}! What money do you use?` : 'What money do you use?'}
      footer={<NextButton onPress={next} />}>
      <View style={[styles.list, { backgroundColor: colors.surface }]} accessibilityRole="radiogroup">
        {CURRENCIES.map((c, i) => {
          const on = c.code === code;
          return (
            <PressScale
              key={c.code}
              onPress={() => setCode(c.code)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={c.name}
              scaleTo={0.98}
              style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}>
              <View style={[styles.symbol, { backgroundColor: on ? colors.ink : colors.surfaceAlt }]}>
                <T style={{ fontFamily: F.display, fontSize: 17, color: on ? colors.bg : colors.ink }} numberOfLines={1}>
                  {currencyInfo(c.code).symbol.trim()}
                </T>
              </View>
              <T variant="bodyStrong" style={{ flex: 1 }}>
                {c.name}
              </T>
              <T variant="caption" color={colors.inkSoft}>
                {c.code}
              </T>
              <Ionicons name="checkmark" size={20} color={on ? colors.ink : 'transparent'} />
            </PressScale>
          );
        })}
      </View>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: 22, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, height: 60 },
  symbol: { minWidth: 40, height: 40, borderRadius: 20, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
});
