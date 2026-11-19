import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, type LayoutChangeEvent, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Side } from '../api';
import { Button, Centered } from '../components/ui';
import { Icon, ScanBeam, useReducedMotion } from '../components/premium';
import type { AppScreen } from '../navigation';
import { result, scanSession } from '../scanSession';
import { colors, font, space } from '../theme';

const CARD_RATIO = 85.6 / 54; // ID-1 card
const MAX_WIDTH = 2000;
const CORNER = 34;

function deleteQuietly(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // a temp file in the cache; the OS clears it anyway
  }
}

/** Shrinks the photo to ~2000 px wide JPEG (quicker to upload; server limit 10 MB) and deletes the original. */
async function prepare(uri: string, width: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  try {
    if (width > MAX_WIDTH) ctx.resize({ width: MAX_WIDTH });
    const ref = await ctx.renderAsync();
    try {
      const out = await ref.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
      return out.uri;
    } finally {
      ref.release();
    }
  } finally {
    ctx.release();
    deleteQuietly(uri);
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The camera for both sides. Each photo is read in the background as soon as it's taken; the front turns into the
 * back right here (no new screen, the camera stays open), then the details screen shows everything.
 * With `retake`, only that side is taken and it goes back to the details.
 */
export function ScanScreen({ navigation, route }: AppScreen<'Scan'>) {
  const { retake } = route.params;
  const [side, setSide] = useState<Side>(route.params.side);
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [flipping, setFlipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  const flash = useRef(new Animated.Value(0)).current;
  const session = useSyncExternalStore(scanSession.subscribe, scanSession.get);
  const frontRead = result(session.front);
  // The front turned out not to be usable (another card, no card, the back): stop right here and say so.
  const frontProblem = !retake && frontRead && frontRead.verdict !== 'aadhaar' ? frontRead : null;
  const sheet = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!frontProblem) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    sheet.setValue(0);
    Animated.spring(sheet, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, [frontProblem, sheet]);

  const scanFrontAgain = () => {
    scanSession.discard('front');
    scanSession.discard('back');
    setFlipping(false);
    setCaptured(false);
    setSide('front');
  };
  const flip = useRef(new Animated.Value(0)).current;
  const hint = useRef(new Animated.Value(1)).current;

  // A short fade of the hint each time the side changes.
  useEffect(() => {
    hint.setValue(0);
    Animated.timing(hint, { toValue: 1, duration: 350, useNativeDriver: true }).start();
  }, [side, hint]);

  const cancel = () =>
    Alert.alert('Cancel this scan?', 'Nothing from this card will be kept.', [
      { text: 'Keep scanning', style: 'cancel' },
      {
        text: 'Cancel scan',
        style: 'destructive',
        onPress: () => {
          scanSession.clear();
          navigation.popToTop();
        },
      },
    ]);

  const flashOnce = () =>
    Animated.sequence([
      Animated.timing(flash, { toValue: 0.85, duration: 70, useNativeDriver: true }),
      Animated.timing(flash, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]).start();

  const turnOver = async () => {
    setFlipping(true);
    flip.setValue(0);
    await new Promise<void>((done) =>
      Animated.timing(flip, { toValue: 1, duration: reduced ? 0 : 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(() => done()),
    );
    await wait(reduced ? 300 : 350);
    setFlipping(false);
    setCaptured(false);
    // The front may have been thrown away meanwhile (not an Aadhaar card): then stay on the front.
    if (scanSession.get().front.status !== 'empty') setSide('back');
  };

  const shoot = async () => {
    if (!camera.current || busy) return;
    setError(null);
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      flashOnce();
      setTorch(false);
      setCaptured(true);
      const uri = await prepare(photo.uri, photo.width);
      scanSession.read(side, uri); // uploads and reads in the background; the file is deleted after
      if (retake) {
        await wait(350);
        navigation.goBack();
      } else if (side === 'front') {
        await wait(250);
        await turnOver();
      } else {
        await wait(350);
        navigation.replace('Review');
      }
    } catch {
      setCaptured(false);
      setError("The photo couldn't be taken. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const skipBack = () => {
    Alert.alert('Skip the back of the card?', 'The address will have to be typed by hand.', [
      { text: 'Photograph the back', style: 'cancel' },
      {
        text: 'Skip',
        style: 'destructive',
        onPress: () => {
          scanSession.skip('back');
          navigation.replace('Review');
        },
      },
    ]);
  };

  if (!permission) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} size="large" />
      </Centered>
    );
  }

  if (!permission.granted) {
    return (
      <Centered>
        <View style={styles.permIcon}>
          <Icon name="camera-outline" size={40} color={colors.primary} />
        </View>
        <Text style={styles.permTitle}>Camera needed</Text>
        <Text style={styles.permText}>
          The app needs the camera to photograph the card. Photos are only read for the details, then deleted.
        </Text>
        {permission.canAskAgain ? (
          <Button title="Allow camera" onPress={() => void requestPermission()} style={{ alignSelf: 'stretch' }} />
        ) : (
          <Button title="Open settings" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'stretch' }} />
        )}
        <Button title="Back" kind="plain" onPress={() => navigation.goBack()} style={{ alignSelf: 'stretch', marginTop: space.md }} />
      </Centered>
    );
  }

  const onLayout = (e: LayoutChangeEvent) => setFrame({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const guideW = frame.w * 0.88;
  const guideH = guideW / CARD_RATIO;
  const top = Math.max(0, (frame.h - guideH) / 2 - 30);
  const left = (frame.w - guideW) / 2;
  const cornerColor = captured ? colors.mint : colors.white;
  const steps: { key: string; label: string; done: boolean; on: boolean }[] = [
    { key: 'front', label: 'Front', done: side === 'back' || (side === 'front' && captured), on: side === 'front' },
    { key: 'back', label: 'Back', done: side === 'back' && captured, on: side === 'back' },
    { key: 'check', label: 'Details', done: false, on: false },
  ];

  const rotateY = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const frontFace = flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [1, 1, 0, 0] });
  const backFace = flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });

  return (
    <View style={styles.camWrap}>
      {/* Top bar: close, and where we are */}
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel scan" onPress={cancel} hitSlop={12} style={styles.close}>
          <Icon name="close" size={24} color={colors.white} />
        </Pressable>
        <View style={styles.steps}>
          {steps.map((s, i) => (
            <View key={s.key} style={styles.stepWrap}>
              {i > 0 ? <View style={[styles.stepLine, (s.on || s.done) && { backgroundColor: colors.mint }]} /> : null}
              <View style={[styles.stepDot, s.on && styles.stepDotOn, s.done && styles.stepDotDone]}>
                {s.done ? <Icon name="checkmark" size={14} color={colors.primaryDark} /> : <Text style={styles.stepNum}>{i + 1}</Text>}
              </View>
              <Text style={[styles.stepLabel, (s.on || s.done) && { color: colors.white }]}>{s.label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.close} />
      </View>

      <View style={{ flex: 1 }} onLayout={onLayout}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          onCameraReady={() => setReady(true)}
        />
        {frame.w > 0 ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {/* Dim everything but the card */}
            <View style={[styles.mask, { top: 0, left: 0, right: 0, height: top }]} />
            <View style={[styles.mask, { top: top + guideH, left: 0, right: 0, bottom: 0 }]} />
            <View style={[styles.mask, { top, left: 0, width: left, height: guideH }]} />
            <View style={[styles.mask, { top, right: 0, width: left, height: guideH }]} />

            {/* The card frame: four corners and the scan beam */}
            <View style={{ position: 'absolute', top, left, width: guideW, height: guideH }}>
              {!captured ? <ScanBeam height={guideH} /> : null}
              <View style={[styles.corner, { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18, borderColor: cornerColor }]} />
              <View style={[styles.corner, { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18, borderColor: cornerColor }]} />
              <View style={[styles.corner, { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18, borderColor: cornerColor }]} />
              <View style={[styles.corner, { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 18, borderColor: cornerColor }]} />
              {captured && !flipping ? (
                <View style={styles.capturedBadge}>
                  <Icon name="checkmark-circle" size={20} color={colors.mint} />
                  <Text style={styles.capturedText}>{side === 'front' ? 'Front captured' : 'Back captured'}</Text>
                </View>
              ) : null}
            </View>

            <Animated.View style={[styles.hint, { top: top + guideH + space.lg, opacity: hint }]}>
              <Text style={styles.hintTitle}>{side === 'front' ? 'Front of the card' : 'Back of the card'}</Text>
              <Text style={styles.hintText}>
                {side === 'front' ? 'The side with the photo, name and number' : 'Turn the card over: the side with the address'}
              </Text>
            </Animated.View>
          </View>
        ) : null}

        {/* Camera flash */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.white, opacity: flash }]} />

        {/* Front → back: the card turns over */}
        {flipping ? (
          <View style={styles.flipWrap}>
            <View style={{ width: 220, height: 220 / CARD_RATIO }}>
              <Animated.View style={[StyleSheet.absoluteFill, { opacity: frontFace, transform: [{ perspective: 900 }, { rotateY }] }]}>
                <View style={styles.flipFace}>
                  <Icon name="person" size={34} color="rgba(255,255,255,0.75)" />
                  <Text style={styles.flipFaceText}>FRONT</Text>
                </View>
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, { opacity: backFace, transform: [{ perspective: 900 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) }] }]}>
                <View style={[styles.flipFace, { backgroundColor: colors.primary }]}>
                  <Icon name="home" size={30} color={colors.mint} />
                  <Text style={styles.flipFaceText}>BACK</Text>
                </View>
              </Animated.View>
            </View>
            <Text style={styles.flipTitle}>Now turn the card over</Text>
            <Text style={styles.flipSub}>The front is being read in the background</Text>
          </View>
        ) : null}
      </View>

      {frontProblem ? (
        <View style={styles.problemWrap}>
          <Animated.View
            style={[
              styles.problemCard,
              { opacity: sheet, transform: [{ scale: sheet.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] },
            ]}
          >
            <View style={styles.problemIcon}>
              <Icon
                name={frontProblem.verdict === 'wrong_side' ? 'swap-horizontal' : frontProblem.verdict === 'no_card' ? 'scan-outline' : 'close'}
                size={34}
                color={colors.red}
              />
            </View>
            <Text style={styles.problemTitle}>
              {frontProblem.verdict === 'not_aadhaar'
                ? frontProblem.looks_like
                  ? `This is a ${frontProblem.looks_like}`
                  : 'Not an Aadhaar card'
                : frontProblem.verdict === 'no_card'
                  ? 'No Aadhaar card found'
                  : 'That was the back of the card'}
            </Text>
            <Text style={styles.problemText}>{frontProblem.verdict_message}</Text>
            <View style={styles.problemNote}>
              <Icon name="id-card-outline" size={18} color={colors.primary} />
              <Text style={styles.problemNoteText}>Only Aadhaar cards can be scanned: front with the photo, back with the address.</Text>
            </View>
            <Button title="Photograph the front again" onPress={scanFrontAgain} big />
            <Button title="Cancel scan" kind="plain" onPress={() => { scanSession.clear(); navigation.popToTop(); }} />
          </Animated.View>
        </View>
      ) : null}

      {/* Controls */}
      <View style={[styles.controls, { paddingBottom: insets.bottom + space.lg }]}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.controlRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? 'Torch off' : 'Torch on'}
            onPress={() => setTorch((t) => !t)}
            style={[styles.roundBtn, torch && styles.roundBtnOn]}
          >
            <Icon name={torch ? 'flash' : 'flash-outline'} size={24} color={torch ? colors.primaryDark : colors.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            onPress={shoot}
            disabled={!ready || busy || flipping || !!frontProblem}
            style={({ pressed }) => [styles.shutter, (!ready || busy || flipping) && { opacity: 0.45 }, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <View style={styles.shutterInner}>{busy ? <ActivityIndicator color={colors.primary} /> : null}</View>
          </Pressable>
          {side === 'back' && !retake ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Skip the back" onPress={skipBack} style={styles.roundBtn} disabled={busy}>
              <Icon name="play-skip-forward-outline" size={22} color={colors.white} />
            </Pressable>
          ) : (
            <View style={styles.roundSpacer} />
          )}
        </View>
        <Text style={styles.tip}>Hold the card flat in good light. Avoid glare and shadows.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  camWrap: { flex: 1, backgroundColor: colors.black },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingBottom: space.md },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  steps: { flexDirection: 'row', alignItems: 'center' },
  stepWrap: { flexDirection: 'row', alignItems: 'center' },
  stepLine: { width: 18, height: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginHorizontal: 6 },
  stepDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  stepDotOn: { borderColor: colors.mint, backgroundColor: 'rgba(127,224,168,0.15)' },
  stepDotDone: { borderColor: colors.mint, backgroundColor: colors.mint },
  stepNum: { color: colors.white, fontSize: 12, fontWeight: '800' },
  stepLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 12, fontWeight: '700', marginLeft: 5 },
  permIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  permTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: space.md },
  permText: { fontSize: font.body, color: colors.text, textAlign: 'center', marginBottom: space.xl, lineHeight: 24 },
  mask: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
  capturedBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(11,61,38,0.85)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  capturedText: { color: colors.white, fontWeight: '800', fontSize: font.label },
  hint: { position: 'absolute', left: space.xl, right: space.xl, alignItems: 'center', gap: 4 },
  hintTitle: { color: colors.white, fontSize: font.title, fontWeight: '800' },
  hintText: { color: 'rgba(255,255,255,0.8)', fontSize: font.label, textAlign: 'center' },
  flipWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5,25,15,0.92)', alignItems: 'center', justifyContent: 'center', gap: space.lg },
  flipFace: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#1F7A4D',
    borderWidth: 2,
    borderColor: 'rgba(127,224,168,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backfaceVisibility: 'hidden',
  },
  flipFaceText: { color: colors.white, fontWeight: '800', letterSpacing: 3, fontSize: 13 },
  flipTitle: { color: colors.white, fontSize: font.title, fontWeight: '800' },
  flipSub: { color: 'rgba(255,255,255,0.75)', fontSize: font.label },
  controls: { backgroundColor: colors.black, paddingTop: space.lg, paddingHorizontal: space.xl },
  controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutter: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 4,
    borderColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  roundBtn: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  roundBtnOn: { backgroundColor: colors.gold },
  roundSpacer: { width: 54 },
  tip: { color: 'rgba(255,255,255,0.65)', textAlign: 'center', fontSize: font.small, marginTop: space.md },
  error: { color: '#FFB4AB', textAlign: 'center', fontWeight: '700', marginBottom: space.md },
  problemWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: space.lg, zIndex: 10 },
  problemCard: { backgroundColor: colors.bg, borderRadius: 24, padding: space.xl, gap: space.md, alignItems: 'stretch' },
  problemIcon: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: colors.redBg, alignItems: 'center', justifyContent: 'center' },
  problemTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, textAlign: 'center' },
  problemText: { fontSize: font.body, color: colors.muted, textAlign: 'center', lineHeight: 24 },
  problemNote: { flexDirection: 'row', gap: space.sm, alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 14, padding: space.md },
  problemNoteText: { flex: 1, color: colors.primaryDark, fontWeight: '600', fontSize: font.small },
});
