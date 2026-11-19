import { usePreventScreenCapture } from 'expo-screen-capture';
import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, ApiError, errorMessage, isSwitchOff, type RecordIn, type Repeat, type SourceTag } from '../api';
import { Button, Centered, ErrorText } from '../components/ui';
import { digitsOnly, formatDate } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space } from '../theme';

const RESCAN_CODES = ['qr_receipt_expired', 'bad_qr_receipt', 'photo_mismatch'];

export function ConsentScreen({ navigation, route }: AppScreen<'Consent'>) {
  usePreventScreenCapture('consent');
  const { values, sources } = route.params.form;
  const { front, back } = scanSession.get();
  const qr = scanSession.qr();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!front) {
    return (
      <Centered>
        <Text style={styles.lead}>The scan was closed. Please start again.</Text>
        <Button title="Back to home" onPress={() => navigation.popToTop()} style={{ alignSelf: 'stretch' }} />
      </Centered>
    );
  }

  const body = (): RecordIn => {
    const opt = (v: string) => (v.trim() ? v.trim() : null);
    const sent: Record<string, SourceTag> = {};
    for (const [key, source] of Object.entries(sources)) {
      if (source && values[key as keyof typeof values]?.trim()) sent[key] = source;
    }
    return {
      number: digitsOnly(values.number),
      name: values.name.trim(),
      care_of: opt(values.care_of),
      dob: opt(values.dob),
      gender: opt(values.gender),
      address: opt(values.address),
      district: opt(values.district),
      state: opt(values.state),
      pincode: opt(values.pincode),
      mobile: opt(values.mobile),
      notes: opt(values.notes),
      sources: sent,
      qr_receipt: qr?.receipt ?? null,
      photo: qr?.receipt ? qr.photo : null,
      front_image: front.card_image || null,
      back_image: back?.card_image || null,
      consent: true,
    };
  };

  const save = async (allowRepeat = false) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.save({ ...body(), allow_repeat: allowRepeat });
      scanSession.setSaved(saved);
      navigation.reset({ index: 1, routes: [{ name: 'Home' }, { name: 'Done' }] });
      return;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'already_saved') {
        const repeat = e.details as Repeat | undefined;
        const when = repeat?.scanned_at ? ` on ${formatDate(repeat.scanned_at)}` : '';
        const who = repeat ? (repeat.by_you ? ' (by you)' : ' (by another staff member)') : '';
        Alert.alert('Saved before', `This Aadhaar was saved before${when}${who}. Save again anyway?`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save again', onPress: () => void save(true) },
        ]);
      } else if (e instanceof ApiError && RESCAN_CODES.includes(e.code)) {
        setError(`${e.message} Go back to the back-of-card step and scan it again.`);
      } else if (!isSwitchOff(e)) {
        setError(errorMessage(e));
      }
    }
    setBusy(false);
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.person}>
        {qr?.photo ? (
          <Image source={{ uri: qr.photo }} style={styles.photo} accessibilityLabel="Card holder's photo" />
        ) : (
          <View style={[styles.photo, styles.noPhoto]}>
            <Text style={styles.noPhotoText}>No photo</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{values.name}</Text>
          <Text style={styles.number}>XXXX XXXX {digitsOnly(values.number).slice(-4)}</Text>
        </View>
      </View>

      <Text style={styles.h2}>Ask the card holder</Text>
      <Text style={styles.statement}>
        Read this to the card holder. Their Aadhaar details (number, name, date of birth, gender, address, photo and
        pictures of the card) will be stored securely by the company. Only authorised staff can see them.
      </Text>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        onPress={() => setAgreed((a) => !a)}
        style={[styles.check, agreed && styles.checkOn]}
      >
        <View style={[styles.box, agreed && styles.boxOn]}>{agreed ? <Text style={styles.tick}>{'✓'}</Text> : null}</View>
        <Text style={styles.checkText}>
          The card holder is here with me, and agrees to their Aadhaar details being stored by the company.
        </Text>
      </Pressable>

      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={() => void save(false)} disabled={!agreed} busy={busy} big />
      {!agreed ? <Text style={styles.muted}>Tick the box above once the card holder agrees.</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl, backgroundColor: colors.bg },
  lead: { fontSize: font.body, color: colors.text, textAlign: 'center', marginBottom: space.xl },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.xl },
  photo: { width: 100, height: 124, borderRadius: 8, backgroundColor: colors.surface },
  noPhoto: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  noPhotoText: { color: colors.muted, fontSize: font.small },
  name: { fontSize: font.title, fontWeight: '800', color: colors.text },
  number: { fontSize: font.body, color: colors.muted, marginTop: space.xs, letterSpacing: 1 },
  h2: { fontSize: font.body, fontWeight: '800', color: colors.text, marginBottom: space.sm },
  statement: { fontSize: font.body, color: colors.text, lineHeight: 25, marginBottom: space.xl },
  check: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'flex-start',
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    padding: space.lg,
    marginBottom: space.xl,
  },
  checkOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  box: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: colors.white, fontSize: 20, fontWeight: '900' },
  checkText: { flex: 1, fontSize: font.body, color: colors.text, fontWeight: '600', lineHeight: 24 },
  muted: { color: colors.muted, fontSize: font.small, textAlign: 'center', marginTop: space.md },
});
