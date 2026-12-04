import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react-native';

import { theme } from '../../theme';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { CATEGORIES, cheapestInStock, discountPercent, PRODUCTS, productById } from './martData';
import { MartBar, ProductCard, useMartNav } from './martComponents';

function Row({ ids }: { ids: number[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs, paddingRight: theme.spacing.md }}>
      {ids.map((id) => (
        <ProductCard key={id} product={productById(id)} width={156} />
      ))}
    </ScrollView>
  );
}

/** AgriMart's front page: search, categories, and product rows picked for the farmer's crop. */
export function MartHomeScreen() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const offers = PRODUCTS.filter((p) => discountPercent(cheapestInStock(p)) >= 15).map((p) => p.id);
  return (
    <ScreenContainer>
      <MartBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
          <MapPin size={14} color={theme.color.text.muted} />
          <Text variant="caption" color={theme.color.text.muted}>
            {t('mart.deliveringTo', { defaultValue: 'Delivering to Guntur 522001' })}
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartOrders')} hitSlop={8}>
          <Text variant="caption" weight="bold" color={theme.color.text.link}>
            {t('mart.myOrders', { defaultValue: 'My orders' })}
          </Text>
        </Pressable>
      </View>

      <View style={{ backgroundColor: theme.color.surface.brand, borderRadius: theme.radius.lg, padding: theme.spacing.md, gap: theme.spacing.xs }}>
        <Text variant="h2" color={theme.color.text.inverse}>
          {t('mart.bannerTitle', { defaultValue: 'Kharif seed offers' })}
        </Text>
        <Text variant="caption" color={theme.color.text.inverseMuted}>
          {t('mart.bannerText', { defaultValue: 'Up to 20% off on paddy and cotton seed' })}
        </Text>
        <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
          <Button compact variant="onBrand" label={t('mart.shopSeeds', { defaultValue: 'Shop seeds' })} onPress={() => nav.navigate('MartList', { category: 'seeds' })} />
        </View>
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
              <View style={{ width: 40, height: 40, borderRadius: theme.radius.sm, backgroundColor: theme.color.surface.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={22} color={theme.color.surface.brandDeep} strokeWidth={2} />
              </View>
              <Text variant="micro" weight="semibold" align="center" numberOfLines={2}>
                {name}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle>{t('mart.forYourCrop', { defaultValue: 'For your Paddy' })}</SectionTitle>
      <Row ids={[1, 2, 8]} />

      <SectionTitle>{t('mart.offersToday', { defaultValue: 'Offers today' })}</SectionTitle>
      <Row ids={offers} />

      <SectionTitle>{t('mart.buyAgain', { defaultValue: 'Buy again' })}</SectionTitle>
      <Row ids={[2, 3]} />
    </ScreenContainer>
  );
}
