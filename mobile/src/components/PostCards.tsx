import React, { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronRight, MapPin, Newspaper, Quote } from 'lucide-react-native';

import { theme } from '../theme';
import { Text } from './primitives';
import { CropImage } from './CropImage';
import { getPosts } from '../api/endpoints';
import { serverDistrict } from '../api/syncProfile';
import type { PostCardOut, PostKind } from '../api/types';
import { mediaUri } from '../data/ads';
import { useFarmStore } from '../store/farmStore';
import { useAppNavigation } from '../navigation/useAppNavigation';

/** The last lists loaded, so a weak network shows yesterday's news instead of nothing. Per kind, district, language. */
const lastLoaded = new Map<string, PostCardOut[]>();

/**
 * News or success stories for the farmer's district (and those for every district), newest first. Loaded each
 * time the screen shows; when that fails the last list stays. `null` only before anything has loaded.
 */
export function usePosts(kind: PostKind, limit: number): PostCardOut[] | null {
  const { i18n } = useTranslation();
  const district = useFarmStore((s) => s.district);
  const key = `${kind}|${district}|${i18n.language}|${limit}`;
  const [posts, setPosts] = useState<PostCardOut[] | null>(() => lastLoaded.get(key) ?? null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const { state, district: name } = serverDistrict(district);
      getPosts(kind, state, name, limit)
        .then((list) => {
          lastLoaded.set(key, list);
          if (active) setPosts(list);
        })
        .catch(() => active && setPosts((old) => old ?? lastLoaded.get(key) ?? []));
      return () => {
        active = false;
      };
      // `key` covers kind, district, language (titles come back in it) and limit.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]),
  );

  return posts;
}

/** "5 Dec" / "5 డిసెం". */
export function postDate(iso: string, lang: string): string {
  return new Date(iso).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short' });
}

/** Made-up demo content is always marked, so nobody takes a sample farmer for a real one. */
export function SampleTag() {
  const { t } = useTranslation();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: theme.spacing.xs,
        borderRadius: theme.radius.full,
        backgroundColor: theme.color.status.warningBg,
        borderWidth: 1,
        borderColor: theme.color.status.warningBorder,
      }}
    >
      <Text variant="micro" weight="bold" color={theme.color.status.warningText}>
        {t('posts.sample')}
      </Text>
    </View>
  );
}

/** Title with a "See all" link on the right. */
function SectionHeader({ title, onSeeAll }: { title: string; onSeeAll: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: theme.spacing.xs }}>
      <Text variant="h2" accessibilityRole="header">
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('posts.seeAll')}: ${title}`}
        onPress={onSeeAll}
        hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: theme.touchTarget.minimum }}
      >
        <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
          {t('posts.seeAll')}
        </Text>
        <ChevronRight size={18} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}

/** One news item: picture (or a newspaper icon) on the left, the headline and where it comes from. */
export function NewsCard({ post }: { post: PostCardOut }) {
  const { t, i18n } = useTranslation();
  const { openPost } = useAppNavigation();
  const meta = [post.source_name, postDate(post.published_at, i18n.language)].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('posts.news')}. ${post.title}. ${meta}`}
      onPress={() => openPost(post.id)}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          gap: theme.spacing.sm,
          padding: theme.spacing.sm,
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.border.default,
          backgroundColor: theme.color.surface.base,
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View
        style={{
          width: 76,
          height: 76,
          borderRadius: theme.radius.md,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.tint.sky.bg,
        }}
      >
        {post.image_url ? (
          <Image source={{ uri: mediaUri(post.image_url) }} style={{ width: 76, height: 76 }} accessibilityIgnoresInvertColors />
        ) : post.crop ? (
          <CropImage code={post.crop.code} size={56} />
        ) : (
          <Newspaper size={30} color={theme.color.status.infoText} strokeWidth={1.75} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {post.sample ? <SampleTag /> : null}
        <Text variant="bodyStrong" numberOfLines={2}>
          {post.title}
        </Text>
        <Text variant="caption" color={theme.color.text.secondary} numberOfLines={2}>
          {post.summary}
        </Text>
        <Text variant="micro" color={theme.color.text.tertiary} numberOfLines={1}>
          {meta}
        </Text>
      </View>
    </Pressable>
  );
}

/** One success story: the farmer, their crop, and the result in a line. Fills its parent unless given a width. */
export function StoryCard({ post, width }: { post: PostCardOut; width?: number }) {
  const { t } = useTranslation();
  const { openPost } = useAppNavigation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('posts.story')}. ${post.title}. ${post.farmer_name ?? ''}, ${post.farmer_place ?? ''}`}
      onPress={() => openPost(post.id)}
      style={({ pressed }) => [
        {
          width,
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: theme.color.tint.leaf.border,
          backgroundColor: theme.color.tint.leaf.bg,
        },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {post.image_url ? (
        <Image
          source={{ uri: mediaUri(post.image_url) }}
          style={{ width: '100%', height: 132 }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={{ padding: theme.spacing.md, gap: theme.spacing.xs, flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          {post.crop ? (
            <CropImage code={post.crop.code} size={44} />
          ) : (
            <Quote size={28} color={theme.color.surface.brandDeep} strokeWidth={2} />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {post.farmer_name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <MapPin size={13} color={theme.color.text.muted} />
              <Text variant="micro" color={theme.color.text.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
                {post.farmer_place}
              </Text>
            </View>
          </View>
          {post.sample ? <SampleTag /> : null}
        </View>
        <Text variant="label" weight="bold" numberOfLines={2}>
          {post.title}
        </Text>
        <Text variant="caption" color={theme.color.text.secondary} numberOfLines={3}>
          {post.summary}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 'auto', paddingTop: theme.spacing.xxs }}>
          <Text variant="caption" weight="semibold" color={theme.color.surface.brandDeep}>
            {t('posts.readStory')}
          </Text>
          <ChevronRight size={16} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
        </View>
      </View>
    </Pressable>
  );
}

/** Home: the three newest news items. Hidden when there is none. */
export function HomeNews() {
  const { t } = useTranslation();
  const { open } = useAppNavigation();
  const posts = usePosts('news', 3);
  if (!posts?.length) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={t('posts.newsTitle')} onSeeAll={() => open('News')} />
      {posts.map((p) => (
        <NewsCard key={p.id} post={p} />
      ))}
    </View>
  );
}

/**
 * Home: success stories, swiped sideways (the next card peeks in at the edge). Must be a direct child of
 * ScreenContainer, like FarmCarousel, so the row can reach the screen's edges. Hidden when there is none.
 */
export function HomeStories() {
  const { t } = useTranslation();
  const { open } = useAppNavigation();
  const { width } = useWindowDimensions();
  const posts = usePosts('story', 6);
  if (!posts?.length) return null;
  const gutter = theme.spacing.md; // ScreenContainer's side padding
  const gap = theme.spacing.sm;
  const cardWidth = posts.length > 1 ? Math.min(width - gutter * 2 - 44, 340) : width - gutter * 2;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={t('posts.storiesTitle')} onSeeAll={() => open('Stories')} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + gap}
        decelerationRate="fast"
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter, gap }}
      >
        {posts.map((p) => (
          <StoryCard key={p.id} post={p} width={cardWidth} />
        ))}
      </ScrollView>
    </View>
  );
}
