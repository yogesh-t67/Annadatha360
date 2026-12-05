import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PackageOpen } from 'lucide-react-native';

import { cancelMartOrder, getMartOrders, getMartProducts } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartFulfilment, MartOrderOut } from '../../api/types';
import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';
import { packLabel, rupees } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { C, Chip, MartScreen, ProductPicture, R, shadow, Tag, useLang, useMartNav } from './martUi';

const STEPS = ['placed', 'packed', 'shipped', 'delivered'] as const;
const FLOW: MartFulfilment[] = ['pending', 'packed', 'shipped', 'delivered'];
const CLOSED = ['delivered', 'cancelled', 'refunded', 'refund_pending'];

/** How far along an order is: the slowest of its items that are still being sent. */
function stepOf(order: MartOrderOut): number {
  const live = order.items.filter((i) => i.fulfilment !== 'cancelled');
  if (live.length === 0) return 0;
  return Math.min(...live.map((i) => FLOW.indexOf(i.fulfilment)));
}

/** Four dots joined by a line: placed → packed → on the way → delivered. */
function Progress({ step }: { step: number }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            {i > 0 ? <View style={{ flex: 1, height: 3, backgroundColor: i <= step ? C.surface.brand : C.border.default }} /> : null}
            <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i <= step ? C.surface.brand : C.border.default }} />
          </React.Fragment>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {STEPS.map((s, i) => (
          <Text key={s} variant="micro" weight={i === step ? 'bold' : undefined} color={i <= step ? C.text.primary : C.text.muted}>
            {t(`shop.step.${s}`)}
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
  const waiting = order.status === 'pending_payment';
  const statusKey = waiting ? 'pending_payment' : cancelled ? 'cancelled' : STEPS[step];
  const canCancel = waiting || order.status === 'confirmed';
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
      else setNote(t('shop.reorderGone'));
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
    <View style={[{ backgroundColor: C.surface.base, borderRadius: R.card, padding: theme.spacing.md, gap: theme.spacing.sm, borderWidth: 1, borderColor: C.border.default }, shadow]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: theme.spacing.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h2">{t(`shop.status.${statusKey}`)}</Text>
          <Text variant="caption" color={C.text.muted}>
            {`AG-${order.id} · ${date}`}
          </Text>
        </View>
        <Text variant="label" weight="bold">
          {rupees(order.total)}
        </Text>
      </View>
      {!cancelled && !waiting ? <Progress step={step} /> : null}

      {order.items.map((l, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <ProductPicture image={l.image} category={l.category ?? 'other'} organic={false} brand={null} name={l.name} size={52} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={2}>
              {l.name}
            </Text>
            <Text variant="caption" color={C.text.muted}>
              {`${packLabel(l.pack_size, lang)} × ${l.quantity}`}
            </Text>
          </View>
          {!waiting && order.items.length > 1 ? (
            <Tag label={t(`shop.itemStatus.${l.fulfilment}`)} tone={l.fulfilment === 'cancelled' ? 'clay' : l.fulfilment === 'delivered' ? 'leaf' : 'sun'} />
          ) : null}
        </View>
      ))}

      {note ? (
        <Text variant="caption" color={C.status.dangerText}>
          {note}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        <View style={{ flex: 1 }}>
          <Button label={t('shop.reorder')} variant="soft" compact loading={busy} onPress={reorder} />
        </View>
        {canCancel ? (
          <View style={{ flex: 1 }}>
            <Button label={t('shop.cancelOrder')} variant="secondary" compact loading={busy} onPress={cancel} />
          </View>
        ) : null}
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
      <Text variant="h1" accessibilityRole="header">
        {t('shop.myOrders')}
      </Text>
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        <Chip label={t('shop.active')} on={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label={t('shop.past')} on={tab === 'past'} onPress={() => setTab('past')} />
      </View>
      <QueryState q={q}>
        {(all) => {
          // The shop's older orders have no vendor pack size; only AgriMart orders show here.
          const orders = all.filter((o) => o.items.some((i) => i.variant_id) && CLOSED.includes(o.status) === (tab === 'past'));
          return orders.length === 0 ? (
            <View style={{ alignItems: 'center', gap: theme.spacing.xs, paddingTop: theme.spacing.lg }}>
              <PackageOpen size={44} color={C.text.muted} />
              <Text variant="body" color={C.text.muted}>
                {t('shop.noOrders')}
              </Text>
            </View>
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
