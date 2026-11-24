import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

import { placeComplete } from '../../components/LocationForm';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { getMe } from '../../api/endpoints';
import { sessionStatus } from '../../api/tokens';
import { signOut } from '../../api/signOut';

/**
 * Whether the farmer's phone number is verified, asked of the server each time the screen shows (they may
 * have just verified it). Guest accounts carry a "+0…" placeholder number. null: offline or still checking.
 */
export function usePhoneVerified(): boolean | null {
  const [verified, setVerified] = useState<boolean | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const status = await sessionStatus();
        if (status === 'offline') return;
        if (status === 'signedOut') return active && setVerified(false);
        const me = await getMe();
        if (!active) return;
        // Test accounts made with a name + password (placeholder "nm…") have no number to verify: no phone step.
        if (me.phone.startsWith('nm')) return setVerified(null);
        const mobile = /^\+91[6-9]\d{9}$/.test(me.phone) ? me.phone.slice(3) : null;
        setVerified(mobile !== null);
        // The verified number is the account: show that one, even if another was typed on this phone.
        if (mobile && mobile !== useFarmStore.getState().phone) useFarmStore.getState().update({ phone: mobile });
      })().catch(() => {});
      return () => {
        active = false;
      };
    }, []),
  );
  return verified;
}

/** "98480 12345" */
export const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p);

/**
 * How complete the profile is, and the next thing worth filling (with where to fill it). The phone only counts
 * once the server has said whether it is verified.
 */
export function useProfileCompletion(verified: boolean | null) {
  const { navigation, open } = useAppNavigation();
  const name = useFarmStore((s) => s.name);
  const mandal = useFarmStore((s) => s.mandal);
  const village = useFarmStore((s) => s.village);
  const farms = useFarmStore((s) => s.farms);

  const steps: { key: string; done: boolean; fix: () => void }[] = [
    { key: 'name', done: name.trim().length >= 2, fix: () => open('ProfilePersonal') },
    ...(verified === null
      ? []
      : [{ key: 'phone', done: verified, fix: () => navigation.navigate('VerifyPhone', { returnTo: 'back' }) }]),
    { key: 'address', done: placeComplete({ mandal, village }), fix: () => open('ProfileAddress') },
    { key: 'farms', done: farms.every((f) => Number.parseFloat(f.acres) > 0), fix: () => navigation.navigate('FarmTab') },
  ];
  return {
    percent: Math.round((100 * steps.filter((s) => s.done).length) / steps.length),
    next: steps.find((s) => !s.done),
  };
}

/** Log out after the farmer confirms; the whole app goes back to the Welcome screen. */
export function useLogout() {
  const { t } = useTranslation();
  const { navigation } = useAppNavigation();
  const [signingOut, setSigningOut] = useState(false);

  const confirmLogout = () =>
    Alert.alert(t('settings.logoutTitle'), t('settings.logoutBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      {
        text: t('settings.logout'),
        style: 'destructive',
        onPress: async () => {
          setSigningOut(true);
          await signOut().catch((e) => console.warn('Sign out failed', e));
          let root: NavigationProp<ParamListBase> = navigation;
          while (root.getParent()) root = root.getParent()!;
          root.reset({ index: 0, routes: [{ name: 'Welcome' }] });
        },
      },
    ]);

  return { signingOut, confirmLogout };
}
