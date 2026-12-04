import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { productById, rupees } from './martData';
import { cartCount, cartTotals, useMartStore } from './martStore';
import { ProductPicture, QtyStepper, SummaryCard, useMartNav } from './martComponents';

/** The cart, split by who delivers, so each group shows its own delivery date. */
export function MartCartScreen() {
  const { t } = useTranslation();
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

  const groups = [
    { by: 'annadata' as const, label: t('mart.groupAnnadata', { defaultValue: 'Delivered by Annadata · Sat, 7 Dec' }) },
    { by: 'vendor' as const, label: t('mart.groupSeller', { defaultValue: 'Delivered by the seller · Mon, 9 Dec' }) },
  ];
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
      {groups.map((g) => {
        const rows = cart.map((line, index) => ({ line, index })).filter(({ line }) => productById(line.productId).deliveredBy === g.by);
        if (rows.length === 0) return null;
        return (
          <View key={g.by} style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.md, overflow: 'hidden' }}>
            <View style={{ backgroundColor: theme.color.surface.canvas, padding: theme.spacing.xs }}>
              <Text variant="caption" weight="bold">
                {g.label}
              </Text>
            </View>
            {rows.map(({ line, index }) => {
              const p = productById(line.productId);
              const s = p.sizes[line.size];
              return (
                <View key={index} style={{ flexDirection: 'row', gap: theme.spacing.sm, padding: theme.spacing.sm, borderTopWidth: 1, borderTopColor: theme.color.border.default }}>
                  <ProductPicture product={p} size={64} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="label" numberOfLines={2}>
                      {p.name}
                    </Text>
                    <Text variant="caption" color={theme.color.text.muted}>
                      {s.label} · {p.brand}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                        <Text variant="bodyStrong">{rupees(s.price * line.qty)}</Text>
                        {s.mrp > s.price ? (
                          <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
                            {rupees(s.mrp * line.qty)}
                          </Text>
                        ) : null}
                      </View>
                      <QtyStepper qty={line.qty} onChange={(n) => setQty(index, n)} />
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => remove(index)} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
                      <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'underline' }}>
                        {t('mart.remove', { defaultValue: 'Remove' })}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        );
      })}
      <SummaryCard {...totals} count={cartCount(cart)} />
      {freeAt > 0 ? (
        <View style={{ backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.sm, padding: theme.spacing.xs }}>
          <Text variant="caption" color={theme.color.status.warningText}>
            {t('mart.freeDeliveryAt', { defaultValue: 'Add {{amount}} more for free delivery', amount: rupees(freeAt) })}
          </Text>
        </View>
      ) : null}
    </ScreenContainer>
  );
}
