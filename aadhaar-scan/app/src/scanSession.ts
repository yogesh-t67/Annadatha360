// The card being scanned right now. Kept in memory only (never on disk) and cleared after save or cancel.
//
// Each side is read in the background: the photo is uploaded as soon as it is taken, so the staff member can
// photograph the back while the front is being read, and the details screen shows everything once both are done.

import { File } from 'expo-file-system';

import { api, errorMessage, type RecordOut, type ScanOut, type Side } from './api';

export type SideState =
  | { status: 'empty' }
  | { status: 'reading' }
  | { status: 'done'; result: ScanOut }
  | { status: 'failed'; error: string }
  | { status: 'skipped' };

type Session = {
  front: SideState;
  back: SideState;
  saved: RecordOut | null;
};

const empty = (): Session => ({ front: { status: 'empty' }, back: { status: 'empty' }, saved: null });

let session: Session = empty();
let generation = 0; // a reading that finishes after a retake or a clear is thrown away
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(side: Side, state: SideState) {
  session = { ...session, [side]: state };
  emit();
}

function deleteQuietly(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // a temp file in the cache; the OS clears it anyway
  }
}

export const scanSession = {
  get: () => session,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Starts a new card: whatever was there is dropped. */
  start() {
    generation++;
    session = empty();
    emit();
  },

  /** Uploads one side's photo and reads it in the background. The photo file is deleted afterwards. */
  read(side: Side, uri: string) {
    const gen = generation;
    const token = Symbol(side);
    pending[side] = token;
    set(side, { status: 'reading' });
    api
      .scan(side, uri)
      .then((result) => {
        if (gen === generation && pending[side] === token) set(side, { status: 'done', result });
      })
      .catch((e) => {
        if (gen === generation && pending[side] === token) set(side, { status: 'failed', error: errorMessage(e) });
      })
      .finally(() => deleteQuietly(uri));
  },

  /** Throws one side away (it wasn't an Aadhaar card, or the wrong side): it will be photographed again. */
  discard(side: Side) {
    pending[side] = null;
    set(side, { status: 'empty' });
  },

  skip(side: Side) {
    pending[side] = null;
    set(side, { status: 'skipped' });
  },

  setSaved(saved: RecordOut) {
    // The scans are no longer needed once the card is saved.
    generation++;
    session = { ...empty(), saved };
    emit();
  },

  clear() {
    generation++;
    session = empty();
    emit();
  },
};

const pending: Record<Side, symbol | null> = { front: null, back: null };

export function result(state: SideState): ScanOut | null {
  return state.status === 'done' ? state.result : null;
}

/** A side's reading, only when the photo really was that side of an Aadhaar card. */
export function usable(state: SideState): ScanOut | null {
  const r = result(state);
  return r && r.verdict === 'aadhaar' ? r : null;
}
