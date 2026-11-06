import React from 'react';
import { ScrollView, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../theme';
import { AppHeader } from './AppHeader';

export interface ScreenContainerProps {
  showBack?: boolean;
  contentStyle?: ViewStyle;
  /** Stays fixed under the scrolling content (above the tab bar), e.g. a Call button that must always show. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function ScreenContainer({ showBack = false, contentStyle, footer, children }: ScreenContainerProps) {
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
        {children}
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
