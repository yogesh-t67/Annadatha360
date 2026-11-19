import { usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  api,
  ApiError,
  errorMessage,
  isSwitchOff,
  type NumberCheckOut,
  type RecordIn,
  type Repeat,
  type Side,
  type SourceTag as Source,
} from '../api';
import { Banner, Button, Centered, Field, SourceTag } from '../components/ui';
import { CardArt, FadeIn, Icon, NotAadhaar, Pulse, SectionCard } from '../components/premium';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { digitsOnly, dobValid, formatAadhaar, formatDate, formatDobInput } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession, usable, type SideState } from '../scanSession';
import { colors, font, radius, shadow, space, TOUCH } from '../theme';

const SIDE_NAME: Record<Side, string> = { front: 'front', back: 'back' };

function SideProgress({ label, state }: { label: string; state: SideState }) {
  const [icon, text, color] =
    state.status === 'done'
      ? (['checkmark-circle', 'Done', colors.primary] as const)
      : state.status === 'failed'
        ? (['alert-circle', 'Not readable', colors.red] as const)
        : state.status === 'skipped'
          ? (['remove-circle', 'Skipped', colors.faint] as const)
          : (['ellipsis-horizontal-circle', 'Reading…', colors.muted] as const);
  return (
    <View style={styles.progressRow}>
      {state.status === 'reading' ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name={icon} size={22} color={color} />}
      <Text style={styles.progressLabel}>{label}</Text>
      <Text style={[styles.progressText, { color }]}>{text}</Text>
    </View>
  );
}

/** A side that needs a retake: not readable, not an Aadhaar card, or the upload failed. Nothing for a good side. */
function SideIssue({ side, state, onRetake }: { side: Side; state: SideState; onRetake: () => void }) {
  let title: string | null = null;
  let lines: string[] = [];
  if (state.status === 'failed') {
    title = `The ${SIDE_NAME[side]} couldn't be read`;
    lines = [state.error];
  } else if (state.status === 'done' && state.result.verdict !== 'aadhaar') {
    title =
      state.result.verdict === 'wrong_side'
        ? `Wrong side photographed for the ${SIDE_NAME[side]}`
        : `The ${SIDE_NAME[side]} photo isn't a usable Aadhaar card`;
    lines = [state.result.verdict_message ?? 'Photograph the Aadhaar card again.'];
  } else if (state.status === 'done' && !state.result.ok) {
    title = `Some details on the ${SIDE_NAME[side]} weren't clear`;
    lines = [...state.result.problems, ...state.result.tips.slice(0, 2)];
  }
  if (!title) return null;
  return (
    <View style={styles.issue}>
      <Banner kind={state.status === 'failed' || (state.status === 'done' && state.result.verdict !== 'aadhaar') ? 'error' : 'warn'} title={title} lines={lines} />
      <Button title={`Retake the ${SIDE_NAME[side]}`} kind="secondary" onPress={onRetake} />
    </View>
  );
}

const GENDERS = ['Male', 'Female', 'Transgender'] as const;

export type FormKey =
  | 'number'
  | 'name'
  | 'care_of'
  | 'dob'
  | 'gender'
  | 'address'
  | 'district'
  | 'state'
  | 'pincode'
  | 'mobile'
  | 'notes';

export type ReviewForm = {
  values: Record<FormKey, string>;
  sources: Partial<Record<FormKey, Source>>;
};

type Initial = ReviewForm & { checks: Partial<Record<FormKey, string>> };

const clean = (v: string | null | undefined) => (v ?? '').trim();

function pick(...options: [string | null | undefined, Source][]): [string, Source | undefined] {
  for (const [value, source] of options) {
    if (clean(value)) return [clean(value), source];
  }
  return ['', undefined];
}

function normaliseGender(v: string): string {
  const map: Record<string, string> = { M: 'Male', F: 'Female', T: 'Transgender' };
  const g = map[v.toUpperCase()] ?? GENDERS.find((x) => x.toLowerCase() === v.toLowerCase());
  return g ?? '';
}

