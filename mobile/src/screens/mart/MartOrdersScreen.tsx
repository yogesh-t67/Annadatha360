import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Package } from 'lucide-react-native';

import { cancelMartOrder, getMartOrders, getMartProducts } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartFulfilment, MartOrderOut } from '../../api/types';
import { theme } from '../../theme';
import { Text } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { mart } from './martTheme';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { Chip, MartButton, MartScreen, ProductPicture, useLang, useMartNav } from './martComponents';

const STEPS = ['placed', 'packed', 'shipped', 'delivered'] as const;
const FLOW: MartFulfilment[] = ['pending', 'packed', 'shipped', 'delivered'];
const CLOSED = ['delivered', 'cancelled', 'refunded', 'refund_pending'];

/** How far along an order is: the slowest of its items that are still being sent. */
function stepOf(order: MartOrderOut): number {
  const live = order.items.filter((i) => i.fulfilment !== 'cancelled');
  if (live.length === 0) return 0;
  return Math.min(...live.map((i) => FLOW.indexOf(i.fulfilment)));
}

const ITEM_STATUS: Record<MartFulfilment, string> = {
  pending: 'Being packed',
  packed: 'Packed',
  shipped: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** The coloured header of an order: where it is, in big type, with the four-step bar under it. */
function TrackHeader({ order, statusText, step, showBar }: { order: MartOrderOut; statusText: string; step: number; showBar: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const date = new Date(order.created_at).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short' });
  return (
    <View style={{ backgroundColor: mart.color.forest, padding: theme.spacing.md, gap: 8, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -40, top: -50, width: 150, height: 150, borderRadius: 75, backgroundColor: mart.color.forest2 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" color={mart.color.onDarkMuted}>
          {`AG-${order.id} · ${date}`}
        </Text>
        <Text variant="label" weight="bold" color={mart.color.gold}>
          {rupees(order.total)}
        </Text>
      </View>
      <Text variant="h2" color={mart.color.onDark}>
        {statusText}
      </Text>
      {showBar ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {STEPS.map((s, i) => (
              <View key={s} style={{ flex: 1, height: 7, borderRadius: 4, backgroundColor: i <= step ? mart.color.gold : mart.color.glassLine }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {STEPS.map((s) => (
              <Text key={s} variant="micro" color={mart.color.onDarkMuted} style={{ flex: 1 }}>
                {t(`mart.step.${s}`, { defaultValue: s[0].toUpperCase() + s.slice(1) })}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function OrderCard({ order, onChanged }: { order: MartOrderOut; onChanged: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const add = useMartStore((s) => s.add);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const step = stepOf(order);
  const cancelled = order.status === 'cancelled' || order.status === 'refunded' || order.status === 'refund_pending';
  const statusKey = order.status === 'pending_payment' ? 'pending_payment' : cancelled ? 'cancelled' : STEPS[step];
  const statusText = {
    pending_payment: t('mart.status.pending_payment', { defaultValue: 'Waiting for payment' }),
    cancelled: t('mart.status.cancelled', { defaultValue: 'Cancelled' }),
    placed: t('mart.status.placed', { defaultValue: 'Order placed, being packed' }),
    packed: t('mart.status.packed', { defaultValue: 'Packed, ready to send' }),
    shipped: t('mart.status.shipped', { defaultValue: 'On the way to you' }),
    delivered: t('mart.status.delivered', { defaultValue: 'Delivered' }),
  }[statusKey];
  const canCancel = order.status === 'pending_payment' || order.status === 'confirmed';

  async function reorder() {
    setBusy(true);
    setNote(null);
    try {
      const products = await getMartProducts({ limit: 100 });
      let missing = 0;
      for (const line of order.items) {
        const pack = products.flatMap((p) => p.variants.map((v) => ({ p, v }))).find(({ p, v }) => p.name === line.name && v.label === line.pack_size && v.in_stock);
        if (!pack) {
          missing += 1;
          continue;
        }
        await add(pack.v.id, line.quantity);
      }
      if (missing < order.items.length) nav.navigate('MartCart');
      else setNote(t('mart.reorderGone', { defaultValue: 'These products are not on sale right now.' }));
    } catch (e) {
      setNote(t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setNote(null);
    try {
      await cancelMartOrder(order.id);
      onChanged();
    } catch (e) {
      setNote(t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[{ backgroundColor: mart.color.card, borderRadius: mart.radius.card, overflow: 'hidden' }, mart.shadow.card]}>
      <TrackHeader order={order} statusText={statusText} step={step} showBar={!cancelled && order.status !== 'pending_payment'} />
      <View style={{ padding: theme.spacing.sm, gap: 10 }}>
        {order.items.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {l.image || l.category ? (
              <ProductPicture image={l.image} category={l.category ?? 'other'} organic={false} brand={null} name={l.name} size={54} radius={14} />
            ) : (
              <View style={{ width: 54, height: 54, borderRadius: 14, backgroundColor: mart.color.mint, alignItems: 'center', justifyContent: 'center' }}>
                <Package size={22} color={mart.color.forest2} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={2}>
                {l.name}
              </Text>
              <Text variant="caption" color={mart.color.muted}>
                {`${packLabel(l.pack_size, lang)} × ${l.quantity}`}
              </Text>
            </View>
            {order.status !== 'pending_payment' ? (
              <View style={{ backgroundColor: l.fulfilment === 'cancelled' ? '#fbeaea' : l.fulfilment === 'delivered' ? mart.color.mint : mart.color.goldSoft, borderRadius: mart.radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text variant="micro" weight="bold" color={l.fulfilment === 'cancelled' ? mart.color.danger : l.fulfilment === 'delivered' ? mart.color.forest : mart.color.goldDeep}>
                  {t(`mart.itemStatus.${l.fulfilment}`, { defaultValue: ITEM_STATUS[l.fulfilment] })}
                </Text>
              </View>
            ) : null}
          </View>
        ))}
        {order.delivery_fee > 0 ? (
          <Text variant="caption" color={mart.color.muted}>
            {t('mart.includesDelivery', { defaultValue: 'Includes {{fee}} delivery', fee: rupees(order.delivery_fee) })}
          </Text>
        ) : null}
        {note ? (
          <Text variant="caption" color={theme.color.status.dangerText}>
            {note}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          <MartButton tone="gold" label={t('mart.reorder', { defaultValue: 'Reorder' })} loading={busy} onPress={reorder} style={{ flex: 1 }} />
          {canCancel ? <MartButton tone="outline" label={t('mart.cancelOrder', { defaultValue: 'Cancel order' })} loading={busy} onPress={cancel} style={{ flex: 1 }} /> : null}
        </View>
      </View>
    </View>
  );
}

/** The farmer's AgriMart orders: where each one is, item by item, as each seller packs and sends it. */
export function MartOrdersScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const q = useMartQuery(getMartOrders, []);
  return (
    <MartScreen showBack>
      <Text variant="h1" color={mart.color.forest}>
        {t('mart.myOrders', { defaultValue: 'My orders' })}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs }}>
        <Chip label={t('mart.active', { defaultValue: 'Active' })} on={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label={t('mart.past', { defaultValue: 'Past' })} on={tab === 'past'} onPress={() => setTab('past')} />
      </ScrollView>
      <QueryState q={q}>
        {(all) => {
          // The shop's older orders have no vendor pack size; only AgriMart orders show here.
          const orders = all.filter((o) => o.items.some((i) => i.variant_id) && CLOSED.includes(o.status) === (tab === 'past'));
          return orders.length === 0 ? (
            <Text variant="body" color={mart.color.muted}>
              {t('mart.noOrders', { defaultValue: 'No orders here yet.' })}
            </Text>
          ) : (
            <View style={{ gap: theme.spacing.sm }}>
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} onChanged={q.reload} />
              ))}
            </View>
          );
        }}
      </QueryState>
    </MartScreen>
  );
}
