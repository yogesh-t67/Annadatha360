/* eslint-disable @typescript-eslint/no-require-imports -- inline requires break import cycles; see tryGuestLogin in api/tokens.ts */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import te from './locales/te.json';

export const LANGUAGE_STORAGE_KEY = 'annadata.language';

export type LanguageCode = 'te' | 'en';

export const supportedLanguages: LanguageCode[] = ['te', 'en'];

export async function getStoredLanguage(): Promise<LanguageCode | null> {
  const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  return supportedLanguages.includes(stored as LanguageCode) ? (stored as LanguageCode) : null;
}

export async function setStoredLanguage(code: LanguageCode): Promise<void> {
  // Don't keep reading aloud in the old language.
  // Inline require, not `await import()`: breaks an import cycle without Expo's split-bundle loading, which
  // crashes in development once Metro has disconnected (see api/tokens.ts).
  const { stopSpeaking } = require('../voice/speech') as typeof import('../voice/speech');
  stopSpeaking();
  await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  await i18n.changeLanguage(code);
  // Best-effort: keep the backend's preferred_language (used for AI replies) in sync with the UI
  // language. Fire-and-forget so switching language never blocks on network, and silent if signed out.
  const { hasSession } = require('../api/tokens') as typeof import('../api/tokens');
  if (await hasSession()) {
    const { updateMe } = require('../api/endpoints') as typeof import('../api/endpoints');
    updateMe({ preferred_language: code }).catch(() => undefined);
  }
}

const deviceLanguageTag = Localization.getLocales()[0]?.languageCode ?? 'te';

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    te: { translation: te },
  },
  lng: deviceLanguageTag === 'en' ? 'en' : 'te',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
