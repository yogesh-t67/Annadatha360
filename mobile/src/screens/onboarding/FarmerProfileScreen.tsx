import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, UserRound } from 'lucide-react-native';

import { Button, FieldError, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { toTeluguName } from '../../i18n/transliterate';
import { isPhoneVerifiedForRegistration } from '../../api/tokens';
import { authMethods } from '../../api/authMethods';

export function FarmerProfileScreen() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const name = useFarmStore((s) => s.name);
  const nameTe = useFarmStore((s) => s.nameTe);
  const update = useFarmStore((s) => s.update);
  /** Errors show only after the farmer taps Next, not while they are still typing. */
  const [tried, setTried] = useState(false);
  /** Asking the server which login it offers (normally already known from the Welcome screen). */
  const [checking, setChecking] = useState(false);
  const nameError = tried && name.trim().length < 2 ? t('farmerProfile.nameNeeded') : null;

  function next() {
    setTried(true);
    if (name.trim().length < 2) return;
    // The number was just verified on the Login screen (no account yet), or a fresh account was made by
    // "Not me": straight to the farm.
    if (isPhoneVerifiedForRegistration()) {
      navigation.navigate('FarmLocation');
      return;
    }
    // Otherwise the phone number is asked once, on the next screen: a password account on servers with
    // password login (the demo), else Verify phone (SMS code).
    setChecking(true);
    authMethods()
      .then((m) => navigation.navigate(m.password ? 'CreateAccount' : 'VerifyPhone'))
      .finally(() => setChecking(false));
  }

  return (
    <ScreenContainer showBack>
      <StepProgress step={1} />
      <ScreenTitle icon={UserRound}>{t('farmerProfile.title')}</ScreenTitle>
      <TextField
        label={t('farmerProfile.name')}
        required
        error={nameError}
        value={name}
        onChangeText={(v) => update({ name: v })}
        autoCapitalize="words"
        returnKeyType="next"
      />
      {/[a-z]/i.test(name) ? (
        // Shown as the greeting in the Telugu app. Pre-filled with an automatic spelling the farmer can fix.
        <TextField
          label={t('farmerProfile.nameTe')}
          value={nameTe}
          placeholder={toTeluguName(name)}
          onChangeText={(v) => update({ nameTe: v })}
        />
      ) : null}
      <Button label={t('common.next')} trailingIcon={ArrowRight} loading={checking} onPress={next} />
      <FieldError error={nameError ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
