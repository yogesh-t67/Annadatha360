import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { ApiError } from '../api/client';
import { snapCropPhoto } from '../api/endpoints';

/**
 * Crop-history photos waiting to upload. A photo is saved here the moment it's taken, so it's never lost in a
 * field with no signal; it uploads by itself when the network is back (flushSnaps). Each has its own id, so an
 * upload that went through but whose answer was lost doesn't make a second entry.
 */
export interface PendingSnap {
  clientId: string;
  uri: string;
  takenOn: string; // YYYY-MM-DD
  fieldId?: number;
  cropCode?: string;
}

interface SnapQueue {
  pending: PendingSnap[];
  /** Goes up after each upload, so the crop-history page knows to reload. */
  uploads: number;
  add: (snap: PendingSnap) => void;
  done: (clientId: string) => void;
}

export const useSnapQueue = create<SnapQueue>()(
  persist(
    (set) => ({
      pending: [],
      uploads: 0,
      add: (snap) => set((s) => ({ pending: [...s.pending, snap] })),
      done: (clientId) => set((s) => ({ pending: s.pending.filter((p) => p.clientId !== clientId), uploads: s.uploads + 1 })),
    }),
    {
      name: 'annadata.snapQueue',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ pending: s.pending }),
    },
  ),
);

export function newClientId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

let flushing: Promise<void> | null = null;

/** Uploads waiting photos one by one; stops at the first network problem (tried again later). */
export function flushSnaps(): Promise<void> {
  flushing ??= (async () => {
    try {
      for (const snap of [...useSnapQueue.getState().pending]) {
        try {
          await snapCropPhoto(snap);
          useSnapQueue.getState().done(snap.clientId);
        } catch (e) {
          // The server refused this photo for good (not an image, too large…): drop it rather than retry forever.
          const permanent = e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);
          if (permanent) useSnapQueue.getState().done(snap.clientId);
          else return; // no signal, server down, signed out: try again later
        }
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}
