import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Truck } from 'lucide-react-native';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { packLabel, productById, rupees, text } from './martData';
import { cartCount, cartTotals, useMartStore } from './martStore';
import { ProductImage, QtyStepper, SummaryCard, useLang, useMartNav } from './martComponents';

/** The cart: one list, the price for each item, and the total at the bottom where the thumb is. */
export function MartCartScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  const setQty = useMartStore((s) => s.setQty);
  const remove = useMartStore((s) => s.remove);
  const totals = cartTotals(cart);

  if (cart.length === 0) {
    return (
      <ScreenContainer showBack>
        <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
          <Text variant="h1">{t('mart.cartEmpty', { defaultValue: 'Your cart is empty' })}</Text>
          <Text variant="body" color={theme.color.text.muted} align="center">
            {t('mart.cartEmptyHint', { defaultValue: 'Add seeds, fertilizers and pesticides to get started.' })}
          </Text>
          <Button label={t('mart.shopNow', { defaultValue: 'Shop now' })} onPress={() => nav.popToTop()} />
        </View>
      </ScreenContainer>
    );
  }

  const freeAt = Math.max(0, 1500 - totals.pay);

  const footer = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <View>
        <Text variant="caption" color={theme.color.text.muted}>
          {t('mart.total', { defaultValue: 'Total' })}
        </Text>
        <Text variant="h2">{rupees(totals.total)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Button label={t('mart.checkout', { defaultValue: 'Checkout' })} onPress={() => nav.navigate('MartCheckout')} />
      </View>
    </View>
  );

  return (
    <ScreenContainer showBack footer={footer}>
      <Text variant="h1">{t('mart.cartTitle', { defaultValue: 'Cart ({{n}})', n: cartCount(cart) })}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.color.surface.brandSoft, borderRadius: theme.radius.md, padding: theme.spacing.sm }}>
        <Truck size={22} color={theme.color.surface.brandDeep} />
        <Text variant="body" style={{ flex: 1 }}>
          {t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}
        </Text>
      </View>
      <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.lg, overflow: 'hidden' }}>
        {cart.map((line, index) => {
          const p = productById(line.productId);
          const s = p.sizes[line.size];
          return (
            <View key={index} style={{ flexDirection: 'row', gap: theme.spacing.sm, padding: theme.spacing.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: theme.color.border.default }}>
              <ProductImage product={p} size={84} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="label" numberOfLines={2}>
                  {text(p, lang).name}
                </Text>
                <Text variant="caption" color={theme.color.text.muted}>
                  {packLabel(s.label, lang)} · {p.brand}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                  <Text variant="title">{rupees(s.price * line.qty)}</Text>
                  {s.mrp > s.price ? (
                    <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
                      {rupees(s.mrp * line.qty)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                  <QtyStepper qty={line.qty} onChange={(n) => setQty(index, n)} />
                  <Pressable accessibilityRole="button" onPress={() => remove(index)} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Text variant="label" color={theme.color.priceDown}>
                      {t('mart.remove', { defaultValue: 'Remove' })}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>
      <SummaryCard {...totals} count={cartCount(cart)} />
      {freeAt > 0 ? (
        <View style={{ backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.md, padding: theme.spacing.sm }}>
          <Text variant="body" color={theme.color.status.warningText}>
            {t('mart.freeDeliveryAt', { defaultValue: 'Add {{amount}} more for free delivery', amount: rupees(freeAt) })}
          </Text>
        </View>
      ) : null}
    </ScreenContainer>
  );
}
