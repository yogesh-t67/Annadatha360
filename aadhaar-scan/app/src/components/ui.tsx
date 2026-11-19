import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { colors, font, radius, shadow, space, TOUCH } from '../theme';

// --- Buttons ------------------------------------------------------------------------------------

type ButtonProps = {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  disabled?: boolean;
  busy?: boolean;
  big?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, kind = 'primary', disabled, busy, big, style }: ButtonProps) {
  const off = disabled || busy;
  const k = buttonKinds[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        big && styles.buttonBig,
        { backgroundColor: k.bg, borderColor: k.border },
        kind === 'primary' && !off && shadow.card,
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        off && styles.buttonOff,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={k.fg} />
      ) : (
        <Text style={[styles.buttonText, big && styles.buttonTextBig, { color: k.fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const buttonKinds = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  secondary: { bg: colors.white, fg: colors.primary, border: colors.primary },
  danger: { bg: colors.white, fg: colors.red, border: colors.red },
  plain: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
};

// --- Text input ---------------------------------------------------------------------------------

type FieldProps = TextInputProps & {
  label: string;
  tag?: ReactNode;
  hint?: string | null;
  error?: string | null;
};

export function Field({ label, tag, hint, error, style, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {tag}
      </View>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[styles.input, input.multiline && styles.inputMulti, !!error && { borderColor: colors.red }, style]}
        {...input}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// --- Messages -----------------------------------------------------------------------------------

export function Banner({ kind, title, lines }: { kind: 'ok' | 'warn' | 'error'; title?: string; lines?: string[] }) {
  const k = bannerKinds[kind];
  return (
    <View style={[styles.banner, { backgroundColor: k.bg, borderColor: k.border }]}>
      {title ? <Text style={[styles.bannerTitle, { color: k.fg }]}>{title}</Text> : null}
      {(lines ?? []).map((l, i) => (
        <Text key={i} style={[styles.bannerLine, { color: colors.text }]}>
          {'• '}
          {l}
        </Text>
      ))}
    </View>
  );
}

const bannerKinds = {
  ok: { bg: colors.primarySoft, border: colors.primary, fg: colors.primary },
  warn: { bg: colors.amberBg, border: colors.amberBorder, fg: colors.amber },
  error: { bg: colors.redBg, border: colors.redBorder, fg: colors.red },
};

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <View style={[styles.banner, { backgroundColor: colors.redBg, borderColor: colors.redBorder }]}>
      <Text style={[styles.bannerLine, { color: colors.red, fontWeight: '600' }]}>{children}</Text>
    </View>
  );
}

// --- Badges -------------------------------------------------------------------------------------

export function QrBadge({ check }: { check: string | null | undefined }) {
  const map: Record<string, { label: string; bg: string; fg: string }> = {
    verified: { label: 'UIDAI QR verified', bg: colors.primarySoft, fg: colors.primary },
    not_verified: { label: 'QR not verified', bg: colors.amberBg, fg: colors.amber },
    unsigned: { label: 'Old QR (unsigned)', bg: colors.amberBg, fg: colors.amber },
  };
  const m = check ? map[check] : undefined;
  if (!m) return null; // cards are read from the print only: no badge unless an older record had a QR check
  return (
    <View style={[styles.badge, { backgroundColor: m.bg, borderColor: m.fg }]}>
      <Text style={[styles.badgeText, { color: m.fg }]}>{m.label}</Text>
    </View>
  );
}

const SOURCE_LABELS: Record<string, string> = { qr: 'QR', front: 'Front', back: 'Back', typed: 'Typed' };

export function SourceTag({ source }: { source: string | null | undefined }) {
  if (!source) return null;
  const strong = source === 'qr';
  return (
    <View
      style={[
        styles.tag,
        strong ? { backgroundColor: colors.primarySoft, borderColor: colors.primary } : null,
      ]}
    >
      <Text style={[styles.tagText, strong && { color: colors.primary }]}>{SOURCE_LABELS[source] ?? source}</Text>
    </View>
  );
}

// --- Layout bits --------------------------------------------------------------------------------

export function Row({ label, value, big }: { label: string; value: string | null | undefined; big?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, big && styles.rowValueBig]} selectable={false}>
        {value || '—'}
      </Text>
    </View>
  );
}

export function CardImage({ uri }: { uri: string | null | undefined }) {
  if (!uri) return null;
  return <Image source={{ uri }} style={styles.cardImage} resizeMode="contain" accessibilityLabel="Card photo" />;
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    borderWidth: 2,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonBig: { minHeight: 64, borderRadius: radius.lg },
  buttonOff: { opacity: 0.45 },
  buttonText: { fontSize: font.body, fontWeight: '700' },
  buttonTextBig: { fontSize: 19, letterSpacing: 0.3 },
  field: { marginBottom: space.lg },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.xs },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  input: {
    minHeight: TOUCH,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: font.body,
    fontWeight: '600',
    color: colors.text,
    backgroundColor: '#F8FAF9',
  },
  inputMulti: { minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' },
  hint: { marginTop: space.xs, fontSize: font.small, color: colors.muted },
  error: { marginTop: space.xs, fontSize: font.small, color: colors.red, fontWeight: '600' },
  banner: { borderWidth: 1, borderRadius: radius.md, padding: space.md, marginBottom: space.lg },
  bannerTitle: { fontSize: font.body, fontWeight: '700', marginBottom: space.xs },
  bannerLine: { fontSize: font.label, lineHeight: 21 },
  badge: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 13, fontWeight: '700' },
  tag: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tagText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  row: { paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.surface },
  rowLabel: { fontSize: font.small, color: colors.muted, marginBottom: 2 },
  rowValue: { fontSize: font.body, color: colors.text, fontWeight: '600' },
  rowValueBig: { fontSize: font.big, letterSpacing: 1.5, fontWeight: '800' },
  cardImage: {
    width: '100%',
    aspectRatio: 1.586,
    borderRadius: 10,
    backgroundColor: colors.surface,
    marginBottom: space.lg,
  },
  section: { marginBottom: space.xl },
  sectionTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: space.md },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.bg },
});
