import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react-native';

import { devCompleteMartPayment, placeMartOrder } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartOrderOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Card, Text, TextField } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { rupees } from './martData';
import { useMartStore } from './martStore';
import { SummaryCard, useMartNav } from './martComponents';
import { QueryState, useMartQuery } from './martHooks';

type Pay = 'online' | 'cod';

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
  const [pay, setPay] = useState<Pay>('online');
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
        pay,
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
      if (code.startsWith('cod_')) {
        setPay('online');
        setError(t('mart.codUnavailable', { defaultValue: 'Cash on delivery is not available for this order. Please pay online.' }));
      } else if (code === 'cart_unavailable' || code === 'insufficient_stock') {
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
      <ScreenContainer>
        <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: waiting ? theme.color.status.warningDot : theme.color.surface.brand, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={44} color={theme.color.text.inverse} strokeWidth={3} />
          </View>
          <Text variant="h1">{t('mart.orderPlaced', { defaultValue: 'Order placed' })}</Text>
          <Text variant="body" color={theme.color.text.muted} align="center">
            {t('mart.orderPlacedText', { defaultValue: 'Order {{id}} · {{amount}}', id: `AG-${placed.id}`, amount: rupees(placed.total) })}
          </Text>
          <Text variant="caption" color={waiting ? theme.color.status.warningText : theme.color.text.muted} align="center">
            {waiting
              ? t('mart.payLater', { defaultValue: 'Online payment will be available in the store release of this app. Your order is held for 30 minutes.' })
              : placed.payment_method === 'cod'
                ? t('mart.payOnDelivery', { defaultValue: 'You pay when the order arrives.' })
                : t('mart.paymentDone', { defaultValue: 'Payment received.' })}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs }}>
            <Button label={t('mart.trackOrder', { defaultValue: 'Track order' })} onPress={() => nav.replace('MartOrders')} />
            <Button variant="secondary" label={t('mart.keepShopping', { defaultValue: 'Keep shopping' })} onPress={() => nav.popToTop()} />
          </View>
        </View>
      </ScreenContainer>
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
          <Text variant="caption" color={theme.color.text.muted}>
            {t('mart.toPay', { defaultValue: 'To pay' })}
          </Text>
          <Text variant="h2">{rupees(cart.total)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('mart.placeOrder', { defaultValue: 'Place order' })} disabled={!ready || !valid} loading={busy} onPress={place} />
        </View>
      </View>
    </View>
  ) : undefined;

  const options: { id: Pay; title: string; hint: string }[] = [
    { id: 'online', title: t('mart.pay.online', { defaultValue: 'Pay online' }), hint: t('mart.pay.onlineHint', { defaultValue: 'UPI, card or net banking, secure through Razorpay' }) },
    { id: 'cod', title: t('mart.pay.cod', { defaultValue: 'Cash on delivery' }), hint: t('mart.pay.codHint', { defaultValue: 'Pay when the order arrives. May be offered only for smaller orders.' }) },
  ];

  return (
    <ScreenContainer showBack footer={footer}>
      <Text variant="h1">{t('mart.checkout', { defaultValue: 'Checkout' })}</Text>
      <QueryState q={{ ...q, data: q.error ? null : cart && q.data ? true : null }}>
        {() => (
          <>
            <SectionTitle>{t('mart.deliverToTitle', { defaultValue: 'Deliver to' })}</SectionTitle>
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
              <Text variant="body">{t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}</Text>
            </Card>

            <SectionTitle>{t('mart.payWith', { defaultValue: 'Pay with' })}</SectionTitle>
            <View style={{ gap: theme.spacing.xs }}>
              {options.map((o) => {
                const on = pay === o.id;
                return (
                  <Pressable
                    key={o.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => setPay(o.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, minHeight: 64, borderWidth: 2, borderColor: on ? theme.color.surface.brand : theme.color.border.default, backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base, borderRadius: theme.radius.lg, padding: theme.spacing.sm }}
                  >
                    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? theme.color.surface.brand : theme.color.border.strong, alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.color.surface.brand }} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="label">{o.title}</Text>
                      <Text variant="caption" color={theme.color.text.muted}>
                        {o.hint}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {cart ? <SummaryCard mrp={cart.mrp_total} save={cart.savings} delivery={0} total={cart.total} count={cart.item_count} /> : null}
          </>
        )}
      </QueryState>
    </ScreenContainer>
  );
}
