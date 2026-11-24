import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { LogIn, Mic, Sprout, UserPlus, UsersRound } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';
import { setStoredLanguage, supportedLanguages } from '../../i18n';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { authMethods, prefetchAuthMethods } from '../../api/authMethods';

const LOGO = require('../../../assets/logo.jpg');

const highlights: { icon: LucideIcon; key: string }[] = [
  { icon: Mic, key: 'welcome.voice' },
  { icon: UsersRound, key: 'welcome.experts' },
  { icon: Sprout, key: 'welcome.crops' },
];

/**
 * First screen before onboarding: the brand, three things the app does, and Login / Register. Which login
 * (password on demo servers, else the SMS code) is asked from the server here and decided on the tap.
 */
export function WelcomeScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const [opening, setOpening] = useState(false);
  const [heroSize, setHeroSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    prefetchAuthMethods();
  }, []);

  function login() {
    setOpening(true);
    authMethods()
      .then((m) => (m.password ? navigation.navigate('Login') : navigation.navigate('VerifyPhone', { mode: 'login' })))
      .finally(() => setOpening(false));
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface.canvas }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, padding: theme.spacing.md, gap: theme.spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <LanguageToggle />
        </View>

        <View
          style={{
            flex: 1,
            minHeight: 340,
            borderRadius: theme.radius.xl,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.xs,
            padding: theme.spacing.lg,
            backgroundColor: theme.color.surface.brand,
          }}
          onLayout={(e) => setHeroSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        >
          {heroSize ? <HeroBackground width={heroSize.width} height={heroSize.height} /> : null}
          <Pressable
            // Development builds only, invisible in a demo: long-press the logo for the ID scan test.
            onLongPress={__DEV__ ? () => navigation.navigate('IdScanTest') : undefined}
            delayLongPress={900}
            accessible={false}
            style={{
              padding: theme.spacing.xs,
              borderRadius: theme.radius.full,
              backgroundColor: theme.color.surface.onBrandGlass,
              borderWidth: 1,
              borderColor: theme.color.surface.onBrandLine,
              marginBottom: theme.spacing.sm,
            }}
          >
            <View
              style={{
                width: 148,
                height: 148,
                borderRadius: theme.radius.full,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.surface.base,
              }}
            >
              <Image
                source={LOGO}
                accessibilityIgnoresInvertColors
                accessibilityLabel="Annadata 360"
                style={{ width: 136, height: 136 }}
              />
            </View>
          </Pressable>
          <Text variant="display" align="center" color={theme.color.text.inverse} accessibilityRole="header">
            {t('welcome.brand')}
          </Text>
          <Text variant="label" weight="medium" align="center" color={theme.color.text.inverseMuted}>
            {t('welcome.tagline')}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {highlights.map(({ icon: Icon, key }) => (
            <View key={key} style={{ flex: 1, alignItems: 'center', gap: theme.spacing.xs }}>
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: theme.radius.full,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.surface.brandSoft,
                  borderWidth: 1,
                  borderColor: theme.color.border.brand,
                }}
              >
                <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
              </View>
              <Text variant="caption" weight="semibold" align="center" color={theme.color.text.secondary}>
                {t(key)}
              </Text>
            </View>
          ))}
        </View>

        <View style={{ gap: theme.spacing.sm }}>
          <Button label={t('welcome.login')} icon={LogIn} loading={opening} onPress={login} />
          <Button
            label={t('welcome.register')}
            icon={UserPlus}
            variant="secondary"
            disabled={opening}
            onPress={() => navigation.navigate('Language')}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Deep-to-bright green with a warm glow behind the logo and two soft rings (no gradient package needed). */
function HeroBackground({ width, height }: { width: number; height: number }) {
  // Exact pixel size: percentage sizes are measured before the card's layout on Android and leave a visible box.
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
      <Defs>
        <LinearGradient id="heroFill" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={theme.color.surface.brandDeep} />
          <Stop offset="0.55" stopColor={theme.color.surface.brand} />
          <Stop offset="1" stopColor={theme.color.surface.brandBright} />
        </LinearGradient>
        <RadialGradient id="heroGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={SUN} stopOpacity="0.35" />
          <Stop offset="1" stopColor={SUN} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#heroFill)" />
      <Circle cx={width * 0.5} cy={height * 0.36} r={Math.min(width, height) * 0.42} fill="url(#heroGlow)" />
      <Circle cx={width * 0.96} cy={height * 0.04} r={width * 0.34} fill={theme.color.surface.base} fillOpacity={0.07} />
      <Circle cx={width * 0.02} cy={height} r={width * 0.4} fill={theme.color.surface.base} fillOpacity={0.06} />
    </Svg>
  );
}

/** Warm sunrise glow behind the logo (the logo's own sun colour). */
const SUN = '#F5B841';

/** Both languages side by side, the current one filled: one tap, no menu. */
function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        padding: theme.spacing.xxs,
        borderRadius: theme.radius.full,
        borderWidth: 1,
        borderColor: theme.color.border.brand,
        backgroundColor: theme.color.surface.base,
      }}
    >
      {supportedLanguages.map((code) => {
        const selected = i18n.language === code;
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t(`languageName.${code}`)}
            onPress={() => {
              if (!selected) setStoredLanguage(code).catch((e) => console.warn('Language change failed', e));
            }}
            style={({ pressed }) => ({
              minHeight: theme.touchTarget.minimum - theme.spacing.xs,
              minWidth: 76,
              paddingHorizontal: theme.spacing.sm,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.full,
              backgroundColor: selected ? theme.color.surface.brand : pressed ? theme.color.surface.brandSoft : 'transparent',
            })}
          >
            <Text variant="bodyStrong" weight="bold" color={selected ? theme.color.text.inverse : theme.color.surface.brandDeep}>
              {t(`languageName.${code}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
