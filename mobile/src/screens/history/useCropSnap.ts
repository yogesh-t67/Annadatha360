import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { activeFarm, useFarmStore } from '../../store/farmStore';
import { flushSnaps, newClientId, useSnapQueue } from '../../store/snapQueue';
import { getPhoto } from './photoCapture';
import { today } from './historyFormat';

/** One tap: camera → the photo is saved on the phone (for the current farm, today) and uploads by itself. */
export function useCropSnap() {
  const [denied, setDenied] = useState(false);

  async function snap(): Promise<boolean> {
    const uri = await getPhoto('camera');
    setDenied(uri === 'denied');
    if (!uri || uri === 'denied') return false;
    const farm = activeFarm(useFarmStore.getState());
    useSnapQueue.getState().add({
      clientId: newClientId(),
      uri,
      takenOn: today(),
      fieldId: farm.serverId,
      cropCode: farm.serverId ? undefined : farm.crop,
    });
    flushSnaps();
    return true;
  }

  return { snap, denied };
}

const RETRY_MS = 30_000;

/** Keeps trying to upload waiting photos: on start, when the app comes back to the screen, and every 30 s. */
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
