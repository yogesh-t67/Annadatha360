import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Hourglass, Info, TriangleAlert, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Text } from '../../components/primitives';
import type { AdviceLevel, AdviceOut, CropRef, SafetyBadge, SeasonSafety } from '../../api/types';
import { formatDay, today } from '../history/historyFormat';

/** Colours of an advice level: red danger, amber warning, blue info, green ok. */
export const LEVEL_STYLE: Record<AdviceLevel, { bg: string; text: string; border: string; icon: LucideIcon }> = {
  danger: { bg: theme.color.status.dangerBg, text: theme.color.status.dangerText, border: theme.color.status.dangerText, icon: TriangleAlert },
  warning: { bg: theme.color.status.warningBg, text: theme.color.status.warningText, border: theme.color.status.warningBorder, icon: TriangleAlert },
  info: { bg: theme.color.status.infoBg, text: theme.color.status.infoText, border: theme.color.tint.sky.border, icon: Info },
  ok: { bg: theme.color.status.successBg, text: theme.color.status.successText, border: theme.color.border.brand, icon: CircleCheck },
};

/** The worst of danger / warning in a list of advice (null: nothing to worry about). */
export function worstLevel(advice: AdviceOut[] | undefined): 'danger' | 'warning' | null {
  if (advice?.some((a) => a.level === 'danger')) return 'danger';
  if (advice?.some((a) => a.level === 'warning')) return 'warning';
  return null;
}

/** YYYY-MM-DD after today. */
export const isFuture = (day: string | null | undefined): day is string => !!day && day > today();

/** "Paddy" in the screen's language (the server's name when the app has none). */
export function cropLabel(crop: CropRef | null, t: (key: string, o?: Record<string, unknown>) => string): string {
  return crop ? t(`crops.${crop.code}`, { defaultValue: crop.name }) : '';
}

/** One advice item as a coloured card; the text comes from the server in the farmer's language. */
export function AdviceCard({ advice }: { advice: AdviceOut }) {
  const s = LEVEL_STYLE[advice.level] ?? LEVEL_STYLE.info;
  const Icon = s.icon;
  return (
    <View
      accessibilityRole="text"
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: theme.spacing.xs,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        borderWidth: advice.level === 'danger' ? 2 : 1,
        borderColor: s.border,
        backgroundColor: s.bg,
      }}
    >
      <Icon size={theme.iconSize.row} color={s.text} strokeWidth={2.25} />
      <Text variant="body" weight={advice.level === 'danger' ? 'semibold' : undefined} color={s.text} style={{ flex: 1 }}>
        {advice.text}
      </Text>
    </View>
  );
}

/** "Safe to harvest from 12 Dec 2026", amber with an hourglass. */
export function SafeFromLine({ day, large = false }: { day: string; large?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
      <Hourglass size={large ? theme.iconSize.row : 16} color={theme.color.status.warningText} strokeWidth={2.5} />
      <Text variant={large ? 'bodyStrong' : 'caption'} weight="bold" color={theme.color.status.warningText} style={{ flexShrink: 1 }}>
        {t('passport.safeFrom', { date: formatDay(day, t) })}
      </Text>
    </View>
  );
}

const BADGE_STYLE: Record<SafetyBadge, { bg: string; text: string; icon: LucideIcon }> = {
  ok: { bg: theme.color.status.successBg, text: theme.color.status.successText, icon: CircleCheck },
  pending: { bg: theme.color.status.warningBg, text: theme.color.status.warningText, icon: Hourglass },
  warn: { bg: theme.color.status.warningBg, text: theme.color.status.warningText, icon: TriangleAlert },
  fail: { bg: theme.color.status.dangerBg, text: theme.color.status.dangerText, icon: X },
  unknown: { bg: theme.color.tint.stone.bg, text: theme.color.text.secondary, icon: Info },
};

/** No banned sprays / Approved sprays only / Waiting days kept, each green, amber or red. */
export function SafetyBadges({ safety }: { safety: SeasonSafety }) {
  const { t } = useTranslation();
  const badges: [string, SafetyBadge][] = [
    ['noBanned', safety.no_banned],
    ['approvedOnly', safety.approved_only],
    ['waiting', safety.waiting_respected],
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xxs }}>
      {badges.map(([key, value]) => {
        const s = BADGE_STYLE[value] ?? BADGE_STYLE.unknown;
        const Icon = s.icon;
        return (
          <View
            key={key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingVertical: 2,
              paddingHorizontal: theme.spacing.xs,
              borderRadius: theme.radius.full,
              backgroundColor: s.bg,
            }}
          >
            <Icon size={14} color={s.text} strokeWidth={2.75} />
            <Text variant="caption" weight="bold" color={s.text}>
              {t(`passport.badge.${key}.${value}`, { defaultValue: t(`passport.badge.${key}.label`) })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Small round marker beside an entry's name: red for danger, amber for warning. */
export function LevelDot({ level }: { level: 'danger' | 'warning' | null }) {
  if (!level) return null;
  return (
    <TriangleAlert
      size={16}
      color={level === 'danger' ? theme.color.status.dangerText : theme.color.status.warningDot}
      strokeWidth={2.75}
    />
  );
}
