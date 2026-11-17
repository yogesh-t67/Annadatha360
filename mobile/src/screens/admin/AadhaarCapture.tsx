/**
 * Guided Aadhaar scan, front then back, read only from what's printed (no QR):
 *
 *   camera (front) → turn the card over → camera (back) → one "reading" animation → the details, into the form.
 *
 * Each photo is sent off the moment it's taken and read in the background while the admin carries on: the server
 * finds the card in the photo, straightens it and reads it. Nothing waits between the two photos. Only a side that
 * couldn't be read (or isn't an Aadhaar card at all) comes back to the admin, with the reason and a retake.
 *
 * In our own build (cameraEngine.tsx → visionEngine.tsx) the camera uses the main 1x lens and Google ML Kit reads the
 * card live: a checklist ticks off each detail, the photo is taken by itself once everything is readable, and another
 * kind of card (PAN, voter ID…) is pointed out before any photo is taken. ML Kit then reads the photo too, and the
 * server compares its reading with its own (PaddleOCR), detail by detail. In Expo Go the photo is a tap and only the
 * server reads it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crop,
  Hand,
  ImageUp,
  Lightbulb,
  Maximize,
  RotateCcw,
  Sun,
  X,
  XCircle,
  Zap,
  ZapOff,
} from 'lucide-react-native';

import { Button, Text } from '../../components/primitives';
import { theme } from '../../theme';
import { backComplete, BackSeen, frontComplete, FrontSeen, LiveLine, otherCard, readBack, readFront } from './aadhaarLive';
import { bestEngine, EngineHandle } from './cameraEngine';
import { CropEditor } from './CropEditor';
import { CaptureOut, Corners, call, errorText, Field, photoForm } from './idApi';

type Side = 'front' | 'back';
type Phase = 'intro' | 'camera' | 'flip' | 'processing' | 'problem' | 'crop' | 'done';
type Photo = { uri: string; width: number; height: number };
export type CapturedSide = CaptureOut & { acceptedWithProblems: boolean };
export type CaptureResult = { front: CapturedSide | null; back: CapturedSide | null };

/** One side being read in the background. */
type Job = { photo: Photo; status: 'reading' | 'done' | 'failed'; out?: CaptureOut; error?: string; accepted?: boolean };
type Jobs = Record<Side, Job | null>;

/** ML Kit live reading in our own build; expo-camera in Expo Go (chosen once, when the app starts). */
const ENGINE = bestEngine();
const NO_FRONT: FrontSeen = { number: null, name: null, dob: null, gender: null };
const NO_BACK: BackSeen = { address: false, pincode: false };
const SIDES: Side[] = ['front', 'back'];
const CARD_RATIO = 85.6 / 54; // ID-1 card
const GREEN = theme.color.surface.brandBright;
const RED = '#E5484D';
const MAX_TRIES_BEFORE_SKIP = 3;
const FLIP_MS = 1700; // the "turn it over" animation, then straight on to the back
const DONE_MS = 2400; // the details appearing, then into the form
const other = (s: Side): Side => (s === 'front' ? 'back' : 'front');
/** Nothing more to do for this side: read cleanly, or the admin chose to type what's missing. */
const settled = (j: Job | null) => !!j && j.status === 'done' && (!!j.out?.ok || !!j.accepted);

/** Upright, at most 2400 px: quick to upload, plenty for reading. The phone's reading uses this same file. */
async function prepare(p: Photo): Promise<Photo> {
  try {
    const ctx = ImageManipulator.manipulate(p.uri);
    if (Math.max(p.width, p.height) > 2400) ctx.resize(p.width >= p.height ? { width: 2400 } : { height: 2400 });
    const saved = await (await ctx.renderAsync()).saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } catch {
    return p;
  }
}

