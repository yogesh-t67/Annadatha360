import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import { ArrowRight, Smartphone, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { Notice } from '../../components/Notice';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { RootStackParamList } from '../../navigation/types';
import { requestOtp, verifyOtp } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { syncProfile } from '../../api/syncProfile';
import { indianMobile } from '../../data/phone';

/**
 * Phone + OTP login (docs/api/auth.md). Shown after the farmer profile step during onboarding, and from
 * screens that need the backend (e.g. Voice) for farmers who onboarded before verification existed.
 */
export function VerifyPhoneScreen() {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'VerifyPhone'>>();
  const returnBack = route.params?.returnTo === 'back';
  const storedPhone = useFarmStore((s) => s.phone);
  const update = useFarmStore((s) => s.update);

  const [phone, setPhone] = useState(storedPhone);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  /** Shown under the fields only after the farmer taps the button, not while typing. */
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function proceed() {
    // Skipping still keeps a valid number the farmer typed, so it is asked only once.
    const mobile = indianMobile(phone);
    if (mobile) update({ phone: mobile });
    if (returnBack) navigation.goBack();
    else navigation.navigate('FarmLocation');
  }

  async function sendCode() {
    const mobile = indianMobile(phone);
    setPhoneError(mobile ? null : t('errors.invalidPhone'));
    if (!mobile) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const res = await requestOtp(mobile);
      update({ phone: mobile });
      setCodeSent(true);
      setCooldown(res.resend_after);
    } catch (e) {
      setErrorKey(errorMessageKey(e, 'errors.invalidPhone'));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setCodeError(code.length === 6 ? null : t('verifyPhone.codeNeeded'));
    if (code.length !== 6) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const login = await verifyOtp(indianMobile(phone) ?? phone, code);
      if (login.farmer.needs_confirmation) {
        // An admin imported a profile for this phone: ask "Is this you?" before anything is synced.
        navigation.navigate('ConfirmProfile', { farmer: login.farmer, returnTo: route.params?.returnTo });
        return;
      }
      const state = useFarmStore.getState();
      if (state.onboarded) {
        // Already onboarded on this phone before verifying: send the saved profile now.
        syncProfile(state, i18n.language).catch((e) => console.warn('Profile sync failed', e));
      }
      proceed();
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer showBack>
      {returnBack ? null : <StepProgress step={2} />}
      <ScreenTitle icon={Smartphone}>{t('verifyPhone.title')}</ScreenTitle>
      <Text variant="body" color={theme.color.text.muted}>
        {t('verifyPhone.subtitle')}
      </Text>

      <TextField
        label={t('verifyPhone.phone')}
        required
        error={phoneError}
        value={phone}
        onChangeText={(v) => {
          setPhone(v.replace(/[^\d+ ]/g, ''));
          setCodeSent(false);
          setPhoneError(null);
        }}
        autoComplete="tel"
        textContentType="telephoneNumber"
        keyboardType="phone-pad"
        maxLength={15}
        editable={!busy}
      />

      {codeSent ? (
        <>
          <Text variant="body" color={theme.color.text.muted}>
            {t('verifyPhone.sentTo', { phone })}
          </Text>
          <TextField
            label={t('verifyPhone.code')}
            required
            error={codeError}
            value={code}
            onChangeText={(v) => {
              setCode(v.replace(/\D/g, '').slice(0, 6));
              setCodeError(null);
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            maxLength={6}
            editable={!busy}
          />
          <Button label={t('verifyPhone.verify')} trailingIcon={ArrowRight} loading={busy} onPress={verify} />
          <Button
            label={cooldown > 0 ? t('verifyPhone.resendIn', { seconds: cooldown }) : t('verifyPhone.resend')}
            variant="secondary"
            disabled={cooldown > 0 || busy}
            onPress={sendCode}
          />
        </>
      ) : (
        <Button label={t('verifyPhone.sendCode')} trailingIcon={ArrowRight} loading={busy} onPress={sendCode} />
      )}

      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}

      <Button label={t('verifyPhone.skip')} variant="soft" disabled={busy} onPress={proceed} />
    </ScreenContainer>
  );
}
