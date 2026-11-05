/**
 * Guided Aadhaar scan, front then back, read only from what's printed (no QR):
 *
 *   camera → the card is found in the photo → crop (animated; corners can be dragged) → the card is cut out,
 *   straightened and read → every detail checked → anything missing or doubtful: retake, with the reason.
 *
 * In our own build (cameraEngine.tsx → visionEngine.tsx) the camera uses the main 1x lens and Google ML Kit reads the
 * card live: a checklist ticks off each detail and the photo is taken by itself once everything is readable. ML Kit
 * then reads the photo too, and the server compares its reading with its own (PaddleOCR), detail by detail.
 * In Expo Go the photo is a tap and only the server reads it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  Camera,
  CheckCircle2,
  Crop,
  Hand,
  ImageUp,
  Lightbulb,
  Maximize,
  RotateCcw,
  ScanLine,
  Sun,
  X,
  XCircle,
  Zap,
  ZapOff,
} from 'lucide-react-native';

import { Button, Text } from '../../components/primitives';
import { theme } from '../../theme';
import { backComplete, BackSeen, frontComplete, FrontSeen, LiveLine, readBack, readFront } from './aadhaarLive';
import { bestEngine, EngineHandle } from './cameraEngine';
import { CropEditor } from './CropEditor';
import { CaptureOut, Corners, call, errorText, Field, photoForm } from './idApi';

type Side = 'front' | 'back';
type Phase = 'intro' | 'camera' | 'finding' | 'crop' | 'reading' | 'result' | 'flip' | 'review';
type Photo = { uri: string; width: number; height: number };
export type CapturedSide = CaptureOut & { acceptedWithProblems: boolean };
export type CaptureResult = { front: CapturedSide | null; back: CapturedSide | null };

/** ML Kit live reading in our own build; expo-camera in Expo Go (chosen once, when the app starts). */
const ENGINE = bestEngine();
const NO_FRONT: FrontSeen = { number: null, name: null, dob: null, gender: null };
const NO_BACK: BackSeen = { address: false, pincode: false };
const CARD_RATIO = 85.6 / 54; // ID-1 card
const GREEN = theme.color.surface.brandBright;
const RED = '#E5484D';
const MAX_TRIES_BEFORE_SKIP = 3;
const GUESS: Corners = [
  [0.08, 0.2],
  [0.92, 0.2],
  [0.92, 0.8],
  [0.08, 0.8],
];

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

function frameFor(view: { w: number; h: number }) {
  const w = Math.min(view.w * 0.88, 560);
  const h = w / CARD_RATIO;
  return { x: (view.w - w) / 2, y: Math.max(110, view.h * 0.42 - h / 2), w, h };
}

// --- Pieces -----------------------------------------------------------------------------------------------------

/** Card-shaped guide over the camera: dark around it, pulsing corner brackets. */
function Guide({ view, done }: { view: { w: number; h: number }; done: boolean }) {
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
  const color = done ? GREEN : '#fff';
  const L = Math.min(34, f.w * 0.12);
  const mask = 'rgba(0,0,0,0.55)';
  const corner = (pos: object, borders: object) => (
    <Animated.View
      style={[
        { position: 'absolute', width: L, height: L, borderColor: color, ...pos, ...borders },
        { opacity: done ? 1 : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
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

/** While the server reads: the cropped area of the photo with a scanning line, and the steps ticking along. */
function Reading({ photo, corners }: { photo: Photo; corners: Corners }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const scan = useRef(new Animated.Value(0)).current;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    loop.start();
    const timers = [setTimeout(() => setStep(1), 600), setTimeout(() => setStep(2), 1800)];
    return () => {
      loop.stop();
      timers.forEach(clearTimeout);
    };
  }, [scan]);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const crop = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const w = box.w;
  const h = w / CARD_RATIO;
  // Show only the cropped part of the photo, scaled into a card-shaped window.
  const sx = crop.w ? w / (crop.w * photo.width) : 1;
  const sy = crop.h ? h / (crop.h * photo.height) : 1;
  const steps = ['Straightening the card', 'Reading the printed text', 'Checking every detail'];
  return (
    <View style={{ gap: theme.spacing.lg }} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: 0 })}>
      {w ? (
        <View style={{ width: w, height: h, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: GREEN, backgroundColor: '#000' }}>
          <Image
            source={{ uri: photo.uri }}
            style={{ position: 'absolute', width: photo.width * sx, height: photo.height * sy, left: -crop.x * photo.width * sx, top: -crop.y * photo.height * sy }}
          />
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
        </View>
      ) : null}
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: i <= step ? 1 : 0.4 }}>
          {i < step ? <CheckCircle2 size={20} color={GREEN} /> : <ScanLine size={20} color="#fff" />}
          <Text variant="body" color="#fff">
            {s}
            {i === step ? '…' : ''}
          </Text>
        </View>
      ))}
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