/** One side read by the server: it finds the card itself, unless the admin has dragged the corners. */
async function readSide(token: string, side: Side, photo: Photo, corners?: Corners): Promise<CaptureOut> {
  const form = photoForm(photo.uri);
  form.append('side', side);
  if (corners) form.append('corners', JSON.stringify(corners));
  // Our own build: ML Kit reads the same photo on the phone, so the server can compare two readings.
  const phone: LiveLine[] | null = ENGINE.readText ? await ENGINE.readText(photo.uri).catch(() => null) : null;
  if (phone?.length) {
    form.append('ocr_lines', JSON.stringify(phone));
    form.append('ocr_width', String(photo.width));
    form.append('ocr_height', String(photo.height));
  }
  return call<CaptureOut>('/admin/id-verify/aadhaar/capture', token, form, 120_000);
}

function frameFor(view: { w: number; h: number }) {
  const w = Math.min(view.w * 0.88, 560);
  const h = w / CARD_RATIO;
  return { x: (view.w - w) / 2, y: Math.max(110, view.h * 0.42 - h / 2), w, h };
}

// --- Pieces -----------------------------------------------------------------------------------------------------

/** Card-shaped guide over the camera: dark around it, pulsing corner brackets (red on the wrong card). */
function Guide({ view, done, wrong }: { view: { w: number; h: number }; done: boolean; wrong: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const f = frameFor(view);
  const color = wrong ? RED : done ? GREEN : '#fff';
  const L = Math.min(34, f.w * 0.12);
  const mask = 'rgba(0,0,0,0.55)';
  const corner = (pos: object, borders: object) => (
    <Animated.View
      style={[
        { position: 'absolute', width: L, height: L, borderColor: color, ...pos, ...borders },
        { opacity: done || wrong ? 1 : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
      ]}
    />
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: f.y, backgroundColor: mask }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: f.y + f.h, bottom: 0, backgroundColor: mask }} />
      <View style={{ position: 'absolute', left: 0, width: f.x, top: f.y, height: f.h, backgroundColor: mask }} />
      <View style={{ position: 'absolute', right: 0, width: f.x, top: f.y, height: f.h, backgroundColor: mask }} />
      <View style={{ position: 'absolute', left: f.x, top: f.y, width: f.w, height: f.h, borderRadius: 16 }}>
        {corner({ left: -2, top: -2 }, { borderLeftWidth: 5, borderTopWidth: 5, borderTopLeftRadius: 16 })}
        {corner({ right: -2, top: -2 }, { borderRightWidth: 5, borderTopWidth: 5, borderTopRightRadius: 16 })}
        {corner({ left: -2, bottom: -2 }, { borderLeftWidth: 5, borderBottomWidth: 5, borderBottomLeftRadius: 16 })}
        {corner({ right: -2, bottom: -2 }, { borderRightWidth: 5, borderBottomWidth: 5, borderBottomRightRadius: 16 })}
      </View>
    </View>
  );
}

function Tick({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: ok ? GREEN : 'rgba(255,255,255,0.14)' }}
    >
      {ok ? <CheckCircle2 size={14} color="#fff" /> : <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: '#fff' }} />}
      <Text variant="micro" color="#fff">
        {label}
      </Text>
    </View>
  );
}

function Chip({ icon: Icon, label }: { icon: typeof Sun; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' }}>
      <Icon size={14} color="#fff" />
      <Text variant="micro" color="#fff">
        {label}
      </Text>
    </View>
  );
}

