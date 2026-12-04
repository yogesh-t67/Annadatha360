import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MapPin, MessageCircleQuestion } from 'lucide-react-native';

import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { CATEGORIES, CROPS, PROBLEMS, productById, PRODUCTS, saving, cheapestInStock } from './martData';
import { Chip, MartBar, ProductCard, useLang, useMartNav } from './martComponents';

function Row({ ids }: { ids: number[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md, paddingBottom: 4 }}>
      {ids.map((id) => (
        <ProductCard key={id} product={productById(id)} width={168} />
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
  const offers = PRODUCTS.filter((p) => saving(cheapestInStock(p)) >= 50).map((p) => p.id);
  return (
    <ScreenContainer>
      <MartBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
          <MapPin size={16} color={theme.color.text.muted} />
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
            {t('mart.deliveringTo', { defaultValue: 'Delivering to Guntur 522001' })}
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

      <View style={{ backgroundColor: theme.color.surface.brandDeep, borderRadius: theme.radius.lg, padding: theme.spacing.md, gap: 4 }}>
        <Text variant="h2" color={theme.color.text.inverse}>
          {t('mart.bannerTitle', { defaultValue: 'Kharif seed offers' })}
        </Text>
        <Text variant="body" color={theme.color.text.inverseMuted}>
          {t('mart.bannerText', { defaultValue: 'Paddy and cotton seed at lower prices' })}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartList', { category: 'seeds' })} style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: theme.color.surface.base, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.md, minHeight: 44, justifyContent: 'center' }}>
          <Text variant="label" weight="bold" color={theme.color.surface.brandDeep}>
            {t('mart.shopSeeds', { defaultValue: 'Shop seeds' })}
          </Text>
        </Pressable>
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

      <SectionTitle>{t('mart.forYourCrop', { defaultValue: 'Popular for Paddy' })}</SectionTitle>
      <Row ids={[1, 2, 8]} />

      <SectionTitle>{t('mart.offersToday', { defaultValue: 'Offers today' })}</SectionTitle>
      <Row ids={offers} />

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

      <SectionTitle>{t('mart.buyAgain', { defaultValue: 'Buy again' })}</SectionTitle>
      <Row ids={[2, 3]} />
    </ScreenContainer>
  );
}
