import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Images,
  Lock,
  ScanSearch,
  ShoppingBag,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text, TextField } from '../../components/primitives';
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

const MAX_PHOTOS = 4;
const MAX_SIDE = 1600;
const UNITS: CropRecordUnit[] = ['kg', 'bag', 'litre', 'ml', 'g', 'packet'];
/** Tap-to-fill names, so most farmers don't have to type. */
const QUICK: Record<CropRecordKind, string[]> = {
  fertilizer: ['urea', 'dap', 'mop', 'npk102626', 'npk2020', 'ssp', 'zinc', 'gypsum', 'neemCake', 'compost'],
  disease: ['blast', 'leafSpot', 'stemBorer', 'suckingPests', 'bollworm', 'wilt', 'rootRot', 'yellowing'],
};

async function shrink(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) {
    ctx.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const saved = await (await ctx.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return saved.uri;
}

/** Add a fertiliser or a problem to the crop history (no recordId), or edit / delete one. */
export function CropRecordEditScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { params } = useRoute<RouteProp<FeatureStackParamList, 'CropRecordEdit'>>();
  const kind = params.kind;
  const recordId = params.recordId;
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);

  const [record, setRecord] = useState<CropRecordOut | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [farmId, setFarmId] = useState<string | null>(activeFarmId);
  const [day, setDay] = useState(today());
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<CropRecordUnit | null>(kind === 'fertilizer' ? 'bag' : null);
  const [treatment, setTreatment] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<CropPhotoOut[]>([]);
  const [newPhotos, setNewPhotos] = useState<string[]>([]);
  const [purchases, setPurchases] = useState<ShopPurchaseOut[]>([]);
  const [purchase, setPurchase] = useState<ShopPurchaseOut | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ path?: string; uri?: string } | null>(null);
  const [denied, setDenied] = useState(false);

  const editing = recordId !== undefined;
  const locked = record?.verified || purchase !== null; // a shop purchase's name comes from the order

  function fill(r: CropRecordOut) {
    setRecord(r);
    setFarmId(r.field_id ? (farms.find((f) => f.serverId === r.field_id)?.id ?? null) : null);
    setDay(r.happened_on);
    setName(r.name);
    setQuantity(r.quantity ? String(Number(r.quantity)) : '');
    setUnit(r.unit);
    setTreatment(r.treatment ?? '');
    setNotes(r.notes ?? '');
    setPhotos(r.photos);
  }

  function load() {
    if (editing) {
      getCropRecord(recordId)
        .then(fill)
        .catch((e) => setLoadingKey(errorMessageKey(e)));
    } else if (kind === 'fertilizer') {
      getShopPurchases()
        .then(setPurchases)
        .catch(() => undefined); // the purchases list is optional: no error for it
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId]);

  function pickPurchase(p: ShopPurchaseOut | null) {
    setPurchase(p);
    setNameError(null);
    if (p) {
      setName(`${p.name} (${p.pack_size})`);
      setQuantity(String(p.quantity));
      setUnit('packet');
    } else {
      setName('');
      setQuantity('');
      setUnit('bag');
    }
  }

  async function addPhoto(source: 'camera' | 'gallery') {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setDenied(true);
        return;
      }
    }
    setDenied(false);
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    let uri = result.assets[0].uri;
    try {
      uri = await shrink(result.assets[0]);
    } catch {
      // resizing failed: send the original, the server shrinks it anyway
    }
    setNewPhotos((p) => [...p, uri]);
  }

  function removeSavedPhoto(photo: CropPhotoOut) {
    Alert.alert(t('history.removePhotoTitle'), '', [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.remove'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCropPhoto(photo.id);
            setPhotos((p) => p.filter((x) => x.id !== photo.id));
          } catch (e) {
            setErrorKey(errorMessageKey(e));
          }
        },
      },
    ]);
  }

  async function save() {
    if (!name.trim()) {
      setNameError(t(kind === 'fertilizer' ? 'history.nameNeededFertilizer' : 'history.nameNeededDisease'));
      return;
    }
    const farm = farms.find((f) => f.id === farmId);
    const qty = quantity.trim().replace(',', '.');
    if (qty && !(Number(qty) > 0)) {
      setErrorKey('history.badQuantity');
      return;
    }
    setSaving(true);
    setErrorKey(null);
    const fields = {
      happened_on: day,
      field_id: farm?.serverId ?? null,
      name: locked ? undefined : name.trim(),
      quantity: qty || null,
      unit: qty ? unit : null,
      treatment: kind === 'disease' ? treatment.trim() || null : undefined,
      notes: notes.trim() || null,
    };
    try {
      if (editing) {
        await updateCropRecord(recordId, fields);
        for (const uri of newPhotos) await addCropRecordPhoto(recordId, uri);
      } else {
        await createCropRecord(
          kind,
          {
            ...fields,
            name: purchase ? undefined : name.trim(),
            // A farm not saved on the server yet: at least its crop.
            crop_code: farm && !farm.serverId ? farm.crop : undefined,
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
    Alert.alert(t('history.deleteTitle'), t('history.deleteBody'), [
      { text: t('history.cancel'), style: 'cancel' },
      {
        text: t('history.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCropRecord(recordId!);
            navigation.goBack();
          } catch (e) {
            setErrorKey(errorMessageKey(e));
          }
        },
      },
    ]);
  }

  const title = t(`history.${editing ? 'edit' : 'add'}.${kind}`);

  if (editing && !record) {
    return (
      <ScreenContainer showBack>
        <Text variant="h1">{title}</Text>
        {loadingKey ? (
          <Notice
            icon={TriangleAlert}
            message={t(loadingKey)}
            onRetry={() => {
              setLoadingKey(null);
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

  return (
    <ScreenContainer showBack>
      <Text variant="h1">{title}</Text>

      {record?.source === 'diagnosis' ? <Notice icon={ScanSearch} message={t('history.fromDiagnosisHint')} /> : null}

      {/* Bought in the app's shop: one tap makes a verified entry */}
      {!editing && purchases.length > 0 ? (
        <Card tone="soft" style={{ gap: theme.spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <ShoppingBag size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {t('history.fromShop')}
            </Text>
          </View>
          <Text variant="caption" color={theme.color.text.muted}>
            {t('history.fromShopHint')}
          </Text>
          {purchases.map((p) => {
            const on = purchase?.order_item_id === p.order_item_id;
            return (
              <Pressable
                key={p.order_item_id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => pickPurchase(on ? null : p)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.sm,
                  minHeight: theme.touchTarget.row,
                  paddingHorizontal: theme.spacing.sm,
                  borderRadius: theme.radius.md,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                  backgroundColor: theme.color.surface.base,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={2}>{`${p.name} (${p.pack_size})`}</Text>
                  <Text variant="caption" color={theme.color.text.muted}>
                    {`× ${p.quantity} · ${formatDay(p.ordered_on, t)}`}
                  </Text>
                </View>
                {on ? <Check size={theme.iconSize.row} color={theme.color.surface.brand} strokeWidth={2.5} /> : null}
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      {/* What */}
      {locked ? (
        <View style={{ gap: theme.spacing.xxs }}>
          <Text variant="label" weight="bold">
            {t('history.fertilizerName')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {name}
            </Text>
            <BadgeCheck size={theme.iconSize.row} color={theme.color.status.successText} strokeWidth={2.5} />
          </View>
          <Text variant="caption" color={theme.color.status.successText}>
            {t('history.verifiedHint')}
          </Text>
        </View>
      ) : (
        <View style={{ gap: theme.spacing.xs }}>
          <TextField
            label={t(kind === 'fertilizer' ? 'history.fertilizerName' : 'history.diseaseName')}
            required
            value={name}
            onChangeText={(v) => {
              setName(v);
              setNameError(null);
            }}
            maxLength={120}
            error={nameError}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {QUICK[kind].map((key) => {
              const label = t(`history.quick.${key}`);
              const on = name.trim() === label;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setName(label);
                    setNameError(null);
                  }}
                  style={{
                    minHeight: 36,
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
        </View>
      )}

      {/* Which farm */}
      <SelectField
        label={t('history.farm')}
        value={farmId}
        placeholder={t('history.chooseFarm')}
        options={farms.map((f) => ({
          value: f.id,
          label: `${farmName(farms, f, t)} · ${t(`crops.${f.crop}`)}`,
          image: cropImages[f.crop],
        }))}
        onChange={setFarmId}
      />

      {/* When */}
      <View style={{ gap: theme.spacing.xs }}>
        <Text variant="label" weight="bold">
          {t(kind === 'fertilizer' ? 'history.whenUsed' : 'history.whenSeen')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <StepButton icon={ChevronLeft} label={t('history.dayEarlier')} onPress={() => setDay(addDays(day, -1))} />
          <Text variant="bodyStrong" align="center" style={{ flex: 1 }}>
            {formatDay(day, t)}
          </Text>
          <StepButton
            icon={ChevronRight}
            label={t('history.dayLater')}
            disabled={day >= today()}
            onPress={() => setDay(addDays(day, 1))}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {[0, -1, -7, -30].map((n) => {
            const d = addDays(today(), n);
            const on = d === day;
            return (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setDay(d)}
                style={{
                  flex: 1,
                  minHeight: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: theme.radius.full,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                  backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
                }}
              >
                <Text variant="caption" weight="bold" numberOfLines={1}>
                  {t(`history.ago.${n}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* How much */}
      {kind === 'fertilizer' ? (
        <View style={{ gap: theme.spacing.xs }}>
          <TextField
            label={t('history.quantity')}
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
            maxLength={8}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {UNITS.map((u) => {
              const on = unit === u;
              return (
                <Pressable
                  key={u}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setUnit(u)}
                  style={{
                    minHeight: 36,
                    minWidth: 56,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: theme.spacing.sm,
                    borderRadius: theme.radius.full,
                    borderWidth: on ? 2 : 1,
                    borderColor: on ? theme.color.surface.brand : theme.color.border.default,
                    backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
                  }}
                >
                  <Text variant="caption" weight="bold">
                    {t(`history.unit.${u}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <TextField
          label={t('history.treatmentQuestion')}
          value={treatment}
          onChangeText={setTreatment}
          multiline
          maxLength={1000}
        />
      )}

      <TextField label={t('history.notes')} value={notes} onChangeText={setNotes} multiline maxLength={1000} />

      {/* Photos */}
      <View style={{ gap: theme.spacing.xs }}>
        <Text variant="label" weight="bold">
          {t('history.photos', { count: photoCount, max: MAX_PHOTOS })}
        </Text>
        <Text variant="caption" color={theme.color.text.muted}>
          {t(kind === 'fertilizer' ? 'history.photoHintFertilizer' : 'history.photoHintDisease')}
        </Text>
        {photoCount > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {photos.map((p) => (
              <PhotoTile key={p.id} onView={() => setViewing({ path: p.url })} onRemove={() => removeSavedPhoto(p)}>
                <AuthImage path={p.thumb_url} style={{ width: 76, height: 76, borderRadius: theme.radius.md }} />
              </PhotoTile>
            ))}
            {newPhotos.map((uri) => (
              <PhotoTile
                key={uri}
                onView={() => setViewing({ uri })}
                onRemove={() => setNewPhotos((p) => p.filter((x) => x !== uri))}
              >
                <Image
                  source={{ uri }}
                  accessibilityIgnoresInvertColors
                  style={{ width: 76, height: 76, borderRadius: theme.radius.md }}
                />
              </PhotoTile>
            ))}
          </View>
        ) : null}
        {photoCount < MAX_PHOTOS ? (
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Button label={t('diagnosis.openCamera')} icon={Camera} variant="soft" compact onPress={() => addPhoto('camera')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label={t('diagnosis.gallery')} icon={Images} variant="soft" compact onPress={() => addPhoto('gallery')} />
            </View>
          </View>
        ) : null}
        {denied ? <Notice icon={Lock} message={t('diagnosis.cameraDenied')} /> : null}
      </View>

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}

      <Button label={t('history.save')} icon={Check} loading={saving} disabled={saving} onPress={save} />
      {editing ? (
        <Button label={t('history.delete')} icon={Trash2} variant="secondary" disabled={saving} onPress={confirmDelete} />
      ) : null}

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.close')}
          onPress={() => setViewing(null)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', padding: theme.spacing.sm }}
        >
          {viewing?.path ? <AuthImage path={viewing.path} resizeMode="contain" style={{ width: '100%', height: '80%', backgroundColor: 'transparent' }} /> : null}
          {viewing?.uri ? (
            <Image source={{ uri: viewing.uri }} resizeMode="contain" style={{ width: '100%', height: '80%' }} />
          ) : null}
          <View style={{ position: 'absolute', top: theme.spacing.xl, right: theme.spacing.md }}>
            <X size={32} color={theme.color.text.inverse} strokeWidth={2.5} />
          </View>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

function StepButton({
  icon: Icon,
  label,
  onPress,
  disabled,
}: {
  icon: typeof ChevronLeft;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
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
          top: -8,
          right: -8,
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
