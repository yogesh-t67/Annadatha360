import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { BadgeCheck, Bug, Camera, Images, Lock, Smartphone, Sprout, TriangleAlert } from 'lucide-react-native';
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
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { formatDay } from './historyFormat';
import { getPhoto } from './photoCapture';

/** The farmer's crop history: one camera button, then a list of photos with a name and a date. */
export function CropHistoryScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { needsVerify, refresh } = useSession();
  const [records, setRecords] = useState<CropRecordOut[] | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [denied, setDenied] = useState(false);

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

  async function add(source: 'camera' | 'gallery') {
    const uri = await getPhoto(source);
    setDenied(uri === 'denied');
    if (uri && uri !== 'denied') navigation.navigate('CropRecordEdit', { photoUri: uri });
  }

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

  return (
    <ScreenContainer showBack>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <Text variant="h1" style={{ flex: 1 }}>
          {t('history.title')}
        </Text>
        <RoundButton icon={Images} label={t('diagnosis.gallery')} onPress={() => add('gallery')} />
        <RoundButton icon={Camera} label={t('history.takePhoto')} onPress={() => add('camera')} big />
      </View>

      {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}
      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={load} retrying={loading} /> : null}

      {records === null && loading ? (
        <ActivityIndicator size="large" color={theme.color.surface.brand} style={{ marginTop: theme.spacing.lg }} />
      ) : null}

      {records !== null && records.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('history.takePhoto')}
          onPress={() => add('camera')}
          style={({ pressed }) => ({
            alignItems: 'center',
            gap: theme.spacing.sm,
            paddingVertical: theme.spacing.xl,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: theme.color.surface.brand,
            backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
          })}
        >
          <Camera size={48} color={theme.color.surface.brand} strokeWidth={2} />
          <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
            {t('history.takePhoto')}
          </Text>
        </Pressable>
      ) : null}

      <View style={{ gap: theme.spacing.xs }}>
        {(records ?? []).map((r) => (
          <Row key={r.id} record={r} onPress={() => navigation.navigate('CropRecordEdit', { recordId: r.id })} />
        ))}
      </View>
    </ScreenContainer>
  );
}

function Row({ record: r, onPress }: { record: CropRecordOut; onPress: () => void }) {
  const { t } = useTranslation();
  const Icon: LucideIcon = r.kind === 'fertilizer' ? Sprout : Bug;
  const photo = r.photos[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(`history.kind.${r.kind}`)}: ${r.name}, ${formatDay(r.happened_on, t)}`}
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
      {photo ? (
        <AuthImage path={photo.thumb_url} style={{ width: 64, height: 64, borderRadius: theme.radius.md }} />
      ) : (
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: theme.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.surface.sunken,
          }}
        >
          <Icon size={28} color={theme.color.text.muted} strokeWidth={2} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {r.name}
          </Text>
          {r.verified ? <BadgeCheck size={16} color={theme.color.status.successText} strokeWidth={2.5} /> : null}
        </View>
        <Text variant="caption" color={theme.color.text.muted}>
          {formatDay(r.happened_on, t)}
        </Text>
      </View>
      <Icon
        size={theme.iconSize.row}
        color={r.kind === 'fertilizer' ? theme.color.surface.brand : theme.color.status.warningText}
        strokeWidth={2.25}
      />
    </Pressable>
  );
}

function RoundButton({ icon: Icon, label, onPress, big }: { icon: LucideIcon; label: string; onPress: () => void; big?: boolean }) {
  const size = big ? 56 : theme.touchTarget.minimum;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: big
          ? pressed
            ? theme.color.surface.brandDeep
            : theme.color.surface.brand
          : pressed
            ? theme.color.surface.sunken
            : theme.color.surface.brandSoft,
      })}
    >
      <Icon size={big ? 28 : theme.iconSize.row} color={big ? theme.color.text.inverse : theme.color.surface.brandDeep} strokeWidth={2.25} />
    </Pressable>
  );
}
