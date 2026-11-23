import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { errorMessageKey } from '../../api/errorMessage';

/**
 * Loads `fetcher` each time the screen comes into view (so a change made on another screen shows when the farmer
 * comes back). Keeps the last data on screen while reloading. `fetcher` must be stable (useCallback).
 */
export function useFocusData<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(() => {
    setLoading(true);
    return fetcher()
      .then((d) => {
        setData(d);
        setErrorKey(null);
      })
      .catch((e) => setErrorKey(errorMessageKey(e)))
      .finally(() => setLoading(false));
  }, [fetcher]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, setData, errorKey, loading, reload };
}
