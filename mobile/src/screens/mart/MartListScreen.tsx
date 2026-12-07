import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, PackageSearch } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProducts } from '../../api/endpoints';
import type { MartSort } from '../../api/types';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useFarmStore } from '../../store/farmStore';
import { Text } from '../../components/primitives';
import { CATEGORIES, type CategoryId, PROBLEMS } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { C, Chip, ChipRow, ChoiceSheet, GAP, MartScreen, MartTopBar, ProductList, R, SearchBox } from './martUi';

const SORTS: MartSort[] = ['relevance', 'price_low', 'price_high', 'best_selling'];

/**
 * All products of a kind. Two rows of choices that always show what is selected (what kind, which crop), the
 * number found with a Sort button, then the products as the same rows as the front page.
 */
export function MartListScreen() {
  const { t } = useTranslation();
  const params = useRoute<RouteProp<MartStackParamList, 'MartList'>>().params;
  const farms = useFarmStore((s) => s.farms);
  const activeCrop = useFarmStore((s) => s.crop);

  // A problem ("pests on my crop") opens the kind of product that helps with it.
  const fromProblem = PROBLEMS.find((p) => p.id === params.problem)?.categories[0] as CategoryId | undefined;
  const [category, setCategory] = useState<CategoryId>(fromProblem ?? params.category ?? 'all');
  const [crop, setCrop] = useState<string | null>(params.crop ?? null);
  const [search, setSearch] = useState(params.q ?? '');
  const [sort, setSort] = useState<MartSort>('relevance');
  const [sorting, setSorting] = useState(false);

  const cat = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[CATEGORIES.length - 1];
  const crops = Array.from(new Set<string>([...(params.crop ? [params.crop] : []), activeCrop, ...farms.map((f) => f.crop)].filter(Boolean)));

  const list = useMartQuery(
    () => getMartProducts({ category: cat.id === 'all' ? undefined : cat.api, crop: crop ?? undefined, q: search || undefined, sort, limit: 100 }),
    [cat.api, crop, search, sort],
  );

  const title = search ? t('shop.resultsFor', { q: search }) : t(`shop.cat.${cat.id}`, { defaultValue: cat.name });

  return (
    <MartScreen showBack>
      <MartTopBar title={title} />
      <SearchBox initial={search} onSearch={setSearch} />

      <ChipRow>
        {[...CATEGORIES.filter((c) => c.id === 'all'), ...CATEGORIES.filter((c) => c.id !== 'all')].map((c) => (
          <Chip key={c.id} label={t(`shop.cat.${c.id}`, { defaultValue: c.name })} on={c.id === category} onPress={() => setCategory(c.id)} />
        ))}
      </ChipRow>
      {crops.length > 0 ? (
        <ChipRow>
          <Chip label={t('shop.allCrops')} on={crop === null} onPress={() => setCrop(null)} />
          {crops.map((c) => (
            <Chip key={c} label={t('shop.forCrop', { crop: t(`crops.${c}`, { defaultValue: c }) })} on={c === crop} onPress={() => setCrop(c)} />
          ))}
        </ChipRow>
      ) : null}

      <QueryState q={list}>
        {(items) => (
          <View style={{ gap: GAP }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="bodyStrong" color={C.text.secondary}>
                {t('shop.productCount', { count: items.length })}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSorting(true)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.border.default, backgroundColor: C.surface.base }}
              >
                <ArrowUpDown size={16} color={C.text.secondary} />
                <Text variant="bodyStrong" color={C.text.secondary}>
                  {t(`shop.sort.${sort}`)}
                </Text>
              </Pressable>
            </View>
            {items.length === 0 ? (
              <View style={{ alignItems: 'center', gap: GAP, paddingVertical: theme.spacing.xl }}>
                <PackageSearch size={48} color={C.text.muted} />
                <Text variant="body" color={C.text.muted} align="center">
                  {t('shop.noMatch')}
                </Text>
              </View>
            ) : (
              <ProductList items={items} />
            )}
          </View>
        )}
      </QueryState>

      <ChoiceSheet
        open={sorting}
        title={t('shop.sortBy')}
        value={sort}
        options={SORTS.map((s) => ({ id: s, label: t(`shop.sort.${s}`) }))}
        onPick={setSort}
        onClose={() => setSorting(false)}
      />
    </MartScreen>
  );
}
