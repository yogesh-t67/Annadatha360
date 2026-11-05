/**
 * TEST ONLY — admin Aadhaar scanning inside the app, to see how it works. Not linked to other screens. Shown only in
 * development builds (Expo Go / our dev build), never in a release APK. The admin sign-in lives only in this
 * screen's memory.
 *
 * "Scan Aadhaar card" runs the guided scan (AadhaarCapture.tsx): front, then back, each photo cropped to the card,
 * straightened and read from what's printed (no QR), and retaken until every detail is readable. The full 12-digit
 * number is shown here and never saved. "Save record" keeps everything else (server: idverify/records.py).
 */
import React, { useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, IdCard, LogIn, Save, Trash2 } from 'lucide-react-native';

import { Button, Card, Text, TextField } from '../../components/primitives';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { theme } from '../../theme';
import { AadhaarCapture, CaptureResult } from './AadhaarCapture';
import { call, errorText, Field } from './idApi';

type SavedRecord = {
  id: string;
  full_name: string;
  dob: string | null;
  aadhaar_last4: string | null;
  created_at: string;
};

// --- The form the scan fills in ---------------------------------------------------------------------------------

type Source = 'front' | 'back' | 'typed';
type FormKey = 'name' | 'father_name' | 'dob' | 'gender' | 'address' | 'district' | 'state' | 'pincode' | 'aadhaar';
type Form = Record<FormKey, { value: string; source: Source; check?: boolean }>;

const FIELDS: [FormKey, string][] = [
  ['name', 'Full name'],
  ['father_name', "Father's name / Care of"],
  ['dob', 'Date of birth'],
  ['gender', 'Gender'],
  ['aadhaar', 'Aadhaar number'],
  ['address', 'Address'],
  ['district', 'District'],
  ['state', 'State'],
  ['pincode', 'Pincode'],
];
const EMPTY = Object.fromEntries(FIELDS.map(([k]) => [k, { value: '', source: 'typed' }])) as Form;
const SOURCE_LABEL: Record<Source, string> = { front: 'From front', back: 'From back', typed: '' };

function fromScan(r: CaptureResult): Form {
  const next = { ...EMPTY };
  const put = (key: FormKey, f: Field | null | undefined, source: Source) => {
    if (f?.value && !next[key].value) next[key] = { value: f.value, source, check: f.check };
  };
  const plain = (v: string | null | undefined): Field | null => (v ? { value: v, confidence: 1, check: false, note: null } : null);
  const { front, back } = r;
  if (front) {
    put('aadhaar', front.number, 'front');
    put('name', front.name, 'front');
    put('father_name', front.father_name, 'front');
    put('dob', front.dob, 'front');
    put('gender', front.gender, 'front');
  }
  if (back) {
    put('aadhaar', back.number, 'back');
    put('father_name', back.father_name, 'back');
    put('address', back.address, 'back');
    put('district', plain(back.district), 'back');
    put('state', plain(back.state), 'back');
    put('pincode', plain(back.pincode), 'back');
  }
  return next;
}

// --- Small pieces -----------------------------------------------------------------------------------------------

function Banner({ tone, children }: { tone: 'success' | 'warning' | 'danger'; children: React.ReactNode }) {
  const s = theme.color.status;
  const colors = {
    success: { bg: s.successBg, fg: s.successText },
    warning: { bg: s.warningBg, fg: s.warningText },
    danger: { bg: s.dangerBg, fg: s.dangerText },
  }[tone];
  return (
    <View style={{ backgroundColor: colors.bg, borderRadius: theme.radius.md, padding: theme.spacing.md }}>
      <Text variant="body" color={colors.fg}>
        {children}
      </Text>
    </View>
  );
}

