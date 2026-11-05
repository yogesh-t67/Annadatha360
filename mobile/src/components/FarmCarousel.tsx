import React, { useEffect, useRef } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';

import { theme } from '../theme';
import { farmName, useFarmStore } from '../store/farmStore';
import { Card, Text } from './primitives';
import { CropImage } from './CropImage';

/** How much of the next farm's card shows at the edge, so the farmer can see there is more to swipe to. */
const PEEK = 28;

/**
 * The farmer's crop on Home: one green card per farm. With more than one farm, swipe sideways to see the next;
 * the card in view becomes the farm every screen is about. Must be a direct child of ScreenContainer (it reaches
 * past the side padding so a swipe can start from the very edge). Adding and editing farms lives on My Farms.
 */
export function FarmCarousel({ onManage }: { onManage: () => void }) {
  const { t } = useTranslation();
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);
  const selectFarm = useFarmStore((s) => s.selectFarm);
  const { width } = useWindowDimensions();

  const many = farms.length > 1;
  const gutter = theme.spacing.md; // ScreenContainer's side padding
  const gap = theme.spacing.sm;
  const cardWidth = width - gutter * 2 - (many ? PEEK : 0);
  const step = cardWidth + gap;
  const activeIndex = Math.max(0, farms.findIndex((f) => f.id === activeFarmId));

  // Keep the farm chosen elsewhere (My Farms) in view.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: activeIndex * step, animated: false });
  }, [activeIndex, step]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.max(0, Math.min(farms.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
    if (farms[i] && farms[i].id !== activeFarmId) selectFarm(farms[i].id);
  };

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <ScrollView
        ref={scrollRef}
        horizontal
        scrollEnabled={many}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        disableIntervalMomentum
        onMomentumScrollEnd={onScrollEnd}
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter, gap }}
      >
        {farms.map((farm) => {
          const label = many ? farmName(farms, farm, t) : t('home.myCrop');
          return (
            // The whole card opens My Farms; "Manage crop" sits on the label line so it takes no extra row.
            <Card
              key={farm.id}
              tone="brand"
              onPress={onManage}
              accessibilityLabel={`${label}: ${t(`crops.${farm.crop}`)}. ${t('home.manageCrop')}`}
              style={{ width: cardWidth, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
            >
              <CropImage code={farm.crop} size={64} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
                  <Text
                    variant="caption"
                    weight="bold"
                    color={theme.color.text.inverseMuted}
                    numberOfLines={1}
                    style={{ flex: 1 }}
                  >
                    {label}
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingLeft: theme.spacing.xs,
                      paddingRight: theme.spacing.xxs,
                      borderRadius: theme.radius.full,
                      borderWidth: 1,
                      borderColor: theme.color.surface.onBrandLine,
                      backgroundColor: theme.color.surface.onBrandGlass,
                    }}
                  >
                    <Text variant="caption" weight="bold" color={theme.color.text.inverse} numberOfLines={1}>
                      {t('home.manageCrop')}
                    </Text>
                    <ChevronRight size={16} color={theme.color.text.inverse} strokeWidth={2.5} />
                  </View>
                </View>
                <Text variant="h1" color={theme.color.text.inverse} numberOfLines={1}>
                  {t(`crops.${farm.crop}`)}
                </Text>
                <Text variant="body" color={theme.color.text.inverseMuted} numberOfLines={1}>
                  {`${t(`stages.${farm.stage}`)} · ${t('home.acresValue', { acres: farm.acres || '0' })}`}
                </Text>
              </View>
            </Card>
          );
        })}
      </ScrollView>

      {many ? (
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.xs }}
          accessibilityLabel={`${activeIndex + 1} / ${farms.length}`}
        >
          {farms.map((farm, i) => (
            <View
              key={farm.id}
              style={{
                width: i === activeIndex ? theme.spacing.lg : theme.spacing.xs,
                height: theme.spacing.xs,
                borderRadius: theme.radius.full,
                backgroundColor: i === activeIndex ? theme.color.surface.brand : theme.color.border.strong,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
