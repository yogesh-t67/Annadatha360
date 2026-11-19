import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, errorMessage, isSwitchOff, type ScanOut, type Side } from '../api';
import { Banner, Button, CardImage, Centered, ErrorText, Row } from '../components/ui';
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

/** Shrinks the photo to ~2000 px wide JPEG (server limit 10 MB) and deletes the original. */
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

export function ScanScreen({ navigation, route }: AppScreen<'Scan'>) {
  const side: Side = route.params.side;
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ScanOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const insets = useSafeAreaInsets();

  useLayoutEffect(() => {
    navigation.setOptions({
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
  }, [navigation]);

  const shoot = async () => {
    if (!camera.current || busy) return;
    setError(null);
    let uploadUri: string | null = null;
    try {
      setBusy('Taking the photo…');
      const photo = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      setTorch(false);
      setBusy('Preparing the photo…');
      uploadUri = await prepare(photo.uri, photo.width);
      setBusy('Reading the card…');
      const res = await api.scan(side, uploadUri);
      setResult(res);
    } catch (e) {
      if (!isSwitchOff(e)) setError(errorMessage(e));
    } finally {
      deleteQuietly(uploadUri);
      setBusy(null);
    }
  };

  const retake = () => {
    setResult(null);
    setError(null);
  };

  const accept = () => {
    if (!result) return;
    if (side === 'front') {
      scanSession.setFront(result);
      navigation.push('Scan', { side: 'back' });
    } else {
      scanSession.setBack(result);
      navigation.navigate('Review');
    }
  };

  const skipBack = () => {
    Alert.alert(
      'Skip the back of the card?',
      "Without the back, the details can't be checked against UIDAI's QR code, and the address must be typed.",
      [
        { text: 'Scan the back', style: 'cancel' },
        {
          text: 'Skip, no UIDAI check',
          style: 'destructive',
          onPress: () => {
            scanSession.setBack(null, true);
            navigation.navigate('Review');
          },
        },
      ],
    );
  };

  if (result) {
    return <ScanResult result={result} side={side} onRetake={retake} onAccept={accept} />;
  }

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
          The app needs the camera to photograph the card. Photos are sent to the company server only, never saved on
          this phone.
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
                ? 'Fit the FRONT of the card (with the photo and number) inside the frame'
                : 'Fit the BACK of the card (with the address and big QR code) inside the frame'}
            </Text>
          </View>
        ) : null}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.white} size="large" />
            <Text style={styles.busyText}>{busy}</Text>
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
            disabled={!ready || !!busy}
            style={({ pressed }) => [styles.shutter, (!ready || !!busy) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
          {side === 'back' ? (
            <Pressable accessibilityRole="button" onPress={skipBack} style={styles.sideBtn} disabled={!!busy}>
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

// --- The result of one side ------------------------------------------------------------------------

function ScanResult({
  result,
  side,
  onRetake,
  onAccept,
}: {
  result: ScanOut;
  side: Side;
  onRetake: () => void;
  onAccept: () => void;
}) {
  usePreventScreenCapture(`scan-${side}`);

  if (result.not_aadhaar) {
    return (
      <ScrollView contentContainerStyle={styles.result}>
        <Banner
          kind="error"
          title="This doesn't look like an Aadhaar card"
          lines={[
            result.looks_like ? `It looks like: ${result.looks_like}.` : 'Photograph the Aadhaar card itself.',
            ...result.problems,
          ]}
        />
        <CardImage uri={result.card_image} />
        <Button title="Retake" onPress={onRetake} big />
      </ScrollView>
    );
  }

  const problems = !result.ok && (result.problems.length > 0 || result.tips.length > 0);
  // The back is only good with its QR: that is the UIDAI check.
  const good = result.ok && (side === 'front' || !!result.qr);

  return (
    <ScrollView contentContainerStyle={styles.result}>
      {side === 'back' ? <QrStatus result={result} /> : null}
      {problems ? (
        <Banner
          kind="warn"
          title="Some details couldn't be read well"
          lines={[...result.problems, ...result.tips]}
        />
      ) : null}

      <CardImage uri={result.card_image} />

      {side === 'front' ? (
        <>
          <Row
            label="Aadhaar number"
            value={result.masked ? result.number.value ?? 'Masked card' : result.number.value}
            big
          />
          {result.masked ? (
            <Text style={styles.warnText}>This is a masked card: the full number isn't printed. You'll type it next.</Text>
          ) : result.number.value && !result.number_valid ? (
            <Text style={styles.warnText}>{result.number.note ?? 'This number looks wrong. Check it on the next step.'}</Text>
          ) : null}
          <Row label="Name" value={result.name?.value} />
          <Row label="Date of birth" value={result.dob?.value} />
          <Row label="Gender" value={result.gender?.value} />
          {result.father_name?.value ? <Row label="Father / guardian" value={result.father_name.value} /> : null}
          {result.qr_mismatch.length > 0 ? (
            <View style={{ marginTop: space.lg }}>
              <Banner kind="warn" title="The print and the card's QR disagree" lines={result.qr_mismatch} />
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Row label="Address" value={result.qr?.address ?? result.address?.value} />
          <Row label="Pincode" value={result.qr?.pincode ?? result.pincode} />
        </>
      )}

      <View style={styles.resultButtons}>
        {good ? (
          <>
            <Button title={side === 'front' ? 'Next: back of the card' : 'Next: check the details'} onPress={onAccept} big />
            <Button title="Retake" kind="secondary" onPress={onRetake} />
          </>
        ) : (
          <>
            <Button title="Retake" onPress={onRetake} big />
            <Button
              title={side === 'back' && !result.qr ? 'Continue without UIDAI check' : 'Use anyway'}
              kind="secondary"
              onPress={onAccept}
            />
          </>
        )}
      </View>
    </ScrollView>
  );
}

function QrStatus({ result }: { result: ScanOut }) {
  const qr = result.qr;
  if (!qr) {
    return (
      <Banner
        kind="warn"
        title="QR not found"
        lines={['Retake with the big QR code sharp and in the frame, or continue without the UIDAI check.']}
      />
    );
  }
  const verified = qr.signature === 'verified';
  return (
    <View style={[styles.qrBox, verified ? styles.qrOk : styles.qrWarn]}>
      {qr.photo ? <Image source={{ uri: qr.photo }} style={styles.qrPhoto} accessibilityLabel="Holder photo from QR" /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.qrTitle, { color: verified ? colors.primary : colors.amber }]}>
          {verified ? 'UIDAI QR verified' : 'QR not verified'}
        </Text>
        <Text style={styles.qrName}>{qr.name}</Text>
        <Text style={styles.qrSub}>
          {verified
            ? 'The details in the QR are signed by UIDAI.'
            : qr.signature === 'unsigned'
              ? 'An older QR without a UIDAI signature. Check the details carefully.'
              : "UIDAI's signature didn't check out. Check the details carefully."}
        </Text>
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
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyText: { color: colors.white, fontSize: font.body, fontWeight: '700', marginTop: space.md },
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
  result: { padding: space.lg, paddingBottom: space.xxl, backgroundColor: colors.bg },
  warnText: { color: colors.amber, fontSize: font.label, fontWeight: '600', marginTop: space.xs },
  resultButtons: { marginTop: space.xl, gap: space.md },
  qrBox: { flexDirection: 'row', gap: space.md, borderWidth: 2, borderRadius: 12, padding: space.md, marginBottom: space.lg },
  qrOk: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  qrWarn: { borderColor: colors.amberBorder, backgroundColor: colors.amberBg },
  qrPhoto: { width: 72, height: 88, borderRadius: 6, backgroundColor: colors.surface },
  qrTitle: { fontSize: font.body, fontWeight: '800' },
  qrName: { fontSize: font.body, fontWeight: '700', color: colors.text, marginTop: 2 },
  qrSub: { fontSize: font.small, color: colors.text, marginTop: 2 },
});
