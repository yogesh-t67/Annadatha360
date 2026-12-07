import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { BadgeCheck, ChevronRight, Flag, HandCoins, Link2Off, Lock, Share2, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { AuthImage } from '../../components/AuthImage';
import { finishSeason, getListings, getSeason, shareSeason, unshareSeason } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { ListingOut, PassportEntry, PassportOut } from '../../api/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import type { FeatureStackParamList } from '../../navigation/types';
import { formatDay, parseDay, today } from '../history/historyFormat';
import { KIND_ICON } from '../history/kinds';
import { AdviceCard, cropLabel, isFuture, LevelDot, SafeFromLine, SafetyBadges, worstLevel } from './passportUi';
import { useFocusData } from './useFocusData';

type Loaded = { passport: PassportOut; listing: ListingOut | null };

/**
 * One season's Crop Passport, as the farmer sees it: safety badges, the wait before harvest, every entry by day,
 * and what to do with it: share the link, sell the crop, finish the season.
 */
export function SeasonDetailScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { params } = useRoute<RouteProp<FeatureStackParamList, 'Season'>>();
  const planId = params.planId;

  const fetcher = useCallback(
    () =>
      Promise.all([getSeason(planId), getListings().catch(() => [] as ListingOut[])]).then(([passport, listings]) => ({
        passport,
        listing: listings.find((l) => l.plan_id === planId && l.status !== 'closed') ?? null,
      })),
    [planId],
  );
  const { data, setData, errorKey: loadError, loading, reload } = useFocusData<Loaded>(fetcher);
  const [busy, setBusy] = useState<'share' | 'unshare' | 'finish' | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  if (!data) {
    return (
      <ScreenContainer showBack ads>
        {loadError ? (
          <Notice icon={TriangleAlert} message={t(loadError)} onRetry={reload} retrying={loading} />
        ) : (
          <ActivityIndicator size="large" color={theme.color.surface.brand} />
        )}
      </ScreenContainer>
    );
  }

  const { passport: p, listing } = data;
  const crop = cropLabel(p.crop, t);
  const finished = p.status === 'harvested';
  const day = p.sowing_date && p.sowing_date <= today() ? daysBetween(p.sowing_date, today()) : null;

  const setPassport = (patch: Partial<PassportOut>) => setData((d) => (d ? { ...d, passport: { ...d.passport, ...patch } } : d));

  function run<T>(kind: 'share' | 'unshare' | 'finish', action: () => Promise<T>, then: (r: T) => void) {
    setBusy(kind);
    setErrorKey(null);
    action()
      .then(then)
      .catch((e) => setErrorKey(errorMessageKey(e)))
      .finally(() => setBusy(null));
  }

  function share() {
    run('share', () => shareSeason(planId), ({ share_url }) => {
      setPassport({ share_url });
      Share.share({ message: t('passport.shareMessage', { crop, url: share_url }) }).catch(() => undefined);
    });
  }

  function stopSharing() {
    Alert.alert(t('passport.stopSharingTitle'), t('passport.stopSharingBody'), [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('passport.stopSharing'),
        style: 'destructive',
        onPress: () => run('unshare', () => unshareSeason(planId), () => setPassport({ share_url: null })),
      },
    ]);
  }

  function finish() {
    Alert.alert(t('passport.finishTitle'), t('passport.finishBody'), [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('passport.finish'),
        onPress: () => run('finish', () => finishSeason(planId), (passport) => setData((d) => (d ? { ...d, passport } : d))),
      },
    ]);
  }

  return (
    <ScreenContainer showBack ads>
      {/* Crop, season, day */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        {p.crop ? <CropImage code={p.crop.code} size={56} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="h1" numberOfLines={1}>
            {crop}
          </Text>
          <Text variant="body" color={theme.color.text.muted}>
            {[`${t(`passport.season.${p.season}`)} ${p.year}`, day != null && !finished ? t('passport.day', { n: day }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </View>

      <SafetyBadges safety={p.safety} />
      {isFuture(p.safety.safe_from) ? <SafeFromLine day={p.safety.safe_from} large /> : null}
      {p.safety.advice
        .filter((a) => a.level === 'danger' || a.level === 'warning')
        .map((a) => (
          <AdviceCard key={`${a.code}-${a.text}`} advice={a} />
        ))}
      {finished ? <Notice icon={Lock} message={t('passport.finishedNote')} /> : null}

      {/* Actions */}
      <View style={{ gap: theme.spacing.xs }}>
        {listing ? (
          <Button
            label={
              listing.offers.some((o) => o.status === 'pending')
                ? `${t('sales.title')} · ${t('sales.newOffers', { count: listing.offers.filter((o) => o.status === 'pending').length })}`
                : t('sales.title')
            }
            icon={HandCoins}
            onPress={() => navigation.navigate('MySales')}
          />
        ) : (
          <Button label={t('sell.cta')} icon={HandCoins} onPress={() => navigation.navigate('SellCrop', { planId, cropCode: p.crop?.code })} />
        )}
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Button label={t('passport.share')} icon={Share2} variant="secondary" compact loading={busy === 'share'} disabled={busy !== null} onPress={share} />
          </View>
          {!finished ? (
            <View style={{ flex: 1 }}>
              <Button label={t('passport.finish')} icon={Flag} variant="secondary" compact loading={busy === 'finish'} disabled={busy !== null} onPress={finish} />
            </View>
          ) : null}
        </View>
        {p.share_url ? (
          <Pressable
            accessibilityRole="button"
            onPress={stopSharing}
            disabled={busy !== null}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs, alignSelf: 'center', padding: theme.spacing.xs }}
          >
            <Link2Off size={16} color={theme.color.status.dangerText} strokeWidth={2.25} />
            <Text variant="bodyStrong" color={theme.color.status.dangerText}>
              {t('passport.stopSharing')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}

      {/* Timeline */}
      <Text variant="label" weight="bold" style={{ marginTop: theme.spacing.xs }}>
        {t('passport.entries', { count: p.entries.length })}
      </Text>
      <View style={{ gap: theme.spacing.xs }}>
        {p.entries.map((e) => (
          <EntryRow key={e.id} entry={e} onPress={() => navigation.navigate('CropRecordEdit', { recordId: e.id })} />
        ))}
      </View>

      {p.disclaimer ? (
        <Text variant="caption" color={theme.color.text.muted}>
          {p.disclaimer}
        </Text>
      ) : null}
    </ScreenContainer>
  );
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
}

function EntryRow({ entry: e, onPress }: { entry: PassportEntry; onPress: () => void }) {
  const { t } = useTranslation();
  const Icon = KIND_ICON[e.kind] ?? KIND_ICON.photo;
  const level = worstLevel(e.advice);
  const color = level === 'danger' ? theme.color.status.dangerText : level === 'warning' ? theme.color.status.warningText : theme.color.surface.brand;
  const unitLabel = e.unit ? t(`history.unit.${e.unit}`, { defaultValue: e.unit }) : '';
  const amount = e.quantity ? `${e.quantity} ${unitLabel}`.trim() : null;
  const title = e.name || t(`history.kind.${e.kind}`);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formatDay(e.happened_on, t)}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: theme.spacing.sm,
        padding: theme.spacing.xs,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderLeftWidth: 4,
        borderColor: theme.color.border.default,
        borderLeftColor: level ? color : theme.color.border.brand,
        backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
      })}
    >
      {/* Day after sowing */}
      <View style={{ width: 48, alignItems: 'center', gap: 2 }}>
        <Icon size={24} color={color} strokeWidth={2.25} />
        {e.day != null ? (
          <Text variant="micro" color={theme.color.text.muted} align="center">
            {t('passport.day', { n: e.day })}
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {e.verified ? <BadgeCheck size={16} color={theme.color.status.successText} strokeWidth={2.5} /> : null}
          <LevelDot level={level} />
        </View>
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {[amount, formatDay(e.happened_on, t)].filter(Boolean).join(' · ')}
        </Text>
        {e.photos.length ? (
          <View style={{ flexDirection: 'row', gap: theme.spacing.xxs, paddingTop: 2 }}>
            {e.photos.slice(0, 4).map((ph) => (
              <AuthImage key={ph.thumb_url} path={ph.thumb_url} style={{ width: 52, height: 52, borderRadius: theme.radius.md }} />
            ))}
          </View>
        ) : null}
      </View>
      <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} style={{ alignSelf: 'center' }} />
    </Pressable>
  );
}
