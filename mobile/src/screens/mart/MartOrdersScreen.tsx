import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { rupees, SAMPLE_ORDERS, type SampleOrder } from './martData';
import { Chip } from './martComponents';

const STEPS = ['Placed', 'Packed', 'Shipped', 'Delivered'];

function Timeline({ step }: { step: number }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {STEPS.map((_, i) => (
          <React.Fragment key={i}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i <= step ? theme.color.surface.brand : theme.color.border.default }} />
            {i < STEPS.length - 1 ? <View style={{ flex: 1, height: 3, backgroundColor: i < step ? theme.color.surface.brand : theme.color.border.default }} /> : null}
          </React.Fragment>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {STEPS.map((s) => (
          <Text key={s} variant="micro" color={theme.color.text.muted}>
            {t(`mart.step.${s}`, { defaultValue: s })}
          </Text>
        ))}
      </View>
    </View>
  );
}

function OrderCard({ order }: { order: SampleOrder }) {
  const { t } = useTranslation();
  return (
    <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.md, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: theme.color.surface.canvas, padding: theme.spacing.xs }}>
        <Text variant="caption" weight="bold">
          {order.id} · {order.placed}
        </Text>
        <Text variant="caption" weight="bold" color={theme.color.surface.brandDeep}>
          {rupees(order.total)}
        </Text>
      </View>
      <View style={{ padding: theme.spacing.sm, gap: theme.spacing.xs }}>
        <Text variant="label">{order.status}</Text>
        <Timeline step={order.step} />
        <Text variant="caption" color={theme.color.text.muted}>
          {order.lines.join('\n')}
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Button compact variant="secondary" label={t('mart.reorder', { defaultValue: 'Reorder' })} />
          </View>
          <View style={{ flex: 1.4 }}>
            <Button
              compact
              variant="secondary"
              label={order.active ? t('mart.invoice', { defaultValue: 'Invoice' }) : t('mart.logHistory', { defaultValue: 'Log in crop history' })}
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
