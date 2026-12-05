import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bug, Camera, Leaf, Package, PackageCheck, Shapes, ShieldCheck, Sprout, SprayCan, Wrench } from 'lucide-react-native';

import { getMartHome } from '../../api/endpoints';
import type { MartProductOut } from '../../api/types';
import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { cropName } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { C, CategoryTile, LinkRow, MartScreen, ProductRail, R, SearchBar, Section, useLang, useMartNav } from './martUi';

/**
 * AgriMart's front page, in the order a farmer thinks: search, "what do you need", "what's wrong with my crop",
 * then products picked for their crop and offers.
 */
export function MartHomeScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const { open } = useAppNavigation();
  const home = useMartQuery(getMartHome, []);

  const tiles = [
    { id: 'seeds', icon: Sprout, tint: 'leaf' },
    { id: 'fertilizers', icon: Package, tint: 'sun' },
    { id: 'pesticides', icon: Bug, tint: 'clay' },
    { id: 'organic', icon: Leaf, tint: 'leaf' },
    { id: 'tools', icon: Wrench, tint: 'stone' },
    { id: 'all', icon: Shapes, tint: 'sky' },
  ] as const;

  const rail = (title: string, items: MartProductOut[], onSeeAll: () => void) =>
    items.length > 0 ? (
      <>
        <Section title={title} onSeeAll={onSeeAll} />
        <ProductRail items={items} />
      </>
    ) : null;

  return (
    <MartScreen>
      <View style={{ gap: 2 }}>
        <Text variant="h1" accessibilityRole="header">
          {t('shop.title')}
        </Text>
        <Text variant="body" color={C.text.muted}>
          {t('shop.subtitle')}
        </Text>
      </View>
      <SearchBar />

      <Section title={t('shop.whatNeed')} />
      {[tiles.slice(0, 3), tiles.slice(3)].map((row) => (
        <View key={row[0].id} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {row.map((c) => (
            <CategoryTile key={c.id} icon={c.icon} tint={c.tint} label={t(`shop.cat.${c.id}`)} onPress={() => nav.navigate('MartList', { category: c.id })} />
          ))}
        </View>
      ))}

      <Section title={t('shop.problemTitle')} />
      <LinkRow icon={Camera} tint="sky" title={t('shop.checkPhoto')} hint={t('shop.checkPhotoHint')} onPress={() => open('Diagnosis')} />
      <LinkRow icon={Bug} tint="clay" title={t('shop.problem.pests')} onPress={() => nav.navigate('MartList', { problem: 'pests' })} />
      <LinkRow icon={Leaf} tint="sun" title={t('shop.problem.weak')} onPress={() => nav.navigate('MartList', { problem: 'weak' })} />
      <LinkRow icon={SprayCan} tint="water" title={t('shop.problem.spray')} onPress={() => nav.navigate('MartList', { problem: 'water' })} />

      <QueryState q={home}>
        {(h) => {
          const forCrop = h.for_crop.length > 0 ? h.for_crop : h.featured;
          const offers = h.offers.length > 0 ? h.offers : h.best_sellers;
          const empty = forCrop.length + offers.length + h.new.length === 0;
          return (
            <>
              {rail(
                h.crop && h.for_crop.length > 0 ? t('shop.forYourCrop', { crop: cropName(h.crop, lang) }) : t('shop.popular'),
                forCrop,
                () => nav.navigate('MartList', h.crop ? { category: 'all', crop: h.crop } : { category: 'all' }),
              )}
              {rail(t('shop.offers'), offers, () => nav.navigate('MartList', { category: 'all' }))}
              {rail(t('shop.newArrivals'), h.new, () => nav.navigate('MartList', { category: 'all' }))}
              {empty ? (
                <Text variant="body" color={C.text.muted}>
                  {t('shop.nothingYet')}
                </Text>
              ) : null}
            </>
          );
        }}
      </QueryState>

      <Section title={t('shop.yourOrders')} />
      <LinkRow icon={PackageCheck} tint="leaf" title={t('shop.myOrders')} hint={t('shop.myOrdersHint')} onPress={() => nav.navigate('MartOrders')} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, padding: theme.spacing.sm, borderRadius: R.card, backgroundColor: C.surface.brandSoft }}>
        <ShieldCheck size={22} color={C.surface.brandDeep} />
        <Text variant="caption" color={C.surface.brandDeep} style={{ flex: 1 }}>
          {t('shop.trustLine')}
        </Text>
      </View>
    </MartScreen>
  );
}
