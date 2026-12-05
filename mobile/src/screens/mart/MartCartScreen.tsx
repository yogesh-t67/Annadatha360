import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Truck } from 'lucide-react-native';

import { errorMessageKey } from '../../api/errorMessage';
import type { MartCartOut } from '../../api/types';
import { theme } from '../../theme';
import { Text } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { mart } from './martTheme';
import { MartButton, MartScreen, ProductPicture, QtyStepper, SummaryCard, useLang, useMartNav } from './martComponents';

async function loadCart(): Promise<MartCartOut> {
  await useMartStore.getState().reload();
  return useMartStore.getState().cart as MartCartOut;
}

function CartBody({ cart }: { cart: MartCartOut }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const setQty = useMartStore((s) => s.setQty);
  const remove = useMartStore((s) => s.remove);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function change(variantId: string, action: () => Promise<void>) {
    setBusy(variantId);
    setProblem(null);
    try {
      await action();
    } catch (e) {
      setProblem(
        (e as { code?: string }).code === 'insufficient_stock'
          ? t('mart.notEnoughStockShort', { defaultValue: 'There is not enough stock for that many.' })
          : t(errorMessageKey(e)),
      );
    } finally {
      setBusy(null);
    }
  }

  if (cart.items.length === 0) {
    return (
      <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
        <Text variant="h1" color={mart.color.forest}>
          {t('mart.cartEmpty', { defaultValue: 'Your cart is empty' })}
        </Text>
        <Text variant="body" color={mart.color.muted} align="center">
          {t('mart.cartEmptyHint', { defaultValue: 'Add seeds, fertilizers and pesticides to get started.' })}
        </Text>
        <MartButton tone="gold" label={t('mart.shopNow', { defaultValue: 'Shop now' })} onPress={() => nav.popToTop()} />
      </View>
    );
  }

  const blocked = cart.items.some((l) => !l.available);
  return (
    <>
      <Text variant="h1" color={mart.color.forest}>
        {t('mart.cartTitle', { defaultValue: 'Cart ({{n}})', n: cart.item_count })}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: mart.color.mint, borderRadius: mart.radius.tile, padding: theme.spacing.sm }}>
        <Truck size={22} color={mart.color.forest2} />
        <Text variant="body" style={{ flex: 1 }}>
          {t('mart.deliveryFeeLine', { defaultValue: 'Delivery {{fee}} per order · arrives in 2 to 3 days', fee: rupees(cart.delivery_fee) })}
        </Text>
      </View>
      {problem ? (
        <Text variant="body" color={theme.color.status.dangerText}>
          {problem}
        </Text>
      ) : null}
      <View style={[{ backgroundColor: mart.color.card, borderRadius: mart.radius.card, overflow: 'hidden' }, mart.shadow.card]}>
        {cart.items.map((line, index) => (
          <View key={line.variant_id} style={{ flexDirection: 'row', gap: theme.spacing.sm, padding: theme.spacing.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: mart.color.line }}>
            <ProductPicture image={line.image} category={line.category} organic={false} brand={line.brand} name={line.name} size={88} radius={16} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="label" numberOfLines={2}>
                {line.name}
              </Text>
              <Text variant="caption" color={mart.color.muted}>
                {packLabel(line.pack, lang)}
                {line.brand ? ` · ${line.brand}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <Text variant="h2" color={mart.color.forest}>
                  {rupees(line.line_total)}
                </Text>
                {line.mrp > line.unit_price ? (
                  <Text variant="caption" color={mart.color.muted} style={{ textDecorationLine: 'line-through' }}>
                    {rupees(line.mrp * line.quantity)}
                  </Text>
                ) : null}
              </View>
              {!line.available ? (
                <Text variant="caption" weight="bold" color={theme.color.status.dangerText}>
                  {line.stock > 0
                    ? t('mart.onlyLeftReduce', { defaultValue: 'Only {{n}} left. Please reduce the number.', n: line.stock })
                    : t('mart.notAvailable', { defaultValue: 'Not available now. Please remove it.' })}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                <QtyStepper qty={line.quantity} busy={busy === line.variant_id} onChange={(n) => change(line.variant_id, () => setQty(line.variant_id, n))} />
                <Pressable accessibilityRole="button" onPress={() => change(line.variant_id, () => remove(line.variant_id))} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text variant="label" color={mart.color.danger}>
                    {t('mart.remove', { defaultValue: 'Remove' })}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))}
      </View>
      <SummaryCard mrp={cart.mrp_total} save={cart.savings} delivery={cart.delivery_fee} total={cart.payable} count={cart.item_count} />
      {blocked ? (
        <View style={{ backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.md, padding: theme.spacing.sm }}>
          <Text variant="body" color={theme.color.status.warningText}>
            {t('mart.fixCartFirst', { defaultValue: 'Fix the items marked above before you order.' })}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** The cart, kept on the server: one list, the price for each item, and the total at the bottom where the thumb is. */
export function MartCartScreen() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const q = useMartQuery(loadCart, []);
  const cart = useMartStore((s) => s.cart);
  const ready = cart !== null && cart.items.length > 0 && cart.items.every((l) => l.available);

  const footer =
    cart && cart.items.length > 0 ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View>
          <Text variant="caption" color={mart.color.muted}>
            {t('mart.total', { defaultValue: 'Total' })}
          </Text>
          <Text variant="h2" color={mart.color.forest}>
            {rupees(cart.payable)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <MartButton tone="gold" label={t('mart.checkout', { defaultValue: 'Checkout' })} disabled={!ready} onPress={() => nav.navigate('MartCheckout')} />
        </View>
      </View>
    ) : undefined;

  return (
    <MartScreen showBack floatingCart={false} footer={footer}>
      <QueryState q={{ ...q, data: q.error ? null : cart }}>{(c) => <CartBody cart={c} />}</QueryState>
    </MartScreen>
  );
}