/** A drawn card, front or back, for the intro and the "turn it over" animation. */
function CardDrawing({ side, width }: { side: Side; width: number }) {
  const h = width / CARD_RATIO;
  const line = (w: number, strong = false) => (
    <View style={{ height: strong ? 8 : 6, width: w, borderRadius: 3, backgroundColor: strong ? '#5B6B5F' : '#C9D2CB', marginTop: 6 }} />
  );
  return (
    <View style={{ width, height: h, borderRadius: 12, backgroundColor: '#fff', padding: 10, borderWidth: 1, borderColor: '#DDE3DE', overflow: 'hidden' }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: '#F28C28', width: '55%', alignSelf: 'center' }} />
      <View style={{ height: 6, borderRadius: 3, backgroundColor: '#3BAA5C', width: '55%', alignSelf: 'center', marginTop: 3 }} />
      {side === 'front' ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, flex: 1 }}>
          <View style={{ width: width * 0.22, height: h * 0.48, borderRadius: 6, backgroundColor: '#DCE6DE' }} />
          <View style={{ flex: 1 }}>
            {line(width * 0.36, true)}
            {line(width * 0.3)}
            {line(width * 0.24)}
            {line(width * 0.16)}
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 10, flex: 1 }}>
          {line(width * 0.18, true)}
          {line(width * 0.6)}
          {line(width * 0.55)}
          {line(width * 0.4)}
        </View>
      )}
      <View style={{ height: 8, width: width * 0.38, borderRadius: 3, backgroundColor: '#1C2A20', alignSelf: 'center', marginTop: 4 }} />
    </View>
  );
}

