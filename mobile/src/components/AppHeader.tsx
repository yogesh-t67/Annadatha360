import React, { useState } from 'react';
import { Image, Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Globe, MapPin, Menu } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';

import { theme } from '../theme';
import { LanguageCode, setStoredLanguage } from '../i18n';
import { useFarmStore } from '../store/farmStore';
import { Text } from './primitives';
import { ProfileInitials } from './ProfileInitials';
import { ProfileMenu } from './ProfileMenu';

const LOGO = require('../../assets/logo.jpg');

/** The header has a fixed row of space; past this, the phone's font-size setting would push the brand name out. */
const HEADER_MAX_FONT_SCALE = 1.2;

/**
 * Brand bar shown on every screen: optional back arrow, logo, FarmersAgriMart name with the farmer's place
 * under it (once onboarding is done), a one-tap Telugu/English switch, and the farmer's initials, which open
 * their menu (profile, farms, settings, logout).
 */
export function AppHeader({ showBack = false }: { showBack?: boolean }) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  const other: LanguageCode = i18n.language === 'te' ? 'en' : 'te';
  const { onboarded, district, region } = useFarmStore();
  // The place the farmer chose during onboarding: "District, State". Before that it's only a default, so hide it.
  const location = onboarded ? `${t(`districts.${district}`)}, ${t(`states.${region}`)}` : '';
  // Narrow phones (or a large system font) leave too little room for the brand name: shorten the language label.
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.min(fontScale, HEADER_MAX_FONT_SCALE) < 400;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        backgroundColor: theme.color.surface.canvas,
        borderBottomWidth: 1,
        borderBottomColor: theme.color.border.default,
      }}
    >
      {showBack && navigation.canGoBack() ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={({ pressed }) => ({
            width: theme.touchTarget.minimum,
            height: theme.touchTarget.minimum,
            borderRadius: theme.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.color.surface.brandMid : theme.color.surface.base,
            borderWidth: 1,
            borderColor: theme.color.border.default,
          })}
        >
          <ChevronLeft size={28} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
        </Pressable>
      ) : (
        <Image
          source={LOGO}
          accessibilityIgnoresInvertColors
          style={{
            width: theme.touchTarget.minimum,
            height: theme.touchTarget.minimum,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.color.border.brand,
          }}
        />
      )}

      <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
        {/* The brand name is always Latin letters, so keep its line tight even in the Telugu app. */}
        {/* Shrinks to fit instead of being cut to "FarmersAgri…" on narrow screens. */}
        <Text
          variant="title"
          color={theme.color.surface.brandDeep}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
          style={{ lineHeight: theme.typography.title.lineHeight }}
        >
          {t('common.brandName')}
        </Text>
        {location ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
            <MapPin size={16} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
            <Text
              variant="caption"
              color={theme.color.text.muted}
              numberOfLines={1}
              maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
              style={{ flexShrink: 1 }}
            >
              {location}
            </Text>
          </View>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(`languageName.${other}`)}
        onPress={() => setStoredLanguage(other)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.xs,
          flexShrink: 0,
          minHeight: theme.touchTarget.minimum,
          paddingHorizontal: compact ? theme.spacing.xs + 2 : theme.spacing.sm,
          borderRadius: theme.radius.full,
          borderWidth: 1,
          borderColor: theme.color.border.brand,
          backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
        })}
      >
        <Globe size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
        <Text
          variant="bodyStrong"
          weight="bold"
          color={theme.color.surface.brandDeep}
          numberOfLines={1}
          maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
        >
          {compact ? t(`languageShort.${other}`) : t(`languageName.${other}`)}
        </Text>
      </Pressable>

      {onboarded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.open')}
          onPress={() => setMenuOpen(true)}
          hitSlop={4}
          style={({ pressed }) => ({ flexShrink: 0, borderRadius: theme.radius.full, opacity: pressed ? 0.75 : 1 })}
        >
          <ProfileInitials size={theme.touchTarget.minimum} />
          {/* Small menu mark on the badge, so it reads as "tap for more", not just a picture. */}
          <View
            style={{
              position: 'absolute',
              right: -3,
              bottom: -3,
              width: 20,
              height: 20,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.surface.base,
              borderWidth: 1.5,
              borderColor: theme.color.surface.brandMid,
            }}
          >
            <Menu size={12} color={theme.color.surface.brandDeep} strokeWidth={3} />
          </View>
        </Pressable>
      ) : null}
      {/* Mounted only while open: it asks the server about the phone each time it opens. */}
      {menuOpen ? <ProfileMenu open onClose={() => setMenuOpen(false)} /> : null}
    </View>
  );
}
