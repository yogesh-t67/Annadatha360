import React from 'react';
import { ScrollView, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../theme';
import { useTranslation } from 'react-i18next';

import { AppHeader } from './AppHeader';
import { AdCarousel, AdList } from './AdCarousel';
import { useBannerAds } from './useBannerAds';

export interface ScreenContainerProps {
  showBack?: boolean;
  contentStyle?: ViewStyle;
  /** Stays fixed under the scrolling content (above the tab bar), e.g. a Call button that must always show. */
  footer?: React.ReactNode;
  /** Vendors' paid ads: the banner carousel above the content and the ad cards below it (hidden when none). */
  ads?: boolean;
  children: React.ReactNode;
}

/** Ads around a screen's content. Product sales are Annadata's income, so most screens show them. */
function WithAds({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const banners = useBannerAds();
  return (
    <>
      <AdCarousel ads={banners.top} />
      {children}
      <AdList ads={banners.feed} title={t('ads.forYou')} />
    </>
  );
}

export function ScreenContainer({ showBack = false, contentStyle, footer, ads = false, children }: ScreenContainerProps) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface.canvas }} edges={['top', 'left', 'right']}>
      <AppHeader showBack={showBack} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          {
            paddingHorizontal: theme.spacing.md,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.sm,
          },
          contentStyle,
        ]}
      >
        {ads ? <WithAds>{children}</WithAds> : children}
      </ScrollView>
      {footer ? (
        <View
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            backgroundColor: theme.color.surface.base,
            borderTopWidth: 1,
            borderTopColor: theme.color.border.default,
            ...theme.elevation.level2,
            shadowOffset: { width: 0, height: -4 },
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
