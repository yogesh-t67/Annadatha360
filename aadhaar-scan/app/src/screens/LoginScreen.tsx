import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage, isSwitchOff } from '../api';
import { useAuth } from '../auth';
import { FadeIn, Icon, type IconName } from '../components/premium';
import { Button, ErrorText } from '../components/ui';
import { colors, font, gradients, radius, shadow, space, TOUCH } from '../theme';

const LOGO = require('../../assets/logo.jpg');

export function LoginScreen() {
  const { login } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (e) {
      if (!isSwitchOff(e)) setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    // "padding" on Android too: the app draws edge to edge, so Android no longer shrinks the screen for the keyboard.
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.head, { paddingTop: insets.top + space.xl }]}>
          <View style={styles.glowA} />
          <View style={styles.glowB} />
          <FadeIn style={{ alignItems: 'center' }}>
            <View style={styles.logoRing}>
              <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Annadata 360" />
            </View>
          </FadeIn>
        </LinearGradient>

        <FadeIn delay={120} style={styles.sheet}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.sub}>Log in with your staff account</Text>

          <Input
            icon="mail-outline"
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Input
            ref={passwordRef}
            icon="lock-closed-outline"
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            onFocus={() => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 250)}
            right={
              <Pressable accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} onPress={() => setShow((s) => !s)} hitSlop={12}>
                <Icon name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
              </Pressable>
            }
          />

          <ErrorText>{error}</ErrorText>
          <Button title="Log in" onPress={submit} busy={busy} big />

          <View style={styles.foot}>
            <Icon name="shield-checkmark-outline" size={16} color={colors.faint} />
            <Text style={styles.footText}>For company staff only. Ask your admin if you can't log in.</Text>
          </View>
          <View style={{ height: insets.bottom }} />
        </FadeIn>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type InputProps = React.ComponentProps<typeof TextInput> & {
  icon: IconName;
  label: string;
  right?: React.ReactNode;
  ref?: React.Ref<TextInput>;
};

function Input({ icon, label, right, ref, onFocus, onBlur, ...input }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, focused && styles.inputRowOn]}>
        <Icon name={icon} size={20} color={focused ? colors.primary : colors.faint} />
        <TextInput
          ref={ref}
          placeholderTextColor={colors.faint}
          style={styles.input}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...input}
        />
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { alignItems: 'center', paddingBottom: space.xxl + space.xl, overflow: 'hidden' },
  glowA: { position: 'absolute', right: -80, top: -60, width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(127,224,168,0.14)' },
  glowB: { position: 'absolute', left: -90, bottom: -110, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(255,255,255,0.06)' },
  logoRing: {
    width: 156,
    height: 156,
    borderRadius: 78,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  logo: { width: 140, height: 140, borderRadius: 70 },
  sheet: {
    flexGrow: 1,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    marginTop: -space.xl,
    padding: space.xl,
  },
  title: { fontSize: font.big, fontWeight: '800', color: colors.text },
  sub: { fontSize: font.label, color: colors.muted, marginTop: 4, marginBottom: space.xl },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: space.xs },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TOUCH,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#F8FAF9',
    paddingHorizontal: space.md,
  },
  inputRowOn: { borderColor: colors.primary, backgroundColor: colors.white },
  input: { flex: 1, fontSize: font.body, fontWeight: '600', color: colors.text, paddingVertical: space.sm },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.xl },
  footText: { color: colors.faint, fontSize: font.small, textAlign: 'center', flexShrink: 1 },
});
