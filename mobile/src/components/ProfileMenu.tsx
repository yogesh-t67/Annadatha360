import React, { useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, Switch, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import { BadgeCheck, ChevronRight, CircleAlert, Globe, History, LogOut, MapPin, Mic, Sprout, UserRound, Volume2, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../theme';
import { LanguageCode, setStoredLanguage, supportedLanguages } from '../i18n';
import { displayName } from '../i18n/transliterate';
import { useFarmStore } from '../store/farmStore';
import { useAppNavigation } from '../navigation/useAppNavigation';
import { formatPhone, useLogout, usePhoneVerified, useProfileCompletion } from '../screens/profile/profileHooks';
import { Text } from './primitives';
import { ProfileInitials } from './ProfileInitials';

const MAX_WIDTH = 360;

/**
 * The farmer's menu, sliding in from the right when they tap their initials in the header: who they are
 * (tap → My profile), their account, quick app settings (language and read-aloud switch right here), logout.
 * Closes with ✕, a tap on the dimmed app, or the phone's back button; picking a row closes it first.
 */
export function ProfileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { navigation, open: openScreen } = useAppNavigation();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(screenWidth * 0.86, MAX_WIDTH);
  const [progress] = useState(() => new Animated.Value(0));

  const name = useFarmStore((s) => s.name);
  const nameTe = useFarmStore((s) => s.nameTe);
  const phone = useFarmStore((s) => s.phone);
  const district = useFarmStore((s) => s.district);
  const village = useFarmStore((s) => s.village);
  const farmCount = useFarmStore((s) => s.farms.length);
  const voiceEnabled = useFarmStore((s) => s.voiceEnabled);
  const setVoiceEnabled = useFarmStore((s) => s.setVoiceEnabled);
  const verified = usePhoneVerified();
  const { percent, next } = useProfileCompletion(verified);
  const { signingOut, confirmLogout } = useLogout();

  const slide = (to: 0 | 1, done?: () => void) =>
    Animated.timing(progress, {
      toValue: to,
      duration: to ? 240 : 180,
      easing: to ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => done?.());

  /** Slide out, then (optionally) go somewhere. */
  const close = (then?: () => void) =>
    slide(0, () => {
      onClose();
      then?.();
    });

  const shownName = displayName(name, nameTe, i18n.language);
  const place = [village.trim(), t(`districts.${district}`)].filter(Boolean).join(', ');

  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent onShow={() => slide(1)} onRequestClose={() => close()}>
      <Animated.View style={{ flex: 1, backgroundColor: theme.color.surface.overlay, opacity: progress }}>
        <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={t('menu.close')} onPress={() => close()} />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          width,
          backgroundColor: theme.color.surface.canvas,
          borderTopLeftRadius: theme.radius.xl,
          borderBottomLeftRadius: theme.radius.xl,
          overflow: 'hidden',
          ...theme.elevation.level2,
          transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }],
        }}
      >
        {/* Who: tap the card for the full profile */}
        <View style={{ backgroundColor: theme.color.surface.brandDeep, paddingTop: insets.top + theme.spacing.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('menu.close')}
            onPress={() => close()}
            hitSlop={8}
            style={({ pressed }) => ({
              alignSelf: 'flex-end',
              marginRight: theme.spacing.sm,
              width: theme.touchTarget.minimum,
              height: theme.touchTarget.minimum,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.full,
              backgroundColor: pressed ? theme.color.surface.onBrandGlass : 'transparent',
            })}
          >
            <X size={theme.iconSize.row} color={theme.color.text.inverse} strokeWidth={2.5} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('profile.title')}: ${shownName}`}
            onPress={() => close(() => openScreen('Profile'))}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingHorizontal: theme.spacing.md,
              paddingBottom: theme.spacing.md,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <ProfileInitials size={60} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="title" color={theme.color.text.inverse} numberOfLines={1}>
                {shownName || t('profile.noName')}
              </Text>
              {phone ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
                  <Text variant="caption" color={theme.color.text.inverseMuted}>
                    {`+91 ${formatPhone(phone)}`}
                  </Text>
                  {verified ? <BadgeCheck size={16} color={theme.color.text.inverse} strokeWidth={2.5} /> : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
                <MapPin size={14} color={theme.color.text.inverseMuted} strokeWidth={2.25} />
                <Text variant="caption" color={theme.color.text.inverseMuted} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {place}
                </Text>
              </View>
            </View>
            <ChevronRight size={theme.iconSize.row} color={theme.color.text.inverse} strokeWidth={2.25} />
          </Pressable>

          {next ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('profile.complete', { percent })}. ${t(`profile.missing.${next.key}`)}`}
              onPress={() => close(next.fix)}
              style={({ pressed }) => ({
                marginHorizontal: theme.spacing.md,
                marginBottom: theme.spacing.md,
                padding: theme.spacing.sm,
                gap: theme.spacing.xs,
                borderRadius: theme.radius.md,
                backgroundColor: pressed ? theme.color.surface.onBrandLine : theme.color.surface.onBrandGlass,
              })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
                <CircleAlert size={16} color={theme.color.text.inverse} strokeWidth={2.5} />
                <Text variant="caption" weight="bold" color={theme.color.text.inverse} style={{ flex: 1 }}>
                  {t(`profile.missing.${next.key}`)}
                </Text>
                <Text variant="caption" color={theme.color.text.inverseMuted}>{`${percent}%`}</Text>
              </View>
              <View style={{ height: 6, borderRadius: theme.radius.full, backgroundColor: theme.color.surface.onBrandGlass }}>
                <View style={{ width: `${percent}%`, height: '100%', borderRadius: theme.radius.full, backgroundColor: theme.color.text.inverse }} />
              </View>
            </Pressable>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={{ padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: insets.bottom + theme.spacing.lg }}>
          <Group title={t('menu.myAccount')}>
            <Row icon={UserRound} label={t('profile.title')} onPress={() => close(() => openScreen('Profile'))} />
            <Row
              icon={Sprout}
              label={t('menu.myFarms', { count: farmCount })}
              onPress={() => close(() => navigation.navigate('FarmTab', { screen: 'MyFarm' }))}
            />
            <Row icon={History} label={t('history.title')} onPress={() => close(() => openScreen('CropHistory'))} />
          </Group>

          <Group title={t('menu.app')}>
            <Row icon={Globe} label={t('settings.language')}>
              <View
                accessibilityRole="radiogroup"
                style={{ flexDirection: 'row', padding: 3, borderRadius: theme.radius.full, backgroundColor: theme.color.surface.sunken }}
              >
                {supportedLanguages.map((code: LanguageCode) => {
                  const on = i18n.language === code;
                  return (
                    <Pressable
                      key={code}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={t(`languageName.${code}`)}
                      onPress={() => setStoredLanguage(code)}
                      style={{
                        minHeight: 36,
                        justifyContent: 'center',
                        paddingHorizontal: theme.spacing.sm,
                        borderRadius: theme.radius.full,
                        backgroundColor: on ? theme.color.surface.brand : 'transparent',
                      }}
                    >
                      <Text variant="caption" weight="bold" color={on ? theme.color.text.inverse : theme.color.text.secondary}>
                        {t(`languageShort.${code}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Row>
            <Row icon={Volume2} label={t('settings.voice')}>
              <Switch
                accessibilityLabel={t('settings.voice')}
                value={voiceEnabled}
                onValueChange={setVoiceEnabled}
                trackColor={{ false: theme.color.border.input, true: theme.color.surface.brand }}
                thumbColor={theme.color.surface.base}
              />
            </Row>
            <Row icon={Mic} label={t('settings.assistantVoice')} onPress={() => close(() => openScreen('Settings'))} />
          </Group>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.logout')}
            disabled={signingOut}
            onPress={() => close(confirmLogout)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: theme.spacing.xs,
              minHeight: theme.touchTarget.button,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.color.border.default,
              backgroundColor: pressed ? theme.color.status.dangerBg : theme.color.surface.base,
            })}
          >
            <LogOut size={theme.iconSize.inline} color={theme.color.status.dangerText} strokeWidth={2.25} />
            <Text variant="bodyStrong" color={theme.color.status.dangerText}>
              {t('settings.logout')}
            </Text>
          </Pressable>

          <Text variant="caption" align="center" color={theme.color.text.muted}>
            {t('settings.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
          </Text>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text variant="caption" weight="bold" color={theme.color.text.muted} style={{ paddingHorizontal: theme.spacing.xxs }}>
        {title}
      </Text>
      <View
        style={{
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.border.default,
          backgroundColor: theme.color.surface.base,
          overflow: 'hidden',
        }}
      >
        {React.Children.toArray(children).map((child, i) => (
          <View key={i} style={i > 0 ? { borderTopWidth: 1, borderTopColor: theme.color.border.default } : undefined}>
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A menu line: tappable with a chevron (`onPress`), or a label with its own control on the right (`children`). */
function Row({ icon: Icon, label, onPress, children }: { icon: LucideIcon; label: string; onPress?: () => void; children?: React.ReactNode }) {
  const content = (
    <>
      <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </Text>
      {children ?? <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />}
    </>
  );
  const style = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
    minHeight: theme.touchTarget.row,
    paddingHorizontal: theme.spacing.sm,
  };
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { backgroundColor: theme.color.surface.sunken }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}
