import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { BadgeCheck, Bug, Camera, Check, ChevronLeft, ChevronRight, Lock, Pencil, Sprout, Trash2, TriangleAlert, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { SelectField } from '../../components/SelectField';
import { Notice } from '../../components/Notice';
import { AuthImage } from '../../components/AuthImage';
import { cropImages } from '../../data/farm';
import {
  addCropRecordPhoto,
  createCropRecord,
  deleteCropPhoto,
  deleteCropRecord,
  getCropRecord,
  getShopPurchases,
  updateCropRecord,
} from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { CropPhotoOut, CropRecordKind, CropRecordOut, CropRecordUnit, ShopPurchaseOut } from '../../api/types';
import { farmName, useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import type { FeatureStackParamList } from '../../navigation/types';
import { addDays, formatDay, today } from './historyFormat';
import { getPhoto } from './photoCapture';

const MAX_PHOTOS = 4;
const TILE = 120;
const UNITS: CropRecordUnit[] = ['bag', 'kg', 'litre', 'ml', 'g', 'packet'];
/** Tap-to-fill names, so farmers don't have to type. */
const QUICK: Record<CropRecordKind, string[]> = {
  fertilizer: ['urea', 'dap', 'mop', 'npk102626', 'npk2020', 'ssp', 'zinc', 'gypsum', 'neemCake', 'compost'],
  disease: ['blast', 'leafSpot', 'stemBorer', 'suckingPests', 'bollworm', 'wilt', 'rootRot', 'yellowing'],
};

/**
 * A new entry (arrives with the photo just taken) or an existing one: photos, fertiliser or disease, tap a name,
 * Save. Date = today and farm = the current farm unless changed under "More".
 */
export function CropRecordEditScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { params } = useRoute<RouteProp<FeatureStackParamList, 'CropRecordEdit'>>();
  const recordId = params?.recordId;
  const editing = recordId !== undefined;
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);

  const [record, setRecord] = useState<CropRecordOut | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<CropRecordKind | null>(params?.kind ?? null);
  const [name, setName] = useState('');
  const [typing, setTyping] = useState(false);
  const [purchase, setPurchase] = useState<ShopPurchaseOut | null>(null);
  const [purchases, setPurchases] = useState<ShopPurchaseOut[]>([]);
  const [photos, setPhotos] = useState<CropPhotoOut[]>([]);
  const [newPhotos, setNewPhotos] = useState<string[]>(params?.photoUri ? [params.photoUri] : []);
  const [more, setMore] = useState(false);
  const [farmId, setFarmId] = useState<string | null>(activeFarmId);
  const [day, setDay] = useState(today());
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<CropRecordUnit>('bag');
  const [treatment, setTreatment] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [viewing, setViewing] = useState<{ path?: string; uri?: string } | null>(null);

  const locked = !!record?.verified || purchase !== null; // a shop purchase's name comes from the order

  function fill(r: CropRecordOut) {
    setRecord(r);
    setKind(r.kind);
    setName(r.name);
    setFarmId(r.field_id ? (farms.find((f) => f.serverId === r.field_id)?.id ?? null) : null);
    setDay(r.happened_on);
    setQuantity(r.quantity ? String(Number(r.quantity)) : '');
    if (r.unit) setUnit(r.unit);
    setTreatment(r.treatment ?? '');
    setNotes(r.notes ?? '');
    setPhotos(r.photos);
    // A name that isn't one of the buttons: show it in the text box.
    setTyping(!QUICK[r.kind].some((k) => t(`history.quick.${k}`) === r.name));
  }

  function load() {
    if (editing) {
      getCropRecord(recordId)
        .then(fill)
        .catch((e) => setLoadError(errorMessageKey(e)));
    } else {
      getShopPurchases()
        .then(setPurchases)
        .catch(() => undefined); // optional: no error for it
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId]);

  function chooseKind(k: CropRecordKind) {
    if (k === kind) return;
    setKind(k);
    setName('');
    setPurchase(null);
    setTyping(false);
  }

  async function addPhoto() {
    const uri = await getPhoto('camera');
    setDenied(uri === 'denied');
    if (uri && uri !== 'denied') setNewPhotos((p) => [...p, uri]);
  }

  function removeSavedPhoto(photo: CropPhotoOut) {
    Alert.alert(t('history.removePhotoTitle'), '', [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.remove'),
        style: 'destructive',
        onPress: () =>
          deleteCropPhoto(photo.id)
            .then(() => setPhotos((p) => p.filter((x) => x.id !== photo.id)))
            .catch((e) => setErrorKey(errorMessageKey(e))),
      },
    ]);
  }

  async function save() {
    if (!kind || !name.trim()) return;
    const qty = quantity.trim().replace(',', '.');
    if (qty && !(Number(qty) > 0)) {
      setMore(true);
      setErrorKey('history.badQuantity');
      return;
    }
    const farm = farms.find((f) => f.id === farmId);
    const fields = {
      happened_on: day,
      field_id: farm?.serverId ?? null,
      name: locked ? undefined : name.trim(),
      quantity: qty || null,
      unit: qty ? unit : null,
      treatment: kind === 'disease' ? treatment.trim() || null : undefined,
      notes: notes.trim() || null,
    };
    setSaving(true);
    setErrorKey(null);
    try {
      if (editing) {
        await updateCropRecord(recordId, fields);
        for (const uri of newPhotos) await addCropRecordPhoto(recordId, uri);
      } else {
        await createCropRecord(
          kind,
          {
            ...fields,
            crop_code: farm && !farm.serverId ? farm.crop : undefined, // a farm not saved on the server yet
            order_item_id: purchase?.order_item_id,
          },
          newPhotos,
        );
      }
      navigation.goBack();
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert(t('history.deleteTitle'), '', [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.delete'),
        style: 'destructive',
        onPress: () =>
          deleteCropRecord(recordId!)
            .then(() => navigation.goBack())
            .catch((e) => setErrorKey(errorMessageKey(e))),
      },
    ]);
  }

  if (editing && !record) {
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

  const photoCount = photos.length + newPhotos.length;
  const shopChips = kind === 'fertilizer' && !editing ? purchases : [];

  return (
    <ScreenContainer showBack>
      {/* Photos */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingTop: 8 }}>
        {photos.map((p) => (
          <PhotoTile key={p.id} onView={() => setViewing({ path: p.url })} onRemove={() => removeSavedPhoto(p)}>
            <AuthImage path={p.thumb_url} style={{ width: TILE, height: TILE, borderRadius: theme.radius.md }} />
          </PhotoTile>
        ))}
        {newPhotos.map((uri) => (
          <PhotoTile key={uri} onView={() => setViewing({ uri })} onRemove={() => setNewPhotos((p) => p.filter((x) => x !== uri))}>
            <Image source={{ uri }} accessibilityIgnoresInvertColors style={{ width: TILE, height: TILE, borderRadius: theme.radius.md }} />
          </PhotoTile>
        ))}
        {photoCount < MAX_PHOTOS ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('history.takePhoto')}
            onPress={addPhoto}
            style={({ pressed }) => ({
              width: TILE,
              height: TILE,
              borderRadius: theme.radius.md,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: theme.color.surface.brand,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
            })}
          >
            <Camera size={36} color={theme.color.surface.brand} strokeWidth={2} />
          </Pressable>
        ) : null}
      </ScrollView>
      {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}

      {/* Fertiliser or disease */}
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        <KindButton icon={Sprout} label={t('history.kind.fertilizer')} on={kind === 'fertilizer'} disabled={editing} onPress={() => chooseKind('fertilizer')} />
        <KindButton icon={Bug} label={t('history.kind.disease')} on={kind === 'disease'} disabled={editing} onPress={() => chooseKind('disease')} />
      </View>

      {/* Name: tap one */}
      {kind && locked ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <Text variant="h2" style={{ flexShrink: 1 }}>
            {name}
          </Text>
          <BadgeCheck size={theme.iconSize.row} color={theme.color.status.successText} strokeWidth={2.5} />
          {purchase ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('history.remove')}
              hitSlop={8}
              onPress={() => {
                setPurchase(null);
                setName('');
              }}
            >
              <X size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.5} />
            </Pressable>
          ) : null}
        </View>
      ) : kind ? (
        <View style={{ gap: theme.spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {shopChips.map((p) => (
              <Chip
                key={`shop-${p.order_item_id}`}
                label={`${p.name} (${p.pack_size})`}
                icon={BadgeCheck}
                on={false}
                onPress={() => {
                  setPurchase(p);
                  setName(`${p.name} (${p.pack_size})`);
                  setQuantity(String(p.quantity));
                  setUnit('packet');
                  setTyping(false);
                }}
              />
            ))}
            {QUICK[kind].map((key) => {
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
          {typing ? (
            <TextField value={name} onChangeText={setName} placeholder={t('history.typeName')} maxLength={120} autoFocus={!editing} />
          ) : null}
        </View>
      ) : null}

      {/* More details: hidden unless wanted */}
      {kind ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setMore((m) => !m)}
          hitSlop={8}
          style={{ alignSelf: 'flex-start', paddingVertical: theme.spacing.xxs }}
        >
          <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
            {more ? t('history.less') : t('history.more')}
          </Text>
        </Pressable>
      ) : null}

      {kind && more ? (
        <View style={{ gap: theme.spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <StepButton icon={ChevronLeft} label={t('history.dayEarlier')} onPress={() => setDay(addDays(day, -1))} />
            <Text variant="bodyStrong" align="center" style={{ flex: 1 }}>
              {formatDay(day, t)}
            </Text>
            <StepButton icon={ChevronRight} label={t('history.dayLater')} disabled={day >= today()} onPress={() => setDay(addDays(day, 1))} />
          </View>

          <SelectField
            label={t('history.farm')}
            value={farmId}
            placeholder={t('history.farm')}
            options={farms.map((f) => ({ value: f.id, label: `${farmName(farms, f, t)} · ${t(`crops.${f.crop}`)}`, image: cropImages[f.crop] }))}
            onChange={setFarmId}
          />

          {kind === 'fertilizer' ? (
            <View style={{ gap: theme.spacing.xs }}>
              <TextField label={t('history.quantity')} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" maxLength={8} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
                {UNITS.map((u) => (
                  <Chip key={u} label={t(`history.unit.${u}`)} on={unit === u} onPress={() => setUnit(u)} />
                ))}
              </View>
            </View>
          ) : (
            <TextField label={t('history.treatment')} value={treatment} onChangeText={setTreatment} multiline maxLength={1000} />
          )}

          <TextField label={t('history.notes')} value={notes} onChangeText={setNotes} multiline maxLength={1000} />
        </View>
      ) : null}

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}

      <Button label={t('history.save')} icon={Check} loading={saving} disabled={saving || !kind || !name.trim()} onPress={save} />
      {editing ? (
        <Button label={t('history.delete')} icon={Trash2} variant="secondary" compact disabled={saving} onPress={confirmDelete} />
      ) : null}

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.close')}
          onPress={() => setViewing(null)}
          style={{ flex: 1, backgroundColor: theme.color.surface.overlay, justifyContent: 'center', padding: theme.spacing.sm }}
        >
          {viewing?.path ? (
            <AuthImage path={viewing.path} resizeMode="contain" style={{ width: '100%', height: '80%', backgroundColor: 'transparent' }} />
          ) : null}
          {viewing?.uri ? <Image source={{ uri: viewing.uri }} resizeMode="contain" style={{ width: '100%', height: '80%' }} /> : null}
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

function KindButton({
  icon: Icon,
  label,
  on,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  on: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: theme.spacing.xxs,
        paddingVertical: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : pressed ? theme.color.surface.sunken : theme.color.surface.base,
        opacity: disabled && !on ? 0.4 : 1,
      })}
    >
      <Icon size={32} color={on ? theme.color.surface.brandDeep : theme.color.text.muted} strokeWidth={2} />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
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

function StepButton({ icon: Icon, label, onPress, disabled }: { icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.touchTarget.minimum,
        height: theme.touchTarget.minimum,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.full,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: pressed ? theme.color.surface.sunken : theme.color.surface.base,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
    </Pressable>
  );
}

function PhotoTile({ children, onView, onRemove }: { children: React.ReactNode; onView: () => void; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <View>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('history.viewPhoto')} onPress={onView}>
        {children}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('history.remove')}
        onPress={onRemove}
        hitSlop={8}
        style={{
          position: 'absolute',
          top: -6,
          right: -6,
          width: 28,
          height: 28,
          borderRadius: theme.radius.full,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.status.dangerText,
        }}
      >
        <X size={16} color={theme.color.text.inverse} strokeWidth={3} />
      </Pressable>
    </View>
  );
}
