import { usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RecordView } from '../components/RecordView';
import { Banner, Button, Centered } from '../components/ui';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space } from '../theme';

export function DoneScreen({ navigation }: AppScreen<'Done'>) {
  usePreventScreenCapture('done');
  const [record] = useState(() => scanSession.get().saved);

  useEffect(() => {
    scanSession.clear(); // the saved card lives in this screen only now
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      navigation.popToTop();
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  const again = () => navigation.reset({ index: 1, routes: [{ name: 'Home' }, { name: 'Scan', params: { side: 'front' } }] });

  if (!record) {
    return (
      <Centered>
        <Button title="Back to home" onPress={() => navigation.popToTop()} style={{ alignSelf: 'stretch' }} />
      </Centered>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.done}>
        <Text style={styles.tick}>{'✓'}</Text>
        <Text style={styles.title}>Saved</Text>
      </View>
      {record.qr_mismatch ? (
        <Banner kind="warn" title="Saved with a warning" lines={["Some details differ from the card's QR."]} />
      ) : null}
      <RecordView record={record} />
      <View style={styles.buttons}>
        <Button title="Scan another" onPress={again} big />
        <Button title="Back to home" kind="secondary" onPress={() => navigation.popToTop()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl, backgroundColor: colors.bg },
  done: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xl },
  tick: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    color: colors.white,
    fontSize: 28,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 48,
    overflow: 'hidden',
  },
  title: { fontSize: font.big, fontWeight: '800', color: colors.primary },
  buttons: { marginTop: space.xl, gap: space.md },
});
