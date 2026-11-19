import { usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { api, errorMessage, isSwitchOff, type NumberCheckOut, type SourceTag as Source } from '../api';
import { Banner, Button, Centered, Field, SourceTag } from '../components/ui';
import { digitsOnly, dobValid, formatAadhaar, formatDobInput } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space, TOUCH } from '../theme';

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

/** The form, prefilled: the UIDAI-signed QR first, then what was printed on the front or back. */
function initialForm(): Initial | null {
  const { front, back } = scanSession.get();
  if (!front) return null;
  const qr = scanSession.qr();
  const values = {} as Record<FormKey, string>;
  const sources: Partial<Record<FormKey, Source>> = {};
  const checks: Partial<Record<FormKey, string>> = {};
  const set = (key: FormKey, [value, source]: [string, Source | undefined]) => {
    values[key] = value;
    if (value && source) sources[key] = source;
  };

  const number = !front.masked && front.number.value ? formatAadhaar(front.number.value) : '';
  set('number', [number, 'front']);
  set('name', pick([qr?.name, 'qr'], [front.name?.value, 'front']));
  set('care_of', pick([qr?.care_of, 'qr'], [front.father_name?.value, 'front']));
  set('dob', pick([qr?.dob, 'qr'], [front.dob?.value, 'front']));
  const [g, gs] = pick([qr?.gender, 'qr'], [front.gender?.value, 'front']);
  set('gender', [normaliseGender(g), gs]);
  set('address', pick([qr?.address, 'qr'], [back?.address?.value, 'back'], [front.address?.value, 'front']));
  set('district', pick([qr?.district, 'qr'], [back?.district, 'back'], [front.district, 'front']));
  set('state', pick([qr?.state, 'qr'], [back?.state, 'back'], [front.state, 'front']));
  const [pin, ps] = pick([qr?.pincode, 'qr'], [back?.pincode, 'back'], [front.pincode, 'front']);
  set('pincode', [/^\d{6}$/.test(pin) ? pin : digitsOnly(pin).slice(0, 6), ps]);
  values.mobile = '';
  values.notes = '';

  // The reader's own doubts, for what didn't come from the QR.
  const doubt = (key: FormKey, f: { check: boolean; note?: string | null } | null | undefined) => {
    if (f?.check && sources[key] !== 'qr') checks[key] = f.note || 'Read with low confidence: check it on the card.';
  };
  if (front.masked) checks.number = 'Masked card: type the full 12-digit number.';
  else doubt('number', front.number);
  doubt('name', front.name);
  doubt('dob', front.dob);
  doubt('gender', front.gender);
  doubt('care_of', front.father_name);
  doubt('address', back?.address ?? front.address);
  return { values, sources, checks };
}

export function ReviewScreen({ navigation }: AppScreen<'Review'>) {
  usePreventScreenCapture('review');
  const start = useMemo(initialForm, []);
  const [values, setValues] = useState(start?.values ?? ({} as Record<FormKey, string>));
  const [sources, setSources] = useState(start?.sources ?? {});
  const [errors, setErrors] = useState<Partial<Record<FormKey, string>>>({});
  const [check, setCheck] = useState<NumberCheckOut | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const checkSeq = useRef(0);
  const qr = scanSession.qr();
  const { front, backSkipped } = scanSession.get();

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
      const res = await api.checkNumber(digitsOnly(number), qr?.last4 ?? null);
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

  if (!start || !front) {
    return (
      <Centered>
        <Text style={styles.lead}>The scan was closed. Please start again.</Text>
        <Button title="Back to home" onPress={() => navigation.popToTop()} style={{ alignSelf: 'stretch' }} />
      </Centered>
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
    navigation.navigate('Consent', { form: { values, sources } });
  };

  const digits = digitsOnly(values.number ?? '');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        {qr ? (
          qr.signature === 'verified' ? (
            <Banner kind="ok" title="UIDAI QR verified" lines={['Details marked QR are signed by UIDAI.']} />
          ) : (
            <Banner kind="warn" title="QR not verified" lines={["UIDAI's signature didn't check out. Compare every detail with the card."]} />
          )
        ) : (
          <Banner
            kind="warn"
            title="No UIDAI check"
            lines={[
              backSkipped ? 'The back of the card was skipped.' : "The back's QR code wasn't found.",
              'Compare every detail with the card carefully.',
            ]}
          />
        )}
        {front.qr_mismatch.length > 0 ? (
          <Banner kind="warn" title="The print and the card's QR disagree" lines={front.qr_mismatch} />
        ) : null}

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
              <Text style={styles.green}>
                {'✓ '}Valid Aadhaar number{qr?.last4 ? ', matches the QR' : ''}
              </Text>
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

        <Text style={styles.h2}>Extra (optional)</Text>
        {field('mobile', 'Mobile number', { keyboardType: 'phone-pad', maxLength: 10, placeholder: '10 digits' })}
        {field('notes', 'Notes', { multiline: true, maxLength: 1000 })}

        <Button title="Next: consent" onPress={() => void next()} big />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl },
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.red, fontWeight: '700', fontSize: font.body },
  lead: { fontSize: font.body, color: colors.text, textAlign: 'center', marginBottom: space.xl },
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
