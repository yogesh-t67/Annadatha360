import { useEffect } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ApiError } from '../api';
import { useAuth } from '../auth';
import { Button } from '../components/ui';
import { colors, font, space } from '../theme';

const TITLES: Record<string, string> = {
  staff_app_off: 'The scanner app is paused',
  scanning_off: 'Scanning is paused',
  saving_off: 'Saving is paused',
  staff_history_off: 'Past scans are hidden',
};

export function SwitchedOffScreen({ error }: { error: ApiError }) {
  const { dismissSwitchOff, logout, me } = useAuth();
  const appOff = error.code === 'staff_app_off';

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!appOff) dismissSwitchOff();
      return true;
    });
    return () => sub.remove();
  }, [appOff, dismissSwitchOff]);

  return (
    <SafeAreaView style={styles.wrap}>
      <View style={styles.icon}>
        <Text style={styles.iconText}>!</Text>
      </View>
      <Text style={styles.title}>{TITLES[error.code] ?? 'This is switched off for now'}</Text>
      <Text style={styles.message}>{error.message}</Text>
      <Text style={styles.sub}>
        {appOff
          ? 'Please try again later, or ask your admin.'
          : 'Nothing you entered was lost. You can try again in a while, or ask your admin.'}
      </Text>
      <View style={styles.buttons}>
        {appOff ? (
          <Button
            title={me ? 'Log out' : 'OK'}
            onPress={() => (me ? void logout() : dismissSwitchOff())}
          />
        ) : (
          <Button title="OK, go back" onPress={dismissSwitchOff} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: space.xl, justifyContent: 'center' },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.amberBg,
    borderWidth: 2,
    borderColor: colors.amberBorder,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: space.xl,
  },
  iconText: { fontSize: 36, fontWeight: '800', color: colors.amber },
  title: { fontSize: font.title, fontWeight: '800', color: colors.text, textAlign: 'center', marginBottom: space.md },
  message: { fontSize: font.body, color: colors.text, textAlign: 'center', marginBottom: space.md },
  sub: { fontSize: font.label, color: colors.muted, textAlign: 'center' },
  buttons: { marginTop: space.xxl, gap: space.md },
});
