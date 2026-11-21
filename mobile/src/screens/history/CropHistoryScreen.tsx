import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { BadgeCheck, Bug, Camera, CloudUpload, Image as ImageIcon, Lock, Smartphone, Sprout, TriangleAlert } from 'lucide-react-native';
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
import { useSnapQueue } from '../../store/snapQueue';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { formatDay } from './historyFormat';
import { useCropSnap } from './useCropSnap';

export const KIND_ICON: Record<CropRecordKind, LucideIcon> = { fertilizer: Sprout, disease: Bug, photo: ImageIcon };

type Tile =
  | { key: string; day: string; pending: true; uri: string }
  | { key: string; day: string; pending: false; record: CropRecordOut };

/** The crop history as a photo wall, by date, with one big camera button. Taking the photo is all it needs. */
export function CropHistoryScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { needsVerify, refresh } = useSession();
  const { snap, denied } = useCropSnap();
  const pending = useSnapQueue((s) => s.pending);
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
    }, [load]),
  );
  // A waiting photo just uploaded: show it with its name.
  useEffect(() => useSnapQueue.subscribe((s, prev) => s.uploads !== prev.uploads && void load()), [load]);

  if (needsVerify) {
    return (
      <ScreenContainer showBack>
        <Text variant="h1">{t('history.title')}</Text>
        <Card tone="soft">
          <Text variant="body">{t('history.signInNeeded')}</Text>
          <Button label={t('voice.verifyNow')} icon={Smartphone} compact onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })} />
        </Card>
      </ScreenContainer>
    );
  }

  const tiles: Tile[] = [
    ...[...pending].reverse().map((p): Tile => ({ key: p.clientId, day: p.takenOn, pending: true, uri: p.uri })),
    ...(records ?? []).map((r): Tile => ({ key: String(r.id), day: r.happened_on, pending: false, record: r })),
  ];
  const days: { day: string; tiles: Tile[] }[] = [];
  for (const tile of tiles) {
    const last = days[days.length - 1];
    if (last?.day === tile.day) last.tiles.push(tile);
    else days.push({ day: tile.day, tiles: [tile] });
  }

  return (
    <ScreenContainer
      showBack
      footer={<Button label={t('history.takePhoto')} icon={Camera} onPress={snap} />}
    >
      <Text variant="h1">{t('history.title')}</Text>

      {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}
      {errorKey && !records ? <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={load} retrying={loading} /> : null}

      {records === null && loading && !pending.length ? (
        <ActivityIndicator size="large" color={theme.color.surface.brand} style={{ marginTop: theme.spacing.lg }} />
      ) : null}

      {records !== null && tiles.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('history.takePhoto')}
          onPress={snap}
          style={({ pressed }) => ({
            alignItems: 'center',
            paddingVertical: theme.spacing.xxl,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: theme.color.surface.brand,
            backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
          })}
        >
          <Camera size={64} color={theme.color.surface.brand} strokeWidth={1.75} />
        </Pressable>
      ) : null}

      {days.map((d) => (
        <View key={d.day} style={{ gap: theme.spacing.xs }}>
          <Text variant="caption" weight="bold" color={theme.color.text.muted}>
            {formatDay(d.day, t)}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {d.tiles.map((tile) => (
              <PhotoTile
                key={tile.key}
                tile={tile}
                onPress={tile.pending ? undefined : () => navigation.navigate('CropRecordEdit', { recordId: tile.record.id })}
              />
            ))}
          </View>
        </View>
      ))}
    </ScreenContainer>
  );
}

function PhotoTile({ tile, onPress }: { tile: Tile; onPress?: () => void }) {
  const { t } = useTranslation();
  const imageStyle = { width: '100%' as const, aspectRatio: 1, borderRadius: theme.radius.md };
  let image: React.ReactNode;
  let label: React.ReactNode;

  if (tile.pending) {
    image = <Image source={{ uri: tile.uri }} accessibilityIgnoresInvertColors style={imageStyle} />;
    label = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
        <CloudUpload size={16} color={theme.color.text.muted} strokeWidth={2.25} />
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {t('history.uploading')}
        </Text>
      </View>
    );
  } else {
    const r = tile.record;
    const Icon = KIND_ICON[r.kind];
    const photo = r.photos[0];
    image = photo ? (
      <AuthImage path={photo.thumb_url} style={imageStyle} />
    ) : (
      <View style={[imageStyle, { alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.surface.sunken }]}>
        <Icon size={40} color={theme.color.text.muted} strokeWidth={1.75} />
      </View>
    );
    label = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
        <Icon
          size={16}
          color={r.kind === 'disease' ? theme.color.status.warningText : theme.color.surface.brand}
          strokeWidth={2.5}
        />
        <Text variant="caption" weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>
          {r.name || t('history.kind.photo')}
        </Text>
        {r.verified ? <BadgeCheck size={14} color={theme.color.status.successText} strokeWidth={2.5} /> : null}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ width: '47.5%', gap: theme.spacing.xxs, opacity: pressed ? 0.8 : 1 })}
    >
      {image}
      {label}
    </Pressable>
  );
}
