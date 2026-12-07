import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CalendarClock, LogIn, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { GuideLoading, GuideProgress, SowingPrompt, TimelineStep, useCropGuide } from './guideUi';

/**
 * The crop guide of the farm on screen: day N of the season, what to do now, and every step from sowing to
 * harvest with its dates. Starts with "When did you sow?" when the sowing date isn't known.
 */
export function CropGuideScreen() {
  const { t } = useTranslation();
  const { state, reload } = useCropGuide();

  return (
    <ScreenContainer showBack ads>
      <View style={{ gap: theme.spacing.xxs }}>
        <Text variant="h1" accessibilityRole="header">
          {t('guide.title')}
        </Text>
        <Text variant="body" color={theme.color.text.muted}>
          {t('guide.intro')}
        </Text>
      </View>

      {state.kind === 'loading' ? (
        <GuideLoading />
      ) : state.kind === 'error' ? (
        <Notice icon={TriangleAlert} message={t(state.messageKey)} onRetry={reload} />
      ) : state.kind === 'signedOut' ? (
        <Card style={{ alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.lg }}>
          <LogIn size={32} color={theme.color.text.muted} />
          <Text variant="body" align="center" color={theme.color.text.muted}>
            {t('guide.signInFirst')}
          </Text>
        </Card>
      ) : state.kind === 'needsSowing' ? (
        <SowingPrompt fieldId={state.fieldId} crop={state.crop} onDone={reload} />
      ) : state.guide.steps.length === 0 ? (
        <>
          <GuideProgress guide={state.guide} />
          <Card style={{ alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.lg }}>
            <CalendarClock size={32} color={theme.color.text.muted} />
            <Text variant="body" align="center" color={theme.color.text.muted}>
              {t('guide.noGuideYet')}
            </Text>
          </Card>
        </>
      ) : (
        <>
          <GuideProgress guide={state.guide} />
          <Text variant="h2" accessibilityRole="header" style={{ marginTop: theme.spacing.xs }}>
            {t('guide.allSteps')}
          </Text>
          <View>
            {state.guide.steps.map((step, i) => (
              <TimelineStep key={step.id} step={step} last={i === state.guide.steps.length - 1} crop={state.guide.crop?.code} />
            ))}
          </View>
          <Text variant="caption" color={theme.color.text.tertiary}>
            {t('guide.disclaimer')}
          </Text>
        </>
      )}
    </ScreenContainer>
  );
}
