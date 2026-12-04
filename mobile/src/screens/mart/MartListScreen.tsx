import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProducts } from '../../api/endpoints';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Text } from '../../components/primitives';
import { CATEGORIES, cheapest, CROPS, type MartFilter, PROBLEMS } from './martData';
import { useMartQuery, QueryState } from './martHooks';
import { Chip, MartBar, ProductCard, useLang } from './martComponents';

/** Products for a category, a problem ("pests on my crop"), a crop or a search, with big filter chips. */
export function MartListScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const { category, problem, crop, q } = useRoute<RouteProp<MartStackParamList, 'MartList'>>().params;
  const [filter, setFilter] = useState<MartFilter>(crop ?? 'all');
  const cat = CATEGORIES.find((c) => c.id === category);
  const prob = PROBLEMS.find((p) => p.id === problem);
  const cropFilter = CROPS.some((c) => c.id === filter) ? filter : undefined;

  // A category and a crop are asked of the server; "under ₹500", "in stock" and the problem tiles are applied here.
  const list = useMartQuery(
    () => getMartProducts({ category: prob ? undefined : cat?.api, crop: cropFilter, q, limit: 100 }),
    [cat?.api, prob?.id, cropFilter, q],
  );
  const shown = (list.data ?? []).filter((p) => {
    if (prob && !prob.categories.includes(p.category)) return false;
    if (filter === 'under500') return cheapest(p).price < 500;
    if (filter === 'inStock') return p.variants.some((v) => v.in_stock);
    return true;
  });

  const title = q
    ? t('mart.searchFor', { defaultValue: 'Results for "{{q}}"', q })
    : prob
      ? prob[lang]
      : crop
        ? t('mart.forCrop', { defaultValue: 'For {{crop}}', crop: CROPS.find((c) => c.id === crop)?.[lang] ?? crop })
        : !cat || cat.id === 'all'
          ? t('mart.allProducts', { defaultValue: 'All products' })
          : t(`mart.categories.${cat.id}`, { defaultValue: cat.name });

  const filters: { id: MartFilter; label: string }[] = [
    { id: 'all', label: t('mart.filters.all', { defaultValue: 'All' }) },
    ...CROPS.map((c) => ({ id: c.id, label: c[lang] })),
    { id: 'under500', label: t('mart.filters.under500', { defaultValue: 'Under ₹500' }) },
    { id: 'inStock', label: t('mart.filters.inStock', { defaultValue: 'In stock' }) },
  ];

  const pairs: (typeof shown)[] = [];
  for (let i = 0; i < shown.length; i += 2) pairs.push(shown.slice(i, i + 2));
  return (
    <ScreenContainer showBack>
      <MartBar showSearch={false} />
      <Text variant="h1">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
        {filters.map((f) => (
          <Chip key={f.id} label={f.label} on={filter === f.id} onPress={() => setFilter(f.id)} />
        ))}
      </ScrollView>
      <QueryState q={list}>
        {() => (
          <>
            <Text variant="caption" color={theme.color.text.muted}>
              {t('mart.productCount', { defaultValue: '{{n}} products', n: shown.length })}
            </Text>
            {shown.length === 0 ? (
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
          </>
        )}
      </QueryState>
    </ScreenContainer>
  );
}
