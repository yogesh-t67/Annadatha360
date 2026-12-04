import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';

import { errorMessageKey } from '../../api/errorMessage';
import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';

export interface Query<T> {
  data: T | null;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

/** Loads something from the API each time the screen comes into view (or `deps` change), keeping the last result. */
export function useMartQuery<T>(load: () => Promise<T>, deps: unknown[]): Query<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const key = JSON.stringify(deps);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setLoading(true);
      setError(null);
      loadRef
        .current()
        .then((d) => live && setData(d))
        .catch((e) => live && setError(e))
        .finally(() => live && setLoading(false));
      return () => {
        live = false;
      };
      // tick and key only exist to make this run again; the effect itself reads neither
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tick, key]),
  );

  return { data, loading, error, reload: () => setTick((n) => n + 1) };
}

/** Spinner while loading the first time, a message with Try again when it failed, else the content. */
export function QueryState<T>({ q, children }: { q: Query<T>; children: (data: T) => React.ReactNode }) {
  const { t } = useTranslation();
  if (q.data !== null && !q.error) return <>{children(q.data)}</>;
  if (q.loading)
    return (
      <View style={{ alignItems: 'center', paddingVertical: theme.spacing.xl }}>
        <ActivityIndicator size="large" color={theme.color.surface.brand} />
      </View>
    );
  return (
    <View style={{ gap: theme.spacing.sm, paddingVertical: theme.spacing.lg, alignItems: 'center' }}>
      <Text variant="body" color={theme.color.text.muted} align="center">
        {t(errorMessageKey(q.error))}
      </Text>
      <Button label={t('mart.tryAgain', { defaultValue: 'Try again' })} onPress={q.reload} />
    </View>
  );
}