function SignIn({ onToken }: { onToken: (token: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function submit() {
    setBusy(true);
    setProblem('');
    try {
      if (mfaToken) {
        const s = await call<{ access_token: string }>('/auth/mfa/verify', null, { mfa_token: mfaToken, code: code.trim() });
        onToken(s.access_token);
        return;
      }
      const r = await call<{ stage: string; mfa_token?: string; session?: { access_token: string } }>('/auth/login', null, {
        email: email.trim(),
        password,
      });
      if (r.stage === 'done' && r.session) onToken(r.session.access_token);
      else if (r.stage === 'mfa' && r.mfa_token) setMfaToken(r.mfa_token);
      else setProblem('This account must first set up its authenticator app on the ERP website.');
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text variant="h2">Admin sign-in</Text>
      <Text variant="body" color={theme.color.text.muted}>
        {"Use a Super Admin's ERP website email and password. Kept only while this screen is open."}
      </Text>
      {mfaToken ? (
        <TextField label="6-digit code from the authenticator app" value={code} onChangeText={setCode} keyboardType="number-pad" />
      ) : (
        <>
          <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
        </>
      )}
      {problem ? <Banner tone="danger">{problem}</Banner> : null}
      <Button label="Sign in" icon={LogIn} loading={busy} disabled={mfaToken ? !code : !email || !password} onPress={submit} />
    </Card>
  );
}

// --- Screen -----------------------------------------------------------------------------------------------------

export function IdScanTestScreen() {
  const { navigation } = useAppNavigation();
  const [token, setToken] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [scanned, setScanned] = useState<CaptureResult>({ front: null, back: null });
  const [form, setForm] = useState<Form>(EMPTY);
  const [savedVersion, setSavedVersion] = useState(0);

  function applyScan(r: CaptureResult) {
    setCapturing(false);
    setScanned(r);
    setForm(fromScan(r));
  }

  function clear() {
    setForm(EMPTY);
    setScanned({ front: null, back: null });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface.canvas }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.md }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigation.goBack()} hitSlop={12}>
          <ArrowLeft size={theme.iconSize.row} color={theme.color.text.primary} />
        </Pressable>
        <Text variant="h2" style={{ flex: 1 }}>
          Aadhaar scan (admin test)
        </Text>
      </View>
      <KeyboardScroll>
        <Banner tone="warning">Test screen. Only "Save record" saves anything, and never the full Aadhaar number.</Banner>
        {!token ? (
          <SignIn onToken={setToken} />
        ) : (
          <>
            <Card>
              <Button label="Scan Aadhaar card (front + back)" icon={IdCard} onPress={() => setCapturing(true)} />
            </Card>
            {scanned.front?.masked ? (
              <Banner tone="warning">This is a masked Aadhaar: only the last 4 digits are printed. Type the full number if needed.</Banner>
            ) : null}
            {scanned.front?.acceptedWithProblems || scanned.back?.acceptedWithProblems ? (
              <Banner tone="warning">Some details couldn't be read from the photos. Check the fields marked "check" and type what's missing.</Banner>
            ) : null}
            <Card>
              <Text variant="h2">Admin form (auto-filled)</Text>
              <Text variant="caption" color={theme.color.text.muted}>
                {'Scan the card and these fill themselves. Fields marked "check" need a look; you can edit any field.'}
              </Text>
              {scanned.front ? (
                <Image
                  source={{ uri: scanned.front.card_image }}
                  accessibilityLabel="The scanned front of the card"
                  style={{ width: '100%', aspectRatio: 85.6 / 54, borderRadius: theme.radius.md }}
                />
              ) : null}
              {FIELDS.map(([key, label]) => {
                const f = form[key];
                const tag = [SOURCE_LABEL[f.source], f.check ? 'check' : ''].filter(Boolean).join(' · ');
                return (
                  <TextField
                    key={key}
                    label={tag ? `${label}  (${tag})` : label}
                    value={f.value}
                    onChangeText={(value) => setForm((cur) => ({ ...cur, [key]: { value, source: 'typed' } }))}
                    autoCapitalize="words"
                    keyboardType={key === 'aadhaar' || key === 'pincode' ? 'number-pad' : 'default'}
                  />
                );
              })}
              {scanned.front || scanned.back ? <OcrLines result={scanned} /> : null}
              <SaveRecord token={token} form={form} onSaved={() => setSavedVersion((v) => v + 1)} />
              <Button label="Clear form" variant="secondary" onPress={clear} />
            </Card>
            <SavedRecords token={token} version={savedVersion} />
          </>
        )}
      </KeyboardScroll>
      {capturing && token ? (
        <Modal animationType="slide" onRequestClose={() => setCapturing(false)}>
          <AadhaarCapture token={token} onDone={applyScan} onClose={() => setCapturing(false)} />
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

/** Everything the OCR read, line by line: when a field fills wrongly, this shows whether the reading or the picking
 * went wrong. */
function OcrLines({ result }: { result: CaptureResult }) {
  const [open, setOpen] = useState(false);
  const groups = [
    ['Front', result.front?.lines],
    ['Back', result.back?.lines],
  ].filter((g): g is [string, string[]] => !!g[1]?.length);
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Button label={open ? 'Hide what the OCR read' : 'Show what the OCR read'} variant="soft" compact onPress={() => setOpen(!open)} />
      {open
        ? groups.map(([title, lines]) => (
            <View key={title} style={{ gap: 2 }}>
              <Text variant="label">{title}</Text>
              {lines.map((line, i) => (
                <Text key={i} variant="caption" color={theme.color.text.secondary}>
                  {line}
                </Text>
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

// --- Saving (everything except the full Aadhaar number) -------------------------------------------------------

const SERVER_SOURCE: Record<Source, string> = { front: 'aadhaar_front', back: 'aadhaar_back', typed: 'typed' };
const SAVED_FIELDS: [FormKey, string][] = [
  ['name', 'full_name'],
  ['father_name', 'father_name'],
  ['dob', 'dob'],
  ['gender', 'gender'],
  ['address', 'address'],
  ['district', 'district'],
  ['state', 'state'],
  ['pincode', 'pincode'],
];

function SaveRecord({ token, form, onSaved }: { token: string; form: Form; onSaved: () => void }) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setResult(null);
    const body: Record<string, unknown> = { consent: true };
    const sources: Record<string, string> = {};
    for (const [key, name] of SAVED_FIELDS) {
      const value = form[key].value.trim();
      body[name] = value || null;
      if (value) sources[name] = SERVER_SOURCE[form[key].source];
    }
    body.sources = sources;
    // Only the last 4 digits ever leave the phone for saving; the full number stays on this screen.
    const digits = form.aadhaar.value.replace(/\D/g, '');
    body.aadhaar_last4 = digits.length >= 4 ? digits.slice(-4) : null;
    try {
      const saved = await call<{ full_name: string }>('/admin/id-verify/records', token, body);
      setResult({ ok: true, text: `✅ Saved: ${saved.full_name}. The full Aadhaar number was not saved.` });
      setConsent(false);
      onSaved();
    } catch (e) {
      setResult({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <Switch
          accessibilityLabel="The person agreed to save their details"
          value={consent}
          onValueChange={setConsent}
          trackColor={{ false: theme.color.border.strong, true: theme.color.surface.brand }}
          thumbColor={theme.color.surface.base}
        />
        <Text variant="body" style={{ flex: 1 }}>
          The person agreed to their ID details being saved.
        </Text>
      </View>
      <Button label="Save record" icon={Save} loading={busy} disabled={!consent || !form.name.value.trim()} onPress={save} />
      <Text variant="caption" color={theme.color.text.muted}>
        Saves everything above except the full Aadhaar number (only its last 4 digits).
      </Text>
      {result ? <Banner tone={result.ok ? 'success' : 'danger'}>{result.text}</Banner> : null}
    </View>
  );
}

function SavedRecords({ token, version }: { token: string; version: number }) {
  const [rows, setRows] = useState<SavedRecord[] | null>(null);
  const [problem, setProblem] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    call<SavedRecord[]>('/admin/id-verify/records', token)
      .then((r) => {
        if (current) {
          setRows(r);
          setProblem('');
        }
      })
      .catch((e) => current && setProblem(errorText(e)));
    return () => {
      current = false;
    };
  }, [token, version, reload]);

  function confirmDelete(row: SavedRecord) {
    Alert.alert('Delete this record?', `${row.full_name}'s saved ID details will be erased for good.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          call(`/admin/id-verify/records/${row.id}`, token, undefined, 20_000, 'DELETE')
            .then(() => setReload((n) => n + 1))
            .catch((e) => setProblem(errorText(e))),
      },
    ]);
  }

  return (
    <Card>
      <Text variant="h2">Saved records</Text>
      {problem ? <Banner tone="danger">{problem}</Banner> : null}
      {rows === null ? (
        <Text variant="caption" color={theme.color.text.muted}>
          Loading…
        </Text>
      ) : rows.length === 0 ? (
        <Text variant="caption" color={theme.color.text.muted}>
          Nothing saved yet.
        </Text>
      ) : (
        rows.map((row) => (
          <View
            key={row.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingVertical: theme.spacing.xs,
              borderTopWidth: 1,
              borderTopColor: theme.color.border.default,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{row.full_name}</Text>
              <Text variant="caption" color={theme.color.text.secondary}>
                {[row.aadhaar_last4 ? `Aadhaar XXXX ${row.aadhaar_last4}` : null, new Date(row.created_at).toLocaleDateString('en-IN')]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${row.full_name}`} onPress={() => confirmDelete(row)} hitSlop={10}>
              <Trash2 size={theme.iconSize.row} color={theme.color.status.dangerText} />
            </Pressable>
          </View>
        ))
      )}
    </Card>
  );
}

function KeyboardScroll({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ padding: theme.spacing.md, gap: theme.spacing.md, paddingBottom: theme.spacing.xl }}
    >
      {children}
    </ScrollView>
  );
}