/** The flattened card, then each detail appearing one after the other with a tick (or a cross). */
function Result({ check }: { check: CaptureOut }) {
  const [showLines, setShowLines] = useState(false);
  const rows = check.side === 'front' ? FRONT_ROWS : BACK_ROWS;
  const appear = useRef(rows.map(() => new Animated.Value(0))).current;
  const card = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.spring(card, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }),
      Animated.stagger(
        110,
        appear.map((v) => Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true })),
      ),
    ]).start();
  }, [appear, card]);
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Animated.Image
        source={{ uri: check.card_image }}
        style={{
          width: '100%',
          aspectRatio: CARD_RATIO,
          borderRadius: 12,
          opacity: card,
          transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }],
        }}
      />
      {rows.map(([label, get, required], i) => {
        const f = get(check);
        const ok = !!f?.value; // scan only: shown as read, nothing verified
        return (
          <Animated.View
            key={label}
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'flex-start',
              opacity: appear[i],
              transform: [{ translateY: appear[i].interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
            }}
          >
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
          </Animated.View>
        );
      })}
      {/* Everything the reader saw on the card: shows whether a missed detail wasn't read, or was read but not recognised. */}
      <Pressable accessibilityRole="button" onPress={() => setShowLines(!showLines)} hitSlop={8} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
        <Text variant="caption" color={GREEN}>
          {showLines ? 'Hide what was read' : `What was read (${check.lines.length} lines)`}
        </Text>
      </Pressable>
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

// --- The flow ---------------------------------------------------------------------------------------------------