/** The form, prefilled from what was printed on the front and the back. */
function initialForm(): Initial | null {
  const s = scanSession.get();
  const front = usable(s.front);
  const back = usable(s.back);
  if (!front && !back) return null;
  const values = {} as Record<FormKey, string>;
  const sources: Partial<Record<FormKey, Source>> = {};
  const checks: Partial<Record<FormKey, string>> = {};
  const set = (key: FormKey, [value, source]: [string, Source | undefined]) => {
    values[key] = value;
    if (value && source) sources[key] = source;
  };

  // The full number is printed on both sides; the front is read more carefully, the back is the fallback.
  const fromFront = front && !front.masked && front.number_valid ? front.number.value : null;
  const fromBack = back && !back.masked && back.number_valid ? back.number.value : null;
  const [num, ns] = pick([fromFront, 'front'], [fromBack, 'back'], [front && !front.masked ? front.number.value : null, 'front']);
  set('number', [num ? formatAadhaar(num) : '', ns]);
  set('name', pick([front?.name?.value, 'front']));
  set('care_of', pick([back?.father_name?.value, 'back'], [front?.father_name?.value, 'front']));
  set('dob', pick([front?.dob?.value, 'front']));
  const [g, gs] = pick([front?.gender?.value, 'front']);
  set('gender', [normaliseGender(g), gs]);
  set('address', pick([back?.address?.value, 'back']));
  set('district', pick([back?.district, 'back']));
  set('state', pick([back?.state, 'back']));
  const [pin, ps] = pick([back?.pincode, 'back']);
  set('pincode', [/^\d{6}$/.test(pin) ? pin : digitsOnly(pin).slice(0, 6), ps]);
  const [mob, ms] = pick([front?.mobile?.value, 'front'], [back?.mobile?.value, 'back']);
  set('mobile', [mob, ms]);
  values.notes = '';

  // The reader's own doubts: worth a second look on the card.
  const doubt = (key: FormKey, f: { check: boolean; note?: string | null } | null | undefined) => {
    if (f?.check) checks[key] = f.note || 'Read with low confidence: check it on the card.';
  };
  if (front?.masked && !fromBack) checks.number = 'Masked card: type the full 12-digit number.';
  else if (ns === 'front') doubt('number', front?.number);
  doubt('name', front?.name);
  doubt('dob', front?.dob);
  doubt('gender', front?.gender);
  doubt('care_of', back?.father_name ?? front?.father_name);
  doubt('address', back?.address);
  doubt('mobile', ms === 'back' ? back?.mobile : front?.mobile);
  return { values, sources, checks };
}

/**
 * The number is printed on both sides of an Aadhaar card. When both readings are sure of it (check digit right) and
 * they differ, the front and the back are from two different cards: the card can't be saved until one is retaken.
 */
export type PairCheck = { state: 'same' | 'different' | 'unknown'; front?: string; back?: string };

function pairCheck(): PairCheck {
  const s = scanSession.get();
  const front = usable(s.front);
  const back = usable(s.back);
  const sure = (r: typeof front) => (r && !r.masked && r.number_valid && r.number.value ? digitsOnly(r.number.value) : null);
  const f = sure(front);
  const b = sure(back);
  if (f && b) return { state: f === b ? 'same' : 'different', front: f, back: b };
  // A masked back still prints the last 4 digits.
  if (f && back?.masked && back.last4 && /^\d{4}$/.test(back.last4)) {
    return { state: f.endsWith(back.last4) ? 'same' : 'different', front: f, back: `XXXXXXXX${back.last4}` };
  }
  return { state: 'unknown' };
}

/** Both sides are in (read, failed or skipped): the form can be shown. */
function settled(): boolean {
  const { front, back } = scanSession.get();
  return front.status !== 'reading' && front.status !== 'empty' && back.status !== 'reading' && back.status !== 'empty';
}

