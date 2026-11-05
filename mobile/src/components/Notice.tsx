import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Info, RotateCw } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../theme';
import { Button, Text } from './primitives';

/**
 * Amber info strip. Defaults to the "demo only" notice shown under every feature that has no live data yet.
 * With `onRetry` it is an error strip with a "Try again" button under the message.
 */
export function Notice({
  message,
  icon: Icon = Info,
  onRetry,
  retrying = false,
}: {
  message?: string;
  icon?: LucideIcon;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const { t } = useTranslation();
  const strip = (
    <View
      accessibilityRole="text"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        padding: theme.spacing.md,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.status.warningBorder,
        backgroundColor: theme.color.status.warningBg,
      }}
    >
      <Icon size={theme.iconSize.row} color={theme.color.status.warningText} strokeWidth={2.25} />
      <Text variant="body" color={theme.color.status.warningText} style={{ flex: 1 }}>
        {message ?? t('common.demoNotice')}
      </Text>
    </View>
  );
  if (!onRetry) return strip;
  return (
    <View style={{ gap: theme.spacing.xs }} accessibilityLiveRegion="polite">
      {strip}
      <Button label={t('errors.retry')} icon={RotateCw} variant="secondary" compact loading={retrying} onPress={onRetry} />
    </View>
  );
}
