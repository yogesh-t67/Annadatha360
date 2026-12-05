import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProducts } from '../../api/endpoints';
import type { MartSort } from '../../api/types';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { Text } from '../../components/primitives';
import { CATEGORIES, cheapest, CROPS, type MartFilter, PROBLEMS } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { C, Chip, MartScreen, ProductGrid, SearchBar, useLang } from './martUi';

const SORTS: MartSort[] = ['relevance', 'price_low', 'price_high', 'best_selling'];

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -theme.spacing.md }}
      contentContainerStyle={{ gap: theme.spacing.xs, paddingHorizontal: theme.spacing.md }}
    >
      {children}
    </ScrollView>
  );
}

/** Products for a category, a problem ("pests on my crop"), a crop or a search. One row of filters, one of sorting. */
export function MartListScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const { category, problem, crop, q } = useRoute<RouteProp<MartStackParamList, 'MartList'>>().params;
  const [search, setSearch] = useState(q);
  const [filter, setFilter] = useState<MartFilter>(crop ?? 'all');
  const [sort, setSort] = useState<MartSort>('relevance');
  const cat = CATEGORIES.find((c) => c.id === category);
  const prob = PROBLEMS.find((p) => p.id === problem);
  const cropFilter = CROPS.some((c) => c.id === filter) ? filter : undefined;

  // A category and a crop are asked of the server; "under ₹500", "in stock" and the problem are applied here.
  const list = useMartQuery(
    () => getMartProducts({ category: prob ? undefined : cat?.api, crop: cropFilter, q: search, sort, limit: 100 }),
    [cat?.api, prob?.id, cropFilter, search, sort],
  );
  const shown = (list.data ?? []).filter((p) => {
    if (prob && !prob.categories.includes(p.category.replace(/_organic$/, ''))) return false;
    if (filter === 'under500') return cheapest(p).price < 500;
    if (filter === 'inStock') return p.variants.some((v) => v.in_stock);
    return true;
  });

  const title = search
    ? t('shop.resultsFor', { q: search })
    : prob
      ? t(`shop.problem.${prob.id}`, { defaultValue: prob[lang] })
      : !cat || cat.id === 'all'
        ? t('shop.allProducts')
        : t(`shop.cat.${cat.id}`, { defaultValue: cat.name });

  const filters: { id: MartFilter; label: string }[] = [
    { id: 'all', label: t('shop.filter.all') },
    ...CROPS.map((c) => ({ id: c.id, label: c[lang] })),
    { id: 'under500', label: t('shop.filter.under500') },
    { id: 'inStock', label: t('shop.filter.inStock') },
  ];

  return (
    <MartScreen showBack>
      <SearchBar initial={search ?? ''} onSearch={setSearch} />
      <Text variant="h1" accessibilityRole="header">
        {title}
      </Text>
      <ChipRow>
        {filters.map((f) => (
          <Chip key={f.id} label={f.label} on={filter === f.id} onPress={() => setFilter(f.id)} />
        ))}
      </ChipRow>
      <ChipRow>
        {SORTS.map((s) => (
          <Chip key={s} label={t(`shop.sort.${s}`)} on={sort === s} onPress={() => setSort(s)} />
        ))}
      </ChipRow>
      <QueryState q={list}>
        {() => (
          <View style={{ gap: theme.spacing.sm }}>
            <Text variant="caption" color={C.text.muted}>
              {t('shop.productCount', { count: shown.length })}
            </Text>
            {shown.length === 0 ? (
              <Text variant="body" color={C.text.muted}>
                {t('shop.noMatch')}
              </Text>
            ) : (
              <ProductGrid items={shown} />
            )}
          </View>
        )}
      </QueryState>
    </MartScreen>
  );
}
