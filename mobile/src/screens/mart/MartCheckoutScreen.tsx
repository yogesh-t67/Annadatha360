import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react-native';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Card, Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { rupees } from './martData';
import { cartCount, cartTotals, useMartStore } from './martStore';
import { SummaryCard, useMartNav } from './martComponents';

type Pay = 'upi' | 'card' | 'net' | 'cod';

const OPTIONS: { id: Pay; title: string; hint: string }[] = [
  { id: 'upi', title: 'UPI', hint: 'GPay, PhonePe, Paytm' },
  { id: 'card', title: 'Debit or credit card', hint: 'Secure payment through Razorpay' },
  { id: 'net', title: 'Net banking', hint: 'All major banks' },
  { id: 'cod', title: 'Cash on delivery', hint: 'To be decided: may be offered only for some orders' },
];

/** Address, delivery and payment on one page. This is a preview: no payment is taken and no order is created. */
export function MartCheckoutScreen() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  const clear = useMartStore((s) => s.clear);
  const [pay, setPay] = useState<Pay>('upi');
  const [placed, setPlaced] = useState<number | null>(null);
  const totals = cartTotals(cart);

  if (placed !== null) {
    return (
      <ScreenContainer>
        <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: theme.color.surface.brand, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={38} color={theme.color.text.inverse} strokeWidth={3} />
          </View>
          <Text variant="h1">{t('mart.orderPlaced', { defaultValue: 'Order placed' })}</Text>
          <Text variant="body" color={theme.color.text.muted} align="center">
            {t('mart.orderPlacedText', { defaultValue: 'Order AG-24-10482 · {{amount}}', amount: rupees(placed) })}
          </Text>
          <Text variant="caption" color={theme.color.text.muted} align="center">
            {t('mart.previewNote', { defaultValue: 'This is a preview. No payment was taken.' })}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs }}>
            <Button label={t('mart.trackOrder', { defaultValue: 'Track order' })} onPress={() => nav.replace('MartOrders')} />
            <Button variant="secondary" label={t('mart.keepShopping', { defaultValue: 'Keep shopping' })} onPress={() => nav.popToTop()} />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  const footer = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <View>
        <Text variant="caption" color={theme.color.text.muted}>
          {t('mart.toPay', { defaultValue: 'To pay' })}
        </Text>
        <Text variant="h2">{rupees(totals.total)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Button
          label={t('mart.placeOrder', { defaultValue: 'Place order' })}
          disabled={cart.length === 0}
          onPress={() => {
            setPlaced(totals.total);
            clear();
          }}
        />
      </View>
    </View>
  );

  return (
    <ScreenContainer showBack footer={footer}>
      <Text variant="h1">{t('mart.checkout', { defaultValue: 'Checkout' })}</Text>
      <SectionTitle>{t('mart.deliverToTitle', { defaultValue: 'Deliver to' })}</SectionTitle>
      <Card>
        <Text variant="bodyStrong">Ramesh Babu · 98765 43210</Text>
        <Text variant="caption" color={theme.color.text.secondary}>
          12-3 Main Road, Tenali{'\n'}Guntur, Andhra Pradesh 522001
        </Text>
        <Text variant="caption" weight="bold" color={theme.color.text.link}>
          {t('mart.change', { defaultValue: 'Change' })}
        </Text>
      </Card>

      <SectionTitle>{t('mart.deliveryTitle', { defaultValue: 'Delivery' })}</SectionTitle>
      <Card tone="soft">
        <Text variant="caption">{t('mart.twoDeliveries', { defaultValue: '2 deliveries: Annadata (Sat, 7 Dec) and the seller (Mon, 9 Dec)' })}</Text>
      </Card>

      <SectionTitle>{t('mart.payWith', { defaultValue: 'Pay with' })}</SectionTitle>
      <View style={{ gap: theme.spacing.xs }}>
        {OPTIONS.map((o) => {
          const on = pay === o.id;
          return (
            <Pressable
              key={o.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setPay(o.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, borderWidth: 1.5, borderColor: on ? theme.color.surface.brand : theme.color.border.default, backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base, borderRadius: theme.radius.md, padding: theme.spacing.sm }}
            >
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? theme.color.surface.brand : theme.color.border.strong, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.color.surface.brand }} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label">{t(`mart.pay.${o.id}`, { defaultValue: o.title })}</Text>
                <Text variant="caption" color={theme.color.text.muted}>
                  {t(`mart.pay.${o.id}Hint`, { defaultValue: o.hint })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <SummaryCard {...totals} count={cartCount(cart)} />
    </ScreenContainer>
  );
}
