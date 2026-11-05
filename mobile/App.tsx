import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as Font from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  NotoSansTelugu_400Regular,
  NotoSansTelugu_500Medium,
  NotoSansTelugu_600SemiBold,
  NotoSansTelugu_700Bold,
} from '@expo-google-fonts/noto-sans-telugu';
import {
  BalooTammudu2_600SemiBold,
  BalooTammudu2_700Bold,
  BalooTammudu2_800ExtraBold,
} from '@expo-google-fonts/baloo-tammudu-2';

import './src/i18n';
import { theme } from './src/theme';
import { getStoredLanguage, setStoredLanguage } from './src/i18n';
import { useFarmStore } from './src/store/farmStore';
import { RootNavigator } from './src/navigation/RootNavigator';

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: theme.color.surface.brand,
    background: theme.color.surface.canvas,
    card: theme.color.surface.base,
    border: theme.color.border.default,
    text: theme.color.text.primary,
  },
};

/** Startup never waits forever: a step that fails or hangs is skipped and the app opens anyway. */
const STARTUP_STEP_TIMEOUT_MS = 8000;

function settle(step: Promise<unknown>, name: string): Promise<unknown> {
  const timeout = new Promise((resolve) => setTimeout(resolve, STARTUP_STEP_TIMEOUT_MS));
  return Promise.race([step, timeout]).catch((e) => console.warn(`Startup: ${name} failed`, e));
}

export default function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    async function prepare() {
      // A font that fails to load falls back to the phone's own font; the saved farm falls back to a fresh one.
      await Promise.all([
        settle(
          Font.loadAsync({
          Inter_400Regular,
          Inter_500Medium,
          Inter_600SemiBold,
          Inter_700Bold,
          NotoSansTelugu_400Regular,
          NotoSansTelugu_500Medium,
          NotoSansTelugu_600SemiBold,
          NotoSansTelugu_700Bold,
          BalooTammudu2_600SemiBold,
          BalooTammudu2_700Bold,
          BalooTammudu2_800ExtraBold,
          }),
          'fonts',
        ),
        settle(Promise.resolve(useFarmStore.persist.rehydrate()), 'saved farm'),
      ]);
      const storedLanguage = await getStoredLanguage();
      if (storedLanguage) {
        await setStoredLanguage(storedLanguage);
      }
    }
    prepare()
      .catch((e) => console.warn('Startup: language failed', e))
      .finally(() => setReady(true));
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.surface.canvas }}>
        <ActivityIndicator color={theme.color.surface.brand} size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <NavigationContainer theme={navigationTheme}>
          <RootNavigator onboarded={useFarmStore.getState().onboarded} />
        </NavigationContainer>
        <StatusBar style="dark" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
