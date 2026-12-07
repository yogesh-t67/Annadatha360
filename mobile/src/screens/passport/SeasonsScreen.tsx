import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Camera, ChevronRight, HandCoins, Lock, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { getSeasons } from '../../api/endpoints';
import type { SeasonOut } from '../../api/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { cropLabel, isFuture, SafeFromLine, SafetyBadges } from './passportUi';
import { useFocusData } from './useFocusData';

/** My seasons: one card per season (a farm's entries for one crop), growing ones first. Tap → its Crop Passport. */
export function SeasonsScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { data: seasons, errorKey, loading, reload } = useFocusData(getSeasons);
  const offers = (seasons ?? []).reduce((n, s) => n + (s.listing?.pending_offers ?? 0), 0);
  const selling = (seasons ?? []).some((s) => s.listing);

  return (
    <ScreenContainer showBack ads>
      <Text variant="h1">{t('passport.mySeasons')}</Text>

      {selling ? (
        <Button
          label={offers ? `${t('sales.title')} · ${t('sales.newOffers', { count: offers })}` : t('sales.title')}
          icon={HandCoins}
          variant="soft"
          compact
          onPress={() => navigation.navigate('MySales')}
        />
      ) : null}

      {errorKey && !seasons ? <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={reload} retrying={loading} /> : null}
      {!seasons && !errorKey ? <ActivityIndicator color={theme.color.surface.brand} /> : null}

      {seasons && seasons.length === 0 ? (
        <Card tone="soft">
          <Text variant="body">{t('passport.noSeasons')}</Text>
          <Button label={t('history.add')} icon={Camera} compact onPress={() => navigation.navigate('CropHistory')} />
        </Card>
      ) : null}

      <View style={{ gap: theme.spacing.sm }}>
        {(seasons ?? []).map((s) => (
          <SeasonCard key={s.plan_id} season={s} onPress={() => navigation.navigate('Season', { planId: s.plan_id })} />
        ))}
      </View>
    </ScreenContainer>
  );
}

function SeasonCard({ season: s, onPress }: { season: SeasonOut; onPress: () => void }) {
  const { t } = useTranslation();
  const crop = cropLabel(s.crop, t);
  const line = [s.field_name, `${t(`passport.season.${s.season}`)} ${s.year}`, s.day != null ? t('passport.day', { n: s.day }) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${crop}, ${line}`}
      onPress={onPress}
      style={({ pressed }) => ({
        gap: theme.spacing.xs,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
        ...theme.elevation.level1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        {s.crop ? <CropImage code={s.crop.code} size={48} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="bold" numberOfLines={1}>
            {crop}
          </Text>
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
            {line}
          </Text>
        </View>
        {s.status === 'harvested' ? <Lock size={18} color={theme.color.text.muted} strokeWidth={2.25} /> : null}
        <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />
      </View>
      <SafetyBadges safety={s.safety} />
      {isFuture(s.safety.safe_from) ? <SafeFromLine day={s.safety.safe_from} /> : null}
      {s.listing?.pending_offers ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <HandCoins size={16} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
          <Text variant="caption" weight="bold" color={theme.color.surface.brandDeep}>
            {t('sales.newOffers', { count: s.listing.pending_offers })}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
