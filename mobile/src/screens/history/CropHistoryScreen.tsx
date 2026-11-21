import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { BadgeCheck, Bug, ChevronRight, History, ScanSearch, Smartphone, Sprout, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { AuthImage } from '../../components/AuthImage';
import { getCropHistory } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { useSession } from '../../api/useSession';
import type { CropRecordKind, CropRecordOut } from '../../api/types';
import { farmName, useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { formatDay, quantityText, seasonLabel } from './historyFormat';

type Filter = 'all' | CropRecordKind;
const FILTERS: Filter[] = ['all', 'fertilizer', 'disease'];

/**
 * The farmer's crop history, season by season: fertilisers they used and problems they faced, with photos.
 * Problems found by Crop Diagnosis appear here by themselves. This is what buyers will see (with the farmer's
 * permission) when the farmer lists a crop for sale.
 */
export function CropHistoryScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { needsVerify, refresh } = useSession();
  const [filter, setFilter] = useState<Filter>('all');
  const [records, setRecords] = useState<CropRecordOut[] | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if ((await refresh()) === 'signedOut') return;
    setLoading(true);
    setErrorKey(null);
    try {
      setRecords(await getCropHistory());
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  // Reload whenever the screen comes back (after adding or editing an entry).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (needsVerify) {
    return (
      <ScreenContainer showBack>
        <Text variant="h1">{t('history.title')}</Text>
        <Card tone="soft">
          <Text variant="body">{t('history.signInNeeded')}</Text>
          <Button
            label={t('voice.verifyNow')}
            icon={Smartphone}
            compact
            onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })}
          />
        </Card>
      </ScreenContainer>
    );
  }

  const shown = (records ?? []).filter((r) => filter === 'all' || r.kind === filter);
  const seasons: { key: string; label: string; items: CropRecordOut[] }[] = [];
  for (const r of shown) {
    const key = `${r.season}-${r.season_year}`;
    const last = seasons[seasons.length - 1];
    if (last?.key === key) last.items.push(r);
    else seasons.push({ key, label: seasonLabel(r.season, r.season_year, t), items: [r] });
  }

  return (
    <ScreenContainer showBack>
      <View style={{ gap: theme.spacing.xxs }}>
        <Text variant="h1">{t('history.title')}</Text>
        <Text variant="body" color={theme.color.text.muted}>
          {t('history.subtitle')}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button
            label={t('history.addFertilizer')}
            icon={Sprout}
            compact
            onPress={() => navigation.navigate('CropRecordEdit', { kind: 'fertilizer' })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={t('history.addDisease')}
            icon={Bug}
            variant="secondary"
            compact
            onPress={() => navigation.navigate('CropRecordEdit', { kind: 'disease' })}
          />
        </View>
      </View>

      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        {FILTERS.map((f) => {
          const on = filter === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setFilter(f)}
              style={{
                minHeight: 40,
                justifyContent: 'center',
                paddingHorizontal: theme.spacing.sm,
                borderRadius: theme.radius.full,
                borderWidth: 1,
                borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
              }}
            >
              <Text variant="caption" weight="bold" color={on ? theme.color.surface.brandDeep : theme.color.text.secondary}>
                {t(`history.filter.${f}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={load} retrying={loading} /> : null}

      {records === null && loading ? (
        <ActivityIndicator size="large" color={theme.color.surface.brand} style={{ marginTop: theme.spacing.lg }} />
      ) : null}

      {records !== null && shown.length === 0 ? (
        <Card tone="soft" style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
          <History size={theme.iconSize.hero} color={theme.color.surface.brandDeep} strokeWidth={2} />
          <Text variant="bodyStrong" align="center">
            {t(filter === 'all' ? 'history.empty' : `history.emptyFilter.${filter}`)}
          </Text>
          <Text variant="body" align="center" color={theme.color.text.muted}>
            {t('history.emptyHint')}
          </Text>
        </Card>
      ) : null}

      {seasons.map((s) => (
        <View key={s.key} style={{ gap: theme.spacing.sm }}>
          <Text variant="label" weight="bold" color={theme.color.text.muted}>
            {s.label}
          </Text>
          {s.items.map((r) => (
            <RecordCard
              key={r.id}
              record={r}
              onPress={() => navigation.navigate('CropRecordEdit', { kind: r.kind, recordId: r.id })}
            />
          ))}
        </View>
      ))}
    </ScreenContainer>
  );
}

function RecordCard({ record: r, onPress }: { record: CropRecordOut; onPress: () => void }) {
  const { t } = useTranslation();
  const farms = useFarmStore((s) => s.farms);
  const farm = r.field_id ? farms.find((f) => f.serverId === r.field_id) : undefined;
  const fertilizer = r.kind === 'fertilizer';
  const Icon: LucideIcon = fertilizer ? Sprout : Bug;
  const tint = fertilizer ? theme.color.tint.leaf : theme.color.tint.clay;

  const details = [
    formatDay(r.happened_on, t),
    farm ? farmName(farms, farm, t) : null,
    r.crop ? t(`crops.${r.crop.code}`, { defaultValue: r.crop.name }) : null,
    quantityText(r, t),
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(`history.kind.${r.kind}`)}: ${r.name}`}
      onPress={onPress}
      style={({ pressed }) => ({
        gap: theme.spacing.xs,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: theme.radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tint.bg,
            borderWidth: 1,
            borderColor: tint.border,
          }}
        >
          <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {r.name}
          </Text>
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={2}>
            {details.join(' · ')}
          </Text>
        </View>
        <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />
      </View>

      {r.verified || r.source === 'diagnosis' ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {r.verified ? <Badge icon={BadgeCheck} label={t('history.verified')} /> : null}
          {r.source === 'diagnosis' ? <Badge icon={ScanSearch} label={t('history.fromDiagnosis')} /> : null}
        </View>
      ) : null}

      {r.treatment ? (
        <Text variant="body" numberOfLines={2}>
          {`${t('history.treatment')}: ${r.treatment}`}
        </Text>
      ) : null}

      {r.photos.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {r.photos.map((p) => (
            <AuthImage key={p.id} path={p.thumb_url} style={{ width: 64, height: 64, borderRadius: theme.radius.md }} />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function Badge({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xxs,
        paddingHorizontal: theme.spacing.xs,
        paddingVertical: 2,
        borderRadius: theme.radius.full,
        backgroundColor: theme.color.status.successBg,
      }}
    >
      <Icon size={14} color={theme.color.status.successText} strokeWidth={2.5} />
      <Text variant="caption" weight="bold" color={theme.color.status.successText}>
        {label}
      </Text>
    </View>
  );
}
