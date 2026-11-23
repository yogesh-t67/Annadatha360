import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { HandCoins, ShieldCheck, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { createListing } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { SaleUnit } from '../../api/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import type { FeatureStackParamList } from '../../navigation/types';
import { addDays, formatDay, today } from '../history/historyFormat';

const UNITS: SaleUnit[] = ['quintal', 'kg'];
/** Ready to sell: today, or in a few days. */
const READY_IN = [0, 7, 15, 30];

/** "12,5" / "12.5" → 12.5; not a number above 0 → undefined. */
function toNumber(text: string): number | undefined {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** "Sell this crop": how much, when it is ready, the price wanted (optional). Buyers then send offers. */
export function SellCropScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const { params } = useRoute<RouteProp<FeatureStackParamList, 'SellCrop'>>();

  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<SaleUnit>('quintal');
  const [readyIn, setReadyIn] = useState(0);
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const qty = toNumber(quantity);
  const asking = toNumber(price);

  function submit() {
    if (!qty) return;
    setBusy(true);
    setErrorKey(null);
    createListing({
      plan_id: params.planId,
      quantity: Math.round(qty * 100) / 100,
      unit,
      ready_on: addDays(today(), readyIn),
      asking_price: asking,
      notes: notes.trim() || undefined,
    })
      .then(() => navigation.replace('MySales'))
      .catch((e) => {
        setErrorKey(errorMessageKey(e));
        setBusy(false);
      });
  }

  return (
    <ScreenContainer showBack>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        {params.cropCode ? <CropImage code={params.cropCode} size={48} /> : <HandCoins size={40} color={theme.color.surface.brandDeep} />}
        <Text variant="h1" style={{ flex: 1 }}>
          {params.cropCode ? t('sell.titleCrop', { crop: t(`crops.${params.cropCode}`) }) : t('sell.title')}
        </Text>
      </View>

      {/* How much */}
      <Field title={t('sell.quantity')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <TextField value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" maxLength={10} placeholder="0" />
          </View>
          {UNITS.map((u) => (
            <Chip key={u} label={t(`history.unit.${u}`)} on={unit === u} onPress={() => setUnit(u)} />
          ))}
        </View>
      </Field>

      {/* When */}
      <Field title={t('sell.readyOn')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
          {READY_IN.map((d) => (
            <Chip
              key={d}
              label={d === 0 ? t('history.today') : t('sell.inDays', { n: d })}
              on={readyIn === d}
              onPress={() => setReadyIn(d)}
            />
          ))}
        </View>
        {readyIn > 0 ? (
          <Text variant="caption" color={theme.color.text.muted}>
            {formatDay(addDays(today(), readyIn), t)}
          </Text>
        ) : null}
      </Field>

      {/* Price (optional) */}
      <Field title={t('sell.price', { unit: t(`history.unit.${unit}`) })}>
        <TextField value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={9} placeholder="₹" />
      </Field>

      <Field title={t('history.notes')}>
        <TextField value={notes} onChangeText={setNotes} placeholder={t('sell.notesPlaceholder')} multiline maxLength={500} />
      </Field>

      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xs }}>
        <ShieldCheck size={18} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
        <Text variant="caption" color={theme.color.text.secondary} style={{ flex: 1 }}>
          {t('sell.consent')}
        </Text>
      </View>

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}
      <Button label={t('sell.submit')} icon={HandCoins} loading={busy} disabled={!qty} onPress={submit} />
    </ScreenContainer>
  );
}

function Field({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text variant="label" weight="bold">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minHeight: theme.touchTarget.minimum,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.sm,
        borderRadius: theme.radius.full,
        borderWidth: on ? 2 : 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
      }}
    >
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}
