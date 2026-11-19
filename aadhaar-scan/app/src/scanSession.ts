// The card being scanned right now. Kept in memory only (never on disk) and cleared after save or cancel.

import type { RecordOut, ScanOut } from './api';

type Session = {
  front: ScanOut | null;
  back: ScanOut | null;
  backSkipped: boolean;
  saved: RecordOut | null;
};

const empty = (): Session => ({ front: null, back: null, backSkipped: false, saved: null });

let session: Session = empty();

export const scanSession = {
  get: () => session,
  setFront(front: ScanOut) {
    session = { ...empty(), front };
  },
  setBack(back: ScanOut | null, skipped = false) {
    session = { ...session, back, backSkipped: skipped };
  },
  setSaved(saved: RecordOut) {
    // The scans are no longer needed once the card is saved.
    session = { ...empty(), saved };
  },
  clear() {
    session = empty();
  },
  /** The UIDAI QR, from the back (usual) or the front (some printouts carry it there). */
  qr() {
    return session.back?.qr ?? session.front?.qr ?? null;
  },
};
