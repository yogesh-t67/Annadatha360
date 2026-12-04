import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Text } from '../../components/primitives';
import { CATEGORIES, type MartFilter, productsFor } from './martData';
import { Chip, MartBar, ProductCard } from './martComponents';

const FILTERS: { id: MartFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Paddy', label: 'Paddy' },
  { id: 'Cotton', label: 'Cotton' },
  { id: 'under500', label: 'Under ₹500' },
  { id: 'inStock', label: 'In stock' },
  { id: 'annadata', label: 'Annadata delivers' },
];

/** Products in a category with the filters farmers use most: crop, price, stock, who delivers. */
export function MartListScreen() {
  const { t } = useTranslation();
  const { category } = useRoute<RouteProp<MartStackParamList, 'MartList'>>().params;
  const [filter, setFilter] = useState<MartFilter>('all');
  const items = productsFor(category, filter);
  const cat = CATEGORIES.find((c) => c.id === category);
  const title = category === 'all' ? t('mart.allProducts', { defaultValue: 'All products' }) : t(`mart.categories.${category}`, { defaultValue: cat?.name ?? '' });
  const pairs: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += 2) pairs.push(items.slice(i, i + 2));
  return (
    <ScreenContainer showBack>
      <MartBar showSearch={false} />
      <Text variant="h1">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
        {FILTERS.map((f) => (
          <Chip key={f.id} label={t(`mart.filters.${f.id}`, { defaultValue: f.label })} on={filter === f.id} onPress={() => setFilter(f.id)} />
        ))}
      </ScrollView>
      <Text variant="caption" color={theme.color.text.muted}>
        {t('mart.productCount', { defaultValue: '{{n}} products', n: items.length })}
      </Text>
      {items.length === 0 ? (
        <Text variant="body" color={theme.color.text.muted}>
          {t('mart.noMatch', { defaultValue: 'Nothing matches these filters.' })}
        </Text>
      ) : (
        pairs.map((pair, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
            {pair.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
            {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))
      )}
    </ScreenContainer>
  );
}
