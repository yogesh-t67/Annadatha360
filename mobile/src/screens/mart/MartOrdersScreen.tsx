import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { packLabel, productById, rupees, SAMPLE_ORDERS, type SampleOrder, text } from './martData';
import { Chip, useLang } from './martComponents';

const STEPS = ['placed', 'packed', 'shipped', 'delivered'] as const;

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

function OrderCard({ order }: { order: SampleOrder }) {
  const { t } = useTranslation();
  const lang = useLang();
  const statusText = {
    placed: t('mart.status.placed', { defaultValue: 'Order placed · arriving Sat, 7 Dec' }),
    shipped: t('mart.status.shipped', { defaultValue: 'On the way · arriving Mon, 9 Dec' }),
    delivered: t('mart.status.delivered', { defaultValue: 'Delivered on 21 Nov' }),
  }[order.status];
  return (
    <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.lg, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: theme.color.surface.canvas, padding: theme.spacing.sm }}>
        <Text variant="caption" weight="bold">
          {order.id} · {order.placed}
        </Text>
        <Text variant="label" weight="bold" color={theme.color.surface.brandDeep}>
          {rupees(order.total)}
        </Text>
      </View>
      <View style={{ padding: theme.spacing.sm, gap: theme.spacing.sm }}>
        <Text variant="title">{statusText}</Text>
        <Timeline step={order.step} />
        <Text variant="body" color={theme.color.text.secondary}>
          {order.lines
            .map((l) => {
              const p = productById(l.productId);
              return `${text(p, lang).name} · ${packLabel(p.sizes[l.size].label, lang)} × ${l.qty}`;
            })
            .join('\n')}
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Button compact variant="secondary" label={t('mart.reorder', { defaultValue: 'Reorder' })} />
          </View>
          <View style={{ flex: 1.4 }}>
            <Button
              compact
              variant="secondary"
              label={order.active ? t('mart.invoice', { defaultValue: 'Invoice' }) : t('mart.logHistory', { defaultValue: 'Add to crop history' })}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

/** The farmer's orders with a four-step tracker. Sample orders in this preview. */
export function MartOrdersScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const orders = SAMPLE_ORDERS.filter((o) => o.active === (tab === 'active'));
  return (
    <ScreenContainer showBack>
      <Text variant="h1">{t('mart.myOrders', { defaultValue: 'My orders' })}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs }}>
        <Chip label={t('mart.active', { defaultValue: 'Active' })} on={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label={t('mart.past', { defaultValue: 'Past' })} on={tab === 'past'} onPress={() => setTab('past')} />
      </ScrollView>
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} />
      ))}
    </ScreenContainer>
  );
}
