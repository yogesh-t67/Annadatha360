import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Text } from '../../components/primitives';
import { CATEGORIES, CROPS, type MartFilter, PROBLEMS, productsFor } from './martData';
import { Chip, MartBar, ProductCard, useLang } from './martComponents';

/** Products for a category, a problem ("pests on my crop") or a crop, with big filter chips. */
export function MartListScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const { category, problem, crop } = useRoute<RouteProp<MartStackParamList, 'MartList'>>().params;
  const [filter, setFilter] = useState<MartFilter>((crop as MartFilter | undefined) ?? 'all');
  const items = productsFor(category, problem, filter);

  const cat = CATEGORIES.find((c) => c.id === category);
  const prob = PROBLEMS.find((p) => p.id === problem);
  const title = prob
    ? prob[lang]
    : crop
      ? t('mart.forCrop', { defaultValue: 'For {{crop}}', crop: CROPS.find((c) => c.id === crop)?.[lang] ?? crop })
      : category === 'all' || !cat
        ? t('mart.allProducts', { defaultValue: 'All products' })
        : t(`mart.categories.${cat.id}`, { defaultValue: cat.name });

  const filters: { id: MartFilter; label: string }[] = [
    { id: 'all', label: t('mart.filters.all', { defaultValue: 'All' }) },
    ...CROPS.map((c) => ({ id: c.id as MartFilter, label: c[lang] })),
    { id: 'under500', label: t('mart.filters.under500', { defaultValue: 'Under ₹500' }) },
    { id: 'inStock', label: t('mart.filters.inStock', { defaultValue: 'In stock' }) },
  ];

  const pairs: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += 2) pairs.push(items.slice(i, i + 2));
  return (
    <ScreenContainer showBack>
      <MartBar showSearch={false} />
      <Text variant="h1">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
        {filters.map((f) => (
          <Chip key={f.id} label={f.label} on={filter === f.id} onPress={() => setFilter(f.id)} />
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
