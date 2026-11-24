import { markPhoneVerifiedForRegistration } from '../../api/tokens';
import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { Check, MapPin, Phone, TriangleAlert, UserRoundCheck, X } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle } from '../../components/Blocks';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { RootStackParamList } from '../../navigation/types';
import { confirmMe, notMe } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { districtKeyFromServer, localProfileFromServer, syncFarms, syncProfile } from '../../api/syncProfile';
import type { Farmer } from '../../api/types';
import { setStoredLanguage } from '../../i18n';

/**
 * "Is this you?" after the OTP, for a phone whose profile an admin imported from a farmer list
 * (farmer.needs_confirmation). Yes → the server's profile fills the app and only the acres are asked.
 * No → the imported profile is set aside and the farmer registers as new.
 */
export function ConfirmProfileScreen() {
  const { t, i18n } = useTranslation();
  const { navigation, enterApp } = useAppNavigation();
  const { farmer, returnTo } = useRoute<RouteProp<RootStackParamList, 'ConfirmProfile'>>().params;
  const update = useFarmStore((s) => s.update);
  const completeOnboarding = useFarmStore((s) => s.completeOnboarding);

  const [step, setStep] = useState<'ask' | 'acres'>('ask');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [acres, setAcres] = useState(() => {
    const s = useFarmStore.getState();
    return s.onboarded ? s.acres : '';
  });
  const [acresError, setAcresError] = useState(false);
  const [crop, setCrop] = useState(farmer.primary_crop);

  // The farmer must answer (Yes / No): going back to the phone step would leave the imported account signed in.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const cropName = (c: Farmer['primary_crop']) => (c ? t(`crops.${c.code}`, { defaultValue: c.name }) : '');
  const districtKey = districtKeyFromServer(farmer.location.district);
  const district = districtKey ? t(`districts.${districtKey}`) : (farmer.location.district ?? '');

  function yes() {
    setBusy('yes');
    setErrorKey(null);
    confirmMe()
      .then((confirmed) => {
        // The server's profile wins: fill the phone from it, never push the phone's old details over it.
        update(localProfileFromServer(confirmed));
        const lang = confirmed.preferred_language === 'en' ? 'en' : 'te';
        if (lang !== i18n.language) setStoredLanguage(lang).catch((e) => console.warn('Language change failed', e));
        if (confirmed.primary_crop) {
          setCrop(confirmed.primary_crop);
          setStep('acres');
        } else if (useFarmStore.getState().onboarded) {
          finish(false);
        } else {
          // No crop in the imported list: the usual crop step (village etc. are already filled in).
          navigation.replace('CropSelection');
        }
      })
      .catch((e) => setErrorKey(errorMessageKey(e)))
      .finally(() => setBusy(null));
  }

  /** `withAcres` false: "Don't know" — no new farm is made on the server (a farm needs acres). */
  function finish(withAcres: boolean) {
    if (withAcres && !(Number(acres) > 0)) {
      setAcresError(true);
      return;
    }
    const wasOnboarded = useFarmStore.getState().onboarded;
    if (withAcres) update({ acres });
    else if (!wasOnboarded) update({ acres: '' });
    completeOnboarding();
    enterApp();
    // Same field sync as onboarding, but without the profile part: the confirmed profile stays as it is.
    syncFarms(useFarmStore.getState()).catch((e) => console.warn('Farm sync failed', e));
  }

  function no() {
    Alert.alert(t('confirmProfile.notMeTitle'), t('confirmProfile.notMeBody'), [
      { text: t('confirmProfile.cancel'), style: 'cancel' },
      { text: t('confirmProfile.notMeConfirm'), style: 'destructive', onPress: startAsNew },
    ]);
  }

  function startAsNew() {
    setBusy('no');
    setErrorKey(null);
    notMe()
      .then(() => {
        const state = useFarmStore.getState();
        if (state.onboarded) {
          // A farmer already set up on this phone: their own details go to the new account (as after a normal OTP).
          syncProfile(state, i18n.language).catch((e) => console.warn('Profile sync failed', e));
          if (returnTo === 'back') {
            navigation.pop(2); // this screen and Verify phone
            return;
          }
        }
        if (state.onboarded || state.name.trim()) {
          navigation.replace('FarmLocation');
        } else {
          // Came in through Login, so registration hasn't asked their name yet: from the start (phone already verified).
          markPhoneVerifiedForRegistration();
          navigation.replace('Language');
        }
      })
      .catch((e) => setErrorKey(errorMessageKey(e)))
      .finally(() => setBusy(null));
  }

  if (step === 'acres') {
    return (
      <ScreenContainer>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          {crop ? <CropImage code={crop.code} size={64} /> : null}
          <Text variant="h1" style={{ flexShrink: 1 }}>
            {t('confirmProfile.acresTitle', { crop: cropName(crop) })}
          </Text>
        </View>
        <TextField
          label={t('cropSelection.area')}
          error={acresError ? t('cropSelection.areaNeeded') : null}
          value={acres}
          onChangeText={(v) => {
            setAcres(v.replace(/[^\d.]/g, ''));
            setAcresError(false);
          }}
          keyboardType="decimal-pad"
          autoFocus
        />
        <Button label={t('common.finish')} icon={Check} onPress={() => finish(true)} />
        <Button label={t('confirmProfile.dontKnow')} variant="secondary" onPress={() => finish(false)} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ScreenTitle icon={UserRoundCheck}>{t('confirmProfile.title')}</ScreenTitle>

      <Card padding="md">
        {farmer.name ? <Text variant="h2">{farmer.name}</Text> : null}
        {farmer.location.village || farmer.location.mandal || district ? (
          <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
            <MapPin size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
            <View style={{ flexShrink: 1 }}>
              {farmer.location.village ? <Text variant="bodyStrong">{farmer.location.village}</Text> : null}
              <Text variant="body" color={theme.color.text.muted}>
                {[farmer.location.mandal, district].filter(Boolean).join(', ')}
              </Text>
            </View>
          </View>
        ) : null}
        {farmer.primary_crop ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <CropImage code={farmer.primary_crop.code} size={40} />
            <Text variant="bodyStrong">{cropName(farmer.primary_crop)}</Text>
          </View>
        ) : null}
        {farmer.phone ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <Phone size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
            <Text variant="body">{farmer.phone}</Text>
          </View>
        ) : null}
      </Card>

      <Button label={t('confirmProfile.yes')} icon={Check} loading={busy === 'yes'} disabled={busy !== null} onPress={yes} />
      <Button label={t('confirmProfile.no')} icon={X} variant="secondary" loading={busy === 'no'} disabled={busy !== null} onPress={no} />

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}
    </ScreenContainer>
  );
}
