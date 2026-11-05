import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { SessionStatus, sessionStatus } from './tokens';

/**
 * The screen's sign-in state, re-checked on focus (the farmer may have just come back from verifying their
 * phone). `retry` re-checks it and bumps `attempt`: put `attempt` in a loading effect's deps so Retry
 * reloads the screen's data too.
 */
export function useSession() {
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const s = await sessionStatus();
      setStatus(s);
      return s;
    } finally {
      setChecking(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const retry = useCallback(() => {
    setAttempt((a) => a + 1);
    refresh();
  }, [refresh]);

  return {
    status,
    /** null while the first check runs. */
    signedIn: status === null ? null : status === 'signedIn',
    /** Show "Verify phone" only when the server really said no, not when it couldn't be reached. */
    needsVerify: status === 'signedOut',
    offline: status === 'offline',
    checking,
    refresh,
    retry,
    attempt,
  };
}
