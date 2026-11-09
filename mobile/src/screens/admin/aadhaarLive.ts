/**
 * Reading an Aadhaar card from on-device OCR (ML Kit), fast enough to run on live camera frames. It only decides
 * WHEN the card is readable enough to capture (the live checklist and auto-capture); the server makes the final
 * reading and every check (backend: idverify/aadhaar_front.py, aadhaar_capture.py).
 */

export type LiveLine = { text: string; top: number; bottom: number; left: number; right: number; score: number | null };

/** What's been recognised so far: the checklist shown over the camera. */
export type FrontSeen = { number: string | null; name: string | null; dob: string | null; gender: string | null };
export type BackSeen = { address: boolean; pincode: boolean };

// --- Verhoeff check digit (the last digit of every Aadhaar number) -------------------------------------------

const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function verhoeffOk(digits: string): boolean {
  let c = 0;
  const rev = digits.split('').reverse();
  for (let i = 0; i < rev.length; i++) c = D[c][P[i % 8][Number(rev[i])]];
  return c === 0;
}

export const validAadhaar = (digits: string) => /^[2-9]\d{11}$/.test(digits) && verhoeffOk(digits);

// --- Reading the front --------------------------------------------------------------------------------------

const TO_DIGIT: Record<string, string> = { O: '0', D: '0', Q: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
const fixDigits = (s: string) => s.replace(/[ODQILZSGB]/g, (ch) => TO_DIGIT[ch]);
const NUMBER = /(?<![0-9ODQILZSGB])([0-9ODQILZSGB]{4})\s*([0-9ODQILZSGB]{4})\s*([0-9ODQILZSGB]{4})(?![\s0-9ODQILZSGB]*\d)/g;
const NOT_NAME = new Set([
  'GOVERNMENT', 'GOVT', 'OF', 'INDIA', 'UNIQUE', 'IDENTIFICATION', 'AUTHORITY', 'AADHAAR', 'AADHAR', 'DOB', 'YEAR',
  'BIRTH', 'DATE', 'ISSUE', 'DOWNLOAD', 'PRINT', 'MALE', 'FEMALE', 'TRANSGENDER', 'VID', 'MERA', 'MERI', 'PEHCHAN',
  'ENROLMENT', 'ENROLLMENT', 'NO', 'HELP', 'ADDRESS', 'TO', 'FATHER', 'HUSBAND',
]);

/** A full Aadhaar number with a valid check digit, never the 16-digit VID printed under it. */
export function findNumber(lines: LiveLine[]): string | null {
  for (const line of lines) {
    const text = line.text.toUpperCase();
    if (text.includes('VID')) continue;
    for (const m of text.matchAll(NUMBER)) {
      const raw = m[1] + m[2] + m[3];
      const before = text.slice(0, m.index).trimEnd();
      if ((raw.match(/\d/g)?.length ?? 0) < 9 || /\d$/.test(before)) continue; // a word, or the tail of a VID
      const digits = fixDigits(raw);
      if (validAadhaar(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
    }
  }
  return null;
}

function findDob(lines: LiveLine[]): { dob: string | null; line: LiveLine | null } {
  for (const line of lines) {
    const t = line.text.toUpperCase();
    if (/ISSUE|DOWNLOAD|PRINT/.test(t)) continue;
    const date = t.match(/(\d{2})\s*[/\-.]\s*(\d{2})\s*[/\-.]\s*(\d{4})/);
    if (date && (/DOB|BIRTH|जन्म/.test(t) || lines.length < 12)) return { dob: `${date[1]}-${date[2]}-${date[3]}`, line };
    const year = t.match(/(?:YEAR OF BIRTH|YOB)\D*((?:19|20)\d{2})/);
    if (year) return { dob: year[1], line };
  }
  return { dob: null, line: null };
}

function nameLike(text: string) {
  const t = text.replace(/\s+/g, ' ').trim().replace(/^[:.\-|]+|[:.\-|]+$/g, '');
  if (!/^[A-Za-z][A-Za-z .']{1,60}$/.test(t)) return false;
  return !t.split(' ').some((w) => NOT_NAME.has(w.replace(/['.]/g, '').toUpperCase()));
}

export function readFront(lines: LiveLine[]): FrontSeen {
  const { dob, line: dobLine } = findDob(lines);
  const g = lines.map((l) => l.text.toUpperCase()).join('\n');
  const gender = /FEMALE|महिला/.test(g) ? 'Female' : /TRANSGENDER/.test(g) ? 'Transgender' : /\bMALE\b|पुरुष/.test(g) ? 'Male' : null;
  // The English name is printed just above the date of birth, in the same column.
  let name: string | null = null;
  const candidates = lines.filter((l) => nameLike(l.text));
  if (dobLine) {
    const above = candidates
      .filter((l) => l.top < dobLine.top && Math.min(l.right, dobLine.right) - Math.max(l.left, dobLine.left) > 0)
      .sort((a, b) => b.top - a.top);
    name = above[0]?.text.trim() ?? null;
  }
  return { number: findNumber(lines), name, dob, gender };
}

export const frontComplete = (s: FrontSeen) => !!(s.number && s.name && s.dob && s.gender);

// --- The back -------------------------------------------------------------------------------------------------

export function readBack(lines: LiveLine[]): BackSeen {
  return {
    address: lines.some((l) => /ADDRESS|पता/i.test(l.text)),
    pincode: lines.some((l) => /(?<!\d)[1-9]\d{5}(?!\d)/.test(l.text) && !/\d{4}\s?\d{4}\s?\d{4}/.test(l.text)),
  };
}

export const backComplete = (s: BackSeen) => s.address && s.pincode;

// --- Another card in front of the camera? ---------------------------------------------------------------------

// Same signs as the server (idverify/aadhaar_capture.py, other_card), which makes the final call.
const AADHAAR_SIGNS = /A{1,2}D{1,2}H{1,2}A{1,2}R|आधार|UIDAI|UNIQUE\s*IDENTIFICATION|विशिष्ट\s*पहचान|\bVID\b|HELP@|\b1947\b|[X*]{4}\s?[X*]{4}\s?\d{4}/;
const OTHER_CARDS: [string, RegExp][] = [
  ['PAN card', /INCOME\s*TAX|PERMANENT\s*ACCOUNT|आयकर/],
  ['voter ID', /ELECTION\s*COMMISSION|ELECTOR|\bEPIC\b|निर्वाचन/],
  ['driving licence', /DRIVING\s*LICEN|TRANSPORT\s*DEP|LICENCE\s*NO|\bDL\s*NO/],
  ['passport', /PASSPORT|REPUBLIC\s*OF\s*INDIA|P<IND/],
  ['ration card', /RATION|CIVIL\s*SUPPLIES/],
  ['bank card', /DEBIT|CREDIT\s*CARD|VALID\s*THRU|RUPAY|MASTERCARD|\bVISA\b/],
];

/** When the camera clearly sees another kind of card (and nothing of an Aadhaar), what it is: "PAN card". */
export function otherCard(lines: LiveLine[]): string | null {
  const text = lines.map((l) => l.text.toUpperCase()).join('\n');
  if (AADHAAR_SIGNS.test(text) || findNumber(lines)) return null;
  return OTHER_CARDS.find(([, signs]) => signs.test(text))?.[0] ?? null;
}

// --- ML Kit result → lines ------------------------------------------------------------------------------------

type MlKitResult = {
  blocks: { lines: { text: string; bounds: { top: number; bottom: number; left: number; right: number }; confidence: number | null }[] }[];
};

/** Flattens ML Kit's blocks into lines, in reading order (top to bottom), as the server expects them. */
export function linesFrom(result: MlKitResult): LiveLine[] {
  'worklet'; // also runs on the camera thread, for every frame that's read
  const out: LiveLine[] = [];
  for (const block of result.blocks ?? []) {
    for (const l of block.lines ?? []) {
      out.push({
        text: l.text,
        top: l.bounds.top,
        bottom: l.bounds.bottom,
        left: l.bounds.left,
        right: l.bounds.right,
        score: l.confidence ?? null,
      });
    }
  }
  return out.sort((a, b) => Math.round(a.top / 12) - Math.round(b.top / 12) || a.left - b.left);
}
