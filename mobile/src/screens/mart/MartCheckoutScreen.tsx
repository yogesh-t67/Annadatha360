import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Clock, Lock } from 'lucide-react-native';
import { placeLine } from '../../data/placeLine';

import { devCompleteMartPayment, placeMartOrder } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartOrderOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { useMartStore } from './martStore';
import { Bill, C, MartScreen, Panel, ProductPicture, R, TotalAndAction, useLang, useMartNav } from './martUi';
import { QueryState, useMartQuery } from './martHooks';

/** Address, payment and the bill on one page. The address starts from the farmer's profile. */
export function MartCheckoutScreen() {
  const { t, i18n } = useTranslation();
  const nav = useMartNav();
  const lang = useLang();
  const farm = useFarmStore();
  const cart = useMartStore((s) => s.cart);
  const reload = useMartStore((s) => s.reload);
  const q = useMartQuery(async () => {
    await reload();
    return true;
  }, []);

  const districtEn = i18n.t(`districts.${farm.district}`, { lng: 'en', defaultValue: farm.district });
  const [name, setName] = useState(farm.name);
  const [phone, setPhone] = useState(farm.phone);
  const [line1, setLine1] = useState(placeLine([farm.village, farm.mandal]));
  const [pincode, setPincode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<MartOrderOut | null>(null);

  const valid = name.trim().length > 0 && phone.trim().length >= 10 && line1.trim().length > 0 && /^[1-9]\d{5}$/.test(pincode);

  async function place() {
    setBusy(true);
    setError(null);
    try {
      let order = await placeMartOrder(
        {
          name: name.trim(),
          phone: phone.trim(),
          line1: line1.trim(),
          village: farm.village || null,
          mandal: farm.mandal || null,
          district: districtEn,
          state: farm.region === 'ts' ? 'TG' : 'AP',
          pincode,
        },
        'online', // cash on delivery is switched off for now
      );
      // The development server pretends the farmer paid. Real Razorpay needs a native SDK that this app
      // build does not have yet, so with a real gateway the order waits for payment.
      if (order.status === 'pending_payment' && order.payment?.provider === 'fake') {
        order = await devCompleteMartPayment(order.id).catch(() => order);
      }
      await reload().catch(() => undefined);
      setPlaced(order);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setError(code === 'cart_unavailable' || code === 'insufficient_stock' ? t('shop.cartChanged') : t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  }

  if (placed) {
    const waiting = placed.status === 'pending_payment';
    const Icon = waiting ? Clock : Check;
    return (
      <MartScreen cartBar={false}>
        <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: waiting ? C.status.warningBg : C.surface.brand }}>
            <Icon size={48} color={waiting ? C.status.warningText : C.text.inverse} strokeWidth={3} />
          </View>
          <Text variant="h1">{t('shop.orderPlaced')}</Text>
          <Text variant="body" color={C.text.muted} align="center">
            {t('shop.orderPlacedText', { id: `AG-${placed.id}`, amount: rupees(placed.total) })}
          </Text>
          <Text variant="body" color={waiting ? C.status.warningText : C.text.secondary} align="center">
            {waiting ? t('shop.payLater') : t('shop.paymentDone')}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs, marginTop: theme.spacing.sm }}>
            <Button label={t('shop.trackOrder')} onPress={() => nav.replace('MartOrders')} />
            <Button label={t('shop.keepShopping')} variant="secondary" onPress={() => nav.popToTop()} />
          </View>
        </View>
      </MartScreen>
    );
  }

  const ready = cart !== null && cart.items.length > 0 && cart.items.every((l) => l.available);
  const footer = cart ? (
    <>
      {error ? (
        <Text variant="body" color={C.status.dangerText}>
          {error}
        </Text>
      ) : !valid ? (
        <Text variant="caption" color={C.text.muted}>
          {t('shop.fillAddress')}
        </Text>
      ) : null}
      <TotalAndAction label={t('shop.toPay')} amount={cart.payable}>
        <Button label={t('shop.placeOrder')} icon={Lock} disabled={!ready || !valid} loading={busy} onPress={place} />
      </TotalAndAction>
    </>
  ) : undefined;

  return (
    <MartScreen showBack cartBar={false} footer={footer}>
      <Text variant="h1" accessibilityRole="header">
        {t('shop.checkout')}
      </Text>
      <QueryState q={{ ...q, data: q.error ? null : cart && q.data ? true : null }}>
        {() => (
          <>
            {cart && cart.items.length > 0 ? (
              <Panel title={t('shop.yourItems', { count: cart.item_count })}>
                {cart.items.map((l) => (
                  <View key={l.variant_id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                    <ProductPicture image={l.image} category={l.category} organic={false} brand={l.brand} name={l.name} size={48} />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {l.name}
                      </Text>
                      <Text variant="caption" color={C.text.muted}>
                        {`${packLabel(l.pack, lang)} × ${l.quantity}`}
                      </Text>
                    </View>
                    <Text variant="bodyStrong">{rupees(l.line_total)}</Text>
                  </View>
                ))}
              </Panel>
            ) : null}
            <Panel title={t('shop.deliverTo')}>
              <TextField label={t('shop.addrName')} value={name} onChangeText={setName} autoComplete="name" />
              <TextField label={t('shop.addrPhone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
              <TextField label={t('shop.addrLine')} value={line1} onChangeText={setLine1} />
              <TextField
                label={t('shop.addrPincode')}
                required
                value={pincode}
                onChangeText={(v) => setPincode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
              />
              <Text variant="caption" color={C.text.muted}>
                {districtEn}, {farm.region === 'ts' ? 'Telangana' : 'Andhra Pradesh'}
              </Text>
            </Panel>

            <Panel title={t('shop.payWith')}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, borderWidth: 2, borderColor: C.surface.brand, backgroundColor: C.surface.brandSoft, borderRadius: R.tile, padding: theme.spacing.sm }}>
                <Lock size={22} color={C.surface.brandDeep} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{t('shop.payOnline')}</Text>
                  <Text variant="caption" color={C.text.muted}>
                    {t('shop.payOnlineHint')}
                  </Text>
                </View>
              </View>
            </Panel>
            {cart ? <Bill mrp={cart.mrp_total} save={cart.savings} delivery={cart.delivery_fee} total={cart.payable} count={cart.item_count} /> : null}
          </>
        )}
      </QueryState>
    </MartScreen>
  );
}
