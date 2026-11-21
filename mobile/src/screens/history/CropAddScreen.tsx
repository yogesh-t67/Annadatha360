import React, { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bug, Camera, Check, Lock, Sprout, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { farmName, useFarmStore } from '../../store/farmStore';
import { flushSnaps, newClientId, useSnapQueue } from '../../store/snapQueue';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { getPhoto } from './photoCapture';
import { today } from './historyFormat';

const MAX_PHOTOS = 4;
type Kind = 'fertilizer' | 'disease';
/** Tap-to-fill names, so farmers don't have to type. */
const QUICK: Record<Kind, string[]> = {
  fertilizer: ['urea', 'dap', 'mop', 'npk102626', 'npk2020', 'ssp', 'zinc', 'gypsum', 'neemCake', 'compost'],
  disease: ['blast', 'leafSpot', 'stemBorer', 'suckingPests', 'bollworm', 'wilt', 'rootRot', 'yellowing'],
};

/**
 * Add to the crop history, top to bottom: photo, which crop, disease or fertiliser (optional), notes (optional).
 * Saved on the phone at once and uploaded when there is signal; with no name, the server's AI names it.
 */
export function CropAddScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);

  const [photos, setPhotos] = useState<string[]>([]);
  const [farmId, setFarmId] = useState(activeFarmId);
  const [kind, setKind] = useState<Kind | null>(null);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [denied, setDenied] = useState(false);

  async function takePhoto() {
    const uri = await getPhoto('camera');
    setDenied(uri === 'denied');
    if (uri && uri !== 'denied') setPhotos((p) => [...p, uri]);
  }

  function chooseKind(k: Kind) {
    setKind((cur) => (cur === k ? null : k));
    setName('');
  }

  function save() {
    const farm = farms.find((f) => f.id === farmId);
    useSnapQueue.getState().add({
      clientId: newClientId(),
      uris: photos,
      takenOn: today(),
      fieldId: farm?.serverId,
      cropCode: farm && !farm.serverId ? farm.crop : undefined,
      kind: kind ?? undefined,
      name: kind ? name.trim() || undefined : undefined,
      notes: notes.trim() || undefined,
    });
    flushSnaps();
    navigation.navigate('CropHistory');
  }

  return (
    <ScreenContainer showBack footer={<Button label={t('history.save')} icon={Check} disabled={!photos.length} onPress={save} />}>
      {/* 1. Photo */}
      {photos.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('history.takePhoto')}
          onPress={takePhoto}
          style={({ pressed }) => ({
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.xs,
            aspectRatio: 4 / 3,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: theme.color.surface.brand,
            backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
          })}
        >
          <Camera size={64} color={theme.color.surface.brand} strokeWidth={1.75} />
          <Text variant="label" weight="bold" color={theme.color.surface.brandDeep}>
            {t('history.takePhoto')}
          </Text>
        </Pressable>
      ) : (
        <View style={{ gap: theme.spacing.xs }}>
          <Image
            source={{ uri: photos[0] }}
            accessibilityIgnoresInvertColors
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radius.lg }}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingTop: 6 }}>
            {photos.map((uri) => (
              <View key={uri}>
                <Image source={{ uri }} accessibilityIgnoresInvertColors style={{ width: 72, height: 72, borderRadius: theme.radius.md }} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('history.remove')}
                  hitSlop={8}
                  onPress={() => setPhotos((p) => p.filter((x) => x !== uri))}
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
              </View>
            ))}
            {photos.length < MAX_PHOTOS ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.takePhoto')}
                onPress={takePhoto}
                style={({ pressed }) => ({
                  width: 72,
                  height: 72,
                  borderRadius: theme.radius.md,
                  borderWidth: 2,
                  borderStyle: 'dashed',
                  borderColor: theme.color.surface.brand,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
                })}
              >
                <Camera size={26} color={theme.color.surface.brand} />
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      )}
      {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}

      {/* 2. Which crop */}
      <Section title={t('history.whichCrop')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
          {farms.map((f) => {
            const on = f.id === farmId;
            return (
              <Pressable
                key={f.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => setFarmId(f.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  paddingVertical: theme.spacing.xxs,
                  paddingLeft: theme.spacing.xxs,
                  paddingRight: theme.spacing.sm,
                  borderRadius: theme.radius.full,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                  backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
                }}
              >
                <CropImage code={f.crop} size={36} />
                <View>
                  <Text variant="bodyStrong">{t(`crops.${f.crop}`)}</Text>
                  {farms.length > 1 ? (
                    <Text variant="caption" color={theme.color.text.muted}>
                      {farmName(farms, f, t)}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Section>

      {/* 3. Details: disease or fertiliser */}
      <Section title={t('history.details')}>
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          <KindButton icon={Bug} label={t('history.kind.disease')} on={kind === 'disease'} onPress={() => chooseKind('disease')} />
          <KindButton icon={Sprout} label={t('history.kind.fertilizer')} on={kind === 'fertilizer'} onPress={() => chooseKind('fertilizer')} />
        </View>
        {kind ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
              {QUICK[kind].map((key) => {
                const label = t(`history.quick.${key}`);
                const on = name === label;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setName(on ? '' : label)}
                    style={{
                      minHeight: 40,
                      justifyContent: 'center',
                      paddingHorizontal: theme.spacing.sm,
                      borderRadius: theme.radius.full,
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                      backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
                    }}
                  >
                    <Text variant="caption" weight="bold">
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField
              value={name}
              onChangeText={setName}
              placeholder={t(kind === 'disease' ? 'history.diseasePlaceholder' : 'history.fertilizerPlaceholder')}
              maxLength={120}
            />
          </>
        ) : null}
      </Section>

      {/* 4. Notes */}
      <Section title={t('history.notes')}>
        <TextField value={notes} onChangeText={setNotes} placeholder={t('history.notesPlaceholder')} multiline maxLength={1000} />
      </Section>
    </ScreenContainer>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text variant="label" weight="bold">
        {title}
      </Text>
      {children}
    </View>
  );
}

function KindButton({ icon: Icon, label, on, onPress }: { icon: LucideIcon; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.xs,
        minHeight: 56,
        borderRadius: theme.radius.lg,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : pressed ? theme.color.surface.sunken : theme.color.surface.base,
      })}
    >
      <Icon size={24} color={on ? theme.color.surface.brandDeep : theme.color.text.muted} strokeWidth={2.25} />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}
