import React, { useEffect, useRef, useState } from 'react';
import { Image, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';

import { theme } from '../theme';
import type { LucideIcon } from 'lucide-react-native';
import type { Tint } from '../theme';
import { Text } from './primitives';
import { TINT_ICON_COLOR } from './IconChip';

/** Product photo on the right of each ad: big, so the farmer sees the product at a glance. */
const THUMB = 112;
/**
 * Minimum, not fixed: the photo plus the card's top and bottom padding. Cards grow when a 2-line title or larger
 * text needs more room, and the carousel row stretches every card to the tallest one.
 */
const CARD_MIN_HEIGHT = THUMB + 2 * 12;

/** What one ad card shows: a vendor's paid promotion (GET /ads, see data/ads.ts). */
export interface BannerAd {
  id: string;
  title: string;
  body: string;
  tint: Tint;
  /** Shown when there's no photo. */
  icon: LucideIcon;
  imageUri?: string;
  /** Bundled studio picture of the product, shown when there's no photo or it fails to load. */
  image?: number;
  /** Bottom line, in the accent colour: a call to action, or a price. */
  cta: string;
  /** Price before discount, struck through after the cta. */
  strike?: string;
  /** Tapping it; no chevron when absent. */
  onPress?: () => void;
}
const AUTO_ADVANCE_MS = 5000;

/**
 * Full-width banner ads. One card per screen width; swipe left/right for more, and it moves on by itself
 * every few seconds (paused while the farmer is touching it). Must be a direct child of ScreenContainer:
 * it reaches past the screen's side padding so a swipe can start from the very edge.
 */
export function AdCarousel({ ads }: { ads: BannerAd[] }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const gutter = theme.spacing.md; // ScreenContainer's side padding
  const gap = theme.spacing.sm;
  const cardWidth = width - gutter * 2;
  const step = cardWidth + gap;

  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);

  useEffect(() => {
    if (ads.length < 2 || touching) return;
    const timer = setTimeout(() => {
      const next = (index + 1) % ads.length;
      scrollRef.current?.scrollTo({ x: next * step, animated: true });
      setIndex(next);
    }, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [index, touching, ads.length, step]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / step);
    setIndex(Math.max(0, Math.min(ads.length - 1, i)));
  };

  if (ads.length === 0) return null;

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        disableIntervalMomentum
        onScrollBeginDrag={() => setTouching(true)}
        onScrollEndDrag={() => setTouching(false)}
        onMomentumScrollEnd={onScrollEnd}
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter, gap }}
      >
        {ads.map((ad) => (
          <AdCard key={ad.id} ad={ad} width={cardWidth} />
        ))}
      </ScrollView>

      {ads.length > 1 ? (
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.xs }}
          accessibilityLabel={t('ads.position', { current: index + 1, total: ads.length })}
        >
          {ads.map((ad, i) => (
            <View
              key={ad.id}
              style={{
                width: i === index ? theme.spacing.lg : theme.spacing.xs,
                height: theme.spacing.xs,
                borderRadius: theme.radius.full,
                backgroundColor: i === index ? theme.color.surface.brand : theme.color.border.strong,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The same ad cards stacked one below another, full width, under a heading (bottom of Home). */
export function AdList({ ads, title }: { ads: BannerAd[]; title: string }) {
  if (ads.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="h2">{title}</Text>
      {ads.map((ad) => (
        <AdCard key={ad.id} ad={ad} />
      ))}
    </View>
  );
}

/** Without a width it fills its parent (AdList); the carousel gives each card the screen's width. */
function AdCard({ ad, width }: { ad: BannerAd; width?: number }) {
  const { t } = useTranslation();
  const accent = TINT_ICON_COLOR[ad.tint];
  const [failed, setFailed] = useState(false);

  return (
    <Pressable
      accessibilityRole={ad.onPress ? 'button' : undefined}
      accessibilityLabel={`${t('ads.sponsored')}. ${ad.title}. ${ad.body}. ${ad.cta}`}
      onPress={ad.onPress}
      disabled={!ad.onPress}
      style={({ pressed }) => [
        {
          width,
          minHeight: CARD_MIN_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingLeft: theme.spacing.md,
          paddingRight: theme.spacing.sm,
          paddingVertical: theme.spacing.sm,
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.tint[ad.tint].border,
          backgroundColor: theme.color.tint[ad.tint].bg,
        },
        pressed && ad.onPress && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {/* "Ad" label sits in the corner so it doesn't take a line of the card's height. */}
      <View
        style={{
          position: 'absolute',
          top: theme.spacing.sm + 4,
          right: theme.spacing.sm + 4,
          zIndex: 1,
          paddingHorizontal: theme.spacing.xs,
          borderRadius: theme.radius.full,
          backgroundColor: theme.color.surface.base,
        }}
      >
        <Text variant="micro" weight="bold" color={theme.color.text.muted}>
          {t('ads.sponsored')}
        </Text>
      </View>
      <View style={{ flex: 1, gap: theme.spacing.xxs }}>
        <Text variant="label" weight="bold" numberOfLines={2}>
          {ad.title}
        </Text>
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {ad.body}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
          <Text variant="bodyStrong" weight="bold" color={accent}>
            {ad.cta}
          </Text>
          {ad.strike ? (
            <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {ad.strike}
            </Text>
          ) : null}
          {ad.onPress ? <ChevronRight size={theme.iconSize.inline} color={accent} strokeWidth={2.5} /> : null}
        </View>
      </View>
      <View
        style={{
          width: THUMB,
          height: THUMB,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.surface.base,
          overflow: 'hidden',
        }}
      >
        {ad.imageUri && !failed ? (
          <Image source={{ uri: ad.imageUri }} onError={() => setFailed(true)} accessibilityIgnoresInvertColors style={{ width: THUMB, height: THUMB }} />
        ) : ad.image ? (
          <Image source={ad.image} accessibilityIgnoresInvertColors style={{ width: THUMB, height: THUMB }} />
        ) : (
          <ad.icon size={48} color={accent} strokeWidth={1.75} />
        )}
      </View>
    </Pressable>
  );
}
