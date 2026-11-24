import React, { useState } from 'react';
import { Image, Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, FieldError, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { SelectedBadge, TileGrid } from '../../components/FeatureTile';
import { SelectField } from '../../components/SelectField';
import { CropImage } from '../../components/CropImage';
import { cropImages, crops, stages } from '../../data/farm';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { hasSession } from '../../api/tokens';
import { syncProfile } from '../../api/syncProfile';

export function CropSelectionScreen() {
  const { t, i18n } = useTranslation();
  const { enterApp } = useAppNavigation();
  const crop = useFarmStore((s) => s.crop);
  const acres = useFarmStore((s) => s.acres);
  const stage = useFarmStore((s) => s.stage);
  const update = useFarmStore((s) => s.update);
  const completeOnboarding = useFarmStore((s) => s.completeOnboarding);
  // Exact square tiles, 3 per row. A percentage width + aspectRatio let Android draw the photo at its full
  // natural height (very tall tiles), so the size is computed from the screen width instead.
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - theme.spacing.md * 2 - theme.spacing.sm * 2) / 3) - 1;

  /** Errors show only after the farmer taps Finish. */
  const [tried, setTried] = useState(false);
  const acresOk = Number(acres) > 0;
  const acresError = tried && !acresOk ? t('cropSelection.areaNeeded') : null;

  function finish() {
    setTried(true);
    if (!acresOk) return;
    completeOnboarding();
    enterApp();
    // Best effort: send the profile to the backend if the phone was verified. Never blocks the app.
    hasSession()
      .then((signedIn) => (signedIn ? syncProfile(useFarmStore.getState(), i18n.language) : undefined))
      .catch((e) => console.warn('Profile sync failed', e));
  }

  return (
    <ScreenContainer showBack>
      <StepProgress step={4} />
      <ScreenTitle>{t('cropSelection.title')}</ScreenTitle>

      <TileGrid>
        {crops.map((c) => {
          const selected = crop === c.code;
          return (
            <Pressable
              key={c.code}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`crops.${c.code}`)}
              onPress={() => update({ crop: c.code })}
              style={({ pressed }) => ({
                width: tile,
                overflow: 'hidden',
                borderRadius: theme.radius.lg,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? theme.color.surface.brand : theme.color.border.default,
                backgroundColor: selected ? theme.color.surface.brandSoft : theme.color.surface.base,
                transform: [{ scale: pressed ? 0.98 : 1 }],
                ...theme.elevation.level1,
              })}
            >
              {cropImages[c.code] ? (
                <Image
                  source={cropImages[c.code]}
                  accessibilityIgnoresInvertColors
                  resizeMode="cover"
                  style={{ width: tile, height: tile, backgroundColor: theme.color.surface.sunken }}
                />
              ) : (
                // Crops without a picture yet (added for imported farmers): the crop's category icon
                <View style={{ width: tile, height: tile, alignItems: 'center', justifyContent: 'center' }}>
                  <CropImage code={c.code} size={Math.round(tile * 0.6)} />
                </View>
              )}
              <View style={{ paddingHorizontal: theme.spacing.xs, paddingVertical: theme.spacing.xs, minHeight: theme.touchTarget.minimum, justifyContent: 'center' }}>
                <Text variant="bodyStrong" align="center" numberOfLines={2}>
                  {t(`crops.${c.code}`)}
                </Text>
              </View>
              {selected ? <SelectedBadge /> : null}
            </Pressable>
          );
        })}
      </TileGrid>

      <TextField
        label={t('cropSelection.area')}
        required
        error={acresError}
        value={acres}
        onChangeText={(v) => update({ acres: v.replace(/[^\d.]/g, '') })}
        keyboardType="decimal-pad"
      />
      <SelectField
        label={t('cropSelection.stage')}
        value={stage}
        options={stages.map((s) => ({ value: s, label: t(`stages.${s}`) }))}
        onChange={(v) => update({ stage: v })}
      />
      <Button
        label={t('common.finish')}
        trailingIcon={ArrowRight}
        onPress={finish}
      />
      <FieldError error={acresError ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
