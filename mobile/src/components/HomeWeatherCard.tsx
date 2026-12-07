import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react-native';
import { ChevronRight, CloudRain, Droplets, SprayCan, Sun, TriangleAlert, Wind } from 'lucide-react-native';

import { theme } from '../theme';
import { Card, Text } from './primitives';
import { CONDITION_ICON } from '../data/weatherIcons';
import type { DayForecast, WeatherAlert } from '../api/types';

/** A small coloured chip: icon + a few words. */
function Chip({ icon: Icon, label, fg, bg }: { icon: LucideIcon; label: string; fg: string; bg: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 6,
        borderRadius: theme.radius.full,
        backgroundColor: bg,
      }}
    >
      <Icon size={16} color={fg} strokeWidth={2.25} />
      <Text variant="caption" weight="semibold" color={fg}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Home's weather: what a farmer decides with, not just a number. Today's high and low, the sky, the chance of rain,
 * whether it is a day to spray, humidity and wind, and any warning (heavy rain, heat). Tap for the 7-day forecast.
 */
export function HomeWeatherCard({
  today,
  alerts,
  place,
  onPress,
}: {
  today: DayForecast;
  alerts: WeatherAlert[];
  place?: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const Icon = CONDITION_ICON[today.condition] ?? Sun;
  const max = today.temp_max_c != null ? Math.round(today.temp_max_c) : null;
  const min = today.temp_min_c != null ? Math.round(today.temp_min_c) : null;
  const rain = today.precipitation_probability;
  const wet = rain != null ? rain >= 40 : (today.precipitation_mm ?? 0) >= 2;
  const S = theme.color.status;
  const alert = alerts[0];

  return (
    <Card onPress={onPress} style={{ gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: theme.radius.lg,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.tint.sky.bg,
          }}
        >
          <Icon size={32} color={S.infoText} strokeWidth={1.75} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.spacing.xs }}>
            <Text variant="h1">{max != null ? `${max}°` : '—'}</Text>
            {min != null ? (
              <Text variant="body" color={theme.color.text.muted}>
                / {min}°
              </Text>
            ) : null}
          </View>
          <Text variant="bodyStrong" numberOfLines={1}>
            {t(`weather.condition.${today.condition}`)}
          </Text>
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
            {place ? `${t('home.todayWeather')} · ${place}` : t('home.todayWeather')}
          </Text>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text variant="caption" weight="semibold" color={S.infoText}>
            {t('home.weatherNext')}
          </Text>
          <ChevronRight size={20} color={S.infoText} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        <Chip
          icon={CloudRain}
          label={rain != null && rain > 0 ? t('home.weatherRain', { percent: rain }) : t('home.weatherNoRain')}
          fg={wet ? S.infoText : theme.color.text.secondary}
          bg={wet ? S.infoBg : theme.color.surface.sunken}
        />
        <Chip
          icon={SprayCan}
          label={today.good_for_spraying ? t('home.weatherSprayOk') : t('home.weatherSprayNo')}
          fg={today.good_for_spraying ? S.successText : S.warningText}
          bg={today.good_for_spraying ? S.successBg : S.warningBg}
        />
        {today.humidity_mean != null ? (
          <Chip
            icon={Droplets}
            label={t('home.weatherHumidity', { percent: Math.round(today.humidity_mean) })}
            fg={theme.color.text.secondary}
            bg={theme.color.surface.sunken}
          />
        ) : null}
        {today.wind_max_kmh != null ? (
          <Chip
            icon={Wind}
            label={t('home.weatherWind', { speed: Math.round(today.wind_max_kmh) })}
            fg={theme.color.text.secondary}
            bg={theme.color.surface.sunken}
          />
        ) : null}
      </View>

      {alert ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.xs,
            padding: theme.spacing.sm,
            borderRadius: theme.radius.md,
            backgroundColor: S.warningBg,
            borderWidth: 1,
            borderColor: S.warningBorder,
          }}
        >
          <TriangleAlert size={18} color={S.warningText} strokeWidth={2.25} />
          <Text variant="caption" weight="semibold" color={S.warningText} style={{ flex: 1 }}>
            {t(`weather.alertType.${alert.type}`)} · {t('weather.alertDate', { date: alert.date })}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}
