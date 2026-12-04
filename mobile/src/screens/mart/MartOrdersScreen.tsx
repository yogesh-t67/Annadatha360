import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { cancelMartOrder, getMartOrders, getMartProducts } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartFulfilment, MartOrderOut } from '../../api/types';
import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { Chip, useLang, useMartNav } from './martComponents';

const STEPS = ['placed', 'packed', 'shipped', 'delivered'] as const;
const FLOW: MartFulfilment[] = ['pending', 'packed', 'shipped', 'delivered'];
const CLOSED = ['delivered', 'cancelled', 'refunded', 'refund_pending'];

/** How far along an order is: the slowest of its items that are still being sent. */
function stepOf(order: MartOrderOut): number {
  const live = order.items.filter((i) => i.fulfilment !== 'cancelled');
  if (live.length === 0) return 0;
  return Math.min(...live.map((i) => FLOW.indexOf(i.fulfilment)));
}

function Timeline({ step }: { step: number }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {STEPS.map((_, i) => (
          <React.Fragment key={i}>
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: i <= step ? theme.color.surface.brand : theme.color.border.default }} />
            {i < STEPS.length - 1 ? <View style={{ flex: 1, height: 4, backgroundColor: i < step ? theme.color.surface.brand : theme.color.border.default }} /> : null}
          </React.Fragment>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {STEPS.map((s) => (
          <Text key={s} variant="micro" color={theme.color.text.muted}>
            {t(`mart.step.${s}`, { defaultValue: s[0].toUpperCase() + s.slice(1) })}
          </Text>
        ))}
      </View>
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
  const date = new Date(order.created_at).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short' });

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
    <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.lg, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: theme.color.surface.canvas, padding: theme.spacing.sm }}>
        <Text variant="caption" weight="bold">
          {`AG-${order.id} · ${date}`}
        </Text>
        <Text variant="label" weight="bold" color={theme.color.surface.brandDeep}>
          {rupees(order.total)}
        </Text>
      </View>
      <View style={{ padding: theme.spacing.sm, gap: theme.spacing.sm }}>
        <Text variant="title">{statusText}</Text>
        {!cancelled && order.status !== 'pending_payment' ? <Timeline step={step} /> : null}
        <Text variant="body" color={theme.color.text.secondary}>
          {order.items.map((l) => `${l.name} · ${packLabel(l.pack_size, lang)} × ${l.quantity}`).join('\n')}
        </Text>
        {note ? (
          <Text variant="caption" color={theme.color.status.dangerText}>
            {note}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Button compact variant="secondary" label={t('mart.reorder', { defaultValue: 'Reorder' })} loading={busy} onPress={reorder} />
          </View>
          {canCancel ? (
            <View style={{ flex: 1 }}>
              <Button compact variant="secondary" label={t('mart.cancelOrder', { defaultValue: 'Cancel order' })} loading={busy} onPress={cancel} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** The farmer's AgriMart orders with a four-step tracker that follows what each seller has done. */
export function MartOrdersScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const q = useMartQuery(getMartOrders, []);
  return (
    <ScreenContainer showBack>
      <Text variant="h1">{t('mart.myOrders', { defaultValue: 'My orders' })}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs }}>
        <Chip label={t('mart.active', { defaultValue: 'Active' })} on={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label={t('mart.past', { defaultValue: 'Past' })} on={tab === 'past'} onPress={() => setTab('past')} />
      </ScrollView>
      <QueryState q={q}>
        {(all) => {
          // The shop's older orders have no vendor pack size; only AgriMart orders show here.
          const orders = all.filter((o) => o.items.some((i) => i.variant_id) && CLOSED.includes(o.status) === (tab === 'past'));
          return orders.length === 0 ? (
            <Text variant="body" color={theme.color.text.muted}>
              {t('mart.noOrders', { defaultValue: 'No orders here yet.' })}
            </Text>
          ) : (
            <>
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} onChanged={q.reload} />
              ))}
            </>
          );
        }}
      </QueryState>
    </ScreenContainer>
  );
}
