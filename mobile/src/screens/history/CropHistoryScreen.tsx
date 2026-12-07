import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { BadgeCheck, ChevronRight, CloudUpload, NotebookText, Smartphone, TriangleAlert, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { AuthImage } from '../../components/AuthImage';
import { getCropHistory } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { useSession } from '../../api/useSession';
import type { CropRecordOut } from '../../api/types';
import { useSnapQueue } from '../../store/snapQueue';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { AdviceCard, isFuture, LevelDot, SafeFromLine, worstLevel } from '../passport/passportUi';
import { formatDay } from './historyFormat';
import { CropAddForm } from './CropAddForm';
import { KIND_ICON } from './kinds';

/** My crop history, on one page: the add form at the top (photo first), the saved entries below it. */
export function CropHistoryScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { needsVerify, refresh } = useSession();
  const pending = useSnapQueue((s) => s.pending);
  const notice = useSnapQueue((s) => s.notice);
  const [records, setRecords] = useState<CropRecordOut[] | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if ((await refresh()) === 'signedOut') return;
    setLoading(true);
    try {
      setRecords(await getCropHistory());
      setErrorKey(null);
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      load();
      // The warning about a just-saved entry is shown once, not again on the next visit.
      return () => useSnapQueue.getState().setNotice(null);
    }, [load]),
  );
  // A waiting entry just uploaded: show it with its name.
  useEffect(() => useSnapQueue.subscribe((s, prev) => s.uploads !== prev.uploads && void load()), [load]);

  if (needsVerify) {
    return (
      <ScreenContainer showBack ads>
        <Text variant="h1">{t('history.title')}</Text>
        <Card tone="soft">
          <Text variant="body">{t('history.signInNeeded')}</Text>
          <Button label={t('voice.verifyNow')} icon={Smartphone} compact onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })} />
        </Card>
      </ScreenContainer>
    );
  }

  const count = pending.length + (records?.length ?? 0);

  return (
    <ScreenContainer showBack ads>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <Text variant="h1" style={{ flex: 1 }}>
          {t('history.title')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('passport.mySeasons')}
          onPress={() => navigation.navigate('Seasons')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.xxs,
            minHeight: theme.touchTarget.minimum,
            paddingHorizontal: theme.spacing.sm,
            borderRadius: theme.radius.full,
            borderWidth: 1,
            borderColor: theme.color.border.brand,
            backgroundColor: pressed ? theme.color.surface.brandMid : theme.color.surface.brandSoft,
          })}
        >
          <NotebookText size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
          <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
            {t('passport.mySeasons')}
          </Text>
        </Pressable>
      </View>

      <CropAddForm />

      {/* What the rule book said about the entry just saved (banned spray, wait before harvest…). */}
      {notice ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CropRecordEdit', { recordId: notice.recordId })}
          style={{ gap: theme.spacing.xxs }}
        >
          <AdviceCard advice={notice.advice} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('history.dismiss')}
            hitSlop={12}
            onPress={() => useSnapQueue.getState().setNotice(null)}
            style={{ position: 'absolute', top: 6, right: 6 }}
          >
            <X size={18} color={theme.color.text.muted} strokeWidth={2.5} />
          </Pressable>
        </Pressable>
      ) : null}

      {count > 0 ? (
        <Text variant="label" weight="bold" style={{ marginTop: theme.spacing.sm }}>
          {t('history.saved', { count })}
        </Text>
      ) : null}
      {errorKey && !records ? <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={load} retrying={loading} /> : null}
      {records === null && loading && !pending.length ? <ActivityIndicator color={theme.color.surface.brand} /> : null}

      <View style={{ gap: theme.spacing.sm }}>
        {[...pending].reverse().map((p) => (
          <Row
            key={p.clientId}
            image={p.uris[0] ? <Image source={{ uri: p.uris[0] }} accessibilityIgnoresInvertColors style={PHOTO} /> : <View style={PHOTO} />}
            icon={p.kind ? KIND_ICON[p.kind] : CloudUpload}
            title={p.name || (p.kind ? t(`history.kind.${p.kind}`) : t('history.uploading'))}
            subtitle={[p.cropCode ? t(`crops.${p.cropCode}`) : null, formatDay(p.takenOn, t), t('history.uploading')]
              .filter(Boolean)
              .join(' · ')}
            notes={p.notes}
          />
        ))}
        {(records ?? []).map((r) => (
          <Row
            key={r.id}
            image={r.photos[0] ? <AuthImage path={r.photos[0].thumb_url} style={PHOTO} /> : <View style={PHOTO} />}
            icon={KIND_ICON[r.kind] ?? KIND_ICON.photo}
            iconColor={r.kind === 'disease' ? theme.color.status.warningText : theme.color.surface.brand}
            title={r.name || t(`history.kind.${r.kind}`)}
            verified={r.verified}
            level={worstLevel(r.advice)}
            safeFrom={r.kind === 'pesticide' && isFuture(r.safe_from) ? r.safe_from : null}
            subtitle={[r.crop ? t(`crops.${r.crop.code}`, { defaultValue: r.crop.name }) : null, formatDay(r.happened_on, t)]
              .filter(Boolean)
              .join(' · ')}
            notes={r.notes}
            onPress={() => navigation.navigate('CropRecordEdit', { recordId: r.id })}
          />
        ))}
      </View>
    </ScreenContainer>
  );
}

const PHOTO = { width: 84, height: 84, borderRadius: theme.radius.md, backgroundColor: theme.color.surface.sunken };

function Row({
  image,
  icon: Icon,
  iconColor = theme.color.text.muted,
  title,
  subtitle,
  notes,
  verified,
  level = null,
  safeFrom = null,
  onPress,
}: {
  image: React.ReactNode;
  icon: LucideIcon;
  iconColor?: string;
  title: string;
  subtitle: string;
  notes?: string | null;
  verified?: boolean;
  /** The rule book's worst word on it: red danger, amber warning. */
  level?: 'danger' | 'warning' | null;
  safeFrom?: string | null;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}, ${subtitle}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        padding: theme.spacing.xs,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
      })}
    >
      {image}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <Icon size={18} color={iconColor} strokeWidth={2.5} />
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {verified ? <BadgeCheck size={16} color={theme.color.status.successText} strokeWidth={2.5} /> : null}
          <LevelDot level={level} />
        </View>
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {subtitle}
        </Text>
        {safeFrom ? <SafeFromLine day={safeFrom} /> : null}
        {notes ? (
          <Text variant="caption" numberOfLines={1}>
            {notes}
          </Text>
        ) : null}
      </View>
      {onPress ? <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} /> : null}
    </Pressable>
  );
}
