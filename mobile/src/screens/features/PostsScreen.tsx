import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Newspaper, Sprout } from 'lucide-react-native';

import { theme } from '../../theme';
import { Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { NewsCard, StoryCard, usePosts } from '../../components/PostCards';
import type { PostKind } from '../../api/types';

/** Every news item, or every success story, for the farmer's district (Home → See all). */
function PostsList({ kind }: { kind: PostKind }) {
  const { t } = useTranslation();
  const posts = usePosts(kind, 50);
  const news = kind === 'news';
  const Icon = news ? Newspaper : Sprout;

  return (
    <ScreenContainer showBack ads>
      <Text variant="h1" accessibilityRole="header">
        {news ? t('posts.newsTitle') : t('posts.storiesTitle')}
      </Text>
      <Text variant="body" color={theme.color.text.muted}>
        {news ? t('posts.newsIntro') : t('posts.storiesIntro')}
      </Text>
      {posts === null ? (
        <Card style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
          <ActivityIndicator color={theme.color.surface.brand} />
        </Card>
      ) : posts.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.lg }}>
          <Icon size={36} color={theme.color.text.muted} strokeWidth={1.5} />
          <Text variant="body" align="center" color={theme.color.text.muted}>
            {news ? t('posts.noNews') : t('posts.noStories')}
          </Text>
        </Card>
      ) : (
        <View style={{ gap: theme.spacing.sm }}>
          {posts.map((p) => (news ? <NewsCard key={p.id} post={p} /> : <StoryCard key={p.id} post={p} />))}
        </View>
      )}
    </ScreenContainer>
  );
}

export const NewsScreen = () => <PostsList kind="news" />;
export const StoriesScreen = () => <PostsList kind="story" />;
