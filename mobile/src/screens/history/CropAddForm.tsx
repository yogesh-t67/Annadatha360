import React, { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Camera, Check, CircleCheck, Lock, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text, TextField } from '../../components/primitives';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { farmName, useFarmStore } from '../../store/farmStore';
import { flushSnaps, newClientId, useSnapQueue } from '../../store/snapQueue';
import { getRuleProducts } from '../../api/endpoints';
import { NAME_REQUIRED } from '../../api/types';
import type { CropRecordUnit, RecordKind, RuleProductOut } from '../../api/types';
import { getPhoto } from './photoCapture';
import { today } from './historyFormat';
import { KIND_ICON, RECORD_KINDS } from './kinds';

const MAX_PHOTOS = 4;
/** At most this many product chips (approved on the crop first). */
const MAX_PRODUCTS = 6;
type ProductKind = 'pesticide' | 'fertilizer';
/** Tap-to-fill names, so farmers don't have to type. Fertiliser ones fill in after the rule book's products. */
const QUICK: Partial<Record<RecordKind, string[]>> = {
  fertilizer: ['urea', 'dap', 'mop', 'npk102626', 'npk2020', 'ssp', 'zinc', 'gypsum', 'neemCake', 'compost'],
  disease: ['blast', 'leafSpot', 'stemBorer', 'suckingPests', 'bollworm', 'wilt', 'rootRot', 'yellowing'],
};
const PLACEHOLDER: Partial<Record<RecordKind, string>> = {
  sowing: 'history.seedPlaceholder',
  fertilizer: 'history.fertilizerPlaceholder',
  pesticide: 'history.pesticidePlaceholder',
  disease: 'history.diseasePlaceholder',
};
const HARVEST_UNITS: CropRecordUnit[] = ['quintal', 'kg'];

/** Rule-book products per crop and kind, kept for the app's lifetime (so the chips also show without signal). */
const productCache = new Map<string, RuleProductOut[]>();
const isProductKind = (k: RecordKind | null): k is ProductKind => k === 'pesticide' || k === 'fertilizer';

/** "12,5" or "12.5" -> "12.5"; anything that isn't a number above 0 -> undefined. */
function cleanQuantity(text: string): string | undefined {
  const v = text.trim().replace(',', '.');
  return /^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) > 0 ? v : undefined;
}

/**
 * The top of My crop history, top to bottom: photo, which crop, what was done (sowing, fertiliser, spray, disease,
 * water, harvest), its name or amount, notes (optional), Save. Saved on the phone at once and uploaded when there
 * is signal; with a photo and no name, the server's AI names it. After Save the form empties for the next one.
 */
