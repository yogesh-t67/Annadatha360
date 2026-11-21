import { useEffect } from 'react';
import { AppState } from 'react-native';

import { flushSnaps, useSnapQueue } from '../../store/snapQueue';

const RETRY_MS = 30_000;

/** Keeps trying to upload waiting crop-history entries: on start, when the app comes back, and every 30 s. */
export function useSnapUploader() {
  const waiting = useSnapQueue((s) => s.pending.length);

  useEffect(() => {
    flushSnaps();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') flushSnaps();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => flushSnaps(), RETRY_MS);
    return () => clearInterval(timer);
  }, [waiting]);
}
