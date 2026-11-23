import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { BadgeCheck, Camera, Check, Info, Lock, Mic, Pencil, Square, Trash2, TriangleAlert, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { AuthImage } from '../../components/AuthImage';
import {
  addCropRecordPhoto,
  addCropVoiceNote,
  deleteCropPhoto,
  deleteCropRecord,
  getCropRecord,
  updateCropRecord,
} from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { NAME_REQUIRED } from '../../api/types';
import type { CropPhotoOut, CropRecordKind, CropRecordOut } from '../../api/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import type { FeatureStackParamList } from '../../navigation/types';
import { useVoiceRecorder } from '../../voice/useVoiceRecorder';
import { formatDay } from './historyFormat';
import { getPhoto } from './photoCapture';
import { KIND_ICON, RECORD_KINDS } from './kinds';
import { AdviceCard, isFuture, SafeFromLine } from '../passport/passportUi';

const MAX_PHOTOS = 4;
const KINDS: CropRecordKind[] = [...RECORD_KINDS, 'photo'];
/** Tap-to-fill names when fixing a label, so farmers don't have to type. */
const QUICK: Partial<Record<CropRecordKind, string[]>> = {
  fertilizer: ['urea', 'dap', 'mop', 'npk102626', 'npk2020', 'ssp', 'zinc', 'gypsum', 'neemCake', 'compost'],
  disease: ['blast', 'leafSpot', 'stemBorer', 'suckingPests', 'bollworm', 'wilt', 'rootRot', 'yellowing'],
};

/**
 * One crop-history entry: its photos, what it is (fix with a tap), what the rule book says about it, a spoken
 * note, delete. A finished season's entries are locked: shown, not changed.
 */
export function CropRecordEditScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { params } = useRoute<RouteProp<FeatureStackParamList, 'CropRecordEdit'>>();
  const recordId = params.recordId;

  const [record, setRecord] = useState<CropRecordOut | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [kind, setKind] = useState<CropRecordKind>('photo');
  const [name, setName] = useState('');
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState<'label' | 'photo' | 'note' | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [viewing, setViewing] = useState<CropPhotoOut | null>(null);

  const recorder = useVoiceRecorder(async (uri) => {
    setBusy('note');
    setErrorKey(null);
    try {
      setRecord(await addCropVoiceNote(recordId, uri));
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setBusy(null);
    }
  });

  function load() {
    getCropRecord(recordId)
      .then(setRecord)
      .catch((e) => setLoadError(errorMessageKey(e)));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId]);

  function startFix() {
    if (!record) return;
    setKind(record.kind);
    setName(record.name);
    setTyping(!!record.name && !(QUICK[record.kind] ?? []).some((k) => t(`history.quick.${k}`) === record.name));
    setFixing(true);
  }

  async function saveLabel() {
    setBusy('label');
    setErrorKey(null);
    try {
      const newName = kind === 'photo' ? '' : name.trim();
      // A new name is matched to the rule book again (the product picked before may not be it any more).
      const product = record && newName !== record.name ? { product_id: null } : {};
      setRecord(await updateCropRecord(recordId, { kind, name: newName, ...product }));
      setFixing(false);
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setBusy(null);
    }
  }

  async function addPhoto() {
    const uri = await getPhoto('camera');
    setDenied(uri === 'denied');
    if (!uri || uri === 'denied') return;
    setBusy('photo');
    setErrorKey(null);
    try {
      setRecord(await addCropRecordPhoto(recordId, uri));
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setBusy(null);
    }
  }

  function removePhoto(photo: CropPhotoOut) {
    Alert.alert(t('history.removePhotoTitle'), '', [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.remove'),
        style: 'destructive',
        onPress: () =>
          deleteCropPhoto(photo.id)
            .then(() => setRecord((r) => (r ? { ...r, photos: r.photos.filter((p) => p.id !== photo.id) } : r)))
            .catch((e) => setErrorKey(errorMessageKey(e))),
      },
    ]);
  }

  function confirmDelete() {
    Alert.alert(t('history.deleteTitle'), '', [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.delete'),
        style: 'destructive',
        onPress: () =>
          deleteCropRecord(recordId)
            .then(() => navigation.goBack())
            .catch((e) => setErrorKey(errorMessageKey(e))),
      },
    ]);
  }

  if (!record) {
    return (
      <ScreenContainer showBack>
        {loadError ? (
          <Notice
            icon={TriangleAlert}
            message={t(loadError)}
            onRetry={() => {
              setLoadError(null);
              load();
            }}
          />
        ) : (
          <ActivityIndicator size="large" color={theme.color.surface.brand} />
        )}
      </ScreenContainer>
    );
  }

  const Icon = KIND_ICON[record.kind] ?? KIND_ICON.photo;
  const [first, ...rest] = record.photos;
  const locked = record.locked;
  const quick = QUICK[kind] ?? [];
  const title = record.name || t(`history.kind.${record.kind}`);
  const unitLabel = record.unit ? t(`history.unit.${record.unit}`, { defaultValue: record.unit }) : '';
  const amount = record.quantity ? `${Number(record.quantity)} ${unitLabel}`.trim() : null;
  const advice = record.advice ?? [];
  const unreviewed = advice.some((a) => !a.reviewed);

  return (
    <ScreenContainer showBack>
      {/* Photos */}
      {first ? (
        <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('history.viewPhoto')} onPress={() => setViewing(first)}>
          <AuthImage path={first.url} resizeMode="cover" style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radius.lg }} />
        </Pressable>
      ) : null}
      {rest.length > 0 || (!locked && record.photos.length < MAX_PHOTOS) ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingTop: 6 }}>
          {rest.map((p) => (
            <View key={p.id}>
              <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('history.viewPhoto')} onPress={() => setViewing(p)}>
                <AuthImage path={p.thumb_url} style={{ width: 80, height: 80, borderRadius: theme.radius.md }} />
              </Pressable>
              {!locked ? <RemoveDot onPress={() => removePhoto(p)} /> : null}
            </View>
          ))}
          {!locked && record.photos.length < MAX_PHOTOS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('history.takePhoto')}
              onPress={addPhoto}
              disabled={busy !== null}
              style={({ pressed }) => ({
                width: 80,
                height: 80,
                borderRadius: theme.radius.md,
                borderWidth: 2,
                borderStyle: 'dashed',
                borderColor: theme.color.surface.brand,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
              })}
            >
              {busy === 'photo' ? <ActivityIndicator color={theme.color.surface.brand} /> : <Camera size={28} color={theme.color.surface.brand} />}
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}
      {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}

      {/* What it is */}
      {!fixing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locked ? title : `${title}. ${t('history.change')}`}
          disabled={record.verified || locked}
          onPress={startFix}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
            padding: theme.spacing.sm,
            borderRadius: theme.radius.lg,
            backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
            borderWidth: 1,
            borderColor: theme.color.border.default,
          })}
        >
          <Icon size={28} color={record.kind === 'disease' ? theme.color.status.warningText : theme.color.surface.brand} strokeWidth={2.25} />
          <View style={{ flex: 1 }}>
            <Text variant="h2">{title}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {[amount, formatDay(record.happened_on, t)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {record.verified ? (
            <BadgeCheck size={theme.iconSize.row} color={theme.color.status.successText} strokeWidth={2.5} />
          ) : locked ? (
            <Lock size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
          ) : (
            <Pencil size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
          )}
        </Pressable>
      ) : (
        <View style={{ gap: theme.spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {KINDS.map((k) => {
              const KIcon = KIND_ICON[k];
              const on = kind === k;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setKind(k);
                    setName('');
                    setTyping(false);
                  }}
                  style={{
                    flexBasis: '22%',
                    flexGrow: 1,
                    alignItems: 'center',
                    gap: 2,
                    paddingVertical: theme.spacing.xs,
                    borderRadius: theme.radius.lg,
                    borderWidth: on ? 2 : 1,
                    borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                    backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
                  }}
                >
                  <KIcon size={26} color={on ? theme.color.surface.brandDeep : theme.color.text.muted} strokeWidth={2} />
                  <Text variant="caption" weight="bold" align="center" numberOfLines={1}>
                    {t(`history.kind.${k}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {quick.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
              {quick.map((key) => {
                const label = t(`history.quick.${key}`);
                return (
                  <Chip
                    key={key}
                    label={label}
                    on={!typing && name === label}
                    onPress={() => {
                      setName(label);
                      setTyping(false);
                    }}
                  />
                );
              })}
              <Chip
                label={t('history.other')}
                icon={Pencil}
                on={typing}
                onPress={() => {
                  setTyping(true);
                  setName('');
                }}
              />
            </View>
          ) : null}
          {kind !== 'photo' && (typing || quick.length === 0) ? (
            <TextField value={name} onChangeText={setName} placeholder={t('history.typeName')} maxLength={120} autoFocus />
          ) : null}
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Button label={t('history.cancel')} variant="secondary" compact onPress={() => setFixing(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={t('history.save')}
                icon={Check}
                compact
                loading={busy === 'label'}
                disabled={busy !== null || (NAME_REQUIRED.includes(kind) && !name.trim())}
                onPress={saveLabel}
              />
            </View>
          </View>
        </View>
      )}

      {/* What the rule book says: banned, not for this crop, wait before harvest… */}
      {record.kind === 'pesticide' && isFuture(record.safe_from) ? <SafeFromLine day={record.safe_from} large /> : null}
      {advice.map((a) => (
        <AdviceCard key={`${a.code}-${a.text}`} advice={a} />
      ))}
      {unreviewed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <Info size={14} color={theme.color.text.muted} strokeWidth={2.25} />
          <Text variant="caption" color={theme.color.text.muted} style={{ flex: 1 }}>
            {t('passport.notReviewed')}
          </Text>
        </View>
      ) : null}
      {locked ? <Notice icon={Lock} message={t('history.lockedNote')} /> : null}

      {/* Spoken note */}
      {record.notes ? (
        <Text variant="body" style={{ paddingHorizontal: theme.spacing.xxs }}>
          {record.notes}
        </Text>
      ) : null}
      {!locked ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recorder.recording ? t('history.stopNote') : t('history.speakNote')}
          disabled={busy !== null && !recorder.recording}
          onPress={() => (recorder.recording ? recorder.stop() : recorder.start())}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.sm,
            minHeight: 64,
            borderRadius: theme.radius.full,
            backgroundColor: recorder.recording
              ? theme.color.status.dangerText
              : pressed
                ? theme.color.surface.brandSoft
                : theme.color.surface.base,
            borderWidth: recorder.recording ? 0 : 2,
            borderColor: theme.color.surface.brand,
          })}
        >
          {busy === 'note' ? (
            <ActivityIndicator color={theme.color.surface.brand} />
          ) : recorder.recording ? (
            <Square size={24} color={theme.color.text.inverse} strokeWidth={2.5} />
          ) : (
            <Mic size={28} color={theme.color.surface.brand} strokeWidth={2.25} />
          )}
          <Text variant="bodyStrong" color={recorder.recording ? theme.color.text.inverse : theme.color.surface.brandDeep}>
            {busy === 'note'
              ? t('history.noteSaving')
              : recorder.recording
                ? `${t('history.stopNote')} · ${recorder.seconds}s`
                : t('history.speakNote')}
          </Text>
        </Pressable>
      ) : null}
      {recorder.error === 'not-allowed' ? <Notice icon={Lock} message={t('history.micDenied')} /> : null}
      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}

      {!locked ? (
        <Pressable
          accessibilityRole="button"
          onPress={confirmDelete}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs, alignSelf: 'center', padding: theme.spacing.sm }}
        >
          <Trash2 size={18} color={theme.color.status.dangerText} strokeWidth={2.25} />
          <Text variant="bodyStrong" color={theme.color.status.dangerText}>
            {t('history.delete')}
          </Text>
        </Pressable>
      ) : null}

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.close')}
          onPress={() => setViewing(null)}
          style={{ flex: 1, backgroundColor: theme.color.surface.overlay, justifyContent: 'center', padding: theme.spacing.sm }}
        >
          {viewing ? (
            <AuthImage path={viewing.url} resizeMode="contain" style={{ width: '100%', height: '80%', backgroundColor: 'transparent' }} />
          ) : null}
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

function Chip({ label, on, onPress, icon: Icon }: { label: string; on: boolean; onPress: () => void; icon?: LucideIcon }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xxs,
        minHeight: 40,
        paddingHorizontal: theme.spacing.sm,
        borderRadius: theme.radius.full,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
      }}
    >
      {Icon ? <Icon size={16} color={theme.color.surface.brandDeep} strokeWidth={2.5} /> : null}
      <Text variant="caption" weight="bold">
        {label}
      </Text>
    </Pressable>
  );
}

function RemoveDot({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('history.remove')}
      onPress={onPress}
      hitSlop={8}
      style={{
        position: 'absolute',
        top: -6,
        right: -6,
        width: 26,
        height: 26,
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.status.dangerText,
      }}
    >
      <X size={14} color={theme.color.text.inverse} strokeWidth={3} />
    </Pressable>
  );
}
