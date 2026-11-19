import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type LayoutChangeEvent,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Centered, ErrorText } from '../components/ui';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space } from '../theme';

const CARD_RATIO = 85.6 / 54; // ID-1 card
const MAX_WIDTH = 2000;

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

/**
 * The camera, for one side of the card. Taking the photo starts reading it in the background and moves straight on:
 * front → back → the details screen, which shows everything once both sides are read.
 * With `retake`, it goes back to the details screen after the photo.
 */
export function ScanScreen({ navigation, route }: AppScreen<'Scan'>) {
  const { side, retake } = route.params;
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const insets = useSafeAreaInsets();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: side === 'front' ? 'Front of the card' : 'Back of the card',
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          style={styles.headerBtn}
          onPress={() =>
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
            ])
          }
        >
          <Text style={styles.headerBtnText}>Cancel</Text>
        </Pressable>
      ),
    });
  }, [navigation, side]);

  const goOn = () => {
    if (retake) navigation.goBack();
    else if (side === 'front') navigation.replace('Scan', { side: 'back' });
    else navigation.replace('Review');
  };

  const shoot = async () => {
    if (!camera.current || busy) return;
    setError(null);
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      setTorch(false);
      const uri = await prepare(photo.uri, photo.width);
      scanSession.read(side, uri); // uploads and reads in the background; the file is deleted after
      goOn();
    } catch {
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
          goOn();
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
        <Text style={styles.permTitle}>Camera needed</Text>
        <Text style={styles.permText}>
          The app needs the camera to photograph the card. Photos are read by the company server and not kept, on the
          server or on this phone.
        </Text>
        {permission.canAskAgain ? (
          <Button title="Allow camera" onPress={() => void requestPermission()} style={{ alignSelf: 'stretch' }} />
        ) : (
          <Button title="Open settings" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'stretch' }} />
        )}
      </Centered>
    );
  }

  const onLayout = (e: LayoutChangeEvent) => setFrame({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const guideW = frame.w * 0.9;
  const guideH = guideW / CARD_RATIO;
  const top = Math.max(0, (frame.h - guideH) / 2 - 40);
  const left = (frame.w - guideW) / 2;

  return (
    <View style={styles.camWrap}>
      <View style={styles.steps}>
        <Text style={[styles.step, side === 'front' && styles.stepOn]}>1  Front</Text>
        <Text style={[styles.step, side === 'back' && styles.stepOn]}>2  Back</Text>
        <Text style={styles.step}>3  Check details</Text>
      </View>
      <View style={{ flex: 1 }} onLayout={onLayout}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          animateShutter
          onCameraReady={() => setReady(true)}
        />
        {frame.w > 0 ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <View style={[styles.mask, { top: 0, left: 0, right: 0, height: top }]} />
            <View style={[styles.mask, { top: top + guideH, left: 0, right: 0, bottom: 0 }]} />
            <View style={[styles.mask, { top, left: 0, width: left, height: guideH }]} />
            <View style={[styles.mask, { top, right: 0, width: left, height: guideH }]} />
            <View style={[styles.guide, { top, left, width: guideW, height: guideH }]} />
            <Text style={[styles.guideText, { top: top + guideH + space.md }]}>
              {side === 'front'
                ? 'Fit the FRONT of the card (photo, name and number) inside the frame'
                : 'Now turn the card over: fit the BACK (with the address) inside the frame'}
            </Text>
          </View>
        ) : null}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.white} size="large" />
          </View>
        ) : null}
      </View>

      <View style={[styles.controls, { paddingBottom: insets.bottom + space.lg }]}>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <View style={styles.controlRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? 'Torch off' : 'Torch on'}
            onPress={() => setTorch((t) => !t)}
            style={[styles.sideBtn, torch && styles.sideBtnOn]}
          >
            <Text style={[styles.sideBtnText, torch && { color: colors.text }]}>{torch ? 'Torch on' : 'Torch'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            onPress={shoot}
            disabled={!ready || busy}
            style={({ pressed }) => [styles.shutter, (!ready || busy) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
          {side === 'back' && !retake ? (
            <Pressable accessibilityRole="button" onPress={skipBack} style={styles.sideBtn} disabled={busy}>
              <Text style={styles.sideBtnText}>Skip back</Text>
            </Pressable>
          ) : (
            <View style={styles.sideBtnSpacer} />
          )}
        </View>
        <Text style={styles.tip}>Hold the card flat in good light. Avoid glare and shadows.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.red, fontWeight: '700', fontSize: font.body },
  permTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: space.md },
  permText: { fontSize: font.body, color: colors.text, textAlign: 'center', marginBottom: space.xl, lineHeight: 24 },
  camWrap: { flex: 1, backgroundColor: colors.black },
  steps: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space.sm, backgroundColor: colors.black },
  step: { color: '#8A938C', fontSize: font.small, fontWeight: '700' },
  stepOn: { color: colors.white },
  mask: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' },
  guide: { position: 'absolute', borderWidth: 3, borderColor: colors.white, borderRadius: 14 },
  guideText: {
    position: 'absolute',
    left: space.xl,
    right: space.xl,
    textAlign: 'center',
    color: colors.white,
    fontSize: font.body,
    fontWeight: '700',
  },
  busy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: { backgroundColor: colors.black, paddingTop: space.lg, paddingHorizontal: space.lg },
  controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 5,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.white },
  sideBtn: {
    width: 96,
    minHeight: 56,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideBtnOn: { backgroundColor: '#FFE08A', borderColor: '#FFE08A' },
  sideBtnText: { color: colors.white, fontWeight: '700', fontSize: font.label },
  sideBtnSpacer: { width: 96 },
  tip: { color: '#D9DED9', textAlign: 'center', fontSize: font.small, marginTop: space.md },
});
