import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { errorMessage, isSwitchOff } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorText, Field } from '../components/ui';
import { colors, font, space } from '../theme';

const LOGO = require('../../assets/logo.jpg');

export function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Annadata 360" />
          </View>

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            tag={<Button kind="plain" title={show ? 'Hide' : 'Show'} onPress={() => setShow((s) => !s)} style={styles.show} />}
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Log in" onPress={submit} busy={busy} big />
          <Text style={styles.foot}>For company staff only. Ask your admin if you can't log in.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: space.xl, flexGrow: 1, justifyContent: 'center' },
  brand: { alignItems: 'center', marginBottom: space.xxl },
  logo: { width: 180, height: 180 },
  show: { minHeight: 32, paddingHorizontal: space.sm },
  foot: { marginTop: space.xl, textAlign: 'center', color: colors.muted, fontSize: font.small },
});