function useScanSession() {
  return useSyncExternalStore(scanSession.subscribe, scanSession.get);
}

export function ReviewScreen({ navigation }: AppScreen<'Review'>) {
  usePreventScreenCapture('review');
  const session = useScanSession();
  const ready = settled();
  const [start, setStart] = useState<Initial | null>(null);
  const [values, setValues] = useState({} as Record<FormKey, string>);
  const [sources, setSources] = useState<Partial<Record<FormKey, Source>>>({});
  const [errors, setErrors] = useState<Partial<Record<FormKey, string>>>({});
  const [check, setCheck] = useState<NumberCheckOut | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const checkSeq = useRef(0);
  const [saving, setSaving] = useState(false);
  const insets = useSafeAreaInsets();
  const leaving = useRef(false); // true once leaving is intended (saved, or discard confirmed)

  // Back (button, gesture or header arrow) would drop the scan: ask first.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        const now = scanSession.get();
        const discarded = now.front.status === 'empty' && now.back.status === 'empty'; // cancelled on the camera
        if (leaving.current || now.saved || discarded) return;
        e.preventDefault();
        Alert.alert('Discard this scan?', 'The details read from this card will be lost.', [
          { text: 'Keep editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              leaving.current = true;
              scanSession.clear();
              navigation.dispatch(e.data.action);
            },
          },
        ]);
      }),
    [navigation],
  );

  // Once both sides are read (and again after a retake), fill the form. Anything the staff member typed stays.
  useEffect(() => {
    if (!ready) return;
    const next = initialForm();
    if (!next) {
      setStart(null);
      return;
    }
    setStart(next);
    setValues((old) => {
      const merged = { ...next.values };
      for (const key of Object.keys(old) as FormKey[]) if (sourcesRef.current[key] === 'typed') merged[key] = old[key];
      return merged;
    });
    setSources((old) => {
      const merged = { ...next.sources };
      for (const key of Object.keys(old) as FormKey[]) if (old[key] === 'typed') merged[key] = 'typed';
      return merged;
    });
  }, [ready, session.front, session.back]);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          style={styles.headerBtn}
          onPress={() => navigation.popToTop()}
        >
          <Text style={styles.headerBtnText}>Cancel</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  // Check the number (check digit, and the QR's last 4) whenever it is complete.
  const runCheck = async (number: string): Promise<NumberCheckOut | null> => {
    const id = ++checkSeq.current;
    setChecking(true);
    setCheckError(null);
    try {
      const res = await api.checkNumber(digitsOnly(number), null);
      if (id === checkSeq.current) setCheck(res);
      return res;
    } catch (e) {
      if (id === checkSeq.current && !isSwitchOff(e)) setCheckError(errorMessage(e));
      return null;
    } finally {
      if (id === checkSeq.current) setChecking(false);
    }
  };

  useEffect(() => {
    const digits = digitsOnly(values.number ?? '');
    if (digits.length !== 12) {
      checkSeq.current++;
      setCheck(null);
      setChecking(false);
      return;
    }
    const t = setTimeout(() => void runCheck(digits), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.number]);

  if (session.front.status === 'empty' && session.back.status === 'empty') {
    return (
      <Centered>
        <Text style={styles.lead}>The scan was closed. Please start again.</Text>
        <Button title="Back to home" onPress={() => navigation.popToTop()} style={{ alignSelf: 'stretch' }} />
      </Centered>
    );
  }

  // Either photo was another card, or no card at all: say only that, as soon as it's known.
  const notAadhaar = (['front', 'back'] as Side[]).some((side) => {
    const st = session[side];
    return st.status === 'done' && (st.result.verdict === 'not_aadhaar' || st.result.verdict === 'no_card');
  });
  if (notAadhaar) {
    return (
      <View style={styles.naWrap}>
        <NotAadhaar
          onScanAgain={() => {
            leaving.current = true;
            scanSession.start();
            navigation.replace('Scan', { side: 'front' });
          }}
          onCancel={() => {
            leaving.current = true;
            scanSession.clear();
            navigation.popToTop();
          }}
        />
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={styles.reading}>
        <View style={styles.readingArt}>
          <Pulse size={240} color={colors.primarySoft} />
          <CardArt width={230} />
        </View>
        <Text style={styles.readingTitle}>Reading the card…</Text>
        <Text style={styles.readingSub}>This takes a few seconds</Text>
        <View style={styles.progressBox}>
          <SideProgress label="Front" state={session.front} />
          <SideProgress label="Back" state={session.back} />
        </View>
      </View>
    );
  }

  const retake = (side: Side) => navigation.push('Scan', { side, retake: true });
  const sideProblems = (['front', 'back'] as Side[]).map((side) => ({ side, state: session[side] }));
  const pair = pairCheck();

  if (!start) {
    // Neither side could be read at all.
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        {sideProblems.map(({ side, state }) => (
          <SideIssue key={side} side={side} state={state} onRetake={() => retake(side)} />
        ))}
      </ScrollView>
    );
  }

  const change = (key: FormKey, raw: string) => {
    let v = raw;
    if (key === 'number') v = formatAadhaar(raw);
    if (key === 'pincode') v = digitsOnly(raw).slice(0, 6);
    if (key === 'mobile') v = digitsOnly(raw).slice(0, 10);
    if (key === 'dob') v = formatDobInput(raw);
    setValues((s) => ({ ...s, [key]: v }));
    setErrors((s) => ({ ...s, [key]: undefined }));
    setSources((s) => {
      const next = { ...s };
      if (v === start.values[key] && start.sources[key]) next[key] = start.sources[key];
      else if (v) next[key] = 'typed';
      else delete next[key];
      return next;
    });
  };

  const tag = (key: FormKey) => <SourceTag source={values[key] ? sources[key] : undefined} />;

  const field = (key: FormKey, label: string, extra: Partial<ComponentProps<typeof Field>> = {}) => (
    <Field
      label={label}
      value={values[key]}
      onChangeText={(t) => change(key, t)}
      tag={tag(key)}
      error={errors[key]}
      hint={start.checks[key] && values[key] === start.values[key] ? start.checks[key] : extra.hint}
      autoCorrect={false}
      {...extra}
    />
  );

  const next = async () => {
    if (pairCheck().state === 'different') {
      Alert.alert(
        'Front and back are from different cards',
        'The number on the front and the number on the back are not the same. Retake the side that belongs to another card.',
      );
      return;
    }
    const e: Partial<Record<FormKey, string>> = {};
    const digits = digitsOnly(values.number);
    let numberCheck = check;
    if (digits.length !== 12) e.number = 'Enter all 12 digits.';
    else if (!numberCheck || checking) numberCheck = await runCheck(digits);
    if (digits.length === 12 && numberCheck && !numberCheck.valid) e.number = numberCheck.warnings.join(' ') || 'Not a valid Aadhaar number.';
    if (digits.length === 12 && !numberCheck) e.number = checkError ?? "The number couldn't be checked. Try again.";
    if (!values.name.trim()) e.name = 'Enter the name as on the card.';
    if (values.dob && !dobValid(values.dob)) e.dob = 'Use DD-MM-YYYY, or just the year (YYYY).';
    if (values.pincode && !/^\d{6}$/.test(values.pincode)) e.pincode = 'A pincode has 6 digits.';
    if (values.mobile && !/^[6-9]\d{9}$/.test(values.mobile)) e.mobile = 'A mobile number has 10 digits and starts with 6, 7, 8 or 9.';
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      Alert.alert('Please check the form', 'Some details need fixing (marked in red).');
      return;
    }
    await save(false);
  };

  const body = (): RecordIn => {
    const opt = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
    const sent: Record<string, Source> = {};
    for (const [key, source] of Object.entries(sources)) {
      if (source && values[key as FormKey]?.trim()) sent[key] = source;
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
      consent: false, // the app doesn't ask: the record says so
    };
  };

  const save = async (allowRepeat: boolean) => {
    setSaving(true);
    try {
      const saved = await api.save({ ...body(), allow_repeat: allowRepeat });
      leaving.current = true;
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
      } else if (!isSwitchOff(e)) {
        Alert.alert("Couldn't save", errorMessage(e));
      }
    }
    setSaving(false);
  };

  const digits = digitsOnly(values.number ?? '');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior="padding">
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        {sideProblems.map(({ side, state }) => (
          <SideIssue key={side} side={side} state={state} onRetake={() => retake(side)} />
        ))}
        {pair.state === 'different' ? (
          <FadeIn style={styles.pairBad}>
            <View style={styles.pairHead}>
              <Icon name="git-compare-outline" size={22} color={colors.red} />
              <Text style={styles.pairTitle}>Front and back are from different cards</Text>
            </View>
            <Text style={styles.pairText}>
              Front ends in {pair.front?.slice(-4)}, back ends in {pair.back?.slice(-4)}. Both sides of one Aadhaar card
              carry the same number. Retake the side that belongs to another card.
            </Text>
            <View style={styles.pairButtons}>
              <Button title="Retake front" kind="secondary" onPress={() => retake('front')} style={{ flex: 1 }} />
              <Button title="Retake back" kind="secondary" onPress={() => retake('back')} style={{ flex: 1 }} />
            </View>
          </FadeIn>
        ) : pair.state === 'same' ? (
          <FadeIn style={styles.pairOk}>
            <Icon name="shield-checkmark" size={18} color={colors.primary} />
            <Text style={styles.pairOkText}>Front and back are the same card</Text>
          </FadeIn>
        ) : null}
        <FadeIn style={styles.leadRow}>
          <Icon name="eye-outline" size={18} color={colors.primary} />
          <Text style={styles.lead}>Check each detail against the card, then save.</Text>
        </FadeIn>

        <FadeIn delay={60}>
          <SectionCard title="Aadhaar number" icon="card-outline">
            <Field
              label="12 digits"
              value={values.number}
              onChangeText={(t) => change('number', t)}
              keyboardType="number-pad"
              maxLength={14}
              placeholder="1234 5678 9012"
              tag={tag('number')}
              style={styles.numberInput}
              error={errors.number}
              hint={start.checks.number && values.number === start.values.number ? start.checks.number : null}
            />
            {digits.length === 12 && !errors.number ? (
              <View style={styles.checkLine}>
                {checking ? (
                  <Text style={styles.muted}>Checking the number…</Text>
                ) : checkError ? (
                  <Text style={styles.red}>{checkError}</Text>
                ) : check?.valid ? (
                  <View style={styles.validRow}>
                    <Icon name="checkmark-circle" size={18} color={colors.primary} />
                    <Text style={styles.green}>Valid Aadhaar number</Text>
                  </View>
                ) : check ? (
                  <Text style={styles.red}>{check.warnings.join(' ') || 'Not a valid Aadhaar number.'}</Text>
                ) : null}
              </View>
            ) : null}
          </SectionCard>
        </FadeIn>

        <FadeIn delay={120}>
          <SectionCard title="Person" icon="person-outline">
            {field('name', 'Name', { autoCapitalize: 'words' })}
            {field('care_of', 'Father / guardian', { autoCapitalize: 'words' })}
            {field('dob', 'Date of birth', { keyboardType: 'number-pad', placeholder: 'DD-MM-YYYY', maxLength: 10 })}
            <View style={styles.genderBlock}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Gender</Text>
                {tag('gender')}
              </View>
              <View style={styles.genders}>
                {GENDERS.map((g) => {
                  const on = values.gender === g;
                  return (
                    <Pressable
                      key={g}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      onPress={() => change('gender', on ? '' : g)}
                      style={[styles.gender, on && styles.genderOn]}
                    >
                      <Text style={[styles.genderText, on && styles.genderTextOn]}>{g}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {start.checks.gender && values.gender === start.values.gender ? <Text style={styles.hint}>{start.checks.gender}</Text> : null}
            </View>
          </SectionCard>
        </FadeIn>

        <FadeIn delay={180}>
          <SectionCard title="Address" icon="home-outline">
            {field('address', 'Address', { multiline: true, autoCapitalize: 'words' })}
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>{field('district', 'District', { autoCapitalize: 'words' })}</View>
              <View style={{ flex: 1 }}>{field('pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 })}</View>
            </View>
            {field('state', 'State', { autoCapitalize: 'words' })}
          </SectionCard>
        </FadeIn>

        <FadeIn delay={240}>
          <SectionCard title="Contact and notes" icon="call-outline">
            {field('mobile', 'Mobile number', { keyboardType: 'phone-pad', maxLength: 10, placeholder: '10 digits' })}
            {field('notes', 'Notes (optional)', { multiline: true, maxLength: 1000 })}
          </SectionCard>
        </FadeIn>
      </ScrollView>

      <View style={[styles.saveBar, { paddingBottom: insets.bottom + space.md }]}>
        <Button title={saving ? 'Saving…' : 'Save card'} onPress={() => void next()} busy={saving} disabled={saving} big />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl },
  naWrap: { flex: 1, justifyContent: 'center', padding: space.lg, backgroundColor: colors.page },
  pairBad: { backgroundColor: colors.redBg, borderWidth: 1.5, borderColor: colors.redBorder, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginBottom: space.lg },
  pairHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pairTitle: { flex: 1, fontSize: font.body, fontWeight: '800', color: colors.red },
  pairText: { fontSize: font.label, color: colors.text, lineHeight: 21 },
  pairButtons: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  pairOk: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: space.md, paddingVertical: space.sm, alignSelf: 'flex-start', marginBottom: space.md },
  pairOkText: { color: colors.primaryDark, fontWeight: '700', fontSize: font.small },
  leadRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.lg },
  saveBar: { paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border, ...shadow.lifted },
  twoCol: { flexDirection: 'row', gap: space.md },
  validRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.page },
  readingArt: { width: 260, height: 200, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  readingSub: { fontSize: font.label, color: colors.muted, marginBottom: space.xl },
  progressBox: { alignSelf: 'stretch', backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg, gap: space.md, ...shadow.card },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  progressLabel: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.text },
  progressText: { fontSize: font.label, fontWeight: '700' },
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.red, fontWeight: '700', fontSize: font.body },
  lead: { flex: 1, fontSize: font.label, color: colors.muted, fontWeight: '600' },
  readingTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: 4 },
  issue: { marginBottom: space.lg, gap: space.sm },
  numberInput: { fontSize: 24, fontWeight: '800', letterSpacing: 2.5 },
  checkLine: { marginTop: -space.sm, marginBottom: space.lg },
  muted: { color: colors.muted, fontSize: font.label },
  red: { color: colors.red, fontSize: font.label, fontWeight: '600' },
  green: { color: colors.primary, fontSize: font.label, fontWeight: '700' },
  genderBlock: { marginBottom: space.lg },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xs },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  genders: { flexDirection: 'row', gap: space.sm },
  gender: {
    flex: 1,
    minHeight: TOUCH - 6,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  genderText: { fontSize: font.label, fontWeight: '700', color: colors.text },
  genderTextOn: { color: colors.white },
  hint: { marginTop: space.xs, fontSize: font.small, color: colors.amber },
  h2: { fontSize: font.body, fontWeight: '800', color: colors.text, marginTop: space.md, marginBottom: space.md },
});
