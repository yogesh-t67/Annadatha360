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
import { digitsOnly, dobValid, formatAadhaar, formatDate, formatDobInput } from '../format';
import type { AppScreen } from '../navigation';
import { result, scanSession, type SideState } from '../scanSession';
import { colors, font, space, TOUCH } from '../theme';

const SIDE_NAME: Record<Side, string> = { front: 'front', back: 'back' };

function SideProgress({ label, state }: { label: string; state: SideState }) {
  const text =
    state.status === 'reading'
      ? 'reading…'
      : state.status === 'done'
        ? '✓ done'
        : state.status === 'failed'
          ? "couldn't be read"
          : state.status === 'skipped'
            ? 'skipped'
            : 'waiting for the photo';
  return (
    <Text style={styles.progress}>
      {label}: <Text style={{ fontWeight: '700' }}>{text}</Text>
    </Text>
  );
}

/** A side that needs a retake: not readable, not an Aadhaar card, or the upload failed. Nothing for a good side. */
function SideIssue({ side, state, onRetake }: { side: Side; state: SideState; onRetake: () => void }) {
  let title: string | null = null;
  let lines: string[] = [];
  if (state.status === 'failed') {
    title = `The ${SIDE_NAME[side]} couldn't be read`;
    lines = [state.error];
  } else if (state.status === 'done' && state.result.not_aadhaar) {
    title = `The ${SIDE_NAME[side]} photo isn't an Aadhaar card`;
    lines = state.result.problems;
  } else if (state.status === 'done' && !state.result.ok) {
    title = `Some details on the ${SIDE_NAME[side]} weren't clear`;
    lines = [...state.result.problems, ...state.result.tips.slice(0, 2)];
  }
  if (!title) return null;
  return (
    <View style={styles.issue}>
      <Banner kind={state.status === 'failed' || (state.status === 'done' && state.result.not_aadhaar) ? 'error' : 'warn'} title={title} lines={lines} />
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
  const front = result(s.front);
  const back = result(s.back);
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
          onPress={() =>
            Alert.alert('Cancel this scan?', 'Nothing from this card will be kept.', [
              { text: 'Keep going', style: 'cancel' },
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

  if (!ready) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.readingTitle}>Reading the card…</Text>
        <SideProgress label="Front" state={session.front} />
        <SideProgress label="Back" state={session.back} />
      </Centered>
    );
  }

  const retake = (side: Side) => navigation.push('Scan', { side, retake: true });
  const sideProblems = (['front', 'back'] as Side[]).map((side) => ({ side, state: session[side] }));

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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        {sideProblems.map(({ side, state }) => (
          <SideIssue key={side} side={side} state={state} onRetake={() => retake(side)} />
        ))}
        <Text style={styles.lead}>Check each detail against the card before saving.</Text>

        <Field
          label="Aadhaar number"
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
              <Text style={styles.green}>{'✓ '}Valid Aadhaar number</Text>
            ) : check ? (
              <Text style={styles.red}>{check.warnings.join(' ') || 'Not a valid Aadhaar number.'}</Text>
            ) : null}
          </View>
        ) : null}

        {field('name', 'Name', { autoCapitalize: 'words' })}
        {field('care_of', 'Father / guardian (care of)', { autoCapitalize: 'words' })}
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
          {start.checks.gender && values.gender === start.values.gender ? (
            <Text style={styles.hint}>{start.checks.gender}</Text>
          ) : null}
        </View>

        {field('address', 'Address', { multiline: true, autoCapitalize: 'words' })}
        {field('district', 'District', { autoCapitalize: 'words' })}
        {field('state', 'State', { autoCapitalize: 'words' })}
        {field('pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 })}

        {field('mobile', 'Mobile number', { keyboardType: 'phone-pad', maxLength: 10, placeholder: '10 digits' })}
        <Text style={styles.h2}>Extra (optional)</Text>
        {field('notes', 'Notes', { multiline: true, maxLength: 1000 })}

        <Button title="Save" onPress={() => void next()} busy={saving} disabled={saving} big />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl },
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.red, fontWeight: '700', fontSize: font.body },
  lead: { fontSize: font.body, color: colors.text, marginBottom: space.lg },
  readingTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, marginTop: space.lg, marginBottom: space.md },
  progress: { fontSize: font.body, color: colors.text, marginTop: space.xs },
  issue: { marginBottom: space.lg, gap: space.sm },
  numberInput: { fontSize: 24, fontWeight: '800', letterSpacing: 2 },
  checkLine: { marginTop: -space.sm, marginBottom: space.lg },
  muted: { color: colors.muted, fontSize: font.label },
  red: { color: colors.red, fontSize: font.label, fontWeight: '600' },
  green: { color: colors.primary, fontSize: font.label, fontWeight: '700' },
  genderBlock: { marginBottom: space.lg },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xs },
  label: { fontSize: font.label, fontWeight: '600', color: colors.text },
  genders: { flexDirection: 'row', gap: space.sm },
  gender: {
    flex: 1,
    minHeight: TOUCH,
    borderRadius: 10,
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
