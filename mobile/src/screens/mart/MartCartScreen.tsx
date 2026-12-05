import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ShoppingCart, Trash2, Truck } from 'lucide-react-native';

import { errorMessageKey } from '../../api/errorMessage';
import type { MartCartOut } from '../../api/types';
import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { Bill, C, MartScreen, ProductPicture, QtyStepper, R, shadow, useLang, useMartNav } from './martUi';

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
      setProblem((e as { code?: string }).code === 'insufficient_stock' ? t('shop.notEnoughStock') : t(errorMessageKey(e)));
    } finally {
      setBusy(null);
    }
  }

  if (cart.items.length === 0) {
    return (
      <View style={{ alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.xl }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface.brandSoft }}>
          <ShoppingCart size={44} color={C.surface.brandDeep} />
        </View>
        <Text variant="h1">{t('shop.cartEmpty')}</Text>
        <Text variant="body" color={C.text.muted} align="center">
          {t('shop.cartEmptyHint')}
        </Text>
        <Button label={t('shop.startShopping')} onPress={() => nav.popToTop()} />
      </View>
    );
  }

  const blocked = cart.items.some((l) => !l.available);
  return (
    <>
      <Text variant="h1" accessibilityRole="header">
        {t('shop.cartTitle', { count: cart.item_count })}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surface.brandSoft, borderRadius: R.tile, padding: theme.spacing.sm }}>
        <Truck size={22} color={C.surface.brandDeep} />
        <Text variant="body" color={C.surface.brandDeep} style={{ flex: 1 }}>
          {cart.delivery_fee > 0 ? t('shop.deliveryFeeLine', { fee: rupees(cart.delivery_fee) }) : t('shop.deliveryDays')}
        </Text>
      </View>
      {problem ? (
        <Text variant="body" color={C.status.dangerText}>
          {problem}
        </Text>
      ) : null}
      {cart.items.map((line) => (
        <View
          key={line.variant_id}
          style={[{ flexDirection: 'row', gap: theme.spacing.sm, padding: theme.spacing.sm, backgroundColor: C.surface.base, borderRadius: R.card, borderWidth: 1, borderColor: line.available ? C.border.default : C.status.dangerText }, shadow]}
        >
          <ProductPicture image={line.image} category={line.category} organic={false} brand={line.brand} name={line.name} size={84} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={2}>
              {line.name}
            </Text>
            <Text variant="caption" color={C.text.muted}>
              {[packLabel(line.pack, lang), line.brand].filter(Boolean).join(' · ')}
            </Text>
            <Text variant="label" weight="bold">
              {rupees(line.line_total)}
            </Text>
            {!line.available ? (
              <Text variant="caption" weight="bold" color={C.status.dangerText}>
                {line.stock > 0 ? t('shop.reduceTo', { count: line.stock }) : t('shop.notAvailable')}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
              <QtyStepper qty={line.quantity} busy={busy === line.variant_id} onChange={(n) => change(line.variant_id, () => setQty(line.variant_id, n))} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('shop.remove')}
                onPress={() => change(line.variant_id, () => remove(line.variant_id))}
                hitSlop={10}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Trash2 size={22} color={C.status.dangerText} />
              </Pressable>
            </View>
          </View>
        </View>
      ))}
      <Bill mrp={cart.mrp_total} save={cart.savings} delivery={cart.delivery_fee} total={cart.payable} count={cart.item_count} />
      {blocked ? (
        <View style={{ backgroundColor: C.status.warningBg, borderRadius: R.tile, padding: theme.spacing.sm }}>
          <Text variant="body" color={C.status.warningText}>
            {t('shop.fixCartFirst')}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** The cart, kept on the server: one card per item, the bill, and the total by the thumb. */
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
          <Text variant="caption" color={C.text.muted}>
            {t('shop.total')}
          </Text>
          <Text variant="h2">{rupees(cart.payable)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('shop.checkout')} disabled={!ready} onPress={() => nav.navigate('MartCheckout')} />
        </View>
      </View>
    ) : undefined;

  return (
    <MartScreen showBack cartBar={false} footer={footer}>
      <QueryState q={{ ...q, data: q.error ? null : cart }}>{(c) => <CartBody cart={c} />}</QueryState>
    </MartScreen>
  );
}
