import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, MapPin } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, FieldError, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle } from '../../components/Blocks';
import { LocationForm, PlaceValue, placeComplete } from '../../components/LocationForm';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { syncProfileInBackground } from '../../api/syncProfile';

/**
 * Profile → Address: the same place pickers as onboarding, on a draft that is saved only with Save. The district
 * decides the weather, prices and local ads, so a change shows up across the app once saved.
 */
export function ProfileAddressScreen() {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const update = useFarmStore((s) => s.update);
  const [draft, setDraft] = useState<PlaceValue>(() => {
    const { region, district, mandal, mandalCode, village, villageCode } = useFarmStore.getState();
    return { region, district, mandal, mandalCode, village, villageCode };
  });
  const [tried, setTried] = useState(false);

  function save() {
    setTried(true);
    if (!placeComplete(draft)) return;
    update({ ...draft, mandal: draft.mandal.trim(), village: draft.village.trim() });
    syncProfileInBackground(i18n.language);
    navigation.goBack();
  }

  return (
    <ScreenContainer showBack>
      <ScreenTitle icon={MapPin}>{t('profile.address')}</ScreenTitle>
      <Text variant="body" color={theme.color.text.muted}>
        {t('profile.addressHint')}
      </Text>
      <LocationForm value={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} showErrors={tried} />
      <Button label={t('profile.save')} icon={Check} onPress={save} />
      <FieldError error={tried && !placeComplete(draft) ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
