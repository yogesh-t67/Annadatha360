import i18n from 'i18next';

import type { LoginOut } from '../../api/types';
import { restoreFromServer } from '../../api/syncProfile';
import { markPhoneVerifiedForRegistration } from '../../api/tokens';
import { setStoredLanguage } from '../../i18n';
import { useFarmStore } from '../../store/farmStore';
import type { useAppNavigation } from '../../navigation/useAppNavigation';

/**
 * - `confirm`: an admin imported a profile for this phone; "Is this you?" is open.
 * - `newUser`: no farmer with this number yet (SMS login only); the screen offers Register.
 * - `home`: an existing account; its profile is on this phone and the app is open.
 */
export type LoginOutcome = 'confirm' | 'newUser' | 'home';

/**
 * What happens after a successful login, the same for the SMS code and the password. The tokens are already
 * saved (endpoints.ts). Throws if the farmer's farms can't be fetched, so the screen can show the error.
 */
export async function afterLogin(
  login: LoginOut,
  { navigation, enterApp }: Pick<ReturnType<typeof useAppNavigation>, 'navigation' | 'enterApp'>,
  returnTo?: 'back',
): Promise<LoginOutcome> {
  if (login.farmer.needs_confirmation) {
    // Ask "Is this you?" before anything is synced.
    navigation.navigate('ConfirmProfile', { farmer: login.farmer, returnTo });
    return 'confirm';
  }
  if (login.is_new_user) {
    // They register next, and the number is already verified, so registration skips the phone step.
    markPhoneVerifiedForRegistration();
    return 'newUser';
  }
  // An existing account: bring its profile and farms to this phone, in the farmer's language.
  await restoreFromServer(login.farmer);
  const lang = login.farmer.preferred_language === 'en' ? 'en' : 'te';
  if (lang !== i18n.language) await setStoredLanguage(lang).catch(() => undefined);
  useFarmStore.getState().completeOnboarding();
  enterApp();
  return 'home';
}