export function AadhaarCapture({ token, onDone, onClose }: { token: string; onDone: (r: CaptureResult) => void; onClose: () => void }) {
  const permission = ENGINE.usePermission();
  const camera = useRef<EngineHandle>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [side, setSide] = useState<Side>('front');
  const [view, setView] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [corners, setCorners] = useState<{ points: Corners; found: boolean; chosen: Corners | null }>({ points: GUESS, found: false, chosen: null });
  const [check, setCheck] = useState<CaptureOut | null>(null);
  const [problem, setProblem] = useState('');
  const [tries, setTries] = useState<Record<Side, number>>({ front: 0, back: 0 });
  const [result, setResult] = useState<CaptureResult>({ front: null, back: null });
  const [frontSeen, setFrontSeen] = useState<FrontSeen>(NO_FRONT);
  const [backSeen, setBackSeen] = useState<BackSeen>(NO_BACK);
  const steady = useRef({ key: '', count: 0 });
  const busy = useRef(false);
  const shake = useRef(new Animated.Value(0)).current;
  const flip = useRef(new Animated.Value(0)).current;

  function openCamera(next: Side) {
    setSide(next);
    setPhoto(null);
    setCheck(null);
    setProblem('');
    setFrontSeen(NO_FRONT);
    setBackSeen(NO_BACK);
    steady.current = { key: '', count: 0 };
    busy.current = false;
    setPhase('camera');
  }

  async function capture() {
    if (busy.current || !camera.current || !ready) return;
    busy.current = true;
    try {
      await findCard(await prepare(await camera.current.takePhoto()));
    } catch (e) {
      busy.current = false;
      setProblem(errorText(e));
      setPhase('camera');
    }
  }

  async function pickPhoto() {
    if (busy.current) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    busy.current = true;
    const a = picked.assets[0];
    await findCard(await prepare({ uri: a.uri, width: a.width, height: a.height }));
  }

  /** The server finds the card's corners; then the admin checks the crop. */
  async function findCard(p: Photo) {
    setPhoto(p);
    setPhase('finding');
    try {
      const r = await call<{ corners: Corners; found: boolean }>('/admin/id-verify/aadhaar/corners', token, photoForm(p.uri), 30_000);
      setCorners({ points: r.corners, found: r.found, chosen: null });
    } catch {
      setCorners({ points: GUESS, found: false, chosen: null }); // the admin drags the corners instead
    }
    setPhase('crop');
  }

  async function read(chosen: Corners) {
    if (!photo) return;
    setCorners((c) => ({ ...c, chosen }));
    setPhase('reading');
    setProblem('');
    try {
      const form = photoForm(photo.uri);
      form.append('side', side);
      form.append('corners', JSON.stringify(chosen));
      // Our own build: ML Kit reads the same photo on the phone, so the server can compare two readings.
      const phone: LiveLine[] | null = ENGINE.readText ? await ENGINE.readText(photo.uri).catch(() => null) : null;
      if (phone?.length) {
        form.append('ocr_lines', JSON.stringify(phone));
        form.append('ocr_width', String(photo.width));
        form.append('ocr_height', String(photo.height));
      }
      const r = await call<CaptureOut>('/admin/id-verify/aadhaar/capture', token, form, 120_000);
      setCheck(r);
      setTries((t) => ({ ...t, [side]: t[side] + 1 }));
      setPhase('result');
      if (r.ok) {
        setResult((cur) => ({ ...cur, [side]: { ...r, acceptedWithProblems: false } }));
      } else {
        Animated.sequence(
          [14, -14, 10, -10, 5, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 55, useNativeDriver: true })),
        ).start();
      }
    } catch (e) {
      setProblem(errorText(e));
      setPhase('crop');
    } finally {
      busy.current = false;
    }
  }

  function next(accepted: CaptureOut, withProblems: boolean) {
    const updated = { ...result, [side]: { ...accepted, acceptedWithProblems: withProblems } };
    setResult(updated);
    if (side === 'front' && !updated.back) {
      setPhase('flip');
      flip.setValue(0);
      Animated.timing(flip, { toValue: 1, duration: 1100, delay: 250, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    } else setPhase('review');
  }

  // Live text (our own build only): tick off each detail as it becomes readable, and take the photo by itself once
  // everything needed has been read the same way twice in a row.
  function onText(lines: LiveLine[]) {
    if (phase !== 'camera' || busy.current) return;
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
            Two photos: the front, then the back. Each is cropped to the card, straightened and read; anything unclear and
            you'll be asked to take it again.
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

  // --- Crop ---
  if (phase === 'crop' && photo) {
    return (
      <View style={{ flex: 1 }}>
        <CropEditor
          uri={photo.uri}
          width={photo.width}
          height={photo.height}
          corners={corners.chosen ?? corners.points}
          found={corners.found}
          onConfirm={read}
          onRetake={() => openCamera(side)}
        />
        {problem ? (
          <View style={{ position: 'absolute', left: 16, right: 16, top: 90, backgroundColor: theme.color.status.dangerBg, padding: 10, borderRadius: 10 }}>
            <Text variant="caption" color={theme.color.status.dangerText}>
              {problem}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // --- Reading / result ---
  if ((phase === 'reading' || phase === 'finding' || phase === 'result') && photo) {
    const failed = phase === 'result' && check && !check.ok;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510' }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
          <Text variant="h2" color="#fff">
            {phase === 'finding'
              ? 'Finding the card…'
              : phase === 'reading'
                ? `Reading the ${side}…`
                : check?.ok
                  ? `${side === 'front' ? 'Front' : 'Back'} read`
                  : `Let's retake the ${side}`}
          </Text>
          {phase === 'finding' ? (
            <Image source={{ uri: photo.uri }} style={{ width: '100%', aspectRatio: photo.width / photo.height, borderRadius: 12, opacity: 0.85 }} />
          ) : null}
          {phase === 'reading' ? <Reading photo={photo} corners={corners.chosen ?? corners.points} /> : null}
          {phase === 'result' && check ? (
            <Animated.View style={{ transform: [{ translateX: shake }] }}>
              <Result check={check} />
            </Animated.View>
          ) : null}
          {failed && check ? (
            <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: theme.spacing.lg, gap: theme.spacing.sm }}>
              {check.problems.map((p) => (
                <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
                  <XCircle size={18} color={RED} style={{ marginTop: 2 }} />
                  <Text variant="body" style={{ flex: 1 }}>
                    {p}
                  </Text>
                </View>
              ))}
              {check.tips.map((t) => (
                <View key={t} style={{ flexDirection: 'row', gap: 8 }}>
                  <Lightbulb size={18} color={theme.color.status.warningDot} style={{ marginTop: 2 }} />
                  <Text variant="caption" color={theme.color.text.secondary} style={{ flex: 1 }}>
                    {t}
                  </Text>
                </View>
              ))}
              <Button label="Retake photo" icon={RotateCcw} onPress={() => openCamera(side)} />
              <Button label="Adjust the crop" variant="secondary" icon={Crop} onPress={() => setPhase('crop')} />
              {tries[side] >= MAX_TRIES_BEFORE_SKIP ? (
                <Button label="Continue — I'll type the missing details" variant="secondary" onPress={() => next(check, true)} />
              ) : null}
            </View>
          ) : null}
          {phase === 'result' && check?.ok ? (
            <Button label={side === 'front' ? 'Next: the back' : 'Check all details'} icon={CheckCircle2} onPress={() => next(check, false)} />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- "Turn the card over" ---
  if (phase === 'flip') {
    const front = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '90deg'] });
    const back = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-90deg', '-90deg', '0deg'] });
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0E1510', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xl, padding: theme.spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={22} color={GREEN} />
          <Text variant="bodyStrong" color="#fff">
            Front done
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
        <View style={{ alignSelf: 'stretch' }}>
          <Button label="Photograph the back" icon={Camera} onPress={() => openCamera('back')} />
        </View>
      </SafeAreaView>
    );
  }

  // --- Review ---
  if (phase === 'review') {
    const f = result.front;
    const b = result.back;
    const rows: [string, string | null | undefined][] = [
      ['Name', f?.name?.value],
      ['Aadhaar number', f?.number.value ?? b?.number.value],
      ['Date of birth', f?.dob?.value],
      ['Gender', f?.gender?.value],
      ["Father's name / Care of", f?.father_name?.value ?? b?.father_name?.value],
      ['Address', b?.address?.value],
      ['District / State', [b?.district, b?.state].filter(Boolean).join(', ')],
      ['Pincode', b?.pincode],
    ];
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface.canvas }}>
        <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
          <Text variant="h1">Check the details</Text>
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
            {(['front', 'back'] as Side[]).map((s) => {
              const r = result[s];
              return (
                <Pressable key={s} style={{ flex: 1, gap: 4 }} onPress={() => openCamera(s)} accessibilityRole="button" accessibilityLabel={`Retake ${s}`}>
                  {r ? (
                    <Image source={{ uri: r.card_image }} style={{ width: '100%', aspectRatio: CARD_RATIO, borderRadius: 10, backgroundColor: '#ddd' }} />
                  ) : (
                    <View style={{ width: '100%', aspectRatio: CARD_RATIO, borderRadius: 10, backgroundColor: '#e3e7e3' }} />
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {r && !r.acceptedWithProblems ? <CheckCircle2 size={14} color={GREEN} /> : <XCircle size={14} color={RED} />}
                    <Text variant="micro">{s === 'front' ? 'Front' : 'Back'} · tap to retake</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {rows.map(([label, value]) => (
            <View key={label} style={{ gap: 2 }}>
              <Text variant="micro" color={theme.color.text.muted}>
                {label.toUpperCase()}
              </Text>
              <Text variant="bodyStrong">{value || '—'}</Text>
            </View>
          ))}
          <Button label="Use these details" icon={CheckCircle2} onPress={() => onDone(result)} />
          <Button
            label="Start again"
            variant="secondary"
            icon={RotateCcw}
            onPress={() => {
              setResult({ front: null, back: null });
              setTries({ front: 0, back: 0 });
              openCamera('front');
            }}
          />
        </ScrollView>
      </SafeAreaView>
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
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e: LayoutChangeEvent) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {permission.granted ? (
        <ENGINE.View ref={camera} active torch={torch} readTextLive={ENGINE.live} onReady={() => setReady(true)} onText={onText} />
      ) : null}
      {view.w > 0 ? <Guide view={view} done={ENGINE.live && allSeen} /> : null}

      <SafeAreaView style={{ position: 'absolute', left: 0, right: 0, top: 0 }} edges={['top']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.xs }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <X size={28} color="#fff" />
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            {(['front', 'back'] as Side[]).map((s) => (
              <View key={s} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: result[s] ? GREEN : s === side ? '#fff' : 'rgba(255,255,255,0.35)' }} />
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
      </SafeAreaView>

      <SafeAreaView style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} edges={['bottom']}>
        <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md, alignItems: 'center' }}>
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
          {ENGINE.live ? (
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
