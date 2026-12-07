import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Camera,
  ChevronRight,
  CircleUserRound,
  CloudSun,
  Droplet,
  Landmark,
  Mic,
  TrendingUp,
  UserRound,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import { Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { IconChip } from '../../components/IconChip';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { FeatureScreen } from '../../navigation/types';
import { LIVE_FEATURES } from '../../data/features';

type Service = { key: string; icon: LucideIcon; tint: Tint; target: FeatureScreen };

/** Help with the crop itself; Expert Help and Alerts join once they're live. */
const farmHelp: Service[] = [
  { key: 'diagnosis', icon: Camera, tint: 'clay', target: 'Diagnosis' },
  { key: 'irrigation', icon: Droplet, tint: 'water', target: 'Irrigation' },
  { key: 'weather', icon: CloudSun, tint: 'sky', target: 'Weather' },
  { key: 'market', icon: TrendingUp, tint: 'sun', target: 'Market' },
  ...(LIVE_FEATURES.expertCallback ? [{ key: 'expert', icon: UserRound, tint: 'clay' as const, target: 'Expert' as const }] : []),
  ...(LIVE_FEATURES.alerts ? [{ key: 'alerts', icon: Bell, tint: 'sun' as const, target: 'Alerts' as const }] : []),
];

/**
 * Every service, grouped: the voice assistant as the feature card on top, farm help as two-column tiles with a
 * one-line hint (so a first-time farmer knows what each does), government schemes, and My profile & settings as
 * a small row.
 */
export function ServicesScreen() {
  const { t } = useTranslation();
  const { open, tab } = useAppNavigation();

  return (
    <ScreenContainer ads>
      <View>
        <Text variant="h1">{t('services.title')}</Text>
        <Text variant="body" color={theme.color.text.muted}>
          {t('services.subtitle')}
        </Text>
      </View>

      {/* The voice assistant: the app's main feature, so it leads */}
      <Card
        tone="brand"
        onPress={() => tab('AskTab')}
        accessibilityLabel={`${t('services.askTitle')}. ${t('services.askHint')}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md }}
      >
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: theme.radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.surface.base,
            borderWidth: 4,
            borderColor: theme.color.surface.onBrandLine,
          }}
        >
          <Mic size={26} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="bold" color={theme.color.text.inverse}>
            {t('services.askTitle')}
          </Text>
          <Text variant="caption" color={theme.color.text.inverseMuted}>
            {t('services.askHint')}
          </Text>
        </View>
        <ChevronRight size={theme.iconSize.row} color={theme.color.text.inverse} strokeWidth={2.5} />
      </Card>

      <SectionLabel>{t('services.farmHelp')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {farmHelp.map((s, i) => (
          <ServiceTile
            key={s.key}
            service={s}
            // An odd last tile takes the full row instead of sitting alone beside an empty space.
            wide={farmHelp.length % 2 === 1 && i === farmHelp.length - 1}
            onPress={() => open(s.target)}
          />
        ))}
      </View>

      <SectionLabel>{t('services.government')}</SectionLabel>
      <ServiceTile
        service={{ key: 'schemes', icon: Landmark, tint: 'leaf', target: 'Schemes' }}
        wide
        onPress={() => open('Schemes')}
      />

      {/* Housekeeping: a plain row, so it doesn't compete with farming help */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('services.profile')}
        onPress={() => open('Profile')}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          minHeight: theme.touchTarget.minimum,
          marginTop: theme.spacing.xs,
          paddingHorizontal: theme.spacing.sm,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.color.border.default,
          backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
        })}
      >
        <CircleUserRound size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t('services.profile')}
        </Text>
        <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />
      </Pressable>
    </ScreenContainer>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text variant="caption" weight="bold" color={theme.color.text.muted} style={{ marginTop: theme.spacing.xxs }}>
      {children}
    </Text>
  );
}

/** Icon chip, name and a one-line hint. Two per row; `wide` lays it out as one full-width row. */
function ServiceTile({ service, wide = false, onPress }: { service: Service; wide?: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const name = t(`services.${service.key}`);
  const hint = t(`services.hints.${service.key}`);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${hint}`}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexBasis: wide ? '100%' : '46%',
          flexGrow: 1,
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : 'flex-start',
          gap: theme.spacing.xs,
          padding: theme.spacing.sm,
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.border.default,
          backgroundColor: theme.color.surface.base,
          ...theme.elevation.level1,
        },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <IconChip icon={service.icon} tint={service.tint} size={40} />
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
        <Text variant="bodyStrong" weight="bold">
          {name}
        </Text>
        <Text variant="caption" color={theme.color.text.muted}>
          {hint}
        </Text>
      </View>
      {wide ? <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} /> : null}
    </Pressable>
  );
}
