import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MapPin } from 'lucide-react-native';

import { Button, FieldError } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { LocationForm, placeComplete } from '../../components/LocationForm';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';

export function FarmLocationScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const region = useFarmStore((s) => s.region);
  const district = useFarmStore((s) => s.district);
  const mandal = useFarmStore((s) => s.mandal);
  const mandalCode = useFarmStore((s) => s.mandalCode);
  const village = useFarmStore((s) => s.village);
  const villageCode = useFarmStore((s) => s.villageCode);
  const update = useFarmStore((s) => s.update);
  const place = { region, district, mandal, mandalCode, village, villageCode };

  /** Errors show only after the farmer taps Next. */
  const [tried, setTried] = useState(false);

  function next() {
    setTried(true);
    if (!placeComplete(place)) return;
    navigation.navigate('CropSelection');
  }

  return (
    <ScreenContainer showBack>
      <StepProgress step={3} />
      <ScreenTitle icon={MapPin}>{t('farmLocation.title')}</ScreenTitle>
      <LocationForm value={place} onChange={update} showErrors={tried} />
      <Button label={t('common.next')} trailingIcon={ArrowRight} onPress={next} />
      <FieldError error={tried && !placeComplete(place) ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
