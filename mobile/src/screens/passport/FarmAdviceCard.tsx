import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronDown, ChevronUp, CloudRain, Hourglass, Lightbulb } from 'lucide-react-native';

import { theme } from '../../theme';
import { Card, Text } from '../../components/primitives';
import { getFarmAdvice } from '../../api/endpoints';
import { sessionStatus } from '../../api/tokens';
import type { AdviceOut, FarmAdviceOut } from '../../api/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { LEVEL_STYLE } from './passportUi';

/** At most this many crop-stage tips on Home (it stays short). */
const MAX_TIPS = 2;

/**
 * Home's "Today on your farm": alerts first (don't harvest before…, not a day to spray), then the crop-stage tip
 * for today (tap to read it). Shows nothing when there is nothing to say, or the farmer isn't signed in.
 */
export function FarmAdviceCard({ alertsOnly = false }: { alertsOnly?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const [advice, setAdvice] = useState<FarmAdviceOut | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      sessionStatus()
        .then((status) => (status === 'signedIn' ? getFarmAdvice() : null))
        .then((a) => {
          if (active && a) setAdvice(a);
        })
        .catch(() => undefined); // a bonus on Home: keep what was shown
      return () => {
        active = false;
      };
      // The tips come back in the new language.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [i18n.language]),
  );

  if (!advice) return null;
  // alertsOnly: Home shows the crop-stage steps in the crop guide card instead.
  const tips = alertsOnly ? [] : [...advice.tips].sort((a, b) => Number(a.upcoming) - Number(b.upcoming)).slice(0, MAX_TIPS);
  if (!advice.alerts.length && !tips.length) return null;

  return (
    <Card style={{ gap: theme.spacing.xs }}>
      <Text variant="label" weight="bold">
        {t('home.todayOnFarm')}
      </Text>
      {advice.alerts.map((a) => (
        <AlertLine key={`${a.code}-${a.text}`} alert={a} onPress={() => navigation.navigate('Seasons')} />
      ))}
      {tips.map((tip) => {
        const key = `${tip.plan_id}-${tip.id}`;
        const expanded = open === key;
        const Chevron = expanded ? ChevronUp : ChevronDown;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setOpen(expanded ? null : key)}
            style={({ pressed }) => ({
              gap: theme.spacing.xxs,
              padding: theme.spacing.xs,
              borderRadius: theme.radius.md,
              backgroundColor: pressed ? theme.color.surface.brandMid : theme.color.surface.brandSoft,
            })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
              <Lightbulb size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={expanded ? undefined : 2}>
                {tip.upcoming ? `${t('home.comingUp')}: ${tip.title}` : tip.title}
              </Text>
              <Chevron size={18} color={theme.color.text.muted} strokeWidth={2.25} />
            </View>
            {expanded ? <Text variant="body">{tip.body}</Text> : null}
          </Pressable>
        );
      })}
    </Card>
  );
}

function AlertLine({ alert, onPress }: { alert: AdviceOut; onPress: () => void }) {
  const s = LEVEL_STYLE[alert.level] ?? LEVEL_STYLE.info;
  const Icon = alert.code === 'wait_countdown' ? Hourglass : alert.code === 'no_spray_today' ? CloudRain : s.icon;
  return (
    <Pressable
      accessibilityRole={alert.code === 'wait_countdown' ? 'button' : 'text'}
      disabled={alert.code !== 'wait_countdown'}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: theme.spacing.xs,
        padding: theme.spacing.xs,
        borderRadius: theme.radius.md,
        backgroundColor: s.bg,
      }}
    >
      <Icon size={theme.iconSize.inline} color={s.text} strokeWidth={2.5} />
      <Text variant="bodyStrong" color={s.text} style={{ flex: 1 }}>
        {alert.text}
      </Text>
    </Pressable>
  );
}
