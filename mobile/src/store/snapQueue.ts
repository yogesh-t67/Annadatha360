import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { ApiError } from '../api/client';
import { addCropRecordPhoto, createCropRecord, snapCropPhoto } from '../api/endpoints';
import type { AdviceOut, CropRecordOut, CropRecordUnit, RecordKind } from '../api/types';

/**
 * Crop-history entries waiting to upload. An entry is saved here the moment the farmer taps Save, so it's never
 * lost in a field with no signal; it uploads by itself when the network is back (flushSnaps). Each has its own
 * id, so an upload that went through but whose answer was lost doesn't make a second entry.
 */
export interface PendingSnap {
  clientId: string;
  /** Photos still to upload; the first one creates the entry. */
  uris: string[];
  takenOn: string; // YYYY-MM-DD
  fieldId?: number;
  cropCode?: string;
  kind?: RecordKind;
  name?: string;
  notes?: string;
  /** Rule-book product picked from the chips (pesticide / fertiliser). Older queued entries don't have these. */
  productId?: number;
  /** Decimal as text ("12.5"), with its unit (harvest). */
  quantity?: string;
  unit?: CropRecordUnit;
  /** Set once the entry exists on the server (the remaining photos are added to it). */
  recordId?: number;
}

/** What the rule book said about an entry just uploaded, shown once on the crop-history page. */
export interface UploadNotice {
  recordId: number;
  name: string;
  advice: AdviceOut;
}

interface SnapQueue {
  pending: PendingSnap[];
  /** Goes up after each upload, so the crop-history page knows to reload. */
  uploads: number;
  /** Not saved on the phone: a warning about the entry just uploaded (banned spray, wait before harvest…). */
  notice: UploadNotice | null;
  setNotice: (notice: UploadNotice | null) => void;
  add: (snap: PendingSnap) => void;
  patch: (clientId: string, patch: Partial<PendingSnap>) => void;
  done: (clientId: string) => void;
}

export const useSnapQueue = create<SnapQueue>()(
  persist(
    (set) => ({
      pending: [],
      uploads: 0,
      notice: null,
      setNotice: (notice) => set({ notice }),
      add: (snap) => set((s) => ({ pending: [...s.pending, snap] })),
      patch: (clientId, patch) =>
        set((s) => ({ pending: s.pending.map((p) => (p.clientId === clientId ? { ...p, ...patch } : p)) })),
      done: (clientId) => set((s) => ({ pending: s.pending.filter((p) => p.clientId !== clientId), uploads: s.uploads + 1 })),
    }),
    {
      name: 'annadata.snapQueue',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ pending: s.pending }),
      // v0 kept one photo per entry (`uri`).
      migrate: (persisted) => {
        const s = persisted as { pending?: (PendingSnap & { uri?: string })[] };
        return {
          pending: (s.pending ?? []).map((p) => ({ ...p, uris: p.uris ?? (p.uri ? [p.uri] : []) })),
        } as unknown as SnapQueue;
      },
    },
  ),
);

export function newClientId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The server refused this for good (not an image, too large…): drop it rather than retry forever. */
const permanent = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);

let flushing: Promise<void> | null = null;

/** The advice worth telling the farmer right after saving: danger, warning, or a spray's waiting period. */
export function importantAdvice(advice: AdviceOut[] | undefined): AdviceOut | undefined {
  if (!advice?.length) return undefined;
  return (
    advice.find((a) => a.level === 'danger') ??
    advice.find((a) => a.level === 'warning') ??
    advice.find((a) => a.code === 'waiting')
  );
}

function noticeFor(record: CropRecordOut) {
  const advice = importantAdvice(record.advice);
  if (advice) useSnapQueue.getState().setNotice({ recordId: record.id, name: record.name, advice });
}

/** Uploads waiting entries one by one; stops at the first network problem (tried again later). */
export function flushSnaps(): Promise<void> {
  flushing ??= (async () => {
    const q = () => useSnapQueue.getState();
    try {
      for (const item of [...q().pending]) {
        let { recordId, uris } = item;
        try {
          if (recordId === undefined) {
            if (!uris.length) {
              // An entry without a photo (water given, sowing date, harvest): saved as it is.
              if (item.kind) {
                noticeFor(
                  await createCropRecord(item.kind, {
                    happened_on: item.takenOn,
                    field_id: item.fieldId,
                    crop_code: item.cropCode,
                    name: item.name,
                    notes: item.notes,
                    product_id: item.productId,
                    quantity: item.quantity,
                    unit: item.quantity ? item.unit : undefined,
                    client_id: item.clientId, // a retry after a lost reply returns the same entry
                  }),
                );
              }
              q().done(item.clientId);
              continue;
            }
            const record = await snapCropPhoto({ ...item, uri: uris[0] });
            noticeFor(record);
            recordId = record.id;
            uris = uris.slice(1);
            q().patch(item.clientId, { recordId, uris });
          }
          while (uris.length) {
            try {
              await addCropRecordPhoto(recordId, uris[0]);
            } catch (e) {
              if (!permanent(e)) throw e; // a bad extra photo is skipped, not retried forever
            }
            uris = uris.slice(1);
            q().patch(item.clientId, { uris });
          }
          q().done(item.clientId);
        } catch (e) {
          if (permanent(e)) q().done(item.clientId);
          else return; // no signal, server down, signed out: try again later
        }
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}
