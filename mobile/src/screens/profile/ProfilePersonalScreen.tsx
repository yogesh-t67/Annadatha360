import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Phone, UserRound } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, FieldError, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle } from '../../components/Blocks';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { toTeluguName } from '../../i18n/transliterate';
import { syncProfileInBackground } from '../../api/syncProfile';

/**
 * Profile → Personal details: the name in English and Telugu. Changes stay on this page until Save, so Back
 * throws them away. The phone number is changed by verifying the new one (it is the farmer's login).
 */
export function ProfilePersonalScreen() {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const phone = useFarmStore((s) => s.phone);
  const update = useFarmStore((s) => s.update);
  const [draft, setDraft] = useState(() => {
    const { name, nameTe } = useFarmStore.getState();
    return { name, nameTe };
  });
  const [tried, setTried] = useState(false);
  const nameError = tried && draft.name.trim().length < 2 ? t('farmerProfile.nameNeeded') : null;

  function save() {
    setTried(true);
    if (draft.name.trim().length < 2) return;
    update({ name: draft.name.trim(), nameTe: draft.nameTe.trim() });
    syncProfileInBackground(i18n.language);
    navigation.goBack();
  }

  return (
    <ScreenContainer showBack>
      <ScreenTitle icon={UserRound}>{t('profile.personal')}</ScreenTitle>
      <TextField
        label={t('farmerProfile.name')}
        required
        error={nameError}
        value={draft.name}
        onChangeText={(v) => setDraft((d) => ({ ...d, name: v }))}
        autoCapitalize="words"
        maxLength={120}
      />
      {/[a-z]/i.test(draft.name) ? (
        <View style={{ gap: theme.spacing.xxs }}>
          {/* Empty → the automatic spelling (the placeholder) is used. */}
          <TextField
            label={t('farmerProfile.nameTe')}
            value={draft.nameTe}
            placeholder={toTeluguName(draft.name)}
            onChangeText={(v) => setDraft((d) => ({ ...d, nameTe: v }))}
            maxLength={120}
          />
          <Text variant="caption" color={theme.color.text.muted}>
            {t('profile.nameTeHint')}
          </Text>
        </View>
      ) : null}

      <Card>
        <Text variant="caption" color={theme.color.text.muted}>
          {t('profile.phone')}
        </Text>
        <Text variant="label" weight="bold">
          {phone ? `+91 ${phone}` : t('profile.notAdded')}
        </Text>
        <Text variant="body" color={theme.color.text.muted}>
          {t('profile.phoneHint')}
        </Text>
        <Button
          label={phone ? t('profile.changePhone') : t('profile.addPhone')}
          variant="secondary"
          compact
          icon={Phone}
          onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })}
        />
      </Card>

      <Button label={t('profile.save')} icon={Check} onPress={save} />
      <FieldError error={nameError ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
