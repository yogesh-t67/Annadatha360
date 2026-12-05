import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Lock } from 'lucide-react-native';

import { devCompleteMartPayment, placeMartOrder } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartOrderOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { Card, Text, TextField } from '../../components/primitives';
import { rupees } from './martData';
import { useMartStore } from './martStore';
import { mart } from './martTheme';
import { MartButton, MartScreen, SectionHeader, SummaryCard, useMartNav } from './martComponents';
import { QueryState, useMartQuery } from './martHooks';

/** Address, delivery and payment on one page. The address starts from the farmer's profile. */
export function MartCheckoutScreen() {
  const { t, i18n } = useTranslation();
  const nav = useMartNav();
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
  const [line1, setLine1] = useState([farm.village, farm.mandal].filter(Boolean).join(', '));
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
      if (code === 'cart_unavailable' || code === 'insufficient_stock') {
        setError(t('mart.cartChanged', { defaultValue: 'Some items changed or are not delivered to your district. Please check your cart.' }));
      } else {
        setError(t(errorMessageKey(e)));
      }
    } finally {
      setBusy(false);
    }
  }

  if (placed) {
    const waiting = placed.status === 'pending_payment';
    return (
      <MartScreen floatingCart={false}>
        <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
          <View style={[{ width: 88, height: 88, borderRadius: 44, backgroundColor: waiting ? mart.color.gold : mart.color.forest, alignItems: 'center', justifyContent: 'center' }, mart.shadow.float]}>
            <Check size={46} color={waiting ? '#1d1405' : mart.color.onDark} strokeWidth={3} />
          </View>
          <Text variant="h1" color={mart.color.forest}>
            {t('mart.orderPlaced', { defaultValue: 'Order placed' })}
          </Text>
          <Text variant="body" color={mart.color.muted} align="center">
            {t('mart.orderPlacedText', { defaultValue: 'Order {{id}} · {{amount}}', id: `AG-${placed.id}`, amount: rupees(placed.total) })}
          </Text>
          <Text variant="caption" color={mart.color.muted} align="center">
            {t('mart.includesDelivery', { defaultValue: 'Includes {{fee}} delivery', fee: rupees(placed.delivery_fee) })}
          </Text>
          <Text variant="caption" color={waiting ? mart.color.goldDeep : mart.color.muted} align="center">
            {waiting
              ? t('mart.payLater', { defaultValue: 'Online payment will be available in the store release of this app. Your order is held for 30 minutes.' })
              : placed.payment_method === 'cod'
                ? t('mart.payOnDelivery', { defaultValue: 'You pay when the order arrives.' })
                : t('mart.paymentDone', { defaultValue: 'Payment received.' })}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs }}>
            <MartButton tone="forest" label={t('mart.trackOrder', { defaultValue: 'Track order' })} onPress={() => nav.replace('MartOrders')} />
            <MartButton tone="outline" label={t('mart.keepShopping', { defaultValue: 'Keep shopping' })} onPress={() => nav.popToTop()} />
          </View>
        </View>
      </MartScreen>
    );
  }

  const ready = cart !== null && cart.items.length > 0 && cart.items.every((l) => l.available);
  const footer = cart ? (
    <View style={{ gap: theme.spacing.xs }}>
      {error ? (
        <Text variant="body" color={theme.color.status.dangerText}>
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View>
          <Text variant="caption" color={mart.color.muted}>
            {t('mart.toPay', { defaultValue: 'To pay' })}
          </Text>
          <Text variant="h2" color={mart.color.forest}>
            {rupees(cart.payable)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <MartButton tone="gold" label={t('mart.placeOrder', { defaultValue: 'Place order' })} disabled={!ready || !valid} loading={busy} onPress={place} />
        </View>
      </View>
    </View>
  ) : undefined;

  return (
    <MartScreen showBack floatingCart={false} footer={footer}>
      <Text variant="h1" color={mart.color.forest}>
        {t('mart.checkout', { defaultValue: 'Checkout' })}
      </Text>
      <QueryState q={{ ...q, data: q.error ? null : cart && q.data ? true : null }}>
        {() => (
          <>
            <SectionHeader title={t('mart.deliverToTitle', { defaultValue: 'Deliver to' })} />
            <Card>
              <TextField label={t('mart.addrName', { defaultValue: 'Name' })} value={name} onChangeText={setName} autoComplete="name" />
              <TextField label={t('mart.addrPhone', { defaultValue: 'Mobile number' })} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
              <TextField label={t('mart.addrLine', { defaultValue: 'House, village, mandal' })} value={line1} onChangeText={setLine1} />
              <TextField
                label={t('mart.addrPincode', { defaultValue: 'Pincode' })}
                required
                value={pincode}
                onChangeText={(v) => setPincode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
              />
              <Text variant="caption" color={theme.color.text.muted}>
                {districtEn}, {farm.region === 'ts' ? 'Telangana' : 'Andhra Pradesh'}
              </Text>
            </Card>

            <Card tone="soft">
              <Text variant="body">
                {cart
                  ? t('mart.deliveryFeeLine', { defaultValue: 'Delivery {{fee}} per order · arrives in 2 to 3 days', fee: rupees(cart.delivery_fee) })
                  : t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}
              </Text>
            </Card>

            <SectionHeader title={t('mart.payWith', { defaultValue: 'Pay with' })} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, minHeight: 68, borderWidth: 2, borderColor: mart.color.forest, backgroundColor: mart.color.mint, borderRadius: mart.radius.card, padding: theme.spacing.sm }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: mart.color.forest, alignItems: 'center', justifyContent: 'center' }}>
                <Lock size={20} color={mart.color.onDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label">{t('mart.pay.online', { defaultValue: 'Pay online' })}</Text>
                <Text variant="caption" color={mart.color.muted}>
                  {t('mart.pay.onlineHint', { defaultValue: 'UPI, card or net banking, secure through Razorpay' })}
                </Text>
              </View>
            </View>
            {cart ? <SummaryCard mrp={cart.mrp_total} save={cart.savings} delivery={cart.delivery_fee} total={cart.payable} count={cart.item_count} /> : null}
          </>
        )}
      </QueryState>
    </MartScreen>
  );
}