export function CropAddForm() {
  const { t } = useTranslation();
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);

  const [photos, setPhotos] = useState<string[]>([]);
  const [farmId, setFarmId] = useState(activeFarmId);
  const [kind, setKind] = useState<RecordKind | null>(null);
  const [name, setName] = useState('');
  const [productId, setProductId] = useState<number | undefined>(undefined);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<CropRecordUnit>('quintal');
  const [notes, setNotes] = useState('');
  const [denied, setDenied] = useState(false);
  const [products, setProducts] = useState<Record<string, RuleProductOut[]>>({});

  const farm = farms.find((f) => f.id === farmId);
  const productKey = farm && isProductKind(kind) ? `${farm.crop}:${kind}` : null;
  const productChips = (productKey && (products[productKey] ?? productCache.get(productKey))) || [];

  /** The rule book's products for this crop: fetched when the farmer picks Fertiliser or Pesticide. */
  function loadProducts(crop: string | undefined, k: RecordKind | null) {
    if (!crop || !isProductKind(k)) return;
    const key = `${crop}:${k}`;
    if (productCache.has(key)) return;
    getRuleProducts({ crop, kind: k, limit: MAX_PRODUCTS })
      .then((list) => {
        productCache.set(key, list);
        setProducts((p) => ({ ...p, [key]: list }));
      })
      .catch(() => undefined); // no signal: the farmer types the name instead
  }

  async function takePhoto() {
    const uri = await getPhoto('camera');
    setDenied(uri === 'denied');
    if (uri && uri !== 'denied') setPhotos((p) => [...p, uri]);
  }

  function chooseKind(k: RecordKind) {
    const next = kind === k ? null : k;
    setKind(next);
    setName('');
    setProductId(undefined);
    loadProducts(farm?.crop, next);
  }

  function chooseFarm(id: string) {
    setFarmId(id);
    setProductId(undefined);
    loadProducts(farms.find((f) => f.id === id)?.crop, kind);
  }

  function pickName(label: string, id?: number) {
    const on = name === label && productId === id;
    setName(on ? '' : label);
    setProductId(on ? undefined : id);
  }

  const qty = kind === 'harvest' ? cleanQuantity(quantity) : undefined;
  // With a photo anything goes (the AI names it); without one, say what it was, and name a fertiliser, spray or disease.
  const canSave = photos.length > 0 || (kind !== null && (!NAME_REQUIRED.includes(kind) || name.trim() !== ''));

  function save() {
    const snaps = useSnapQueue.getState();
    snaps.setNotice(null);
    snaps.add({
      clientId: newClientId(),
      uris: photos,
      takenOn: today(),
      fieldId: farm?.serverId,
      cropCode: farm?.crop,
      kind: kind ?? undefined,
      name: kind && PLACEHOLDER[kind] ? name.trim() || undefined : undefined,
      notes: notes.trim() || undefined,
      productId: isProductKind(kind) ? productId : undefined,
      quantity: qty,
      unit: qty ? unit : undefined,
    });
    flushSnaps();
    setPhotos([]);
    setKind(null);
    setName('');
    setProductId(undefined);
    setQuantity('');
    setNotes('');
  }

  // Quick chips: the rule book's products for this crop first, then the common names it didn't already give.
  const productNames = new Set(productChips.map((p) => p.name.toLowerCase()));
  const quickLabels = ((kind && QUICK[kind]) || [])
    .map((key) => t(`history.quick.${key}`))
    .filter((label) => !productNames.has(label.toLowerCase()))
    .slice(0, kind === 'fertilizer' ? Math.max(4, MAX_PRODUCTS + 2 - productChips.length) : undefined);

  return (
    <Card style={{ gap: theme.spacing.md }}>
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
            height: 160,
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
            style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: theme.radius.lg }}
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
                onPress={() => chooseFarm(f.id)}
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

      {/* 3. What was done, then its name or amount */}
      <Section title={t('history.whatDone')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
          {RECORD_KINDS.map((k) => (
            <KindButton key={k} icon={KIND_ICON[k]} label={t(`history.kind.${k}`)} on={kind === k} onPress={() => chooseKind(k)} />
          ))}
        </View>
        {productChips.length > 0 || quickLabels.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {productChips.map((p) => (
              <Chip key={`p${p.id}`} label={p.name} approved={p.for_crop} on={productId === p.id} onPress={() => pickName(p.name, p.id)} />
            ))}
            {quickLabels.map((label) => (
              <Chip key={label} label={label} on={productId === undefined && name === label} onPress={() => pickName(label)} />
            ))}
          </View>
        ) : null}
        {kind && PLACEHOLDER[kind] ? (
          <TextField
            value={name}
            onChangeText={(v) => {
              setName(v);
              setProductId(undefined);
            }}
            placeholder={t(PLACEHOLDER[kind])}
            maxLength={120}
          />
        ) : null}
        {kind === 'harvest' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <View style={{ flex: 1 }}>
              <TextField
                value={quantity}
                onChangeText={setQuantity}
                placeholder={t('history.quantity')}
                keyboardType="decimal-pad"
                maxLength={10}
              />
            </View>
            {HARVEST_UNITS.map((u) => (
              <Chip key={u} label={t(`history.unit.${u}`)} on={unit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
        ) : null}
      </Section>

      {/* 4. Notes */}
      <Section title={t('history.notes')}>
        <TextField value={notes} onChangeText={setNotes} placeholder={t('history.notesPlaceholder')} multiline maxLength={1000} />
      </Section>

      <Button label={t('history.save')} icon={Check} disabled={!canSave} onPress={save} />
    </Card>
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
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        // Three to a row.
        flexBasis: '30%',
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        minHeight: 64,
        paddingVertical: theme.spacing.xxs,
        borderRadius: theme.radius.lg,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : pressed ? theme.color.surface.sunken : theme.color.surface.base,
      })}
    >
      <Icon size={26} color={on ? theme.color.surface.brandDeep : theme.color.text.muted} strokeWidth={2.25} />
      <Text variant="caption" weight="bold" align="center" numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({ label, on, onPress, approved }: { label: string; on: boolean; onPress: () => void; approved?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        minHeight: 40,
        paddingHorizontal: theme.spacing.sm,
        borderRadius: theme.radius.full,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
      }}
    >
      {approved ? <CircleCheck size={14} color={theme.color.status.successText} strokeWidth={2.75} /> : null}
      <Text variant="caption" weight="bold">
        {label}
      </Text>
    </Pressable>
  );
}
