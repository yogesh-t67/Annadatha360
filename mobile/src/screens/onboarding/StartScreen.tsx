import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronRight, LogIn, UserPlus } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle } from '../../components/Blocks';
import { useAppNavigation } from '../../navigation/useAppNavigation';

/** After "Get started": a new farmer registers; a farmer Annadata already knows (registered before, or added
 * from a village list) logs in with their phone number and gets their profile back. */
export function StartScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();

  return (
    <ScreenContainer showBack>
      <ScreenTitle icon={UserPlus}>{t('start.title')}</ScreenTitle>
      <Choice
        icon={UserPlus}
        title={t('start.register')}
        body={t('start.registerBody')}
        onPress={() => navigation.navigate('Language')}
      />
      <Choice
        icon={LogIn}
        title={t('start.login')}
        body={t('start.loginBody')}
        onPress={() => navigation.navigate('VerifyPhone', { mode: 'login' })}
      />
    </ScreenContainer>
  );
}

function Choice({ icon: Icon, title, body, onPress }: { icon: LucideIcon; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        padding: theme.spacing.lg,
        minHeight: 96,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: theme.color.surface.base,
        transform: [{ scale: pressed ? 0.98 : 1 }],
        ...theme.elevation.level1,
      })}
    >
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.surface.brandSoft,
        }}
      >
        <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: theme.spacing.xxs }}>
        <Text variant="h2">{title}</Text>
        <Text variant="body" color={theme.color.text.muted}>
          {body}
        </Text>
      </View>
      <ChevronRight size={theme.iconSize.row} color={theme.color.text.muted} />
    </Pressable>
  );
}
