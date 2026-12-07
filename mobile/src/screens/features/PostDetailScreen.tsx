import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { ExternalLink, MapPin, Square, TriangleAlert, Volume2 } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { postDate, SampleTag } from '../../components/PostCards';
import { getPost } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { PostOut } from '../../api/types';
import { mediaUri } from '../../data/ads';
import { useScreenVoice } from '../../voice/useScreenVoice';
import type { FeatureStackParamList } from '../../navigation/types';

/** A news item or success story in full, with Listen (read aloud) and, for news, a link to the source. */
export function PostDetailScreen() {
  const { t, i18n } = useTranslation();
  const { id } = useRoute<RouteProp<FeatureStackParamList, 'Post'>>().params;
  const [post, setPost] = useState<PostOut | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const voice = useScreenVoice();

  useEffect(() => {
    let active = true;
    getPost(id)
      .then((p) => {
        if (!active) return;
        setPost(p);
        setErrorKey(null);
      })
      .catch((e) => {
        if (active) setErrorKey(e instanceof ApiError && e.status === 404 ? 'posts.gone' : errorMessageKey(e));
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // The text comes back in the screen's language: load again when the farmer switches language here.
  }, [id, attempt, i18n.language]);

  const retry = useCallback(() => {
    setLoading(true);
    setErrorKey(null);
    setAttempt((a) => a + 1);
  }, []);

  const story = post?.kind === 'story';
  const paragraphs = post ? post.body.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean) : [];

  return (
    <ScreenContainer showBack ads>
      {loading && !post ? (
        <Card style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
          <ActivityIndicator color={theme.color.surface.brand} />
        </Card>
      ) : errorKey && !post ? (
        <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={errorKey === 'posts.gone' ? undefined : retry} retrying={loading} />
      ) : post ? (
        <>
          {post.image_url ? (
            <Image
              source={{ uri: mediaUri(post.image_url) }}
              style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: theme.radius.lg }}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
          ) : null}

          <View style={{ gap: theme.spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
              <Text variant="caption" weight="bold" color={story ? theme.color.surface.brandDeep : theme.color.status.infoText}>
                {story ? t('posts.story') : t('posts.news')}
              </Text>
              <Text variant="caption" color={theme.color.text.tertiary}>
                · {postDate(post.published_at, i18n.language)}
              </Text>
              {post.sample ? <SampleTag /> : null}
            </View>
            <Text variant="h1" accessibilityRole="header">
              {post.title}
            </Text>
          </View>

          {story ? (
            <Card tone="brand" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              {post.crop ? <CropImage code={post.crop.code} size={52} /> : null}
              <View style={{ flex: 1 }}>
                <Text variant="label" weight="bold" color={theme.color.text.inverse}>
                  {post.farmer_name}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <MapPin size={14} color={theme.color.text.inverseMuted} />
                  <Text variant="caption" color={theme.color.text.inverseMuted}>
                    {[post.farmer_place, post.crop?.name].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}

          <Button
            label={voice.speaking ? t('voice.stopSpeaking') : t('voice.listen')}
            icon={voice.speaking ? Square : Volume2}
            variant="soft"
            compact
            onPress={() => voice.toggle([post.title, ...paragraphs].join('. '))}
          />

          <Text variant="label" color={theme.color.text.secondary}>
            {post.summary}
          </Text>
          {paragraphs.map((para, i) => (
            <Text key={i} variant="body">
              {para}
            </Text>
          ))}

          {post.kind === 'news' && post.source_name ? (
            <Card tone="soft" style={{ gap: theme.spacing.xs }}>
              <Text variant="caption" color={theme.color.text.muted}>
                {t('posts.source')}
              </Text>
              <Text variant="bodyStrong">{post.source_name}</Text>
              {post.source_url ? (
                <Button
                  label={t('posts.openSource')}
                  icon={ExternalLink}
                  variant="secondary"
                  compact
                  onPress={() => Linking.openURL(post.source_url!)}
                />
              ) : null}
            </Card>
          ) : null}
        </>
      ) : null}
    </ScreenContainer>
  );
}
