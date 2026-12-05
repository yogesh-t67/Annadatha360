import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MapPin, MessageCircleQuestion, ShieldCheck } from 'lucide-react-native';

import { getMartHome, getMartOrders, getMartProducts } from '../../api/endpoints';
import type { MartProductOut } from '../../api/types';
import { displayName } from '../../i18n/transliterate';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { CATEGORIES, CROPS, cropName, PROBLEMS } from './martData';
import { mart } from './martTheme';
import { useMartQuery, QueryState } from './martHooks';
import { Chip, MartBar, MartButton, MartScreen, ProductCard, SectionHeader, useLang, useMartNav } from './martComponents';

function Rail({ items }: { items: MartProductOut[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: theme.spacing.md, paddingBottom: 14, paddingTop: 2 }}>
      {items.map((p) => (
        <ProductCard key={p.id} product={p} width={172} />
      ))}
    </ScrollView>
  );
}

/** The top of the page: the farmer's own crop first. Only what the app really knows is shown (nothing is made up). */
function Hero() {
  const { t, i18n } = useTranslation();
  const nav = useMartNav();
  const { name, nameTe, onboarded, crop, stage, acres } = useFarmStore();
  const first = displayName(name, nameTe, i18n.language).split(/\s+/)[0];
  const cropLabel = onboarded ? t(`crops.${crop}`) : '';
  const pills = onboarded
    ? [t(`crops.${crop}`), t(`stages.${stage}`), Number(acres) > 0 ? t('home.acresValue', { acres }) : ''].filter(Boolean)
    : [];
  return (
    <View style={[{ backgroundColor: mart.color.forest, borderRadius: mart.radius.sheet, padding: theme.spacing.md, gap: theme.spacing.xs, overflow: 'hidden' }, mart.shadow.float]}>
      <View style={{ position: 'absolute', right: -50, top: -60, width: 190, height: 190, borderRadius: 95, backgroundColor: mart.color.forest2, opacity: 0.8 }} />
      <View style={{ position: 'absolute', right: 40, bottom: -70, width: 130, height: 130, borderRadius: 65, backgroundColor: mart.color.leaf, opacity: 0.35 }} />
      {first ? (
        <Text variant="caption" color={mart.color.onDarkMuted}>
          {t('mart.hello', { defaultValue: 'Hello, {{name}}', name: first })}
        </Text>
      ) : null}
      <Text variant="h1" color={mart.color.onDark}>
        {cropLabel ? t('mart.heroTitle', { defaultValue: 'Everything for your {{crop}}', crop: cropLabel }) : t('mart.heroTitleFarm', { defaultValue: 'Everything for your farm' })}
      </Text>
      {pills.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {pills.map((p) => (
            <View key={p} style={{ backgroundColor: mart.color.glass, borderWidth: 1, borderColor: mart.color.glassLine, borderRadius: mart.radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
              <Text variant="caption" weight="semibold" color={mart.color.onDark}>
                {p}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ alignSelf: 'flex-start', marginTop: 6 }}>
        <MartButton
          tone="gold"
          label={cropLabel ? t('mart.shopForCrop', { defaultValue: 'Shop for {{crop}}', crop: cropLabel }) : t('mart.shopAll', { defaultValue: 'Shop all products' })}
          onPress={() => nav.navigate('MartList', cropLabel ? { category: 'all', crop } : { category: 'all' })}
        />
      </View>
    </View>
  );
}

function Problems() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  return (
    <>
      <SectionHeader title={t('mart.whatsWrong', { defaultValue: 'What do you need help with?' })} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {PROBLEMS.map((p) => {
          const Icon = p.icon;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p[lang]}
              onPress={() => nav.navigate('MartList', { problem: p.id })}
              style={({ pressed }) => [
                { width: '48.4%', flexDirection: 'row', alignItems: 'center', gap: 10, padding: theme.spacing.sm, minHeight: 80, backgroundColor: mart.color.card, borderRadius: mart.radius.tile, opacity: pressed ? 0.9 : 1 },
                mart.shadow.card,
              ]}
            >
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: mart.color.mint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={22} color={mart.color.forest2} strokeWidth={2} />
              </View>
              <Text variant="label" weight="bold" style={{ flex: 1 }}>
                {p[lang]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function Categories() {
  const { t } = useTranslation();
  const nav = useMartNav();
  return (
    <>
      <SectionHeader title={t('mart.shopByCategory', { defaultValue: 'Shop by category' })} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CATEGORIES.map((c) => {
          const Icon = c.icon;
          const name = t(`mart.categories.${c.id}`, { defaultValue: c.name });
          return (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={name}
              onPress={() => nav.navigate('MartList', { category: c.id })}
              style={({ pressed }) => [
                { width: '23.6%', alignItems: 'center', gap: 6, paddingVertical: theme.spacing.sm, backgroundColor: mart.color.card, borderRadius: mart.radius.tile, opacity: pressed ? 0.88 : 1 },
                mart.shadow.card,
              ]}
            >
              <View style={{ width: 46, height: 46, borderRadius: 16, backgroundColor: mart.color.mint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={24} color={mart.color.forest2} strokeWidth={2} />
              </View>
              <Text variant="micro" weight="semibold" align="center" numberOfLines={2}>
                {name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

/**
 * AgriMart's front page. Image-first: Annadata's picks and what suits the farmer's crop come right under the hero,
 * then shopping by problem and by category, then the rest of the ranked rails.
 */
export function MartHomeScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const { open } = useAppNavigation();
  const crop = useFarmStore((s) => s.crop);
  const home = useMartQuery(getMartHome, []);
  const all = useMartQuery(() => getMartProducts({ limit: 100 }), []);
  const orders = useMartQuery(getMartOrders, []);

  // Products the farmer bought before: the order lines carry the product's name and pack, which is what we match on.
  const boughtNames = new Set((orders.data ?? []).filter((o) => o.items.some((i) => i.variant_id)).flatMap((o) => o.items.map((i) => i.name)));
  const again = (all.data ?? []).filter((p) => boughtNames.has(p.name));

  return (
    <MartScreen>
      <Hero />
      <MartBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
          <MapPin size={16} color={mart.color.muted} />
          <Text variant="caption" color={mart.color.muted} numberOfLines={1}>
            {t('mart.deliveringToYou', { defaultValue: 'Products available in your district' })}
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartOrders')} hitSlop={10}>
          <Text variant="label" weight="bold" color={mart.color.forest2}>
            {t('mart.myOrders', { defaultValue: 'My orders' })}
          </Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
        {CROPS.map((c) => (
          <Chip key={c.id} label={c[lang]} on={false} onPress={() => nav.navigate('MartList', { category: 'all', crop: c.id })} />
        ))}
      </ScrollView>

      <QueryState q={home}>
        {(h) => {
          // The server ranks every section; Annadata's own picks come first.
          const sections: { key: string; title: string; items: MartProductOut[] }[] = [
            { key: 'featured', title: t('mart.featuredTitle', { defaultValue: "Annadata's picks" }), items: h.featured },
            { key: 'best', title: t('mart.bestSellers', { defaultValue: 'Best sellers' }), items: h.best_sellers },
            {
              key: 'crop',
              title: t('mart.forYourCrop', { defaultValue: 'Popular for {{crop}}', crop: cropName(h.crop ?? crop, lang) }),
              items: h.for_crop,
            },
            { key: 'offers', title: t('mart.offersToday', { defaultValue: 'Offers today' }), items: h.offers },
            { key: 'new', title: t('mart.newArrivals', { defaultValue: 'New arrivals' }), items: h.new },
          ].filter((x) => x.items.length > 0);
          if (sections.length === 0 && (all.data?.length ?? 0) === 0) {
            return (
              <>
                <Text variant="body" color={mart.color.muted}>
                  {t('mart.nothingYet', { defaultValue: 'No products are on sale in your district yet. Please check again soon.' })}
                </Text>
                <Problems />
                <Categories />
              </>
            );
          }
          const rail = (x: (typeof sections)[number]) => (
            <React.Fragment key={x.key}>
              <SectionHeader title={x.title} />
              <Rail items={x.items} />
            </React.Fragment>
          );
          return (
            <>
              {sections.slice(0, 2).map(rail)}
              <Problems />
              <Categories />
              {sections.slice(2).map(rail)}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, backgroundColor: mart.color.mint, borderRadius: mart.radius.tile, padding: theme.spacing.sm }}>
                <ShieldCheck size={24} color={mart.color.forest2} />
                <Text variant="caption" style={{ flex: 1 }} color={mart.color.forest}>
                  {t('mart.trustLine', { defaultValue: 'Licensed products are checked by Annadata: licence, state approval and quality report.' })}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => open('Expert')}
                style={({ pressed }) => [
                  { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: mart.color.card, borderRadius: mart.radius.card, padding: theme.spacing.sm, minHeight: 76, opacity: pressed ? 0.9 : 1 },
                  mart.shadow.card,
                ]}
              >
                <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: mart.color.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <MessageCircleQuestion size={26} color={mart.color.goldDeep} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="label" weight="bold">
                    {t('mart.needAdvice', { defaultValue: 'Not sure what to buy?' })}
                  </Text>
                  <Text variant="caption" color={mart.color.muted}>
                    {t('mart.talkExpert', { defaultValue: 'Talk to an expert' })}
                  </Text>
                </View>
                <ChevronRight size={22} color={mart.color.muted} />
              </Pressable>
              {again.length > 0 ? (
                <>
                  <SectionHeader title={t('mart.buyAgain', { defaultValue: 'Buy again' })} />
                  <Rail items={again} />
                </>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </MartScreen>
  );
}