/** One side while it's read: the photo in a card-shaped window with a scanning line, then a tick. */
function ReadingCard({ label, job }: { label: string; job: Job | null }) {
  const [w, setW] = useState(0);
  const scan = useRef(new Animated.Value(0)).current;
  const reading = job?.status === 'reading';
  useEffect(() => {
    if (!reading) return;
    const loop = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [scan, reading]);
  const h = w / CARD_RATIO;
  const image = job?.out?.card_image ?? job?.photo.uri;
  return (
    <View style={{ gap: 8 }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      <View style={{ width: '100%', height: h || undefined, aspectRatio: CARD_RATIO, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: reading ? 'rgba(255,255,255,0.3)' : GREEN, backgroundColor: '#000' }}>
        {image ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        {reading && h ? (
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: 3,
              backgroundColor: GREEN,
              shadowColor: GREEN,
              shadowOpacity: 0.9,
              shadowRadius: 8,
              elevation: 6,
              transform: [{ translateY: scan.interpolate({ inputRange: [0, 1], outputRange: [4, h - 8] }) }],
            }}
          />
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {reading ? <ActivityIndicator size="small" color="#fff" /> : <CheckCircle2 size={20} color={GREEN} />}
        <Text variant="body" color="#fff">
          {reading ? `Reading the ${label}…` : `${label[0].toUpperCase()}${label.slice(1)} read`}
        </Text>
      </View>
    </View>
  );
}

const FRONT_ROWS: [string, (c: CaptureOut) => Field | null, boolean][] = [
  ['Aadhaar number', (c) => c.number, true],
  ['Name', (c) => c.name, true],
  ["Father's name", (c) => c.father_name, false],
  ['Date of birth', (c) => c.dob, true],
  ['Gender', (c) => c.gender, true],
];
const BACK_ROWS: [string, (c: CaptureOut) => Field | null, boolean][] = [
  ["Father's name / Care of", (c) => c.father_name, false],
  ['Address', (c) => c.address, true],
  ['District', (c) => (c.district ? { value: c.district, confidence: 1, check: false, note: null } : null), false],
  ['State', (c) => (c.state ? { value: c.state, confidence: 1, check: false, note: null } : null), false],
  ['Pincode', (c) => (c.pincode ? { value: c.pincode, confidence: 1, check: false, note: null } : null), true],
];

/** A side that needs another look: the flattened card and what was (and wasn't) read. Another card shows nothing. */
function Result({ check }: { check: CaptureOut }) {
  const [showLines, setShowLines] = useState(false);
  const rows = check.not_aadhaar ? [] : check.side === 'front' ? FRONT_ROWS : BACK_ROWS;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View>
        <Image source={{ uri: check.card_image }} style={{ width: '100%', aspectRatio: CARD_RATIO, borderRadius: 12, opacity: check.not_aadhaar ? 0.45 : 1 }} />
        {check.not_aadhaar ? (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <XCircle size={64} color={RED} />
          </View>
        ) : null}
      </View>
      {rows.map(([label, get, required]) => {
        const f = get(check);
        const ok = !!f?.value; // scan only: shown as read, nothing verified
        return (
          <View key={label} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            {ok ? (
              <CheckCircle2 size={20} color={f?.check ? '#E8A33D' : GREEN} style={{ marginTop: 2 }} />
            ) : required ? (
              <XCircle size={20} color={RED} style={{ marginTop: 2 }} />
            ) : (
              <View style={{ width: 20 }} />
            )}
            <View style={{ flex: 1 }}>
              <Text variant="micro" color="rgba(255,255,255,0.65)">
                {label.toUpperCase()}
              </Text>
              <Text variant="bodyStrong" color="#fff">
                {f?.value ?? (required ? 'Not readable' : '—')}
              </Text>
              {f?.note ? (
                <Text variant="micro" color="#F5C77E">
                  {f.note}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
      {/* Everything the reader saw on the card: shows whether a missed detail wasn't read, or was read but not recognised. */}
      {check.lines.length ? (
        <Pressable accessibilityRole="button" onPress={() => setShowLines(!showLines)} hitSlop={8} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
          <Text variant="caption" color={GREEN}>
            {showLines ? 'Hide what was read' : `What was read (${check.lines.length} lines)`}
          </Text>
        </Pressable>
      ) : null}
      {showLines ? (
        <View style={{ backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 10, gap: 2 }}>
          {check.lines.map((line, i) => (
            <Text key={i} variant="micro" color="rgba(255,255,255,0.85)">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Both sides read: the two cards drop in, then each detail appears with a tick, then on to the form. */
function Done({ result }: { result: CaptureResult }) {
  const f = result.front;
  const b = result.back;
  const rows: [string, string | null | undefined][] = [
    ['Name', f?.name?.value],
    ['Aadhaar number', f?.number.value ?? b?.number.value],
    ['Date of birth', f?.dob?.value],
    ['Gender', f?.gender?.value],
    ["Father's name / Care of", f?.father_name?.value ?? b?.father_name?.value],
    ['Address', b?.address?.value],
    ['Pincode', b?.pincode],
  ];
  const cards = useRef(SIDES.map(() => new Animated.Value(0))).current;
  const appear = useRef(rows.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    Animated.sequence([
      Animated.stagger(140, cards.map((v) => Animated.spring(v, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }))),
      Animated.stagger(
        110,
        appear.map((v) => Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true })),
      ),
    ]).start();
  }, [appear, cards]);
  return (
    <View style={{ gap: theme.spacing.md }}>
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        {SIDES.map((s, i) => (
          <Animated.View
            key={s}
            style={{ flex: 1, opacity: cards[i], transform: [{ translateY: cards[i].interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}
          >
            {result[s] ? <Image source={{ uri: result[s]!.card_image }} style={{ width: '100%', aspectRatio: CARD_RATIO, borderRadius: 10 }} /> : null}
          </Animated.View>
        ))}
      </View>
      {rows.map(([label, value], i) => (
        <Animated.View
          key={label}
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'flex-start',
            opacity: appear[i],
            transform: [{ translateX: appear[i].interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
          }}
        >
          {value ? <CheckCircle2 size={20} color={GREEN} style={{ marginTop: 2 }} /> : <View style={{ width: 20 }} />}
          <View style={{ flex: 1 }}>
            <Text variant="micro" color="rgba(255,255,255,0.65)">
              {label.toUpperCase()}
            </Text>
            <Text variant="bodyStrong" color="#fff" numberOfLines={2}>
              {value || '—'}
            </Text>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

// --- The flow ---------------------------------------------------------------------------------------------------

export function AadhaarCapture({ token, onDone, onClose }: { token: string; onDone: (r: CaptureResult) => void; onClose: () => void }) {
  const permission = ENGINE.usePermission();
  const camera = useRef<EngineHandle>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [side, setSide] = useState<Side>('front');
  const [view, setView] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [jobs, setJobs] = useState<Jobs>({ front: null, back: null });
  const [tries, setTries] = useState<Record<Side, number>>({ front: 0, back: 0 });
  const [problem, setProblem] = useState(''); // a photo couldn't be taken (shown over the camera)
  const [frontSeen, setFrontSeen] = useState<FrontSeen>(NO_FRONT);
  const [backSeen, setBackSeen] = useState<BackSeen>(NO_BACK);
  const [wrongCard, setWrongCard] = useState<string | null>(null); // live: another kind of card is in the frame
  const steady = useRef({ key: '', count: 0 });
  const busy = useRef(false);
  const run = useRef<Record<Side, number>>({ front: 0, back: 0 }); // a retake makes an older reading stale
  const flip = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  const resultOf = (j: Jobs): CaptureResult => ({
    front: j.front?.out ? { ...j.front.out, acceptedWithProblems: !j.front.out.ok } : null,
    back: j.back?.out ? { ...j.back.out, acceptedWithProblems: !j.back.out.ok } : null,
  });
  /** The first side that needs the admin: front before back. */
  const needsLook = (j: Jobs): Side | null =>
    SIDES.find((s) => {
      const job = j[s];
      return job && (job.status === 'failed' || (job.status === 'done' && !settled(job)));
    }) ?? null;
  const problemSide = needsLook(jobs);

  function openCamera(next: Side) {
    setSide(next);
    setProblem('');
    setFrontSeen(NO_FRONT);
    setBackSeen(NO_BACK);
    setWrongCard(null);
    steady.current = { key: '', count: 0 };
    busy.current = false;
    setPhase('camera');
  }

  /** Read one side in the background; the admin is never kept waiting for it. */
  function startReading(s: Side, photo: Photo, corners?: Corners) {
    const id = ++run.current[s];
    setJobs((j) => ({ ...j, [s]: { photo, status: 'reading' } }));
    readSide(token, s, photo, corners)
      .then((out) => {
        if (run.current[s] !== id) return;
        setTries((t) => ({ ...t, [s]: t[s] + 1 }));
        setJobs((j) => ({ ...j, [s]: { photo, status: 'done', out } }));
      })
      .catch((e) => {
        if (run.current[s] !== id) return;
        setJobs((j) => ({ ...j, [s]: { photo, status: 'failed', error: errorText(e) } }));
      });
  }

  /** After a photo: on to the other side if it's still needed, otherwise wait for the readings. */
  function afterPhoto(s: Side) {
    const o = other(s);
    if (jobs[o]) {
      setPhase('processing');
      return;
    }
    if (s === 'front') {
      setPhase('flip');
      flip.setValue(0);
      Animated.timing(flip, { toValue: 1, duration: 1100, delay: 250, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    } else openCamera(o);
  }

  async function took(p: Photo) {
    const s = side;
    startReading(s, await prepare(p));
    afterPhoto(s);
  }

  async function capture() {
    if (busy.current || !camera.current || !ready) return;
    busy.current = true;
    try {
      await took(await camera.current.takePhoto());
    } catch (e) {
      busy.current = false;
      setProblem(errorText(e));
    }
  }

  async function pickPhoto() {
    if (busy.current) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    busy.current = true;
    const a = picked.assets[0];
    await took({ uri: a.uri, width: a.width, height: a.height });
  }

  // "Turn it over" plays, then the back camera opens by itself.
  useEffect(() => {
    if (phase !== 'flip') return;
    const t = setTimeout(() => openCamera('back'), FLIP_MS);
    return () => clearTimeout(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // The front turned out to be another card: say so now, rather than after the back has been photographed too.
  useEffect(() => {
    if ((phase === 'flip' || (phase === 'camera' && side === 'back')) && jobs.front?.out?.not_aadhaar) setPhase('problem');
  }, [phase, side, jobs.front]);

  // Waiting for the readings: once both are back, either a side needs another photo, or everything's in.
  useEffect(() => {
    if (phase !== 'processing' || SIDES.some((s) => jobs[s]?.status === 'reading')) return;
    if (needsLook(jobs)) {
      setPhase('problem');
      Animated.sequence([14, -14, 10, -10, 5, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 55, useNativeDriver: true }))).start();
    } else if (SIDES.every((s) => settled(jobs[s]))) setPhase('done');
    else openCamera(jobs.front ? 'back' : 'front'); // a side not photographed yet
  }, [phase, jobs]); // eslint-disable-line react-hooks/exhaustive-deps

  // The details have appeared: into the form.
  useEffect(() => {
    if (phase !== 'done') return;
    const t = setTimeout(() => onDone(resultOf(jobs)), DONE_MS);
    return () => clearTimeout(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live text (our own build only): tick off each detail as it becomes readable, and take the photo by itself once
  // everything needed has been read the same way twice in a row. Another kind of card is pointed out, never taken.
  function onText(lines: LiveLine[]) {
    if (phase !== 'camera' || busy.current) return;
    const wrong = otherCard(lines);
    setWrongCard(wrong);
    let key = '';
    if (side === 'front') {
      const seen = readFront(lines);
      setFrontSeen((s) => ({ number: seen.number ?? s.number, name: seen.name ?? s.name, dob: seen.dob ?? s.dob, gender: seen.gender ?? s.gender }));
      key = frontComplete(seen) ? `${seen.number}|${seen.dob}` : '';
    } else {
      const seen = readBack(lines);
      setBackSeen((s) => ({ address: s.address || seen.address, pincode: s.pincode || seen.pincode }));
      key = backComplete(seen) ? 'back' : '';
    }
    if (wrong) key = '';
    const st = steady.current;
    st.count = key && key === st.key ? st.count + 1 : key ? 1 : 0;
    st.key = key;
    if (st.count >= 2) capture();
  }

  // --- Intro ---
  if (phase === 'intro') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface.canvas }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={{ alignSelf: 'flex-end' }}>
            <X size={26} color={theme.color.text.primary} />
          </Pressable>
          <Text variant="h1">Scan Aadhaar card</Text>
          <Text variant="body" color={theme.color.text.secondary}>
            Photograph the front, then turn the card over and photograph the back. Both are read while you go, and the
            details fill the form by themselves. Only Aadhaar cards are accepted.
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.md }}>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <CardDrawing side="front" width={140} />
              <Text variant="caption">1 · Front</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <CardDrawing side="back" width={140} />
              <Text variant="caption">2 · Back (address)</Text>
            </View>
          </View>
          {[
            { icon: Sun, title: 'Good light, no glare', body: 'Daylight or a bright room. Tilt the card if light reflects off it.' },
            { icon: Maximize, title: 'On a dark surface', body: 'The card stands out, so its edges are found exactly. All four corners in view.' },
            { icon: Hand, title: 'Hold steady', body: 'Keep the phone still and parallel to the card until the photo is taken.' },
          ].map(({ icon: Icon, title, body }) => (
            <View key={title} style={{ flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'flex-start' }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.color.surface.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={20} color={theme.color.surface.brandDeep} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{title}</Text>
                <Text variant="caption" color={theme.color.text.secondary}>
                  {body}
                </Text>
              </View>
            </View>
          ))}
          <Button
            label="Start"
            icon={Camera}
            onPress={async () => {
              if (!permission.granted && !(await permission.request())) return;
              openCamera('front');
            }}
          />
          <Text variant="caption" align="center" color={theme.color.text.muted}>
            Only the last 4 digits of the Aadhaar number are ever saved.
          </Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- Crop (only when the admin asks to adjust it, after a side couldn't be read) ---
  if (phase === 'crop' && problemSide && jobs[problemSide]?.out) {
    const job = jobs[problemSide]!;
    const s = problemSide;
    return (
      <CropEditor
        uri={job.photo.uri}
        width={job.photo.width}
        height={job.photo.height}
        corners={job.out!.corners}
        found={job.out!.card_found}
        onConfirm={(corners: Corners) => {
          startReading(s, job.photo, corners);
          setPhase('processing');
        }}
        onRetake={() => openCamera(s)}
      />
    );
  }

  // --- Reading both sides ---
  if (phase === 'processing') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510' }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
          <Text variant="h2" color="#fff">
            Reading the card…
          </Text>
          <ReadingCard label="front" job={jobs.front} />
          <ReadingCard label="back" job={jobs.back} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- Everything read ---
  if (phase === 'done') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510' }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={26} color={GREEN} />
            <Text variant="h2" color="#fff">
              Aadhaar read
            </Text>
          </View>
          <Done result={resultOf(jobs)} />
          <Button label="Fill the form" icon={CheckCircle2} onPress={() => onDone(resultOf(jobs))} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- A side needs another photo ---
  if (phase === 'problem' && problemSide) {
    const s = problemSide;
    const job = jobs[s]!;
    const check = job.out;
    const wrong = !!check?.not_aadhaar;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510' }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
          <Text variant="h2" color="#fff">
            {wrong ? 'Not an Aadhaar card' : job.status === 'failed' ? `The ${s} couldn't be sent` : `Let's retake the ${s}`}
          </Text>
          {check ? (
            <Animated.View style={{ transform: [{ translateX: shake }] }}>
              <Result check={check} />
            </Animated.View>
          ) : null}
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: theme.spacing.lg, gap: theme.spacing.sm }}>
            {(check ? check.problems : [job.error ?? 'Something went wrong.']).map((p) => (
              <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
                <XCircle size={18} color={RED} style={{ marginTop: 2 }} />
                <Text variant="body" style={{ flex: 1 }}>
                  {p}
                </Text>
              </View>
            ))}
            {(check?.tips ?? []).map((t) => (
              <View key={t} style={{ flexDirection: 'row', gap: 8 }}>
                <Lightbulb size={18} color={theme.color.status.warningDot} style={{ marginTop: 2 }} />
                <Text variant="caption" color={theme.color.text.secondary} style={{ flex: 1 }}>
                  {t}
                </Text>
              </View>
            ))}
            <Button label={wrong ? `Scan the Aadhaar ${s}` : `Retake the ${s}`} icon={RotateCcw} onPress={() => openCamera(s)} />
            {job.status === 'failed' ? (
              <Button
                label="Try again"
                variant="secondary"
                onPress={() => {
                  startReading(s, job.photo);
                  setPhase('processing');
                }}
              />
            ) : null}
            {check && !wrong ? <Button label="Adjust the crop" variant="secondary" icon={Crop} onPress={() => setPhase('crop')} /> : null}
            {check && !wrong && tries[s] >= MAX_TRIES_BEFORE_SKIP ? (
              <Button
                label="Continue — I'll type the missing details"
                variant="secondary"
                onPress={() => {
                  setJobs((j) => ({ ...j, [s]: { ...job, accepted: true } }));
                  afterPhoto(s);
                }}
              />
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- "Turn the card over" (plays, then the back camera opens) ---
  if (phase === 'flip') {
    const front = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '90deg'] });
    const back = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-90deg', '-90deg', '0deg'] });
    return (
      <Pressable style={{ flex: 1 }} onPress={() => openCamera('back')} accessibilityRole="button" accessibilityLabel="Photograph the back">
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xl, padding: theme.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={22} color={GREEN} />
            <Text variant="bodyStrong" color="#fff">
              Front taken
            </Text>
          </View>
          <View style={{ width: 240, height: 240 / CARD_RATIO }}>
            <Animated.View style={{ position: 'absolute', transform: [{ perspective: 800 }, { rotateY: front }] }}>
              <CardDrawing side="front" width={240} />
            </Animated.View>
            <Animated.View style={{ position: 'absolute', transform: [{ perspective: 800 }, { rotateY: back }] }}>
              <CardDrawing side="back" width={240} />
            </Animated.View>
          </View>
          <Text variant="h2" color="#fff" align="center">
            Now turn the card over
          </Text>
          <Text variant="body" color="rgba(255,255,255,0.75)" align="center">
            The back has the address, with the father's or husband's name.
          </Text>
        </SafeAreaView>
      </Pressable>
    );
  }

  // --- Camera ---
  const seen: [string, boolean][] =
    side === 'front'
      ? [
          ['Aadhaar number', !!frontSeen.number],
          ['Name', !!frontSeen.name],
          ['Date of birth', !!frontSeen.dob],
          ['Gender', !!frontSeen.gender],
        ]
      : [
          ['Address', backSeen.address],
          ['Pincode', backSeen.pincode],
        ];
  const allSeen = seen.every(([, ok]) => ok);
  const readingOther = SIDES.some((s) => s !== side && jobs[s]?.status === 'reading');
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e: LayoutChangeEvent) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {permission.granted ? (
        <ENGINE.View ref={camera} active torch={torch} readTextLive={ENGINE.live} onReady={() => setReady(true)} onText={onText} />
      ) : null}
      {view.w > 0 ? <Guide view={view} done={ENGINE.live && allSeen && !wrongCard} wrong={!!wrongCard} /> : null}

      <SafeAreaView style={{ position: 'absolute', left: 0, right: 0, top: 0 }} edges={['top']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.xs }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <X size={28} color="#fff" />
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            {SIDES.map((s) => (
              <View key={s} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: jobs[s] && s !== side ? GREEN : s === side ? '#fff' : 'rgba(255,255,255,0.35)' }} />
            ))}
            <Text variant="micro" color="#fff">
              {`Step ${side === 'front' ? 1 : 2} of 2 · ${side === 'front' ? 'FRONT' : 'BACK'}`}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={torch ? 'Flash off' : 'Flash on'} onPress={() => setTorch(!torch)} hitSlop={12}>
            {torch ? <Zap size={26} color="#FFD84D" fill="#FFD84D" /> : <ZapOff size={26} color="#fff" />}
          </Pressable>
        </View>
        <Text variant="h2" color="#fff" align="center" style={{ marginTop: theme.spacing.md, paddingHorizontal: theme.spacing.lg }}>
          {side === 'front' ? 'Place the FRONT of the card in the frame' : 'Now the BACK, with the address'}
        </Text>
        {readingOther ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: theme.spacing.xs }}>
            <ActivityIndicator size="small" color="#fff" />
            <Text variant="micro" color="rgba(255,255,255,0.8)">
              {`Reading the ${other(side)} meanwhile`}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>

      <SafeAreaView style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} edges={['bottom']}>
        <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md, alignItems: 'center' }}>
          {wrongCard ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: RED, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
              <AlertTriangle size={18} color="#fff" />
              <Text variant="bodyStrong" color="#fff" style={{ flexShrink: 1 }}>
                {`This is a ${wrongCard}. Scan only the Aadhaar card.`}
              </Text>
            </View>
          ) : null}
          {problem ? (
            <Text variant="caption" color="#FFB4B4" align="center">
              {problem}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {ENGINE.live ? (
              seen.map(([label, ok]) => <Tick key={label} label={label} ok={ok} />)
            ) : (
              <>
                <Chip icon={Sun} label="Good light" />
                <Chip icon={Maximize} label="All 4 corners" />
                <Chip icon={Hand} label="Hold steady" />
              </>
            )}
          </View>
          {ENGINE.live && !wrongCard ? (
            <Text variant="caption" color="rgba(255,255,255,0.8)" align="center">
              The photo is taken by itself once everything is readable.
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose a photo instead"
              onPress={pickPhoto}
              style={{ position: 'absolute', left: 8, alignItems: 'center' }}
            >
              <ImageUp size={26} color="#fff" />
              <Text variant="micro" color="#fff">
                Photo
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Take photo of the ${side}`}
              onPress={capture}
              disabled={!ready}
              style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: ready ? 1 : 0.5 }}
            >
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' }} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
