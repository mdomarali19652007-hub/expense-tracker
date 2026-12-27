import { useFonts } from 'expo-font';
import { SQLiteProvider } from 'expo-sqlite';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppLock } from '@/components/app-lock';
import { NotificationsBridge } from '@/components/notifications-bridge';
import { SheetHost, useSheetOpen } from '@/components/sheet';
import { DB_NAME, migrate } from '@/state/db';
import { SettingsProvider, useSettings } from '@/state/settings';
import { StoreProvider } from '@/state/store';
import { AppThemeProvider, useAppTheme } from '@/theme/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Local copies of the Google fonts with a taka sign added (scripts/add-taka-glyph.py),
  // so ৳ is drawn in the same typeface and weight as the digits next to it.
  const [loaded] = useFonts({
    BricolageGrotesque_700BoldTaka: require('../../assets/fonts/BricolageGrotesque_700Bold_Taka.ttf'),
    BricolageGrotesque_800ExtraBoldTaka: require('../../assets/fonts/BricolageGrotesque_800ExtraBold_Taka.ttf'),
    Manrope_500MediumTaka: require('../../assets/fonts/Manrope_500Medium_Taka.ttf'),
    Manrope_600SemiBoldTaka: require('../../assets/fonts/Manrope_600SemiBold_Taka.ttf'),
    Manrope_700BoldTaka: require('../../assets/fonts/Manrope_700Bold_Taka.ttf'),
  });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SQLiteProvider databaseName={DB_NAME} onInit={migrate}>
          <SettingsProvider>
            <AppThemeProvider>
              <StoreProvider>
                <Shell />
              </StoreProvider>
            </AppThemeProvider>
          </SettingsProvider>
        </SQLiteProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const { colors, mode } = useAppTheme();
  const { onboarded } = useSettings();
  const web = Platform.OS === 'web';
  return (
    // On a desktop browser, frame the app at phone width.
    <View style={{ flex: 1, backgroundColor: web ? (mode === 'dark' ? '#000' : '#D9D9D4') : colors.bg, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: web ? 430 : undefined, backgroundColor: colors.bg, overflow: 'hidden' }}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <Behind>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          {/* Until onboarding is done only its screens exist; finishing it swaps in the app. */}
          <Stack.Protected guard={onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="add" options={{ presentation: 'modal' }} />
            <Stack.Screen name="assistant" options={{ presentation: 'modal' }} />
            <Stack.Screen name="ai-setup" options={{ presentation: 'modal' }} />
            <Stack.Screen name="transaction/[id]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="edit/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="accounts" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="recurring" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="transfer" options={{ presentation: 'modal' }} />
            <Stack.Screen name="categories" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="limits" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="goals" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="goal/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="goal-form" options={{ presentation: 'modal' }} />
            <Stack.Screen name="reports" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="export" options={{ presentation: 'modal' }} />
            <Stack.Screen name="update" options={{ presentation: 'modal' }} />
            <Stack.Screen name="ai-memory" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="ai-activity" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="ai-automation" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="transaction/[id]" options={{ animation: 'slide_from_right' }} />
          </Stack.Protected>
          <Stack.Protected guard={!onboarded}>
            <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          </Stack.Protected>
        </Stack>
        </Behind>
        <SheetHost />
        <NotificationsBridge />
        <AppLock />
      </View>
    </View>
  );
}

/** The screens. Screen readers skip them while a card is open on top. */
function Behind({ children }: { children: ReactNode }) {
  const covered = useSheetOpen();
  return (
    <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={covered}>
      {children}
    </View>
  );
}
