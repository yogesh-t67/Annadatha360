import { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { errorMessage, isSwitchOff } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorText, Field } from '../components/ui';
import { colors, font, space } from '../theme';

export function ChangePasswordScreen() {
  const { changePassword, logout, me } = useAuth();
  const navigation = useNavigation();
  // First login (temporary password) or a change from the profile.
  const [forced] = useState(() => !!me?.must_change_password);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!current || !next) return setError('Fill in both passwords.');
    if (next.length < 8) return setError('Use at least 8 characters.');
    if (!/\d/.test(next) || !/[A-Za-z]/.test(next)) return setError('Use both letters and numbers.');
    if (next !== again) return setError("The new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      if (!forced) {
        Alert.alert('Password changed', 'Use the new password next time you log in.');
        navigation.goBack();
      }
    } catch (e) {
      if (!isSwitchOff(e)) setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.lead}>
          {forced
            ? `Hello ${me?.name ?? ''}. You logged in with a temporary password. Please choose your own before you start.`
            : 'Choose a new password. Other phones logged in with your account will be logged out.'}
        </Text>
        <Field
          label={forced ? 'Temporary (current) password' : 'Current password'}
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="New password"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          hint="At least 8 characters, with letters and numbers."
        />
        <Field
          label="New password again"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={submit}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Save new password" onPress={submit} busy={busy} big />
        {forced ? (
          <Button title="Log out" kind="plain" onPress={() => void logout()} style={{ marginTop: space.md }} />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: space.xl },
  lead: { fontSize: font.body, color: colors.text, marginBottom: space.xl, lineHeight: 24 },
});
