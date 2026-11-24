import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, KeyRound, LogIn, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { Notice } from '../../components/Notice';
import { PasswordField } from '../../components/PasswordField';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { passwordRegister } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import { indianMobile } from '../../data/phone';

const MIN_PASSWORD = 4;

/**
 * Registration step 2 on servers with password login (in place of Verify phone): mobile number and a new
 * password make the account (with the name and language already chosen); the farm steps follow.
 */
export function CreateAccountScreen() {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const name = useFarmStore((s) => s.name);
  const storedPhone = useFarmStore((s) => s.phone);
  const update = useFarmStore((s) => s.update);

  const [phone, setPhone] = useState(storedPhone);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  /** Errors show only after the farmer taps Next. */
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<{ key: string; code: string } | null>(null);
  /** The number this screen already made an account for: coming back here and tapping Next again goes on. */
  const [createdFor, setCreatedFor] = useState<string | null>(null);

  const mobile = indianMobile(phone);
  const phoneError = tried && !mobile ? t('errors.invalidPhone') : null;
  const passwordError = tried && password.length < MIN_PASSWORD ? t('createAccount.tooShort') : null;
  const confirmError = tried && !passwordError && confirm !== password ? t('createAccount.mismatch') : null;

  function next() {
    setTried(true);
    if (!mobile || password.length < MIN_PASSWORD || confirm !== password) return;
    if (createdFor === mobile) {
      navigation.navigate('FarmLocation');
      return;
    }
    setBusy(true);
    setFailure(null);
    passwordRegister({
      phone: mobile,
      password,
      name: name.trim() || undefined,
      preferred_language: i18n.language === 'en' ? 'en' : 'te',
    })
      .then(() => {
        update({ phone: mobile });
        setCreatedFor(mobile);
        navigation.navigate('FarmLocation');
      })
      .catch((e) => setFailure({ key: errorMessageKey(e), code: e instanceof ApiError ? e.code : '' }))
      .finally(() => setBusy(false));
  }

  /** The number already has an account: log in instead (number filled in). */
  function goToLogin() {
    if (mobile) update({ phone: mobile });
    navigation.reset({ index: 1, routes: [{ name: 'Welcome' }, { name: 'Login' }] });
  }

  return (
    <ScreenContainer showBack>
      <StepProgress step={2} />
      <ScreenTitle icon={KeyRound}>{t('createAccount.title')}</ScreenTitle>
      <Text variant="body" color={theme.color.text.muted}>
        {t('createAccount.subtitle')}
      </Text>

      <TextField
        label={t('verifyPhone.phone')}
        required
        error={phoneError}
        value={phone}
        onChangeText={(v) => {
          setPhone(v.replace(/[^\d+ ]/g, ''));
          setFailure(null);
        }}
        autoComplete="tel"
        textContentType="telephoneNumber"
        keyboardType="phone-pad"
        maxLength={15}
        editable={!busy}
      />
      <PasswordField
        label={t('createAccount.password')}
        required
        error={passwordError}
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!busy}
      />
      <PasswordField
        label={t('createAccount.confirm')}
        required
        error={confirmError}
        value={confirm}
        onChangeText={setConfirm}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={next}
        editable={!busy}
      />

      <Button label={t('common.next')} trailingIcon={ArrowRight} loading={busy} onPress={next} />

      {failure ? <Notice icon={TriangleAlert} message={t(failure.key)} /> : null}
      {failure?.code === 'phone_registered' ? (
        <Button label={t('createAccount.login')} icon={LogIn} variant="secondary" onPress={goToLogin} />
      ) : null}
    </ScreenContainer>
  );
}
