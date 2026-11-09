import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { UserRound } from 'lucide-react-native';

import { theme } from '../theme';
import { displayName } from '../i18n/transliterate';
import { useFarmStore } from '../store/farmStore';
import { Text } from './primitives';

/** Telugu vowel signs, virama and other marks that belong to the letter before them. */
const TELUGU_MARK = /[ఀ-ఄ఼-ౖౢౣ]/;

/** First letter of a word, with its vowel sign in Telugu ("రా", not a bare "ర"). */
function firstLetter(word: string): string {
  const chars = Array.from(word);
  let out = chars[0] ?? '';
  for (let i = 1; i < chars.length && TELUGU_MARK.test(chars[i]); i++) out += chars[i];
  return out;
}

/** "Ramesh Reddy" → "RR"; Telugu names show one letter, which already fills the circle. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (!/[a-z]/i.test(words[0])) return firstLetter(words[0]);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return letters.map(firstLetter).join('').toUpperCase();
}

/** The farmer as a round green badge with their initials (a person icon until they give a name). */
export function ProfileInitials({ size = 44 }: { size?: number }) {
  const { i18n } = useTranslation();
  const name = useFarmStore((s) => s.name);
  const nameTe = useFarmStore((s) => s.nameTe);
  const letters = initials(displayName(name, nameTe, i18n.language));

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.surface.brand,
        borderWidth: Math.max(2, Math.round(size / 22)),
        borderColor: theme.color.surface.brandMid,
      }}
    >
      {letters ? (
        <Text
          weight="bold"
          color={theme.color.text.inverse}
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={{ fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.6) }}
        >
          {letters}
        </Text>
      ) : (
        <UserRound size={Math.round(size * 0.5)} color={theme.color.text.inverse} strokeWidth={2.25} />
      )}
    </View>
  );
}
