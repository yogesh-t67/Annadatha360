import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MapPin, MessageCircleQuestion } from 'lucide-react-native';

import { getMartHome, getMartOrders, getMartProducts } from '../../api/endpoints';
import type { MartProductOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { CATEGORIES, CROPS, cropName, PROBLEMS } from './martData';
import { useMartQuery, QueryState } from './martHooks';
import { Chip, MartBar, ProductCard, useLang, useMartNav } from './martComponents';

function Row({ items }: { items: MartProductOut[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md, paddingBottom: 4 }}>
      {items.map((p) => (
        <ProductCard key={p.id} product={p} width={168} />
      ))}
    </ScrollView>
  );
}

/**
 * AgriMart's front page, built around how a farmer shops: pick your crop, say what is wrong in the field,
 * or browse by type. Big tiles, big text, rupees saved, and an expert one tap away.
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
    <ScreenContainer>
      <MartBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
          <MapPin size={16} color={theme.color.text.muted} />
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
            {t('mart.deliveringToYou', { defaultValue: 'Products available in your district' })}
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartOrders')} hitSlop={10}>
          <Text variant="label" weight="bold" color={theme.color.text.link}>
            {t('mart.myOrders', { defaultValue: 'My orders' })}
          </Text>
        </Pressable>
      </View>

      <Text variant="label" color={theme.color.text.secondary}>
        {t('mart.yourCrops', { defaultValue: 'Shop for your crop' })}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
        {CROPS.map((c) => (
          <Chip key={c.id} label={c[lang]} on={false} onPress={() => nav.navigate('MartList', { category: 'all', crop: c.id })} />
        ))}
      </ScrollView>

      <SectionTitle>{t('mart.whatsWrong', { defaultValue: 'What do you need help with?' })}</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {PROBLEMS.map((p) => {
          const Icon = p.icon;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p[lang]}
              onPress={() => nav.navigate('MartList', { problem: p.id })}
              style={({ pressed }) => ({
                width: '48.5%',
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.xs,
                padding: theme.spacing.sm,
                minHeight: 76,
                backgroundColor: theme.color.surface.brandSoft,
                borderWidth: 1,
                borderColor: theme.color.border.brand,
                borderRadius: theme.radius.lg,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.color.surface.base, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={22} color={theme.color.surface.brandDeep} strokeWidth={2} />
              </View>
              <Text variant="label" weight="bold" style={{ flex: 1 }}>
                {p[lang]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle>{t('mart.shopByCategory', { defaultValue: 'Shop by category' })}</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {CATEGORIES.map((c) => {
          const Icon = c.icon;
          const name = t(`mart.categories.${c.id}`, { defaultValue: c.name });
          return (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={name}
              onPress={() => nav.navigate('MartList', { category: c.id })}
              style={({ pressed }) => ({
                width: '23.5%',
                alignItems: 'center',
                gap: 6,
                paddingVertical: theme.spacing.sm,
                backgroundColor: theme.color.surface.raised,
                borderWidth: 1,
                borderColor: theme.color.border.default,
                borderRadius: theme.radius.md,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <View style={{ width: 44, height: 44, borderRadius: theme.radius.sm, backgroundColor: theme.color.surface.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={24} color={theme.color.surface.brandDeep} strokeWidth={2} />
              </View>
              <Text variant="caption" weight="semibold" align="center" numberOfLines={2}>
                {name}
              </Text>
            </Pressable>
          );
        })}
      </View>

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
          return sections.length === 0 && (all.data?.length ?? 0) === 0 ? (
            <Text variant="body" color={theme.color.text.muted}>
              {t('mart.nothingYet', { defaultValue: 'No products are on sale in your district yet. Please check again soon.' })}
            </Text>
          ) : (
            <>
              {sections.map((x) => (
                <React.Fragment key={x.key}>
                  <SectionTitle>{x.title}</SectionTitle>
                  <Row items={x.items} />
                </React.Fragment>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => open('Expert')}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: theme.color.status.infoBg, borderRadius: theme.radius.lg, padding: theme.spacing.sm, minHeight: 72, opacity: pressed ? 0.85 : 1 })}
              >
                <MessageCircleQuestion size={30} color={theme.color.status.infoText} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" weight="bold" color={theme.color.status.infoText}>
                    {t('mart.needAdvice', { defaultValue: 'Not sure what to buy?' })}
                  </Text>
                  <Text variant="caption" color={theme.color.status.infoText}>
                    {t('mart.talkExpert', { defaultValue: 'Talk to an expert' })}
                  </Text>
                </View>
                <ChevronRight size={22} color={theme.color.status.infoText} />
              </Pressable>
              {again.length > 0 ? (
                <>
                  <SectionTitle>{t('mart.buyAgain', { defaultValue: 'Buy again' })}</SectionTitle>
                  <Row items={again} />
                </>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </ScreenContainer>
  );
}
